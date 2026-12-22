import express from 'express';
import multer from 'multer';
import mongoose from 'mongoose';
import { isDbConnected } from '../config/db.js';
import { InterviewSession } from '../models/InterviewSession.js';
import { requireAuth } from '../middleware/auth.js';
import { ownedBy } from '../utils/ownership.js';
import { extractTextFromResume } from '../services/pdfService.js';
import {
  INTERVIEW_CATEGORIES,
  INTERVIEW_DIFFICULTIES,
  generateInterviewQuestionsWithAI,
  regenerateSingleQuestionWithAI,
  resolveAiConfig,
} from '../services/aiService.js';

const router = express.Router();
router.use(requireAuth);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const isPdf =
      file.mimetype === 'application/pdf' ||
      file.mimetype === 'application/x-pdf' ||
      /\.pdf$/i.test(file.originalname || '');
    const isDocx =
      file.mimetype ===
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
      /\.docx$/i.test(file.originalname || '');

    if (isPdf || isDocx) {
      cb(null, true);
    } else {
      const err = new Error('Only PDF and DOCX resume files are supported.');
      err.statusCode = 400;
      cb(err);
    }
  },
});

function parseCategories(raw) {
  let list = [];
  if (Array.isArray(raw)) {
    list = raw;
  } else if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (trimmed.startsWith('[')) {
      try {
        const parsed = JSON.parse(trimmed);
        if (Array.isArray(parsed)) list = parsed;
      } catch {
        list = [];
      }
    } else if (trimmed) {
      list = trimmed.split(',').map((s) => s.trim());
    }
  }
  return list.filter((c) => INTERVIEW_CATEGORIES.includes(c));
}

router.get('/history', async (req, res, next) => {
  try {
    if (!isDbConnected()) {
      return res.status(503).json({ error: 'MongoDB is currently disconnected.' });
    }
    const limit = Math.min(50, Math.max(1, Number(req.query?.limit) || 25));
    const items = await InterviewSession.find(ownedBy(req.user._id))
      .sort({ createdAt: -1 })
      .limit(limit)
      .select('fileName jobRole categories difficulty requestedCount provider modelUsed createdAt')
      .lean();
    return res.json({ items });
  } catch (err) {
    return next(err);
  }
});

router.get('/history/:id', async (req, res, next) => {
  try {
    if (!isDbConnected()) {
      return res.status(503).json({ error: 'MongoDB is currently disconnected.' });
    }
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ error: 'Invalid interview session ID format.' });
    }
    const session = await InterviewSession.findOne(
      ownedBy(req.user._id, { _id: req.params.id })
    ).lean();
    if (!session) return res.status(404).json({ error: 'Interview session not found.' });
    return res.json({ session });
  } catch (err) {
    return next(err);
  }
});

router.delete('/history/:id', async (req, res, next) => {
  try {
    if (!isDbConnected()) {
      return res.status(503).json({ error: 'MongoDB is currently disconnected.' });
    }
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ error: 'Invalid interview session ID format.' });
    }
    const deleted = await InterviewSession.findOneAndDelete(
      ownedBy(req.user._id, { _id: req.params.id })
    );
    if (!deleted) return res.status(404).json({ error: 'Interview session not found.' });
    return res.json({ deletedId: req.params.id });
  } catch (err) {
    return next(err);
  }
});

/**
 * POST /api/interview/generate
 * Generates personalized interview questions from an uploaded PDF/DOCX or existing resumeText.
 */
