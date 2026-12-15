import type { Request, Response, NextFunction } from 'express';
import { hash, verify } from '@node-rs/argon2';
import { prisma } from '../lib/prisma.js';
import { randomBytes } from 'node:crypto';
import type {
  LoginInput,
  RegisterInput,
  UpdateProfileInput,
  RequestPasswordResetInput,
  VerifyPasswordResetInput,
  ResetPasswordInput,
  ChangePasswordInput,
  GoogleLoginInput,
  GoogleLinkInput,
} from '../validation/auth.js';
import {
  requestPasswordReset,
  verifyPasswordResetCode,
  resetPassword,
} from '../services/password-reset.service.js';
import { verifyGoogleIdToken } from '../services/google-auth.service.js';

function isPrismaUniqueConstraintError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    error.code === 'P2002'
  );
}

function isPrismaRecordNotFoundError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    error.code === 'P2025'
  );
}

export async function register(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const { name, email, password } = req.body as RegisterInput;

    const existingUser = await prisma.user.findUnique({
      where: { email },
    });

    if (existingUser) {
      res.status(409).json({
        error: {
          code: 'EMAIL_ALREADY_EXISTS',
          message: 'An account with this email already exists',
        },
      });
      return;
    }

    const passwordHash = await hash(password, {
      algorithm: 2, // Argon2id
    });

    const user = await prisma.user.create({
      data: {
        name,
        email,
        passwordHash,
      },
      select: {
        id: true,
        name: true,
        email: true,
        createdAt: true,
      },
    });

    res.status(201).json({
      message: 'Registration successful',
      user,
    });
  } catch (error) {
    if (isPrismaUniqueConstraintError(error)) {
      res.status(409).json({
        error: {
          code: 'EMAIL_ALREADY_EXISTS',
          message: 'An account with this email already exists',
        },
      });
      return;
    }

    next(error);
  }
}

export async function login(req: Request, res: Response, next: NextFunction) {
  try {
    const { email, password } = req.body as LoginInput;

    const user = await prisma.user.findUnique({
      where: { email },
    });

    if (!user || !user.passwordHash) {
      res.status(401).json({
        error: {
          code: 'INVALID_CREDENTIALS',
          message: 'Invalid email or password',
        },
      });
      return;
    }

    const passwordMatches = await verify(user.passwordHash, password);

    if (!passwordMatches) {
      res.status(401).json({
        error: {
          code: 'INVALID_CREDENTIALS',
          message: 'Invalid email or password',
        },
      });
      return;
    }

    await new Promise<void>((resolve, reject) => {
      req.session.regenerate((error) => {
        if (error) {
          reject(error);
          return;
        }

        resolve();
      });
    });

    req.session.userId = user.id;

    await new Promise<void>((resolve, reject) => {
      req.session.save((error) => {
        if (error) {
          reject(error);
          return;
        }

        resolve();
      });
    });

    res.status(200).json({
      message: 'Login successful',
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
      },
    });
  } catch (error) {
    next(error);
  }
}

export async function createGoogleNonce(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const nonce = randomBytes(32).toString('base64url');

    req.session.googleAuthNonce = nonce;
    req.session.googleAuthNonceExpiresAt = Date.now() + 5 * 60 * 1000;

    await new Promise<void>((resolve, reject) => {
      req.session.save((error) => {
        if (error) {
          reject(error);
          return;
        }

        resolve();
      });
    });

    res.status(200).json({ nonce });
  } catch (error) {
    next(error);
  }
}

