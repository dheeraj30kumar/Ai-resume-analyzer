import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import multer from 'multer';
import { connectDB, getDbStatus } from './src/config/db.js';
import analyzeRoutes from './src/routes/analyzeRoutes.js';
import interviewRoutes from './src/routes/interviewRoutes.js';

const app = express();
const PORT = Number(process.env.PORT) || 5000;

app.use(cors());
app.use(express.json({ limit: '2mb' }));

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
  });
});

app.use('/api', analyzeRoutes);
app.use('/api/interview', interviewRoutes);

// Global error handler including Multer upload errors
app.use((err, _req, res, _next) => {
  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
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

function start() {
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`[Server] AI Resume Analyzer API running at http://localhost:${PORT}`);
  });
  connectDB();
}

start();
