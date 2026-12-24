import express from 'express';
import multer from 'multer';
import { rateLimit } from 'express-rate-limit';
import { requireAuth } from '../middleware/auth.js';
import { extractTextFromResume } from '../services/pdfService.js';
import {
  extractJobSearchProfileWithAI,
  normalizeJobSearchProfile,
  resolveAiConfig,
} from '../services/aiService.js';
import { searchJSearchJobs } from '../services/jobRecommendationService.js';

const router = express.Router();
router.use(requireAuth);

const MAX_RESUME_BYTES = 10 * 1024 * 1024;
const EXPERIENCE_LEVELS = [
  'Entry-level',
  'Mid-level',
  'Senior',
  'Lead / Manager',
  'Executive',
];
const WORKPLACE_TYPES = ['any', 'remote', 'hybrid', 'onsite'];
const EMPLOYMENT_TYPES = ['any', 'fulltime', 'parttime', 'contract', 'internship'];
const recommendationLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
});

const resumeUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_RESUME_BYTES },
  fileFilter: (_req, file, callback) => {
    const isPdf = file.mimetype === 'application/pdf' || /\.pdf$/i.test(file.originalname || '');
    const isDocx =
      file.mimetype === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
      /\.docx$/i.test(file.originalname || '');
    if (isPdf || isDocx) {
      callback(null, true);
      return;
    }
    const error = new Error('Upload a PDF or DOCX resume.');
    error.statusCode = 400;
    callback(error);
  },
});

function parseJsonField(value, fieldName, fallback) {
  if (!value) return fallback;
  try {
    return JSON.parse(value);
  } catch {
    const error = new Error(`Invalid ${fieldName} data.`);
    error.statusCode = 400;
    throw error;
  }
}

function normalizeFilters(raw) {
  const filters = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const location = String(filters.location || '').trim().slice(0, 120);
  const company = String(filters.company || '').trim().slice(0, 100);
  const country = String(filters.country || 'US').trim().toUpperCase();
  const workplaceType = String(filters.workplaceType || 'any').trim().toLowerCase();
  const employmentType = String(filters.employmentType || 'any').trim().toLowerCase();
  const currency = String(filters.salaryCurrency || 'USD').trim().toUpperCase();
  const parseSalary = (value) => {
    if (value === '' || value === null || value === undefined) return null;
    const amount = Number(value);
    return Number.isFinite(amount) && amount >= 0 && amount <= 100000000
      ? Math.round(amount)
      : Number.NaN;
  };
  const salaryMin = parseSalary(filters.salaryMin);
  const salaryMax = parseSalary(filters.salaryMax);

  if (!/^[A-Z]{2}$/.test(country)) {
    const error = new Error('Choose a valid two-letter country code.');
    error.statusCode = 400;
    throw error;
  }
  if (!WORKPLACE_TYPES.includes(workplaceType)) {
    const error = new Error('Choose a valid workplace preference.');
    error.statusCode = 400;
    throw error;
  }
  if (!EMPLOYMENT_TYPES.includes(employmentType)) {
    const error = new Error('Choose a valid employment type.');
    error.statusCode = 400;
    throw error;
  }
  if (!/^[A-Z]{3}$/.test(currency)) {
    const error = new Error('Choose a valid three-letter salary currency.');
    error.statusCode = 400;
    throw error;
  }
  if (Number.isNaN(salaryMin) || Number.isNaN(salaryMax)) {
    const error = new Error('Salary values must be valid non-negative amounts.');
    error.statusCode = 400;
    throw error;
  }
  if (salaryMin !== null && salaryMax !== null && salaryMin > salaryMax) {
    const error = new Error('Minimum salary cannot exceed maximum salary.');
    error.statusCode = 400;
    throw error;
  }

  return {
    location,
    company,
    country,
    workplaceType,
    employmentType,
    salaryCurrency: currency,
    salaryMin,
    salaryMax,
  };
}

function mergeProfileOverrides(profile, rawOverrides) {
  const overrides = rawOverrides && typeof rawOverrides === 'object' && !Array.isArray(rawOverrides)
    ? rawOverrides
    : {};
  return normalizeJobSearchProfile({
    ...profile,
    jobTitle: String(overrides.jobTitle || '').trim() || profile.jobTitle,
    technicalSkills: Array.isArray(overrides.technicalSkills)
      ? overrides.technicalSkills
      : profile.technicalSkills,
    experienceLevel: EXPERIENCE_LEVELS.includes(overrides.experienceLevel)
      ? overrides.experienceLevel
      : profile.experienceLevel,
  });
}

router.post('/recommend', recommendationLimiter, resumeUpload.single('resume'), async (req, res, next) => {
  try {
    if (!process.env.JSEARCH_API_KEY?.trim()) {
      return res.status(503).json({
        error: 'Job search is not configured. Add JSEARCH_API_KEY to server/.env.',
      });
    }
    const filters = normalizeFilters(parseJsonField(req.body?.filters, 'filters', {}));
    const profileData = req.body?.profile
      ? parseJsonField(req.body.profile, 'profile', null)
      : null;
    let profile;

    if (profileData) {
      profile = normalizeJobSearchProfile(profileData);
    } else {
      if (!req.file) {
        return res.status(400).json({ error: 'Upload a resume to build your job-search profile.' });
      }
      const aiConfig = resolveAiConfig({
        provider: req.body?.provider,
        model: req.body?.model,
        apiKey: req.body?.apiKey,
      });
      const extracted = await extractTextFromResume(
        req.file.buffer,
        req.file.originalname,
        req.file.mimetype
      );
      profile = await extractJobSearchProfileWithAI({
        resumeText: extracted.text,
        provider: aiConfig.provider,
        apiKey: aiConfig.apiKey,
        model: aiConfig.model,
      });
      profile = mergeProfileOverrides(
        profile,
        parseJsonField(req.body?.profileOverrides, 'profile overrides', {})
      );
    }

    const jobs = await searchJSearchJobs(profile, filters);
    return res.json({ profile, jobs, total: jobs.length });
  } catch (error) {
    return next(error);
  }
});

export default router;