router.post('/generate', upload.single('resume'), async (req, res, next) => {
  try {
    const jobRole = String(req.body?.jobRole || '').trim();
    const difficulty = String(req.body?.difficulty || 'Intermediate').trim();
    const count = Number(req.body?.count || 10);
    const categories = parseCategories(req.body?.categories);

    if (jobRole.length < 2) {
      return res.status(400).json({ error: 'Please enter a target job role.' });
    }
    if (categories.length === 0) {
      return res.status(400).json({ error: 'Please select at least one question category.' });
    }
    if (!INTERVIEW_DIFFICULTIES.includes(difficulty)) {
      return res.status(400).json({ error: 'Invalid difficulty level.' });
    }
    if (![5, 10, 15, 20].includes(count)) {
      return res.status(400).json({ error: 'Question count must be 5, 10, 15, or 20.' });
    }

    let resumeText = String(req.body?.resumeText || '').trim();
    let fileName = String(req.body?.fileName || 'Uploaded Resume').trim();

    if (req.file) {
      const extracted = await extractTextFromResume(
        req.file.buffer,
        req.file.originalname,
        req.file.mimetype
      );
      resumeText = extracted.text;
      fileName = req.file.originalname;
    }

    if (resumeText.length < 30) {
      return res.status(400).json({
        error: 'Please upload a PDF or DOCX resume (or use an existing loaded resume).',
      });
    }

    const aiConfig = resolveAiConfig({
      provider: req.body?.provider,
      model: req.body?.model,
      apiKey: req.body?.apiKey,
    });

    if (!aiConfig.apiKey) {
      return res.status(400).json({
        error: `No API key configured for ${aiConfig.provider.toUpperCase()}. Add it to server/.env or enter it in AI Settings.`,
      });
    }

    let existingQuestions = [];
    if (req.body?.existingQuestions) {
      try {
        const parsed =
          typeof req.body.existingQuestions === 'string'
            ? JSON.parse(req.body.existingQuestions)
            : req.body.existingQuestions;
        if (Array.isArray(parsed)) existingQuestions = parsed.map(String);
      } catch {
        existingQuestions = [];
      }
    }

    const result = await generateInterviewQuestionsWithAI({
      resumeText,
      jobRole,
      categories,
      difficulty,
      count,
      existingQuestions,
      provider: aiConfig.provider,
      apiKey: aiConfig.apiKey,
      model: aiConfig.model,
    });

    const sessionPayload = {
      userId: req.user._id,
      fileName,
      jobRole,
      categories,
      difficulty,
      requestedCount: count,
      provider: aiConfig.provider,
      modelUsed: result.modelUsed,
      resumeProfile: result.resumeProfile,
      questions: result.questions,
    };

    let savedToDb = false;
    let savedDoc = null;
    if (isDbConnected()) {
      savedDoc = await InterviewSession.create(sessionPayload);
      savedToDb = true;
    }

    return res.status(201).json({
      session: savedDoc ? savedDoc.toObject() : { ...sessionPayload, _id: `temp-${Date.now()}` },
      resumeText,
      savedToDb,
    });
  } catch (err) {
    return next(err);
  }
});

/**
 * POST /api/interview/regenerate-question
 * Regenerates a single non-duplicate interview question.
 */
router.post('/regenerate-question', async (req, res, next) => {
  try {
    const resumeText = String(req.body?.resumeText || '').trim();
    const jobRole = String(req.body?.jobRole || '').trim();
    const category = String(req.body?.category || 'Technical').trim();
    const difficulty = String(req.body?.difficulty || 'Intermediate').trim();
    const targetQuestion = String(req.body?.targetQuestion || '').trim();
    const existingQuestions = Array.isArray(req.body?.existingQuestions)
      ? req.body.existingQuestions.map(String)
      : [];

    if (resumeText.length < 30) {
      return res.status(400).json({ error: 'Resume text is required to regenerate a question.' });
    }
    if (!jobRole) {
      return res.status(400).json({ error: 'Target job role is required.' });
    }

    const aiConfig = resolveAiConfig({
      provider: req.body?.provider,
      model: req.body?.model,
      apiKey: req.body?.apiKey,
    });

    if (!aiConfig.apiKey) {
      return res.status(400).json({
        error: `No API key configured for ${aiConfig.provider.toUpperCase()}.`,
      });
    }

    const result = await regenerateSingleQuestionWithAI({
      resumeText,
      jobRole,
      category,
      difficulty,
      existingQuestions,
      targetQuestion,
      provider: aiConfig.provider,
      apiKey: aiConfig.apiKey,
      model: aiConfig.model,
    });

    return res.json({
      question: result.question,
      modelUsed: result.modelUsed,
    });
  } catch (err) {
    return next(err);
  }
});

export default router;
