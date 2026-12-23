import express from 'express';
import mongoose from 'mongoose';
import { rateLimit } from 'express-rate-limit';
import { Analysis } from '../models/Analysis.js';
import { InterviewSession } from '../models/InterviewSession.js';
import { User } from '../models/User.js';
import { isDbConnected } from '../config/db.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { deleteInterviewRecording } from '../services/interviewRecordingService.js';
import {
  clearAuthCookie,
  createOpaqueToken,
  createEmailVerificationCode,
  hashEmailVerificationCode,
  hashOpaqueToken,
  hashPassword,
  isAdminEmail,
  isEmailDeliveryConfigured,
  isJwtConfigured,
  normalizeEmail,
  sendPasswordResetEmail,
  sendVerificationEmail,
  setAuthCookie,
  toPublicUser,
  validateEmail,
  validatePassword,
  verifyEmailVerificationCode,
  verifyPassword,
} from '../services/authService.js';

const router = express.Router();
const EMAIL_VERIFICATION_CODE_TTL_MS = 10 * 60 * 1000;
const MAX_EMAIL_VERIFICATION_ATTEMPTS = 5;
const emailFlowLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
});
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
});

function requireDatabase(res) {
  if (!isDbConnected()) {
    res.status(503).json({ error: 'MongoDB is currently disconnected.' });
    return false;
  }
  return true;
}

function validEmailOrRespond(email, res) {
  if (!validateEmail(email)) {
    res.status(400).json({ error: 'Enter a valid email address.' });
    return false;
  }
  return true;
}

async function storeVerificationCode(user) {
  const code = createEmailVerificationCode();
  user.emailVerificationTokenHash = null;
  user.emailVerificationCodeHash = hashEmailVerificationCode(user.email, code);
  user.emailVerificationAttempts = 0;
  user.emailVerificationExpiresAt = new Date(Date.now() + EMAIL_VERIFICATION_CODE_TTL_MS);
  await user.save();
  await sendVerificationEmail(user, code);
}

async function migrateUnownedRecordsToAdmin(userId) {
  const unowned = { $or: [{ userId: { $exists: false } }, { userId: null }] };
  await Promise.all([
    Analysis.updateMany(unowned, { $set: { userId } }),
    InterviewSession.updateMany(unowned, { $set: { userId } }),
  ]);
}

async function countActiveAdmins() {
  const admins = await User.find({ role: 'admin', emailVerified: true }).select('email').lean();
  return admins.filter((user) => isAdminEmail(user.email)).length;
}

router.post('/register', emailFlowLimiter, async (req, res, next) => {
  try {
    if (!requireDatabase(res)) return;
    if (!isJwtConfigured()) {
      return res.status(503).json({ error: 'Account registration is unavailable until JWT_SECRET is configured.' });
    }
    if (!isEmailDeliveryConfigured()) {
      return res.status(503).json({ error: 'Account registration is unavailable until SMTP and APP_URL are configured.' });
    }

    const name = String(req.body?.name || '').trim();
    const email = normalizeEmail(req.body?.email);
    const password = req.body?.password;

    if (!name || name.length > 100) {
      return res.status(400).json({ error: 'Name must be between 1 and 100 characters.' });
    }
    if (!validEmailOrRespond(email, res)) return;
    validatePassword(password);

    let user = await User.findOne({ email }).select(
      '+emailVerificationTokenHash +emailVerificationCodeHash +emailVerificationAttempts +emailVerificationExpiresAt'
    );
    if (user?.emailVerified) {
      return res.status(202).json({ message: 'If this address can be registered, a verification email will be sent.' });
    }

    if (!user) {
      user = new User({ name, email, passwordHash: await hashPassword(password) });
    } else {
      user.name = name;
      user.passwordHash = await hashPassword(password);
    }

    await storeVerificationCode(user);
    return res.status(202).json({ message: 'Check your email for a 6-digit verification code to finish creating your account.' });
  } catch (err) {
    return next(err);
  }
});

router.post('/resend-verification', emailFlowLimiter, async (req, res, next) => {
  try {
    if (!requireDatabase(res)) return;
    if (!isEmailDeliveryConfigured()) {
      return res.status(503).json({ error: 'Email verification is unavailable until SMTP and APP_URL are configured.' });
    }

    const email = normalizeEmail(req.body?.email);
    if (!validEmailOrRespond(email, res)) return;

    const user = await User.findOne({ email });
    if (user && !user.emailVerified) {
      await storeVerificationCode(user);
    }
    return res.status(202).json({ message: 'If the address has a pending account, a new verification code will be sent.' });
  } catch (err) {
    return next(err);
  }
});

