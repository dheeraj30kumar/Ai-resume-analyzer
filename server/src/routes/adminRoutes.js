import express from 'express';
import mongoose from 'mongoose';
import { Analysis } from '../models/Analysis.js';
import { InterviewSession } from '../models/InterviewSession.js';
import { User } from '../models/User.js';
import { isDbConnected } from '../config/db.js';
import { requireAuth, requireRole } from '../middleware/auth.js';

const router = express.Router();
const DEFAULT_PAGE_SIZE = 20;
const MAX_PAGE_SIZE = 50;

router.use(requireAuth, requireRole('admin'));

function positiveInteger(value, fallback) {
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : fallback;
}

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

async function buildSearchFilter(query, fields) {
  if (!query) return {};

  const regex = new RegExp(escapeRegex(query), 'i');
  const matchingUsers = await User.find({
    $or: [{ name: regex }, { email: regex }],
  })
    .select('_id')
    .limit(1000)
    .lean();

  return {
    $or: [
      ...fields.map((field) => ({ [field]: regex })),
      { userId: { $in: matchingUsers.map((user) => user._id) } },
    ],
  };
}

async function listHistory(req, res, next, Model, fields, projection) {
  try {
    if (!isDbConnected()) {
      return res.status(503).json({ error: 'MongoDB is currently disconnected.' });
    }

    const query = String(req.query?.q || '').trim().slice(0, 100);
    const page = Math.min(positiveInteger(req.query?.page, 1), 100000);
    const limit = Math.min(positiveInteger(req.query?.limit, DEFAULT_PAGE_SIZE), MAX_PAGE_SIZE);
    const filter = await buildSearchFilter(query, fields);
    const [total, items] = await Promise.all([
      Model.countDocuments(filter),
      Model.find(filter)
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .select(projection)
        .populate('userId', 'name email')
        .lean(),
    ]);

    return res.json({
      items,
      page,
      limit,
      total,
      pages: Math.ceil(total / limit),
    });
  } catch (err) {
    return next(err);
  }
}

router.get('/analyses', (req, res, next) => listHistory(
  req,
  res,
  next,
  Analysis,
  ['fileName', 'jobTitle', 'detectedRole'],
  'userId fileName jobTitle detectedRole provider modelUsed atsEvaluation.overallScore atsEvaluation.verdict jdComparison.matchPercentage createdAt'
));

router.get('/analyses/:id', async (req, res, next) => {
  try {
    if (!isDbConnected()) {
      return res.status(503).json({ error: 'MongoDB is currently disconnected.' });
    }
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ error: 'Invalid analysis ID format.' });
    }

    const analysis = await Analysis.findById(req.params.id)
      .populate('userId', 'name email')
      .lean();
    if (!analysis) return res.status(404).json({ error: 'Analysis record not found.' });
    return res.json({ analysis });
  } catch (err) {
    return next(err);
  }
});

router.get('/interviews', (req, res, next) => listHistory(
  req,
  res,
  next,
  InterviewSession,
  ['fileName', 'jobRole'],
  'userId fileName jobRole categories difficulty requestedCount provider modelUsed createdAt'
));

router.get('/interviews/:id', async (req, res, next) => {
  try {
    if (!isDbConnected()) {
      return res.status(503).json({ error: 'MongoDB is currently disconnected.' });
    }
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ error: 'Invalid interview session ID format.' });
    }

    const session = await InterviewSession.findById(req.params.id)
      .populate('userId', 'name email')
      .lean();
    if (!session) return res.status(404).json({ error: 'Interview session not found.' });
    return res.json({ session });
  } catch (err) {
    return next(err);
  }
});

export default router;