export async function googleLogin(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const { idToken } = req.body as GoogleLoginInput;

    if (!process.env.GOOGLE_CLIENT_ID) {
      next(new Error('GOOGLE_CLIENT_ID is not configured'));
      return;
    }

    const expectedNonce = req.session.googleAuthNonce;
    const nonceExpiresAt = req.session.googleAuthNonceExpiresAt;

    if (!expectedNonce || !nonceExpiresAt || Date.now() >= nonceExpiresAt) {
      delete req.session.googleAuthNonce;
      delete req.session.googleAuthNonceExpiresAt;

      await new Promise<void>((resolve, reject) => {
        req.session.save((error) => {
          if (error) {
            reject(error);
            return;
          }

          resolve();
        });
      });

      res.status(400).json({
        error: {
          code: 'GOOGLE_NONCE_MISSING',
          message: 'Google sign-in session expired. Please try again.',
        },
      });
      return;
    }

    // Consume the nonce before validating the token.
    // It cannot be reused, even if token verification fails.
    delete req.session.googleAuthNonce;

    delete req.session.googleAuthNonceExpiresAt;

    await new Promise<void>((resolve, reject) => {
      req.session.save((error) => {
        if (error) {
          reject(error);
          return;
        }

        resolve();
      });
    });

    let googleProfile;

    try {
      googleProfile = await verifyGoogleIdToken(idToken, expectedNonce);
    } catch {
      res.status(401).json({
        error: {
          code: 'INVALID_GOOGLE_TOKEN',
          message: 'Google authentication failed. Please try again.',
        },
      });
      return;
    }

    // Only an already-linked Google identity can sign in directly.
    let user = await prisma.user.findUnique({
      where: {
        googleId: googleProfile.googleId,
      },
    });

    if (!user) {
      // Do not silently link an existing password account.
      const existingUser = await prisma.user.findUnique({
        where: {
          email: googleProfile.email,
        },
      });

      if (existingUser) {
        res.status(409).json({
          error: {
            code: 'GOOGLE_ACCOUNT_LINK_REQUIRED',
            message:
              'An account with this email already exists. Please sign in using your existing method, then connect Google from Settings.',
          },
        });
        return;
      }

      // Create a new Google-only account.
      user = await prisma.user.create({
        data: {
          name: googleProfile.name,
          email: googleProfile.email,
          googleId: googleProfile.googleId,
          passwordHash: null,
        },
      });
    }

    // Regenerate the session to prevent session fixation.
    await new Promise<void>((resolve, reject) => {
      req.session.regenerate((error) => {
        if (error) {
          reject(error);
          return;
        }

        resolve();
      });
    });

    req.session.userId = user.id;

    await new Promise<void>((resolve, reject) => {
      req.session.save((error) => {
        if (error) {
          reject(error);
          return;
        }

        resolve();
      });
    });

    res.status(200).json({
      message: 'Google login successful',
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
      },
    });
  } catch (error) {
    if (isPrismaUniqueConstraintError(error)) {
      res.status(409).json({
        error: {
          code: 'GOOGLE_ACCOUNT_LINK_CONFLICT',
          message:
            'This Google account could not be connected. Please try again or sign in using your existing method.',
        },
      });
      return;
    }

    next(error);
  }
}

export async function createGoogleLinkNonce(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const nonce = randomBytes(32).toString('base64url');

    req.session.googleLinkNonce = nonce;
    req.session.googleLinkNonceExpiresAt = Date.now() + 5 * 60 * 1000;

    await new Promise<void>((resolve, reject) => {
      req.session.save((error) => {
        if (error) {
          reject(error);
          return;
        }

        resolve();
      });
    });

    res.status(200).json({ nonce });
  } catch (error) {
    next(error);
  }
}

