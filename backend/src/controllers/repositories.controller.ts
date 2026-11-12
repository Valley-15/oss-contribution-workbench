import type { Request, Response, NextFunction } from 'express';
import { prisma } from '../lib/prisma.js';

export async function getRepositories(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const repositories = await prisma.repository.findMany({
      where: {
        userId: req.session.userId,
      },
      orderBy: {
        createdAt: 'desc',
      },
    });

    res.status(200).json({ repositories });
  } catch (error) {
    next(error);
  }
}
