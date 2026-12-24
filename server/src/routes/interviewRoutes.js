import express from 'express';
import multer from 'multer';
import mongoose from 'mongoose';
import { createReadStream } from 'node:fs';
import { unlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { randomUUID } from 'node:crypto';
import { pipeline } from 'node:stream/promises';
import { isDbConnected } from '../config/db.js';
import { InterviewSession } from '../models/InterviewSession.js';
import { requireAuth } from '../middleware/auth.js';
import { ownedBy } from '../utils/ownership.js';
import { extractTextFromResume } from '../services/pdfService.js';
import {
  deleteInterviewRecording,
  getInterviewRecordingBucket,
  getRecordingExpiryDate,
  MAX_INTERVIEW_RECORDING_BYTES,
  MAX_INTERVIEW_RECORDING_UPLOAD_BYTES,
  compressInterviewRecordingStream,
} from '../services/interviewRecordingService.js';
import {
  INTERVIEW_CATEGORIES,
  INTERVIEW_DIFFICULTIES,
  evaluateInterviewWithAI,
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

const recordingUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, tmpdir()),
    filename: (_req, file, cb) => {
      const extension = file.mimetype === 'video/mp4' ? '.mp4' : '.webm';
      cb(null, `${randomUUID()}${extension}`);
    },
  }),
  limits: { fileSize: MAX_INTERVIEW_RECORDING_UPLOAD_BYTES },
  fileFilter: (_req, file, cb) => {
    if (['video/webm', 'video/mp4'].includes(file.mimetype)) {
      cb(null, true);
      return;
    }
    const error = new Error('Interview recordings must be WebM or MP4 video.');
    error.statusCode = 400;
    cb(error);
  },
});

async function removeTemporaryUpload(path) {
  if (!path) return;
  try {
    await unlink(path);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
}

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
      recording: req.body?.recordingConsent === 'true'
        ? { consentedAt: new Date() }
        : null,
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

router.post('/:id/recording', recordingUpload.single('recording'), async (req, res, next) => {
  let uploadedFileId = null;
  let compressedRecording = null;
  try {
    if (!isDbConnected()) {
      return res.status(503).json({ error: 'MongoDB is currently disconnected.' });
    }
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ error: 'Invalid interview session ID format.' });
    }
    if (req.body?.consent !== 'true') {
      return res.status(400).json({ error: 'Recording consent is required.' });
    }
    if (!req.file || req.file.size === 0) {
      return res.status(400).json({ error: 'A completed interview recording is required.' });
    }

    const session = await InterviewSession.findOne(
      ownedBy(req.user._id, { _id: req.params.id })
    );
    if (!session) return res.status(404).json({ error: 'Interview session not found.' });
    if (!session.recording?.consentedAt) {
      return res.status(403).json({ error: 'This interview session has no recorded consent.' });
    }
    if (session.recording.fileId) {
      return res.json({
        uploaded: true,
        expiresAt: session.recording.expiresAt,
      });
    }

    if (req.file.size > MAX_INTERVIEW_RECORDING_BYTES) {
      compressedRecording = await compressInterviewRecordingStream(
        createReadStream(req.file.path)
      );
    }

    const storedPath = compressedRecording?.path || req.file.path;
    const storedSize = compressedRecording?.size || req.file.size;
    const contentType = compressedRecording ? 'video/mp4' : req.file.mimetype;
    const uploadedAt = new Date();
    const expiresAt = getRecordingExpiryDate(uploadedAt);
    const bucket = getInterviewRecordingBucket();
    const uploadStream = bucket.openUploadStream(
      `interview-${session._id}${contentType === 'video/mp4' ? '.mp4' : '.webm'}`,
      {
        contentType,
        metadata: {
          sessionId: String(session._id),
          userId: String(req.user._id),
          contentType,
          expiresAt,
        },
      }
    );

    uploadedFileId = uploadStream.id;
    await pipeline(createReadStream(storedPath), uploadStream);
    const update = await InterviewSession.updateOne(
      {
        _id: session._id,
        userId: req.user._id,
        'recording.consentedAt': { $exists: true },
        'recording.fileId': null,
      },
      {
        $set: {
          'recording.fileId': uploadedFileId,
          'recording.contentType': contentType,
          'recording.size': storedSize,
          'recording.uploadedAt': uploadedAt,
          'recording.expiresAt': expiresAt,
        },
      }
    );
    if (update.modifiedCount !== 1) {
      await deleteInterviewRecording(uploadedFileId);
      uploadedFileId = null;
      return res.status(409).json({ error: 'This interview recording was already saved.' });
    }

    uploadedFileId = null;
    return res.status(201).json({ uploaded: true, expiresAt, size: storedSize });
  } catch (error) {
    if (uploadedFileId) {
      try {
        await deleteInterviewRecording(uploadedFileId);
      } catch (cleanupError) {
        console.error('[Interview recording] Failed to remove an unlinked GridFS upload:', cleanupError);
      }
    }
    return next(error);
  } finally {
    try {
      await removeTemporaryUpload(req.file?.path);
    } catch (cleanupError) {
      console.error('[Interview recording] Failed to remove a temporary upload:', cleanupError);
    }
    try {
      await compressedRecording?.cleanup();
    } catch (cleanupError) {
      console.error('[Interview recording] Failed to remove a compressed temporary upload:', cleanupError);
    }
  }
});