export async function linkGoogleAccount(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const { idToken } = req.body as GoogleLinkInput;
    const userId = req.session.userId;

    const expectedNonce = req.session.googleLinkNonce;
    const nonceExpiresAt = req.session.googleLinkNonceExpiresAt;

    if (!expectedNonce || !nonceExpiresAt || Date.now() >= nonceExpiresAt) {
      delete req.session.googleLinkNonce;
      delete req.session.googleLinkNonceExpiresAt;

      await new Promise<void>((resolve, reject) => {
        req.session.save((error) => {
          if (error) {
            reject(error);
            return;
          }

          resolve();
        });
      });

      res.status(400).json({
        error: {
          code: 'GOOGLE_LINK_NONCE_MISSING',
          message: 'Google linking session expired. Please try again.',
        },
      });
      return;
    }

    // Consume the nonce before validating the token.
    delete req.session.googleLinkNonce;

    delete req.session.googleLinkNonceExpiresAt;

    await new Promise<void>((resolve, reject) => {
      req.session.save((error) => {
        if (error) {
          reject(error);
          return;
        }

        resolve();
      });
    });

    let googleProfile;

    try {
      googleProfile = await verifyGoogleIdToken(idToken, expectedNonce);
    } catch {
      res.status(401).json({
        error: {
          code: 'INVALID_GOOGLE_TOKEN',
          message: 'Google verification failed. Please try again.',
        },
      });
      return;
    }

    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        googleId: true,
      },
    });

    if (!user) {
      res.status(401).json({
        error: {
          code: 'UNAUTHENTICATED',
          message: 'Authentication required',
        },
      });
      return;
    }

    if (googleProfile.email !== user.email.toLowerCase()) {
      res.status(403).json({
        error: {
          code: 'GOOGLE_EMAIL_MISMATCH',
          message:
            'Your Google account email must match your Workbench account email.',
        },
      });
      return;
    }

    if (user.googleId) {
      res.status(409).json({
        error: {
          code: 'GOOGLE_ALREADY_CONNECTED',
          message: 'A Google account is already connected to your account.',
        },
      });
      return;
    }

    const existingGoogleUser = await prisma.user.findUnique({
      where: { googleId: googleProfile.googleId },
      select: { id: true },
    });

    if (existingGoogleUser) {
      res.status(409).json({
        error: {
          code: 'GOOGLE_ACCOUNT_IN_USE',
          message:
            'This Google account is already connected to another account.',
        },
      });
      return;
    }

    await prisma.user.update({
      where: { id: user.id },
      data: { googleId: googleProfile.googleId },
    });

    res.status(200).json({
      message: 'Google account connected successfully.',
      connected: true,
    });
  } catch (error) {
    if (isPrismaUniqueConstraintError(error)) {
      res.status(409).json({
        error: {
          code: 'GOOGLE_ACCOUNT_IN_USE',
          message:
            'This Google account is already connected to another account.',
        },
      });
      return;
    }

    next(error);
  }
}

export async function getGoogleConnection(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const user = await prisma.user.findUnique({
      where: { id: req.session.userId },
      select: {
        googleId: true,
        passwordHash: true,
      },
    });

    if (!user) {
      res.status(401).json({
        error: {
          code: 'UNAUTHENTICATED',
          message: 'Authentication required',
        },
      });
      return;
    }

    res.status(200).json({
      connected: Boolean(user.googleId),
      hasPassword: Boolean(user.passwordHash),
    });
  } catch (error) {
    next(error);
  }
}

export async function disconnectGoogleAccount(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const user = await prisma.user.findUnique({
      where: { id: req.session.userId },
      select: {
        id: true,
        googleId: true,
        passwordHash: true,
      },
    });

    if (!user) {
      res.status(401).json({
        error: {
          code: 'UNAUTHENTICATED',
          message: 'Authentication required',
        },
      });
      return;
    }

    if (!user.googleId) {
      res.status(400).json({
        error: {
          code: 'GOOGLE_NOT_CONNECTED',
          message: 'No Google account is connected.',
        },
      });
      return;
    }

    if (!user.passwordHash) {
      res.status(400).json({
        error: {
          code: 'GOOGLE_DISCONNECT_REQUIRES_PASSWORD',
          message:
            'Set a password for your account before disconnecting Google.',
        },
      });
      return;
    }

    await prisma.user.update({
      where: { id: user.id },
      data: { googleId: null },
    });

    res.status(200).json({
      message: 'Google account disconnected successfully.',
      connected: false,
    });
  } catch (error) {
    next(error);
  }
}

