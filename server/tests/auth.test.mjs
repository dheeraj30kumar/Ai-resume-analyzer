import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createAuthToken,
  createEmailVerificationCode,
  getAuthCookieOptions,
  hashEmailVerificationCode,
  hashOpaqueToken,
  hashPassword,
  isAdminEmail,
  isEmailDeliveryConfigured,
  isJwtConfigured,
  validateEmail,
  validatePassword,
  verifyAuthToken,
  verifyEmailVerificationCode,
  verifyPassword,
} from '../src/services/authService.js';
import { ownedBy } from '../src/utils/ownership.js';
import { requireRole } from '../src/middleware/auth.js';
import { requireSameOrigin } from '../src/middleware/sameOrigin.js';

test('password hashes verify without exposing the original password', async () => {
  const password = 'CorrectHorseBattery9!';
  const passwordHash = await hashPassword(password);
  assert.notEqual(passwordHash, password);
  assert.equal(await verifyPassword(password, passwordHash), true);
  assert.equal(await verifyPassword('WrongPassword123!', passwordHash), false);
});

test('password and email validators reject invalid account inputs', () => {
  assert.throws(() => validatePassword('short'), /at least 12 characters/);
  assert.throws(() => validatePassword('x'.repeat(73)), /72 bytes/);
  assert.equal(validateEmail('person@example.com'), true);
  assert.equal(validateEmail('not-an-email'), false);
});

