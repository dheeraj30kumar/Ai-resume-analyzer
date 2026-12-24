import express from 'express';
import mongoose from 'mongoose';
import { Analysis } from '../models/Analysis.js';
import { InterviewSession } from '../models/InterviewSession.js';
import { User } from '../models/User.js';
import { isDbConnected } from '../config/db.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import {
  ensureInterviewRecordingSize,
  getInterviewRecordingBucket,
  getPublicRecordingMetadata,
} from '../services/interviewRecordingService.js';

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

    const safeItems = Model === InterviewSession
      ? items.map((item) => ({
          ...item,
          recording: getPublicRecordingMetadata(item.recording),
        }))
      : items;

    return res.json({
      items: safeItems,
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
  'userId fileName jobRole categories difficulty requestedCount provider modelUsed createdAt recording.fileId recording.uploadedAt recording.expiresAt voiceEvaluation.overallScore'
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
    session.recording = getPublicRecordingMetadata(session.recording);
    return res.json({ session });
  } catch (err) {
    return next(err);
  }
});

router.get('/interviews/:id/recording', async (req, res, next) => {
  try {
    if (!isDbConnected()) {
      return res.status(503).json({ error: 'MongoDB is currently disconnected.' });
    }
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ error: 'Invalid interview session ID format.' });
    }

    const session = await InterviewSession.findById(req.params.id)
      .select('userId recording.fileId recording.contentType recording.size recording.expiresAt')
      .lean();
    let recording = session?.recording;
    if (!session || !recording?.fileId) {
      return res.status(404).json({ error: 'No interview recording is available.' });
    }
    if (!recording.expiresAt || new Date(recording.expiresAt) <= new Date()) {
      return res.status(410).json({ error: 'This interview recording has expired.' });
    }

    const bucket = getInterviewRecordingBucket();
    recording = await ensureInterviewRecordingSize(session, bucket);
    const file = await bucket.find({ _id: recording.fileId }).limit(1).next();
    if (
      !file ||
      file.metadata?.sessionId !== String(session._id) ||
      file.metadata?.userId !== String(session.userId)
    ) {
      return res.status(404).json({ error: 'No interview recording is available.' });
    }

    const length = Number(file.length);
    const contentType = ['video/webm', 'video/mp4'].includes(file.contentType)
      ? file.contentType
      : 'application/octet-stream';
    const rangeHeader = req.headers.range;
    let start = 0;
    let end = length - 1;
    let statusCode = 200;

    if (rangeHeader) {
      const match = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader);
      if (!match || (!match[1] && !match[2])) {
        res.set('Content-Range', `bytes */${length}`);
        return res.status(416).end();
      }

      if (!match[1]) {
        const suffixLength = Number(match[2]);
        if (!Number.isSafeInteger(suffixLength) || suffixLength <= 0) {
          res.set('Content-Range', `bytes */${length}`);
          return res.status(416).end();
        }
        start = Math.max(0, length - suffixLength);
      } else {
        start = Number(match[1]);
        if (match[2]) end = Number(match[2]);
      }
      if (
        !Number.isSafeInteger(start) ||
        !Number.isSafeInteger(end) ||
        start < 0 ||
        start >= length ||
        end < start
      ) {
        res.set('Content-Range', `bytes */${length}`);
        return res.status(416).end();
      }
      end = Math.min(end, length - 1);
      statusCode = 206;
      res.set('Content-Range', `bytes ${start}-${end}/${length}`);
    }

    res.status(statusCode);
    res.set({
      'Accept-Ranges': 'bytes',
      'Cache-Control': 'private, no-store',
      'Content-Length': String(end - start + 1),
      'Content-Type': contentType,
      'Content-Disposition': `inline; filename="interview-${session._id}.${contentType === 'video/mp4' ? 'mp4' : 'webm'}"`,
      'X-Content-Type-Options': 'nosniff',
    });

    const stream = bucket.openDownloadStream(recording.fileId, {
      start,
      end: end + 1,
    });
    stream.on('error', (error) => {
      if (res.headersSent) res.destroy(error);
      else next(error);
    });
    stream.pipe(res);
  } catch (err) {
    return next(err);
  }
});

export default router;