export async function getCurrentUser(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const user = await prisma.user.findUnique({
      where: {
        id: req.session.userId,
      },
      select: {
        id: true,
        name: true,
        email: true,
        createdAt: true,
      },
    });

    if (!user) {
      res.status(401).json({
        error: {
          code: 'UNAUTHENTICATED',
          message: 'Authentication required',
        },
      });
      return;
    }

    res.status(200).json({ user });
  } catch (error) {
    next(error);
  }
}

export async function updateCurrentUser(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const { name } = req.body as UpdateProfileInput;

    const user = await prisma.user.update({
      where: {
        id: req.session.userId,
      },
      data: {
        name,
      },
      select: {
        id: true,
        name: true,
        email: true,
        createdAt: true,
      },
    });

    res.status(200).json({
      message: 'Profile updated successfully',
      user,
    });
  } catch (error) {
    if (isPrismaRecordNotFoundError(error)) {
      res.status(401).json({
        error: {
          code: 'UNAUTHENTICATED',
          message: 'Authentication required',
        },
      });
      return;
    }

    next(error);
  }
}

export async function changeCurrentUserPassword(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const { currentPassword, newPassword } = req.body as ChangePasswordInput;

    const user = await prisma.user.findUnique({
      where: {
        id: req.session.userId,
      },
      select: {
        id: true,
        passwordHash: true,
      },
    });

    if (!user) {
      res.status(401).json({
        error: {
          code: 'UNAUTHENTICATED',
          message: 'Authentication required',
        },
      });
      return;
    }

    if (!user.passwordHash) {
      res.status(400).json({
        error: {
          code: 'PASSWORD_NOT_SET',
          message:
            'Your account does not have a password yet. Use the forgot-password option to set one.',
        },
      });
      return;
    }

    const passwordMatches = await verify(user.passwordHash, currentPassword);

    if (!passwordMatches) {
      res.status(400).json({
        error: {
          code: 'CURRENT_PASSWORD_INCORRECT',
          message: 'Your current password is incorrect.',
        },
      });
      return;
    }

    const newPasswordHash = await hash(newPassword, {
      algorithm: 2, // Argon2id
    });

    await prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: {
          id: user.id,
        },
        data: {
          passwordHash: newPasswordHash,
        },
      });

      // Invalidate all existing sessions for this user.
      await tx.$executeRaw`
        DELETE FROM "session"
        WHERE sess ->> 'userId' = ${user.id}
      `;
    });

    // Clear the current browser's session cookie.
    res.clearCookie('oss.sid', {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
    });

    res.status(200).json({
      message: 'Password changed successfully. Please log in again.',
    });
  } catch (error) {
    next(error);
  }
}

export async function logout(req: Request, res: Response, next: NextFunction) {
  req.session.destroy((error) => {
    if (error) {
      next(error);
      return;
    }

    res.clearCookie('oss.sid', {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
    });

    res.status(200).json({
      message: 'Logout successful',
    });
  });
}

export async function forgotPassword(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const { email } = req.body as RequestPasswordResetInput;

    await requestPasswordReset(email);

    res.status(200).json({
      message:
        'If an account exists with this email, a verification code will be sent.',
    });
  } catch (error) {
    next(error);
  }
}

export async function verifyResetCode(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const { email, code } = req.body as VerifyPasswordResetInput;

    const isValid = await verifyPasswordResetCode(email, code);

    if (!isValid) {
      res.status(400).json({
        error: {
          code: 'INVALID_OR_EXPIRED_CODE',
          message: 'The verification code is invalid or has expired.',
        },
      });
      return;
    }

    res.status(200).json({
      message: 'Verification successful.',
    });
  } catch (error) {
    next(error);
  }
}

export async function resetUserPassword(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const { email, code, password } = req.body as ResetPasswordInput;

    const isReset = await resetPassword(email, code, password);

    if (!isReset) {
      res.status(400).json({
        error: {
          code: 'INVALID_OR_EXPIRED_CODE',
          message: 'The verification code is invalid or has expired.',
        },
      });
      return;
    }

    res.status(200).json({
      message:
        'Your password has been reset successfully. Please log in again.',
    });
  } catch (error) {
    next(error);
  }
}
