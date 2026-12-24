import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import multer from 'multer';
import { connectDB, getDbStatus } from './src/config/db.js';
import { getCorsAllowedOrigins, requireSameOrigin } from './src/middleware/sameOrigin.js';
import authRoutes from './src/routes/authRoutes.js';
import adminRoutes from './src/routes/adminRoutes.js';
import analyzeRoutes from './src/routes/analyzeRoutes.js';
import interviewRoutes from './src/routes/interviewRoutes.js';
import jobRoutes from './src/routes/jobRoutes.js';
import { isEmailDeliveryConfigured, isJwtConfigured } from './src/services/authService.js';
import { cleanupExpiredInterviewRecordings } from './src/services/interviewRecordingService.js';

const app = express();
const PORT = Number(process.env.PORT) || 5000;
const allowedOrigins = getCorsAllowedOrigins();

app.set('trust proxy', 1);
app.use(helmet());
app.use(cors({
  origin(origin, callback) {
    if (!origin || allowedOrigins.includes(origin)) {
      return callback(null, true);
    }
    return callback(null, false);
  },
  credentials: true,
}));
app.use(express.json({ limit: '2mb' }));
app.use(cookieParser());
app.use('/api', requireSameOrigin);

app.get('/api/health', (_req, res) => {
  const db = getDbStatus();
  res.json({
    ok: true,
    timestamp: new Date().toISOString(),
    db,
    providers: {
      defaultProvider: (process.env.AI_PROVIDER || 'gemini').toLowerCase(),
      geminiConfigured: Boolean(process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY),
      openaiConfigured: Boolean(process.env.OPENAI_API_KEY),
      geminiModel: process.env.GEMINI_MODEL || 'gemini-3.8-flash',
      openaiModel: process.env.OPENAI_MODEL || 'gpt-4o-mini',
    },
    auth: {
      jwtConfigured: isJwtConfigured(),
      emailConfigured: isEmailDeliveryConfigured(),
    },
  });
});

app.use('/api/auth', authRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api', analyzeRoutes);
app.use('/api/interview', interviewRoutes);
app.use('/api/jobs', jobRoutes);

// Global error handler including Multer upload errors
app.use((err, _req, res, _next) => {
  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      if (err.field === 'recording') {
        return res.status(413).json({ error: 'Interview recording exceeds the 50 MB size limit.' });
      }
      return res.status(400).json({ error: 'PDF file exceeds the 10 MB size limit.' });
    }
    return res.status(400).json({ error: err.message });
  }

  const statusCode = err?.statusCode || err?.status || 500;
  const message = err?.message || 'Internal server error';
  if (statusCode >= 500) {
    console.error('[Server Error]', err);
  }
  return res.status(statusCode).json({ error: message });
});

async function start() {
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`[Server] AI Resume Analyzer API running at http://localhost:${PORT}`);
  });
  await connectDB();
  const cleanup = () => {
    cleanupExpiredInterviewRecordings().catch((error) => {
      console.error('[Interview recording] Expiry cleanup failed:', error);
    });
  };
  cleanup();
  const cleanupTimer = setInterval(cleanup, 60 * 60 * 1000);
  cleanupTimer.unref();
}

start().catch((error) => {
  console.error('[Server] Startup failed:', error);
  process.exitCode = 1;
});
