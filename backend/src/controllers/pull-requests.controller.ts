import type { Request, Response, NextFunction } from 'express';
import { prisma } from '../lib/prisma.js';
import type {
  CreatePullRequestInput,
  UpdatePullRequestInput,
} from '../validation/pull-request.js';

export async function createPullRequest(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const repositoryId = req.params.repositoryId as string;
    const { title, description, url, issueId, platformStatus, reviewStatus } =
      req.body as CreatePullRequestInput;

    // Verify that the repository belongs to the authenticated user.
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

    // If an issue was supplied, verify that it belongs to this repository.
    if (issueId) {
      const issue = await prisma.issue.findFirst({
        where: {
          id: issueId,
          repositoryId: repository.id,
        },
        select: {
          id: true,
        },
      });

      if (!issue) {
        res.status(404).json({
          error: {
            code: 'ISSUE_NOT_FOUND',
            message: 'Issue not found in this repository',
          },
        });
        return;
      }
    }

    const result = await prisma.$transaction(async (tx) => {
      const pullRequest = await tx.pullRequest.create({
        data: {
          title,
          description,
          url,
          issueId: issueId ?? null,
          platformStatus,
          reviewStatus,
          repositoryId: repository.id,
        },
      });

      const activity = await tx.activity.create({
        data: {
          userId: req.session.userId as string,
          repositoryId: repository.id,
          issueId: issueId ?? null,
          pullRequestId: pullRequest.id,
          type: 'PULL_REQUEST_TRACKED',
          description: `Started tracking pull request: ${title}`,
        },
      });

      return { pullRequest, activity };
    });

    res.status(201).json({
      message: 'Pull request created',
      ...result,
    });
  } catch (error) {
    next(error);
  }
}

export async function getPullRequests(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const repositoryId = req.params.repositoryId as string;

    const pullRequests = await prisma.pullRequest.findMany({
      where: {
        repositoryId,
        repository: {
          userId: req.session.userId,
        },
      },
      orderBy: {
        createdAt: 'desc',
      },
    });

    res.status(200).json({ pullRequests });
  } catch (error) {
    next(error);
  }
}

export async function getPullRequestById(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const repositoryId = req.params.repositoryId as string;
    const pullRequestId = req.params.id as string;

    const pullRequest = await prisma.pullRequest.findFirst({
      where: {
        id: pullRequestId,
        repositoryId,
        repository: {
          userId: req.session.userId,
        },
      },
    });

    if (!pullRequest) {
      res.status(404).json({
        error: {
          code: 'PULL_REQUEST_NOT_FOUND',
          message: 'Pull request not found',
        },
      });
      return;
    }

    res.status(200).json({ pullRequest });
  } catch (error) {
    next(error);
  }
}

export async function updatePullRequest(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const repositoryId = req.params.repositoryId as string;
    const pullRequestId = req.params.id as string;
    const updateData = req.body as UpdatePullRequestInput;

    // Verify that the PR belongs to the authenticated user.
    const existingPullRequest = await prisma.pullRequest.findFirst({
      where: {
        id: pullRequestId,
        repositoryId,
        repository: {
          userId: req.session.userId,
        },
      },
      select: {
        id: true,
        title: true,
        description: true,
        url: true,
        issueId: true,
        platformStatus: true,
        reviewStatus: true,
      },
    });

    if (!existingPullRequest) {
      res.status(404).json({
        error: {
          code: 'PULL_REQUEST_NOT_FOUND',
          message: 'Pull request not found',
        },
      });
      return;
    }

    // If issueId is being changed, verify the new relationship.
    if (updateData.issueId) {
      const issue = await prisma.issue.findFirst({
        where: {
          id: updateData.issueId,
          repositoryId,
        },
        select: {
          id: true,
        },
      });

      if (!issue) {
        res.status(404).json({
          error: {
            code: 'ISSUE_NOT_FOUND',
            message: 'Issue not found in this repository',
          },
        });
        return;
      }
    }

    const result = await prisma.$transaction(async (tx) => {
      const pullRequest = await tx.pullRequest.update({
        where: {
          id: existingPullRequest.id,
        },
        data: updateData,
      });

      const activities = [];

      // Detect actual changes to PR details.
      const changedFields: string[] = [];

      if (
        updateData.title !== undefined &&
        updateData.title !== existingPullRequest.title
      ) {
        changedFields.push('title');
      }

      if (
        updateData.description !== undefined &&
        updateData.description !== existingPullRequest.description
      ) {
        changedFields.push('description');
      }

      if (
        updateData.url !== undefined &&
        updateData.url !== existingPullRequest.url
      ) {
        changedFields.push('URL');
      }

      if (
        updateData.issueId !== undefined &&
        updateData.issueId !== existingPullRequest.issueId
      ) {
        changedFields.push('issue association');
      }

      if (changedFields.length > 0) {
        const activity = await tx.activity.create({
          data: {
            userId: req.session.userId as string,
            repositoryId,
            issueId: pullRequest.issueId,
            pullRequestId: pullRequest.id,
            type: 'PULL_REQUEST_UPDATED',
            description: `Updated pull request ${changedFields.join(', ')}`,
          },
        });

        activities.push(activity);
      }

      // Record an activity when the review status actually changes.
      if (
        updateData.reviewStatus !== undefined &&
        updateData.reviewStatus !== existingPullRequest.reviewStatus
      ) {
        const activity = await tx.activity.create({
          data: {
            userId: req.session.userId as string,
            repositoryId,
            pullRequestId: pullRequest.id,
            issueId: pullRequest.issueId,
            type: 'PULL_REQUEST_REVIEWED',
            description: `Pull request review status changed to ${pullRequest.reviewStatus}`,
          },
        });

        activities.push(activity);
      }

      // Record an activity when the PR is newly merged.
      if (
        updateData.platformStatus === 'MERGED' &&
        existingPullRequest.platformStatus !== 'MERGED'
      ) {
        const activity = await tx.activity.create({
          data: {
            userId: req.session.userId as string,
            repositoryId,
            pullRequestId: pullRequest.id,
            issueId: pullRequest.issueId,
            type: 'PULL_REQUEST_MERGED',
            description: `Merged pull request: ${pullRequest.title}`,
          },
        });

        activities.push(activity);
      }

      return {
        pullRequest,
        activities,
      };
    });

    res.status(200).json({
      message: 'Pull request updated',
      ...result,
    });
  } catch (error) {
    next(error);
  }
}

export async function deletePullRequest(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const repositoryId = req.params.repositoryId as string;
    const pullRequestId = req.params.id as string;

    const result = await prisma.pullRequest.deleteMany({
      where: {
        id: pullRequestId,
        repositoryId,
        repository: {
          userId: req.session.userId,
        },
      },
    });

    if (result.count === 0) {
      res.status(404).json({
        error: {
          code: 'PULL_REQUEST_NOT_FOUND',
          message: 'Pull request not found',
        },
      });
      return;
    }

    res.status(204).send();
  } catch (error) {
    next(error);
  }
}
