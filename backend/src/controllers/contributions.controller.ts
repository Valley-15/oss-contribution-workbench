import type { Request, Response, NextFunction } from 'express';
import { prisma } from '../lib/prisma.js';
import type {
  CreateContributionInput,
  UpdateContributionInput,
} from '../validation/contributions.js';

type ContributionRelations = {
  repositoryId?: string | null;
  issueId?: string | null;
  pullRequestId?: string | null;
};

async function validateContributionRelations(
  userId: string,
  relations: ContributionRelations,
) {
  let repositoryId = relations.repositoryId ?? null;

  // Check whether the repository belongs to the user.
  if (repositoryId) {
    const repository = await prisma.repository.findFirst({
      where: {
        id: repositoryId,
        userId,
      },
      select: { id: true },
    });

    if (!repository) {
      return { error: 'REPOSITORY_NOT_FOUND' as const };
    }
  }

  // Check whether the issue belongs to the user's repository.
  if (relations.issueId) {
    const issue = await prisma.issue.findFirst({
      where: {
        id: relations.issueId,
        repository: {
          userId,
        },
      },
      select: {
        repositoryId: true,
      },
    });

    if (!issue) {
      return { error: 'ISSUE_NOT_FOUND' as const };
    }

    if (repositoryId && repositoryId !== issue.repositoryId) {
      return { error: 'RESOURCE_REPOSITORY_MISMATCH' as const };
    }

    repositoryId = issue.repositoryId;
  }

  // Check whether the PR belongs to the user's repository.
  if (relations.pullRequestId) {
    const pullRequest = await prisma.pullRequest.findFirst({
      where: {
        id: relations.pullRequestId,
        repository: {
          userId,
        },
      },
      select: {
        repositoryId: true,
      },
    });

    if (!pullRequest) {
      return { error: 'PULL_REQUEST_NOT_FOUND' as const };
    }

    if (repositoryId && repositoryId !== pullRequest.repositoryId) {
      return { error: 'RESOURCE_REPOSITORY_MISMATCH' as const };
    }

    repositoryId = pullRequest.repositoryId;
  }

  return {
    repositoryId,
    error: null,
  };
}

export async function createContribution(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const userId = req.session.userId;

    if (!userId) {
      res.status(401).json({
        error: {
          code: 'UNAUTHENTICATED',
          message: 'Authentication required',
        },
      });
      return;
    }

    const contributionData = req.body as CreateContributionInput;

    // Validate ownership and relationships.
    const validation = await validateContributionRelations(
      userId,
      contributionData,
    );

    if (validation.error) {
      const messages: Record<string, string> = {
        REPOSITORY_NOT_FOUND: 'Repository not found',
        ISSUE_NOT_FOUND: 'Issue not found',
        PULL_REQUEST_NOT_FOUND: 'Pull request not found',
        RESOURCE_REPOSITORY_MISMATCH:
          'All linked resources must belong to the same repository',
      };

      const statusCode =
        validation.error === 'RESOURCE_REPOSITORY_MISMATCH' ? 400 : 404;

      res.status(statusCode).json({
        error: {
          code: validation.error,
          message: messages[validation.error],
        },
      });
      return;
    }

    // Create the note and its activity together.
    const result = await prisma.$transaction(async (tx) => {
      // 1. Create the personal contribution note.
      const note = await tx.contributionNote.create({
        data: {
          title: contributionData.title,
          content: contributionData.content,
          userId,
          repositoryId: validation.repositoryId,
          issueId: contributionData.issueId ?? null,
          pullRequestId: contributionData.pullRequestId ?? null,
        },
      });

      // 2. Record the note creation activity.
      const activity = await tx.activity.create({
        data: {
          userId,
          repositoryId: note.repositoryId,
          issueId: note.issueId,
          pullRequestId: note.pullRequestId,
          type: 'NOTE_CREATED',
          description: `Created contribution note: ${note.title}`,
        },
      });

      return { note, activity };
    });

    res.status(201).json(result);
  } catch (error) {
    next(error);
  }
}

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

export async function getContributionById(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const note = await prisma.contributionNote.findFirst({
      where: {
        id: req.params.id as string,
        userId: req.session.userId,
      },
    });

    if (!note) {
      res.status(404).json({
        error: {
          code: 'CONTRIBUTION_NOT_FOUND',
          message: 'Contribution note not found',
        },
      });
      return;
    }

    res.status(200).json({ note });
  } catch (error) {
    next(error);
  }
}

export async function updateContribution(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const userId = req.session.userId;

    if (!userId) {
      res.status(401).json({
        error: {
          code: 'UNAUTHENTICATED',
          message: 'Authentication required',
        },
      });
      return;
    }

    const contributionId = req.params.id as string;
    const updateData = req.body as UpdateContributionInput;

    // Find the note and verify ownership.
    const existingNote = await prisma.contributionNote.findFirst({
      where: {
        id: contributionId,
        userId,
      },
    });

    if (!existingNote) {
      res.status(404).json({
        error: {
          code: 'CONTRIBUTION_NOT_FOUND',
          message: 'Contribution note not found',
        },
      });
      return;
    }

    // Build the final relationships after applying the requested changes.
    const relations = {
      repositoryId:
        updateData.repositoryId !== undefined
          ? updateData.repositoryId
          : existingNote.repositoryId,
      issueId:
        updateData.issueId !== undefined
          ? updateData.issueId
          : existingNote.issueId,
      pullRequestId:
        updateData.pullRequestId !== undefined
          ? updateData.pullRequestId
          : existingNote.pullRequestId,
    };

    const validation = await validateContributionRelations(userId, relations);

    if (validation.error) {
      const messages: Record<string, string> = {
        REPOSITORY_NOT_FOUND: 'Repository not found',
        ISSUE_NOT_FOUND: 'Issue not found',
        PULL_REQUEST_NOT_FOUND: 'Pull request not found',
        RESOURCE_REPOSITORY_MISMATCH:
          'All linked resources must belong to the same repository',
      };

      const statusCode =
        validation.error === 'RESOURCE_REPOSITORY_MISMATCH' ? 400 : 404;

      res.status(statusCode).json({
        error: {
          code: validation.error,
          message: messages[validation.error],
        },
      });
      return;
    }

    const note = await prisma.contributionNote.update({
      where: {
        id: existingNote.id,
      },
      data: {
        ...updateData,
        repositoryId: validation.repositoryId,
      },
    });

    res.status(200).json({ note });
  } catch (error) {
    next(error);
  }
}

export async function deleteContribution(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const contributionId = req.params.id as string;

    const result = await prisma.contributionNote.deleteMany({
      where: {
        id: contributionId,
        userId: req.session.userId,
      },
    });

    if (result.count === 0) {
      res.status(404).json({
        error: {
          code: 'CONTRIBUTION_NOT_FOUND',
          message: 'Contribution note not found',
        },
      });
      return;
    }

    res.status(204).send();
  } catch (error) {
    next(error);
  }
}
