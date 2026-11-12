import type { Request, Response, NextFunction } from 'express';
import { prisma } from '../lib/prisma.js';

export async function getContributions(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const notes = await prisma.contributionNote.findMany({
      where: {
        userId: req.session.userId,
      },
      orderBy: {
        createdAt: 'desc',
      },
    });

    res.status(200).json({ notes });
  } catch (error) {
    next(error);
  }
}