router.post('/evaluate', async (req, res, next) => {
  try {
    const sessionId = String(req.body?.sessionId || '');
    const jobRole = String(req.body?.jobRole || '').trim();
    const rawQuestions = req.body?.questions;

    if (!mongoose.Types.ObjectId.isValid(sessionId)) {
      return res.status(400).json({ error: 'A valid interview session ID is required.' });
    }
    if (jobRole.length < 2 || jobRole.length > 200) {
      return res.status(400).json({ error: 'Please provide a valid target job role.' });
    }
    if (!Array.isArray(rawQuestions) || rawQuestions.length !== 10) {
      return res.status(400).json({ error: 'Evaluation requires all 10 interview questions.' });
    }
    if (!isDbConnected()) {
      return res.status(503).json({ error: 'MongoDB is currently disconnected.' });
    }
    const ownedSession = await InterviewSession.findOne(
      ownedBy(req.user._id, { _id: sessionId })
    ).select('_id recording.consentedAt').lean();
    if (!ownedSession) {
      return res.status(404).json({ error: 'Interview session not found.' });
    }
    if (!ownedSession.recording?.consentedAt) {
      return res.status(403).json({ error: 'Voice interview recording consent is required.' });
    }

    const questions = [];
    for (const [index, rawQuestion] of rawQuestions.entries()) {
      const question = String(rawQuestion?.question || '').trim();
      const answer = String(rawQuestion?.answer || '').trim();
      if (!question || question.length > 2000 || answer.length > 10000) {
        return res.status(400).json({
          error: `Question ${index + 1} or its answer is invalid or too long.`,
        });
      }

      const requestedCategory = String(rawQuestion?.category || 'Technical').trim();
      const expectedAnswerPoints = Array.isArray(rawQuestion?.expectedAnswerPoints)
        ? rawQuestion.expectedAnswerPoints
            .filter((point) => typeof point === 'string')
            .map((point) => point.trim().slice(0, 500))
            .filter(Boolean)
            .slice(0, 8)
        : [];
      questions.push({
        id: String(rawQuestion?.id || `question-${index + 1}`).slice(0, 100),
        question,
        answer,
        category: INTERVIEW_CATEGORIES.includes(requestedCategory)
          ? requestedCategory
          : 'Technical',
        expectedAnswerPoints,
      });
    }

    const aiConfig = resolveAiConfig({
      provider: req.body?.provider,
      model: req.body?.model,
      apiKey: req.body?.apiKey,
    });

    const evaluation = await evaluateInterviewWithAI({
      jobRole,
      questions,
      provider: aiConfig.provider,
      apiKey: aiConfig.apiKey,
      model: aiConfig.model,
    });

    const savedSession = await InterviewSession.findOneAndUpdate(
      ownedBy(req.user._id, { _id: sessionId }),
      { $set: { voiceEvaluation: { ...evaluation, evaluatedAt: new Date() } } },
      { new: true, runValidators: true, projection: '_id' }
    );
    if (!savedSession) {
      return res.status(404).json({ error: 'Interview session not found.' });
    }

    return res.json(evaluation);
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
