import type { Request, Response, NextFunction } from 'express';
import { prisma } from '../lib/prisma.js';

export async function getActivities(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const activities = await prisma.activity.findMany({
      where: {
        userId: req.session.userId,
      },
      orderBy: {
        createdAt: 'desc',
      },
    });

    res.status(200).json({ activities });
  } catch (error) {
    next(error);
  }
}

export async function getActivityById(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const activity = await prisma.activity.findFirst({
      where: {
        id: req.params.id as string,
        userId: req.session.userId,
      },
    });

    if (!activity) {
      res.status(404).json({
        error: {
          code: 'ACTIVITY_NOT_FOUND',
          message: 'Activity not found',
        },
      });
      return;
    }

    res.status(200).json({ activity });
  } catch (error) {
    next(error);
  }
}