router.post('/verify-email', emailFlowLimiter, async (req, res, next) => {
  try {
    if (!requireDatabase(res)) return;
    if (!isJwtConfigured()) {
      return res.status(503).json({ error: 'Email verification is unavailable until JWT_SECRET is configured.' });
    }
    const email = normalizeEmail(req.body?.email);
    if (!validEmailOrRespond(email, res)) return;
    const code = String(req.body?.code || '').trim();
    if (!/^\d{6}$/.test(code)) {
      return res.status(400).json({ error: 'Enter the 6-digit verification code from your email.' });
    }

    const user = await User.findOne({ email }).select(
      '+emailVerificationTokenHash +emailVerificationCodeHash +emailVerificationAttempts +emailVerificationExpiresAt +tokenVersion'
    );
    if (
      !user ||
      user.emailVerified ||
      !user.emailVerificationCodeHash ||
      !user.emailVerificationExpiresAt ||
      user.emailVerificationExpiresAt <= new Date()
    ) {
      return res.status(400).json({ error: 'Verification code is invalid or expired. Request a new code and try again.' });
    }
    if ((user.emailVerificationAttempts || 0) >= MAX_EMAIL_VERIFICATION_ATTEMPTS) {
      return res.status(429).json({ error: 'Too many incorrect codes. Request a new verification code.' });
    }
    if (!verifyEmailVerificationCode(email, code, user.emailVerificationCodeHash)) {
      user.emailVerificationAttempts = (user.emailVerificationAttempts || 0) + 1;
      await user.save();
      if (user.emailVerificationAttempts >= MAX_EMAIL_VERIFICATION_ATTEMPTS) {
        return res.status(429).json({ error: 'Too many incorrect codes. Request a new verification code.' });
      }
      return res.status(400).json({ error: 'Verification code is invalid or expired. Try again.' });
    }

    user.emailVerified = true;
    user.emailVerificationTokenHash = null;
    user.emailVerificationCodeHash = null;
    user.emailVerificationAttempts = 0;
    user.emailVerificationExpiresAt = null;
    if (isAdminEmail(user.email)) {
      user.role = 'admin';
    }
    await user.save();

    if (user.role === 'admin') {
      await migrateUnownedRecordsToAdmin(user._id);
    }

    setAuthCookie(res, user);
    return res.json({ user: toPublicUser(user) });
  } catch (err) {
    return next(err);
  }
});

router.post('/login', loginLimiter, async (req, res, next) => {
  try {
    if (!requireDatabase(res)) return;
    if (!isJwtConfigured()) {
      return res.status(503).json({ error: 'Login is unavailable until JWT_SECRET is configured.' });
    }
    const email = normalizeEmail(req.body?.email);
    const password = req.body?.password;
    if (!validateEmail(email) || typeof password !== 'string') {
      return res.status(401).json({ error: 'Email or password is incorrect.' });
    }

    const user = await User.findOne({ email }).select('+passwordHash +tokenVersion');
    if (!user || !(await verifyPassword(password, user.passwordHash))) {
      return res.status(401).json({ error: 'Email or password is incorrect.' });
    }
    if (!user.emailVerified) {
      return res.status(403).json({
        error: 'Verify your email address before logging in.',
        requiresVerification: true,
      });
    }

    if (isAdminEmail(user.email) && user.role !== 'admin') {
      user.role = 'admin';
      await user.save();
      await migrateUnownedRecordsToAdmin(user._id);
    } else if (!isAdminEmail(user.email) && user.role === 'admin') {
      user.role = 'user';
      await user.save();
    }

    if (req.body?.adminLogin === true && user.role !== 'admin') {
      return res.status(403).json({ error: 'This account does not have administrator access.' });
    }

    setAuthCookie(res, user);
    return res.json({ user: toPublicUser(user) });
  } catch (err) {
    return next(err);
  }
});

router.post('/forgot-password', emailFlowLimiter, async (req, res, next) => {
  try {
    if (!requireDatabase(res)) return;
    if (!isEmailDeliveryConfigured()) {
      return res.status(503).json({ error: 'Password recovery is unavailable until SMTP and APP_URL are configured.' });
    }
    const email = normalizeEmail(req.body?.email);
    if (!validEmailOrRespond(email, res)) return;

    const user = await User.findOne({ email }).select('+passwordResetTokenHash +passwordResetExpiresAt');
    if (user) {
      const token = createOpaqueToken();
      user.passwordResetTokenHash = hashOpaqueToken(token);
      user.passwordResetExpiresAt = new Date(Date.now() + 60 * 60 * 1000);
      await user.save();
      await sendPasswordResetEmail(user, token);
    }
    return res.status(202).json({ message: 'If an account exists for this address, a password reset email will be sent.' });
  } catch (err) {
    return next(err);
  }
});

