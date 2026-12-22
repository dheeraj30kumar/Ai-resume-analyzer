import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import nodemailer from 'nodemailer';

const JWT_ISSUER = 'resumeiq';
const JWT_AUDIENCE = 'resumeiq-client';
const AUTH_COOKIE = 'resumeiq_session';
const PASSWORD_ROUNDS = 12;

function configError(message) {
  const err = new Error(message);
  err.statusCode = 503;
  return err;
}

export function normalizeEmail(value) {
  return String(value || '').trim().toLowerCase();
}

export function validateEmail(email) {
  return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

export function validatePassword(password) {
  if (typeof password !== 'string' || password.length < 12) {
    throw Object.assign(new Error('Password must be at least 12 characters long.'), { statusCode: 400 });
  }
  if (Buffer.byteLength(password, 'utf8') > 72) {
    throw Object.assign(new Error('Password must be no more than 72 bytes.'), { statusCode: 400 });
  }
}

export function createOpaqueToken() {
  return randomBytes(32).toString('hex');
}

export function createEmailVerificationCode() {
  return String(randomInt(0, 1_000_000)).padStart(6, '0');
}

export function hashOpaqueToken(token) {
  return createHash('sha256').update(token).digest('hex');
}

export function hashEmailVerificationCode(email, code) {
  if (!isJwtConfigured()) {
    throw configError('Email verification is unavailable until JWT_SECRET is configured.');
  }
  return createHmac('sha256', process.env.JWT_SECRET)
    .update(`${normalizeEmail(email)}:${code}`)
    .digest('hex');
}

export function verifyEmailVerificationCode(email, code, storedHash) {
  const actualHash = Buffer.from(hashEmailVerificationCode(email, code), 'hex');
  const expectedHash = Buffer.from(String(storedHash || ''), 'hex');
  return actualHash.length === expectedHash.length && timingSafeEqual(actualHash, expectedHash);
}

export async function hashPassword(password) {
  validatePassword(password);
  return bcrypt.hash(password, PASSWORD_ROUNDS);
}

export async function verifyPassword(password, passwordHash) {
  if (typeof password !== 'string' || Buffer.byteLength(password, 'utf8') > 72) {
    return false;
  }
  return bcrypt.compare(password, passwordHash);
}

export function isJwtConfigured() {
  return Boolean(process.env.JWT_SECRET && Buffer.byteLength(process.env.JWT_SECRET, 'utf8') >= 32);
}

export function createAuthToken(user) {
  const secret = process.env.JWT_SECRET;
  if (!isJwtConfigured()) {
    throw configError('Authentication is unavailable: JWT_SECRET must be set to at least 32 characters.');
  }

  return jwt.sign(
    { ver: user.tokenVersion || 0 },
    secret,
    {
      subject: String(user._id),
      issuer: JWT_ISSUER,
      audience: JWT_AUDIENCE,
      expiresIn: '12h',
    }
  );
}

export function verifyAuthToken(token) {
  const secret = process.env.JWT_SECRET;
  if (!isJwtConfigured()) {
    throw configError('Authentication is unavailable: JWT_SECRET must be set to at least 32 characters.');
  }
  return jwt.verify(token, secret, {
    issuer: JWT_ISSUER,
    audience: JWT_AUDIENCE,
  });
}

function shouldUseSecureCookie() {
  if (process.env.NODE_ENV !== 'production') return false;
  try {
    const appUrl = new URL(process.env.APP_URL);
    return !(appUrl.protocol === 'http:' && isLocalhost(appUrl.hostname));
  } catch {
    return true;
  }
}

export function getAuthCookieOptions() {
  return {
    httpOnly: true,
    secure: shouldUseSecureCookie(),
    sameSite: 'strict',
    path: '/api',
    maxAge: 12 * 60 * 60 * 1000,
  };
}

export function clearAuthCookie(res) {
  res.clearCookie(AUTH_COOKIE, {
    httpOnly: true,
    secure: shouldUseSecureCookie(),
    sameSite: 'strict',
    path: '/api',
  });
}

export function setAuthCookie(res, user) {
  res.cookie(AUTH_COOKIE, createAuthToken(user), getAuthCookieOptions());
}

export function readAuthCookie(req) {
  return req.cookies?.[AUTH_COOKIE] || '';
}

export function isAdminEmail(email) {
  const allowlist = String(process.env.ADMIN_EMAILS || '')
    .split(',')
    .map(normalizeEmail)
    .filter(Boolean);
  return allowlist.includes(normalizeEmail(email));
}

function isLocalhost(hostname) {
  return ['localhost', '127.0.0.1', '[::1]'].includes(hostname.toLowerCase());
}

export function isEmailDeliveryConfigured() {
  const hasUser = Boolean(process.env.SMTP_USER);
  const hasPassword = Boolean(process.env.SMTP_PASS);
  if (!process.env.SMTP_HOST || !process.env.SMTP_FROM || !process.env.APP_URL || hasUser !== hasPassword) {
    return false;
  }
  try {
    const appUrl = new URL(process.env.APP_URL);
    return ['http:', 'https:'].includes(appUrl.protocol) &&
      (process.env.NODE_ENV !== 'production' || appUrl.protocol === 'https:' ||
        (appUrl.protocol === 'http:' && isLocalhost(appUrl.hostname)));
  } catch {
    return false;
  }
}

function getEmailConfig() {
  if (!isEmailDeliveryConfigured()) {
    throw configError('Email delivery is not configured. Set SMTP_HOST, SMTP_FROM, APP_URL, and SMTP credentials if required.');
  }

  let appUrl;
  try {
    appUrl = new URL(process.env.APP_URL);
  } catch {
    throw configError('Email delivery is not configured: APP_URL must be a valid absolute URL.');
  }
  if (!['http:', 'https:'].includes(appUrl.protocol)) {
    throw configError('Email delivery is not configured: APP_URL must use HTTP or HTTPS.');
  }
  if (
    process.env.NODE_ENV === 'production' &&
    appUrl.protocol !== 'https:' &&
    !(appUrl.protocol === 'http:' && isLocalhost(appUrl.hostname))
  ) {
    throw configError('Email delivery is not configured: APP_URL must use HTTPS outside localhost in production.');
  }

  const port = Number(process.env.SMTP_PORT) || 587;
  const transportOptions = {
    host: process.env.SMTP_HOST,
    port,
    secure: String(process.env.SMTP_SECURE || port === 465).toLowerCase() === 'true',
  };
  if (process.env.SMTP_USER && process.env.SMTP_PASS) {
    transportOptions.auth = { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS };
  }

  return { appUrl, from: process.env.SMTP_FROM, transportOptions };
}

async function sendEmail({ to, subject, text, html }) {
  const { from, transportOptions } = getEmailConfig();
  try {
    const transporter = nodemailer.createTransport(transportOptions);
    await transporter.sendMail({ from, to, subject, text, html });
  } catch {
    throw configError('Email could not be sent. Check the SMTP configuration and try again.');
  }
}

export async function sendVerificationEmail(user, code) {
  await sendEmail({
    to: user.email,
    subject: 'Verify your ResumeIQ account',
    text: `Your ResumeIQ email verification code is ${code}. It expires in 10 minutes. If you did not request this, you can ignore this email.`,
    html: `<p>Your ResumeIQ email verification code is:</p><p style="font-size:24px;font-weight:bold;letter-spacing:6px">${code}</p><p>This code expires in 10 minutes. If you did not request this, you can ignore this email.</p>`,
  });
}

export async function sendPasswordResetEmail(user, token) {
  const { appUrl } = getEmailConfig();
  const link = new URL('/', appUrl);
  link.searchParams.set('reset', token);
  await sendEmail({
    to: user.email,
    subject: 'Reset your ResumeIQ password',
    text: `Reset your ResumeIQ password by opening this link: ${link.toString()}`,
    html: `<p>Reset your ResumeIQ password:</p><p><a href="${link.toString()}">Reset password</a></p><p>This link expires in 1 hour. If you did not request this, you can ignore this email.</p>`,
  });
}

export function toPublicUser(user) {
  return {
    id: String(user._id),
    name: user.name,
    email: user.email,
    role: user.role,
    emailVerified: user.emailVerified,
    createdAt: user.createdAt,
  };
}
