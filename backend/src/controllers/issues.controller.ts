import type { Request, Response, NextFunction } from 'express';
import { prisma } from '../lib/prisma.js';
import type {
  CreateIssueInput,
  UpdateIssueInput,
} from '../validation/issues.js';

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

export async function getIssueById(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const issueId = req.params.id as string;

    const issue = await prisma.issue.findFirst({
      where: {
        id: issueId,
        repository: {
          userId: req.session.userId,
        },
      },
    });

    if (!issue) {
      res.status(404).json({
        error: {
          code: 'ISSUE_NOT_FOUND',
          message: 'Issue not found',
        },
      });
      return;
    }

    res.status(200).json({ issue });
  } catch (error) {
    next(error);
  }
}

export async function updateIssue(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const issueId = req.params.id as string;
    const updateData = req.body as UpdateIssueInput;

    const result = await prisma.issue.updateMany({
      where: {
        id: issueId,
        repository: {
          userId: req.session.userId,
        },
      },
      data: updateData,
    });

    if (result.count === 0) {
      res.status(404).json({
        error: {
          code: 'ISSUE_NOT_FOUND',
          message: 'Issue not found',
        },
      });
      return;
    }

    const issue = await prisma.issue.findFirst({
      where: {
        id: issueId,
        repository: {
          userId: req.session.userId,
        },
      },
    });

    res.status(200).json({
      message: 'Issue updated',
      issue,
    });
  } catch (error) {
    next(error);
  }
}

export async function deleteIssue(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const issueId = req.params.id as string;

    const result = await prisma.issue.deleteMany({
      where: {
        id: issueId,
        repository: {
          userId: req.session.userId,
        },
      },
    });

    if (result.count === 0) {
      res.status(404).json({
        error: {
          code: 'ISSUE_NOT_FOUND',
          message: 'Issue not found',
        },
      });
      return;
    }

    res.status(204).send();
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
    const { title, description, personalStatus, repositoryId } =
      req.body as CreateIssueInput;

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
        description,
        personalStatus,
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
