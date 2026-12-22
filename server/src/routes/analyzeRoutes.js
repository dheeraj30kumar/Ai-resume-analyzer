import express from 'express';
import multer from 'multer';
import mongoose from 'mongoose';
import { Analysis } from '../models/Analysis.js';
import { isDbConnected } from '../config/db.js';
import { requireAuth } from '../middleware/auth.js';
import { ownedBy } from '../utils/ownership.js';
import { extractTextFromPdf } from '../services/pdfService.js';
import { runRagMatching } from '../services/ragService.js';
import { analyzeResumeWithAI, resolveAiConfig } from '../services/aiService.js';

const router = express.Router();
router.use(requireAuth);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const isPdfMime = file.mimetype === 'application/pdf' || file.mimetype === 'application/x-pdf';
    const isPdfName = /\.pdf$/i.test(file.originalname || '');
    if (isPdfMime || isPdfName) {
      cb(null, true);
    } else {
      const err = new Error('Only PDF files are supported.');
      err.statusCode = 400;
      cb(err);
    }
  },
});

/**
 * POST /api/extract-preview
 * Extracts raw text from an uploaded PDF for immediate preview.
 */
router.post('/extract-preview', upload.single('resume'), async (req, res, next) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'Please upload a PDF resume file.' });
    }

    const extracted = await extractTextFromPdf(req.file.buffer);
    return res.json({
      fileName: req.file.originalname,
      fileSize: req.file.size,
      pageCount: extracted.pageCount,
      wordCount: extracted.wordCount,
      extractedText: extracted.text,
    });
  } catch (err) {
    return next(err);
  }
});

/**
 * POST /api/analyze
 * Full pipeline: PDF extract -> RAG semantic chunk matching -> LLM analysis -> Save to MongoDB.
 */
router.post('/analyze', upload.single('resume'), async (req, res, next) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'Please upload a PDF resume file.' });
    }

    const jobDescription = String(req.body?.jobDescription || '').trim();
    const jobTitle = String(req.body?.jobTitle || '').trim() || 'Target Role';
    const enableRag = String(req.body?.enableRag ?? 'true') !== 'false';

    if (jobDescription.length < 20) {
      return res.status(400).json({
        error: 'Please provide a job description (at least 20 characters) for comparison.',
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

    const extracted = await extractTextFromPdf(req.file.buffer);

    const ragResult = enableRag
      ? await runRagMatching({
          resumeText: extracted.text,
          jobDescription,
          provider: aiConfig.provider,
          apiKey: aiConfig.apiKey,
        })
      : {
          enabled: false,
          embeddingModel: '',
          method: 'disabled',
          averageSimilarity: 0,
          resumeChunksCount: 0,
          chunkMatches: [],
          promptContext: 'RAG matching was disabled for this run.',
        };

    const aiResult = await analyzeResumeWithAI({
      resumeText: extracted.text,
      jobTitle,
      jobDescription,
      ragContext: ragResult.promptContext,
      provider: aiConfig.provider,
      apiKey: aiConfig.apiKey,
      model: aiConfig.model,
    });

    const recordPayload = {
      userId: req.user._id,
      fileName: req.file.originalname,
      fileSize: req.file.size,
      pageCount: extracted.pageCount,
      extractedText: extracted.text,
      textWordCount: extracted.wordCount,
      jobTitle,
      jobDescription,
      provider: aiConfig.provider,
      modelUsed: aiConfig.model,
      ...aiResult,
      ragInsights: {
        enabled: ragResult.enabled,
        embeddingModel: ragResult.embeddingModel,
        method: ragResult.method,
        averageSimilarity: ragResult.averageSimilarity,
        resumeChunksCount: ragResult.resumeChunksCount,
        chunkMatches: ragResult.chunkMatches,
      },
    };

    let savedDoc = null;
    let savedToDb = false;
    let dbWarning = null;

    if (isDbConnected()) {
      savedDoc = await Analysis.create(recordPayload);
      savedToDb = true;
    } else {
      dbWarning = 'MongoDB is not connected. Analysis was generated but not saved to history.';
    }

    return res.status(201).json({
      analysis: savedDoc ? savedDoc.toObject() : { ...recordPayload, _id: `temp-${Date.now()}`, createdAt: new Date().toISOString() },
      savedToDb,
      dbWarning,
    });
  } catch (err) {
    return next(err);
  }
});

/**
 * GET /api/history
 * List saved resume analyses from MongoDB.
 */
router.get('/history', async (req, res, next) => {
  try {
    if (!isDbConnected()) {
      return res.status(503).json({
        error: 'MongoDB is currently disconnected. Start MongoDB to view saved analysis history.',
        items: [],
      });
    }

    const q = String(req.query?.q || '').trim();
    const limit = Math.min(50, Math.max(1, Number(req.query?.limit) || 25));

    const filter = ownedBy(req.user._id);
    if (q) {
      const escapedQuery = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      filter.$or = [
        { fileName: { $regex: escapedQuery, $options: 'i' } },
        { jobTitle: { $regex: escapedQuery, $options: 'i' } },
        { detectedRole: { $regex: escapedQuery, $options: 'i' } },
      ];
    }

    const items = await Analysis.find(filter)
      .sort({ createdAt: -1 })
      .limit(limit)
      .select(
        'fileName jobTitle detectedRole provider modelUsed atsEvaluation.overallScore atsEvaluation.verdict jdComparison.matchPercentage ragInsights.averageSimilarity skills.technical createdAt'
      )
      .lean();

    return res.json({ items });
  } catch (err) {
    return next(err);
  }
});

/**
 * GET /api/history/:id
 * Fetch a full analysis document by MongoDB ID.
 */
router.get('/history/:id', async (req, res, next) => {
  try {
    if (!isDbConnected()) {
      return res.status(503).json({ error: 'MongoDB is currently disconnected.' });
    }

    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ error: 'Invalid analysis ID format.' });
    }

    const doc = await Analysis.findOne(ownedBy(req.user._id, { _id: id })).lean();
    if (!doc) {
      return res.status(404).json({ error: 'Analysis record not found.' });
    }

    return res.json({ analysis: doc });
  } catch (err) {
    return next(err);
  }
});

/**
 * DELETE /api/history/:id
 * Delete an analysis record by MongoDB ID.
 */
router.delete('/history/:id', async (req, res, next) => {
  try {
    if (!isDbConnected()) {
      return res.status(503).json({ error: 'MongoDB is currently disconnected.' });
    }

    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ error: 'Invalid analysis ID format.' });
    }

    const deleted = await Analysis.findOneAndDelete(ownedBy(req.user._id, { _id: id }));
    if (!deleted) {
      return res.status(404).json({ error: 'Analysis record not found.' });
    }

    return res.json({ deletedId: id });
  } catch (err) {
    return next(err);
  }
});

export default router;
