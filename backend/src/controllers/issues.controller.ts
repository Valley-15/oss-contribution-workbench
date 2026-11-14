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
    const userId = req.session.userId;
    const updateData = req.body as UpdateIssueInput;

    const result = await prisma.$transaction(async (tx) => {
      // 1. Find the existing issue and verify ownership.
      const existingIssue = await tx.issue.findFirst({
        where: {
          id: issueId,
          repository: {
            userId,
          },
        },
        select: {
          personalStatus: true,
          repositoryId: true,
        },
      });

      if (!existingIssue) {
        return null;
      }

      // 2. Update the issue.
      const issue = await tx.issue.update({
        where: {
          id: issueId,
        },
        data: updateData,
      });

      // 3. Check whether the issue has just been completed.
      let activity = null;

      if (
        existingIssue.personalStatus !== 'DONE' &&
        updateData.personalStatus === 'DONE'
      ) {
        activity = await tx.activity.create({
          data: {
            userId: userId as string,
            repositoryId: existingIssue.repositoryId,
            issueId: issue.id,
            type: 'ISSUE_COMPLETED',
            description: `Completed issue: ${issue.title}`,
          },
        });
      }

      return { issue, activity };
    });

    // Return 404 if the issue doesn't exist or belongs to another user.
    if (!result) {
      res.status(404).json({
        error: {
          code: 'ISSUE_NOT_FOUND',
          message: 'Issue not found',
        },
      });
      return;
    }

    res.status(200).json({
      message: 'Issue updated',
      ...result,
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

    // Verify that the repository belongs to the logged-in user.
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

    // Create the issue and its activity together.
    const result = await prisma.$transaction(async (tx) => {
      // 1. Record the issue in the personal tracker.
      const issue = await tx.issue.create({
        data: {
          title,
          description,
          personalStatus,
          repositoryId: repository.id,
        },
      });

      // 2. Record the tracking activity.
      const activity = await tx.activity.create({
        data: {
          userId: req.session.userId as string,
          repositoryId: repository.id,
          issueId: issue.id,
          type: 'ISSUE_CREATED',
          description: `Started tracking issue: ${issue.title}`,
        },
      });

      return { issue, activity };
    });

    res.status(201).json({
      message: 'Issue created',
      ...result,
    });
  } catch (error) {
    next(error);
  }
}
