import 'dotenv/config';
import { hash } from '@node-rs/argon2';
import { createHmac, randomInt, timingSafeEqual } from 'node:crypto';
import { prisma } from '../lib/prisma.js';
import { sendEmail } from './email.service.js';

const resetSecret = process.env.PASSWORD_RESET_SECRET;

if (!resetSecret) {
  throw new Error('PASSWORD_RESET_SECRET is not configured');
}

const CODE_EXPIRY_MINUTES = 10;
const MAX_ATTEMPTS = 5;

function hashResetCode(email: string, code: string): string {
  return createHmac('sha256', resetSecret!)
    .update(`${email}:${code}`)
    .digest('hex');
}

function compareHashes(storedHash: string, providedHash: string): boolean {
  const stored = Buffer.from(storedHash, 'hex');
  const provided = Buffer.from(providedHash, 'hex');

  return stored.length === provided.length && timingSafeEqual(stored, provided);
}

export async function requestPasswordReset(email: string): Promise<void> {
  const user = await prisma.user.findUnique({
    where: { email },
  });

  // Always return successfully for unknown email addresses.
  if (!user) return;

  const code = randomInt(100000, 1000000).toString();
  const tokenHash = hashResetCode(email, code);

  const expiresAt = new Date(Date.now() + CODE_EXPIRY_MINUTES * 60 * 1000);

  await prisma.$transaction([
    prisma.passwordResetToken.updateMany({
      where: {
        userId: user.id,
        usedAt: null,
      },
      data: {
        usedAt: new Date(),
      },
    }),

    prisma.passwordResetToken.create({
      data: {
        userId: user.id,
        tokenHash,
        expiresAt,
      },
    }),
  ]);

  try {
    await sendEmail({
      to: email,
      subject: 'Your OSS Contribution Workbench verification code',
      text: `Your password reset verification code is ${code}. It expires in 10 minutes. If you did not request this, ignore this email.`,
      html: `
        <div style="font-family: Arial, sans-serif; max-width: 480px; margin: auto;">
          <h2>OSS Contribution Workbench</h2>
          <p>Use the following verification code to reset your password:</p>
          <h1 style="letter-spacing: 8px;">${code}</h1>
          <p>This code expires in 10 minutes.</p>
          <p>If you did not request a password reset, you can safely ignore this email.</p>
        </div>
      `,
    });
  } catch (error) {
    // If email delivery fails, invalidate the code we just created.
    await prisma.passwordResetToken.updateMany({
      where: {
        userId: user.id,
        tokenHash,
        usedAt: null,
      },
      data: {
        usedAt: new Date(),
      },
    });

    throw error;
  }
}

export async function verifyPasswordResetCode(
  email: string,
  code: string,
): Promise<boolean> {
  const user = await prisma.user.findUnique({
    where: { email },
  });

  if (!user) return false;

  const resetToken = await prisma.passwordResetToken.findFirst({
    where: {
      userId: user.id,
      usedAt: null,
      expiresAt: { gt: new Date() },
    },
    orderBy: { createdAt: 'desc' },
  });

  if (!resetToken || resetToken.attempts >= MAX_ATTEMPTS) {
    return false;
  }

  const providedHash = hashResetCode(email, code);

  if (!compareHashes(resetToken.tokenHash, providedHash)) {
    // The database checks the attempt limit while incrementing.
    // Concurrent requests therefore cannot exceed the limit.
    await prisma.passwordResetToken.updateMany({
      where: {
        id: resetToken.id,
        usedAt: null,
        expiresAt: { gt: new Date() },
        attempts: { lt: MAX_ATTEMPTS },
      },
      data: {
        attempts: { increment: 1 },
      },
    });

    return false;
  }

  return true;
}

export async function resetPassword(
  email: string,
  code: string,
  newPassword: string,
): Promise<boolean> {
  const user = await prisma.user.findUnique({
    where: { email },
  });

  if (!user) return false;

  const resetToken = await prisma.passwordResetToken.findFirst({
    where: {
      userId: user.id,
      usedAt: null,
      expiresAt: { gt: new Date() },
      attempts: { lt: MAX_ATTEMPTS },
    },
    orderBy: { createdAt: 'desc' },
  });

  if (!resetToken) return false;

  const providedHash = hashResetCode(email, code);

  if (!compareHashes(resetToken.tokenHash, providedHash)) {
    await prisma.passwordResetToken.updateMany({
      where: {
        id: resetToken.id,
        usedAt: null,
        expiresAt: { gt: new Date() },
        attempts: { lt: MAX_ATTEMPTS },
      },
      data: {
        attempts: { increment: 1 },
      },
    });

    return false;
  }

  // Hash the new password using Argon2id.
  const passwordHash = await hash(newPassword, {
    algorithm: 2,
  });

  // Consume the code and update the password atomically.
  const resetSucceeded = await prisma.$transaction(async (tx) => {
    const consumed = await tx.passwordResetToken.updateMany({
      where: {
        id: resetToken.id,
        userId: user.id,
        tokenHash: providedHash,
        usedAt: null,
        expiresAt: { gt: new Date() },
        attempts: { lt: MAX_ATTEMPTS },
      },
      data: {
        usedAt: new Date(),
      },
    });

    if (consumed.count !== 1) {
      return false;
    }

    await tx.user.update({
      where: { id: user.id },
      data: { passwordHash },
    });

    // Delete every existing session belonging to this user.
    await tx.$executeRaw`
      DELETE FROM "session"
      WHERE sess ->> 'userId' = ${user.id}
    `;

    return true;
  });

  return resetSucceeded;
}
