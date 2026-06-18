import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import type { Response } from 'express';
import { prisma } from '../prisma';
import { env, REFRESH_COOKIE } from '../env';

/* ---------------- access token (JWT) ---------------- */

export function signAccessToken(userId: string): string {
  return jwt.sign({ sub: userId, type: 'access' }, env.accessTokenSecret, {
    expiresIn: env.accessTokenTtl,
  } as jwt.SignOptions);
}

export function verifyAccessToken(token: string): { sub: string } {
  const payload = jwt.verify(token, env.accessTokenSecret) as jwt.JwtPayload;
  if (payload.type !== 'access' || !payload.sub) throw new Error('bad token');
  return { sub: String(payload.sub) };
}

/* ---------------- refresh tokens (opaque, rotating) ---------------- */

function sha256(v: string): string {
  return crypto.createHash('sha256').update(v).digest('hex');
}

function refreshExpiry(): Date {
  return new Date(Date.now() + env.refreshTokenTtlDays * 24 * 60 * 60 * 1000);
}

/** Create a brand-new refresh token (new family = new login session). */
export async function issueRefreshToken(
  userId: string,
  meta: { userAgent?: string; ip?: string },
  familyId?: string
): Promise<string> {
  const raw = crypto.randomBytes(48).toString('hex');
  await prisma.refreshToken.create({
    data: {
      userId,
      tokenHash: sha256(raw),
      familyId: familyId ?? crypto.randomUUID(),
      expiresAt: refreshExpiry(),
      userAgent: meta.userAgent?.slice(0, 255),
      ip: meta.ip,
    },
  });
  return raw;
}

/**
 * Rotate: validate the presented refresh token, revoke it, issue a new one in
 * the same family. Implements reuse detection — if an already-revoked token is
 * presented (token theft), the whole family is revoked and an error is thrown.
 */
export async function rotateRefreshToken(
  rawToken: string,
  meta: { userAgent?: string; ip?: string }
): Promise<{ userId: string; newRaw: string }> {
  const tokenHash = sha256(rawToken);
  const existing = await prisma.refreshToken.findUnique({ where: { tokenHash } });

  if (!existing) throw new RefreshError('Invalid refresh token');

  if (existing.revoked) {
    // Reuse of a rotated/revoked token → likely stolen. Burn the whole family.
    await prisma.refreshToken.updateMany({
      where: { familyId: existing.familyId, revoked: false },
      data: { revoked: true },
    });
    throw new RefreshError('Refresh token reuse detected');
  }

  if (existing.expiresAt < new Date()) throw new RefreshError('Refresh token expired');

  // revoke current, mint replacement in same family
  const newRaw = crypto.randomBytes(48).toString('hex');
  const created = await prisma.refreshToken.create({
    data: {
      userId: existing.userId,
      tokenHash: sha256(newRaw),
      familyId: existing.familyId,
      expiresAt: refreshExpiry(),
      userAgent: meta.userAgent?.slice(0, 255),
      ip: meta.ip,
    },
  });
  await prisma.refreshToken.update({
    where: { id: existing.id },
    data: { revoked: true, replacedBy: created.id },
  });

  return { userId: existing.userId, newRaw };
}

export async function revokeRefreshToken(rawToken: string): Promise<void> {
  const tokenHash = sha256(rawToken);
  await prisma.refreshToken.updateMany({ where: { tokenHash }, data: { revoked: true } });
}

export class RefreshError extends Error {}

/* ---------------- cookie helpers ---------------- */

export function setRefreshCookie(res: Response, raw: string): void {
  res.cookie(REFRESH_COOKIE, raw, {
    httpOnly: true,
    secure: env.isProd,
    sameSite: env.cookieSameSite,
    domain: env.cookieDomain,
    path: '/',
    maxAge: env.refreshTokenTtlDays * 24 * 60 * 60 * 1000,
  });
}

export function clearRefreshCookie(res: Response): void {
  res.clearCookie(REFRESH_COOKIE, {
    httpOnly: true,
    secure: env.isProd,
    sameSite: env.cookieSameSite,
    domain: env.cookieDomain,
    path: '/',
  });
}