router.post('/reset-password', emailFlowLimiter, async (req, res, next) => {
  try {
    if (!requireDatabase(res)) return;
    const token = String(req.body?.token || '');
    const password = req.body?.password;
    if (!token) return res.status(400).json({ error: 'Password reset token is required.' });
    validatePassword(password);

    const user = await User.findOne({
      passwordResetTokenHash: hashOpaqueToken(token),
      passwordResetExpiresAt: { $gt: new Date() },
    }).select('+passwordResetTokenHash +passwordResetExpiresAt +tokenVersion');
    if (!user) return res.status(400).json({ error: 'Password reset link is invalid or has expired.' });

    user.passwordHash = await hashPassword(password);
    user.passwordResetTokenHash = null;
    user.passwordResetExpiresAt = null;
    user.tokenVersion += 1;
    await user.save();
    return res.json({ message: 'Password reset successfully. You can now log in.' });
  } catch (err) {
    return next(err);
  }
});

router.get('/me', requireAuth, (req, res) => {
  return res.json({ user: toPublicUser(req.user) });
});

router.post('/logout', requireAuth, async (req, res, next) => {
  try {
    req.user.tokenVersion += 1;
    await req.user.save();
    clearAuthCookie(res);
    return res.json({ ok: true });
  } catch (err) {
    return next(err);
  }
});

router.patch('/me', requireAuth, async (req, res, next) => {
  try {
    const name = String(req.body?.name || '').trim();
    if (!name || name.length > 100) {
      return res.status(400).json({ error: 'Name must be between 1 and 100 characters.' });
    }
    req.user.name = name;
    await req.user.save();
    return res.json({ user: toPublicUser(req.user) });
  } catch (err) {
    return next(err);
  }
});

router.delete('/me', requireAuth, async (req, res, next) => {
  try {
    const user = await User.findById(req.user._id).select('+passwordHash +tokenVersion');
    if (!user || !(await verifyPassword(String(req.body?.password || ''), user.passwordHash))) {
      return res.status(403).json({ error: 'Enter your current password to delete this account.' });
    }

    if (user.role === 'admin') {
      const adminCount = await countActiveAdmins();
      if (adminCount <= 1) {
        return res.status(409).json({ error: 'The last verified administrator account cannot be deleted.' });
      }
    }

    const interviewSessions = await InterviewSession.find({ userId: user._id })
      .select('recording.fileId')
      .lean();
    for (const session of interviewSessions) {
      await deleteInterviewRecording(session.recording?.fileId);
    }
    await Promise.all([
      Analysis.deleteMany({ userId: user._id }),
      InterviewSession.deleteMany({ userId: user._id }),
    ]);
    await User.deleteOne({ _id: user._id });
    clearAuthCookie(res);
    return res.json({ deleted: true });
  } catch (err) {
    return next(err);
  }
});

router.get('/admin/users', requireAuth, requireRole('admin'), async (_req, res, next) => {
  try {
    const users = await User.find({})
      .sort({ createdAt: -1 })
      .select('name email role emailVerified createdAt')
      .lean();
    return res.json({
      users: users.map((user) => ({
        ...toPublicUser(user),
        adminEligible: isAdminEmail(user.email),
      })),
    });
  } catch (err) {
    return next(err);
  }
});

router.patch('/admin/users/:id/role', requireAuth, requireRole('admin'), async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ error: 'Invalid user ID format.' });
    }
    const role = req.body?.role;
    if (!['user', 'admin'].includes(role)) {
      return res.status(400).json({ error: 'Role must be user or admin.' });
    }

    const user = await User.findById(req.params.id);
    if (!user) return res.status(404).json({ error: 'User not found.' });
    if (role === 'admin' && (!user.emailVerified || !isAdminEmail(user.email))) {
      return res.status(403).json({ error: 'Only verified addresses in ADMIN_EMAILS can be administrators.' });
    }
    if (role === 'user' && isAdminEmail(user.email)) {
      return res.status(403).json({ error: 'Remove the address from ADMIN_EMAILS before demoting this administrator.' });
    }
    if (user.role === 'admin' && role === 'user') {
      const adminCount = await countActiveAdmins();
      if (adminCount <= 1) {
        return res.status(409).json({ error: 'The last verified administrator cannot be demoted.' });
      }
    }

    user.role = role;
    await user.save();
    if (role === 'admin') await migrateUnownedRecordsToAdmin(user._id);
    return res.json({
      user: {
        ...toPublicUser(user),
        adminEligible: isAdminEmail(user.email),
      },
    });
  } catch (err) {
    return next(err);
  }
});

export default router;
