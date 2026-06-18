import { Router } from 'express';
import argon2 from 'argon2';
import { OAuth2Client } from 'google-auth-library';
import { prisma } from '../prisma';
import { env, REFRESH_COOKIE } from '../env';
import { asyncHandler, HttpError } from '../middleware/error';
import { authLimiter } from '../middleware/rateLimit';
import { requireAuth } from '../middleware/auth';
import {
  signAccessToken,
  issueRefreshToken,
  rotateRefreshToken,
  revokeRefreshToken,
  setRefreshCookie,
  clearRefreshCookie,
  RefreshError,
} from '../lib/tokens';
import { createOtp, verifyOtp } from '../lib/otp';
import { sendOtpEmail } from '../lib/email';
import { registerSchema, loginSchema, otpSchema, googleSchema } from '../validation';

const router = Router();
router.use(authLimiter);

const googleClient = env.googleClientId ? new OAuth2Client(env.googleClientId) : null;

function meta(req: import('express').Request) {
  return { userAgent: req.headers['user-agent'], ip: req.ip };
}
function publicUser(u: { id: string; name: string; email: string; phone: string | null; twofaEnabled: boolean; isVerified: boolean }) {
  return { id: u.id, name: u.name, email: u.email, phone: u.phone, twofaEnabled: u.twofaEnabled, isVerified: u.isVerified };
}

async function issueSession(res: import('express').Response, req: import('express').Request, userId: string) {
  const accessToken = signAccessToken(userId);
  const refresh = await issueRefreshToken(userId, meta(req));
  setRefreshCookie(res, refresh);
  return accessToken;
}

/* ---------------- register (email + email-OTP verification) ---------------- */
router.post(
  '/register',
  asyncHandler(async (req, res) => {
    const { name, email, phone, password } = registerSchema.parse(req.body);
    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) throw new HttpError(409, 'An account with this email already exists');

    const passwordHash = await argon2.hash(password);
    const user = await prisma.user.create({
      data: { name, email, phone, passwordHash, isVerified: false, twofaEnabled: true },
    });
    const code = await createOtp(user.id, 'VERIFY_EMAIL');
    await sendOtpEmail(email, code, 'verify');

    res.status(201).json({ ok: true, needsVerification: true, email, message: 'Verification code sent to your email' });
  })
);

/* ---------------- verify email after register ---------------- */
router.post(
  '/verify-email',
  asyncHandler(async (req, res) => {
    const { email, code } = otpSchema.parse(req.body);
    const user = await prisma.user.findUnique({ where: { email } });
    if (!user) throw new HttpError(404, 'Account not found');
    const ok = await verifyOtp(user.id, 'VERIFY_EMAIL', code);
    if (!ok) throw new HttpError(400, 'Invalid or expired code');

    await prisma.user.update({ where: { id: user.id }, data: { isVerified: true } });
    const accessToken = await issueSession(res, req, user.id);
    res.json({ ok: true, accessToken, user: publicUser({ ...user, isVerified: true }) });
  })
);

/* ---------------- login (step 1: password → sends 2FA code) ---------------- */
router.post(
  '/login',
  asyncHandler(async (req, res) => {
    const { email, password } = loginSchema.parse(req.body);
    const user = await prisma.user.findUnique({ where: { email } });
    if (!user || !user.passwordHash) throw new HttpError(401, 'Invalid email or password');

    const valid = await argon2.verify(user.passwordHash, password);
    if (!valid) throw new HttpError(401, 'Invalid email or password');

    if (!user.isVerified) {
      const code = await createOtp(user.id, 'VERIFY_EMAIL');
      await sendOtpEmail(email, code, 'verify');
      throw new HttpError(403, 'Email not verified — we sent a new code to your inbox');
    }

    if (user.twofaEnabled) {
      const code = await createOtp(user.id, 'LOGIN_2FA');
      await sendOtpEmail(email, code, 'login');
      res.json({ ok: true, twofaRequired: true, email, message: '2FA code sent to your email' });
      return;
    }

    const accessToken = await issueSession(res, req, user.id);
    res.json({ ok: true, accessToken, user: publicUser(user) });
  })
);

/* ---------------- login (step 2: verify 2FA OTP) ---------------- */
router.post(
  '/verify-2fa',
  asyncHandler(async (req, res) => {
    const { email, code } = otpSchema.parse(req.body);
    const user = await prisma.user.findUnique({ where: { email } });
    if (!user) throw new HttpError(404, 'Account not found');
    const ok = await verifyOtp(user.id, 'LOGIN_2FA', code);
    if (!ok) throw new HttpError(400, 'Invalid or expired code');

    const accessToken = await issueSession(res, req, user.id);
    res.json({ ok: true, accessToken, user: publicUser(user) });
  })
);

/* ---------------- Google OAuth (verify ID token) ---------------- */
router.post(
  '/google',
  asyncHandler(async (req, res) => {
    if (!googleClient) throw new HttpError(501, 'Google login not configured');
    const { idToken } = googleSchema.parse(req.body);

    const ticket = await googleClient.verifyIdToken({ idToken, audience: env.googleClientId });
    const payload = ticket.getPayload();
    if (!payload?.email) throw new HttpError(401, 'Could not verify Google account');

    let user = await prisma.user.findUnique({ where: { email: payload.email } });
    if (!user) {
      user = await prisma.user.create({
        data: {
          name: payload.name || payload.email.split('@')[0],
          email: payload.email,
          googleId: payload.sub,
          isVerified: true, // Google emails are pre-verified
          twofaEnabled: false,
        },
      });
    } else if (!user.googleId) {
      user = await prisma.user.update({
        where: { id: user.id },
        data: { googleId: payload.sub, isVerified: true },
      });
    }

    const accessToken = await issueSession(res, req, user.id);
    res.json({ ok: true, accessToken, user: publicUser(user) });
  })
);

/* ---------------- refresh (rotation) ---------------- */
router.post(
  '/refresh',
  asyncHandler(async (req, res) => {
    const raw = req.cookies?.[REFRESH_COOKIE];
    if (!raw) throw new HttpError(401, 'No session');
    try {
      const { userId, newRaw } = await rotateRefreshToken(raw, meta(req));
      setRefreshCookie(res, newRaw);
      res.json({ ok: true, accessToken: signAccessToken(userId) });
    } catch (e) {
      clearRefreshCookie(res);
      if (e instanceof RefreshError) throw new HttpError(401, e.message);
      throw e;
    }
  })
);

/* ---------------- logout ---------------- */
router.post(
  '/logout',
  asyncHandler(async (req, res) => {
    const raw = req.cookies?.[REFRESH_COOKIE];
    if (raw) await revokeRefreshToken(raw);
    clearRefreshCookie(res);
    res.json({ ok: true });
  })
);

/* ---------------- current user ---------------- */
router.get(
  '/me',
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = await prisma.user.findUnique({ where: { id: req.userId } });
    if (!user) throw new HttpError(404, 'User not found');
    res.json({ user: publicUser(user) });
  })
);

/* ---------------- toggle 2FA ---------------- */
router.post(
  '/2fa',
  requireAuth,
  asyncHandler(async (req, res) => {
    const enabled = Boolean(req.body?.enabled);
    await prisma.user.update({ where: { id: req.userId }, data: { twofaEnabled: enabled } });
    res.json({ ok: true, twofaEnabled: enabled });
  })
);

export default router;