test('JWT cookies use versioned claims and require a strong configured secret', () => {
  const previous = process.env.JWT_SECRET;
  process.env.JWT_SECRET = 'test-secret-with-at-least-thirty-two-characters';
  try {
    const user = { _id: '507f1f77bcf86cd799439011', tokenVersion: 3 };
    assert.equal(isJwtConfigured(), true);
    const claims = verifyAuthToken(createAuthToken(user));
    assert.equal(claims.sub, user._id);
    assert.equal(claims.ver, 3);
  } finally {
    if (previous === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previous;
  }
});

test('production auth cookies remain secure except for localhost HTTP development', () => {
  const previousNodeEnv = process.env.NODE_ENV;
  const previousAppUrl = process.env.APP_URL;
  try {
    process.env.NODE_ENV = 'production';
    process.env.APP_URL = 'http://localhost:5174';
    assert.equal(getAuthCookieOptions().secure, false);
    process.env.APP_URL = 'https://resumeiq.example.com';
    assert.equal(getAuthCookieOptions().secure, true);
  } finally {
    if (previousNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previousNodeEnv;
    if (previousAppUrl === undefined) delete process.env.APP_URL;
    else process.env.APP_URL = previousAppUrl;
  }
});

test('opaque tokens are stored as deterministic SHA-256 digests', () => {
  assert.equal(hashOpaqueToken('verify-token'), hashOpaqueToken('verify-token'));
  assert.notEqual(hashOpaqueToken('verify-token'), 'verify-token');
});

test('email verification codes are six digits and use a keyed, email-bound digest', () => {
  const previous = process.env.JWT_SECRET;
  process.env.JWT_SECRET = 'test-secret-with-at-least-thirty-two-characters';
  try {
    const code = createEmailVerificationCode();
    assert.match(code, /^\d{6}$/);
    const digest = hashEmailVerificationCode('Person@Example.com', code);
    assert.notEqual(digest, code);
    assert.equal(verifyEmailVerificationCode('person@example.com', code, digest), true);
    assert.equal(verifyEmailVerificationCode('person@example.com', '000000', digest), false);
    assert.equal(verifyEmailVerificationCode('other@example.com', code, digest), false);
  } finally {
    if (previous === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previous;
  }
});

test('admin allowlist and ownership filters normalize and enforce user IDs', () => {
  const previous = process.env.ADMIN_EMAILS;
  process.env.ADMIN_EMAILS = 'Admin@Example.com, second@example.com ';
  try {
    assert.equal(isAdminEmail('admin@example.com'), true);
    assert.equal(isAdminEmail('other@example.com'), false);
    const ownerId = '507f1f77bcf86cd799439011';
    const filter = ownedBy(ownerId, { userId: 'attacker-id', _id: 'analysis-id' });
    assert.deepEqual(filter, { userId: ownerId, _id: 'analysis-id' });
  } finally {
    if (previous === undefined) delete process.env.ADMIN_EMAILS;
    else process.env.ADMIN_EMAILS = previous;
  }
});

test('admin role middleware requires an allowlisted administrator', () => {
  const previous = process.env.ADMIN_EMAILS;
  process.env.ADMIN_EMAILS = 'admin@example.com';
  const response = {
    code: 200,
    status(code) {
      this.code = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };
  let continued = false;
  const next = () => { continued = true; };

  try {
    requireRole('admin')({ user: { role: 'user', email: 'member@example.com' } }, response, next);
    assert.equal(response.code, 403);
    assert.equal(continued, false);

    requireRole('admin')({ user: { role: 'admin', email: 'not-allowlisted@example.com' } }, response, next);
    assert.equal(response.code, 403);
    assert.equal(continued, false);

    requireRole('admin')({ user: { role: 'admin', email: 'admin@example.com' } }, response, next);
    assert.equal(continued, true);
  } finally {
    if (previous === undefined) delete process.env.ADMIN_EMAILS;
    else process.env.ADMIN_EMAILS = previous;
  }
});

test('SMTP readiness requires a complete sender configuration', () => {
  const keys = ['SMTP_HOST', 'SMTP_FROM', 'APP_URL', 'SMTP_USER', 'SMTP_PASS', 'NODE_ENV'];
  const previous = Object.fromEntries(keys.map((key) => [key, process.env[key]]));
  try {
    for (const key of keys) delete process.env[key];
    process.env.NODE_ENV = 'test';
    assert.equal(isEmailDeliveryConfigured(), false);
    process.env.SMTP_HOST = 'smtp.example.com';
    process.env.SMTP_FROM = 'ResumeIQ <no-reply@example.com>';
    process.env.APP_URL = 'https://resumeiq.example.com';
    assert.equal(isEmailDeliveryConfigured(), true);
    process.env.SMTP_USER = 'smtp-user';
    assert.equal(isEmailDeliveryConfigured(), false);

    delete process.env.SMTP_USER;
    process.env.NODE_ENV = 'production';
    process.env.APP_URL = 'http://localhost:5174';
    assert.equal(isEmailDeliveryConfigured(), true);
    process.env.APP_URL = 'http://resumeiq.example.com';
    assert.equal(isEmailDeliveryConfigured(), false);
  } finally {
    for (const key of keys) {
      if (previous[key] === undefined) delete process.env[key];
      else process.env[key] = previous[key];
    }
  }
});

test('mutating requests require an explicitly configured origin', () => {
  const previousAppUrl = process.env.APP_URL;
  const previousClientOrigin = process.env.CLIENT_ORIGIN;
  process.env.APP_URL = 'https://resumeiq.example.com/';
  process.env.CLIENT_ORIGIN = 'https://admin.example.com/';

  const response = {
    code: 200,
    status(code) {
      this.code = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };
  let continued = false;
  const next = () => { continued = true; };

  try {
    requireSameOrigin({ method: 'POST', get: () => 'https://attacker.example' }, response, next);
    assert.equal(response.code, 403);
    assert.equal(continued, false);

    requireSameOrigin({ method: 'POST', get: () => 'https://admin.example.com' }, response, next);
    assert.equal(continued, true);
  } finally {
    if (previousAppUrl === undefined) delete process.env.APP_URL;
    else process.env.APP_URL = previousAppUrl;
    if (previousClientOrigin === undefined) delete process.env.CLIENT_ORIGIN;
    else process.env.CLIENT_ORIGIN = previousClientOrigin;
  }
});
