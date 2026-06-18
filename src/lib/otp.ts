import crypto from 'crypto';
import argon2 from 'argon2';
import { prisma } from '../prisma';
import { env } from '../env';
import { OtpPurpose } from '@prisma/client';

/** Generate a 6-digit OTP, store its hash, return the plain code (to email). */
export async function createOtp(userId: string, purpose: OtpPurpose): Promise<string> {
  const code = String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
  const codeHash = await argon2.hash(code);
  // invalidate any prior unused codes of the same purpose
  await prisma.otpCode.updateMany({
    where: { userId, purpose, used: false },
    data: { used: true },
  });
  await prisma.otpCode.create({
    data: {
      userId,
      purpose,
      codeHash,
      expiresAt: new Date(Date.now() + env.otpTtlMin * 60 * 1000),
    },
  });
  return code;
}

/** Verify an OTP; consumes it on success. */
export async function verifyOtp(userId: string, purpose: OtpPurpose, code: string): Promise<boolean> {
  const otp = await prisma.otpCode.findFirst({
    where: { userId, purpose, used: false, expiresAt: { gt: new Date() } },
    orderBy: { createdAt: 'desc' },
  });
  if (!otp) return false;
  const ok = await argon2.verify(otp.codeHash, code);
  if (!ok) return false;
  await prisma.otpCode.update({ where: { id: otp.id }, data: { used: true } });
  return true;
}
