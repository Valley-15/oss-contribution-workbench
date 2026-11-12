import type { Request, Response, NextFunction } from 'express';
import { prisma } from '../lib/prisma.js';
import type { CreateIssueInput } from '../validation/issues.js';

export async function getIssues(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const issues = await prisma.issue.findMany({
      where: {
        repository: {
          userId: req.session.userId,
        },
      },
      orderBy: {
        createdAt: 'desc',
      },
    });

    res.status(200).json({ issues });
  } catch (error) {
    next(error);
  }
}

export async function createIssue(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const { title, status, repositoryId } = req.body as CreateIssueInput;

    const repository = await prisma.repository.findFirst({
      where: {
        id: repositoryId,
        userId: req.session.userId,
      },
      select: {
        id: true,
      },
    });

    if (!repository) {
      res.status(404).json({
        error: {
          code: 'REPOSITORY_NOT_FOUND',
          message: 'Repository not found',
        },
      });
      return;
    }

    const issue = await prisma.issue.create({
      data: {
        title,
        personalStatus: status,
        repositoryId: repository.id,
      },
    });

    res.status(201).json({
      message: 'Issue created',
      issue,
    });
  } catch (error) {
    next(error);
  }
}
