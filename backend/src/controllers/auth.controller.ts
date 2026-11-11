import type { Request, Response, NextFunction } from 'express';
import { hash } from '@node-rs/argon2';
import { prisma } from '../lib/prisma.js';
import type { RegisterInput } from '../validation/auth.js';

function isPrismaUniqueConstraintError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    error.code === 'P2002'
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
