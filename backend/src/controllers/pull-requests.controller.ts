import type { Request, Response, NextFunction } from 'express';

import { prisma } from '../lib/prisma.js';

import {
  fetchProviderPullRequest,
  parsePullRequestUrl,
} from '../services/pull-requests/index.js';

import type {
  PullRequestPaginationInput,
  UpdatePullRequestWorkflowInput,
} from '../validation/pull-request.js';

function isPrismaError(error: unknown, code: string): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    error.code === code
  );
}

function getPullRequestError(error: unknown): {
  status: number;
  code: string;
  message: string;
} | null {
  if (!(error instanceof Error)) {
    return null;
  }

  switch (error.message) {
    case 'INVALID_PULL_REQUEST_URL':
      return {
        status: 400,
        code: 'INVALID_PULL_REQUEST_URL',
        message: 'Please provide a valid GitHub or GitLab pull request URL.',
      };

    case 'UNSUPPORTED_PULL_REQUEST_PROVIDER':
      return {
        status: 400,
        code: 'UNSUPPORTED_PULL_REQUEST_PROVIDER',
        message: 'This pull request provider is not supported.',
      };

    case 'PROVIDER_PR_NOT_FOUND':
      return {
        status: 404,
        code: 'PROVIDER_PR_NOT_FOUND',
        message: 'The pull request could not be found.',
      };

    case 'GITHUB_AUTHENTICATION_FAILED':
      return {
        status: 401,
        code: 'GITHUB_AUTHENTICATION_FAILED',
        message: 'GitHub authentication failed. Please reconnect your account.',
      };

    case 'GITHUB_ACCESS_DENIED':
      return {
        status: 403,
        code: 'GITHUB_ACCESS_DENIED',
        message:
          'Your connected GitHub account cannot access this pull request.',
      };

    case 'GITLAB_AUTHENTICATION_FAILED':
      return {
        status: 401,
        code: 'GITLAB_AUTHENTICATION_FAILED',
        message: 'GitLab authentication failed. Please reconnect your account.',
      };

    case 'GITLAB_ACCESS_DENIED':
      return {
        status: 403,
        code: 'GITLAB_ACCESS_DENIED',
        message:
          'Your connected GitLab account cannot access this merge request.',
      };

    case 'GITLAB account is not connected.':
    case 'GitLab account is not connected.':
      return {
        status: 409,
        code: 'GITLAB_NOT_CONNECTED',
        message:
          'Connect your GitLab account before tracking this merge request.',
      };

    case 'PROVIDER_RATE_LIMITED':
      return {
        status: 429,
        code: 'PROVIDER_RATE_LIMITED',
        message:
          'The provider API rate limit has been reached. Please try again later.',
      };

    case 'PROVIDER_REVIEW_LIMIT_EXCEEDED':
      return {
        status: 502,
        code: 'PROVIDER_REVIEW_LIMIT_EXCEEDED',
        message: 'The provider returned too much review history to process.',
      };

    case 'INVALID_PROVIDER_RESPONSE':
      return {
        status: 502,
        code: 'INVALID_PROVIDER_RESPONSE',
        message: 'The provider returned an unexpected response.',
      };

    case 'PROVIDER_API_ERROR':
      return {
        status: 502,
        code: 'PROVIDER_API_ERROR',
        message:
          'Unable to retrieve pull request information from the provider.',
      };

    default:
      return null;
  }
}

function sendPullRequestError(
  error: unknown,
  res: Response,
  next: NextFunction,
) {
  const providerError = getPullRequestError(error);

  if (providerError) {
    res.status(providerError.status).json({
      error: {
        code: providerError.code,
        message: providerError.message,
      },
    });
    return;
  }

  next(error);
}

function getInitialWorkflowStatus(
  platformStatus: 'OPEN' | 'CLOSED' | 'MERGED',
): 'TODO' | 'CLOSED' | 'MERGED' {
  if (platformStatus === 'MERGED') {
    return 'MERGED';
  }

  if (platformStatus === 'CLOSED') {
    return 'CLOSED';
  }

  return 'TODO';
}

// Track a pull request using its public provider URL.
export async function createPullRequest(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const userId = req.session.userId as string;
    const { url } = req.body as { url: string };

    // Identify the provider and target repository.
    const parsedUrl = parsePullRequestUrl(url);

    // The target repository must already belong to this user.
    const repository = await prisma.repository.findFirst({
      where: {
        userId,
        platform: parsedUrl.platform,
        fullName: {
          equals: parsedUrl.repositoryFullName,
          mode: 'insensitive',
        },
      },
      select: {
        id: true,
        fullName: true,
        platform: true,
      },
    });

    if (!repository) {
      res.status(404).json({
        error: {
          code: 'REPOSITORY_NOT_TRACKED',
          message:
            'Track the target repository before tracking its pull request.',
        },
      });
      return;
    }

    // Fetch authoritative information from GitHub or GitLab.
    const providerData = await fetchProviderPullRequest(parsedUrl, userId);

    // Prevent duplicate tracking before attempting creation.
    const existingPullRequest = await prisma.pullRequest.findFirst({
      where: {
        repositoryId: repository.id,
        externalId: providerData.externalId,
      },
      select: {
        id: true,
      },
    });

    if (existingPullRequest) {
      res.status(409).json({
        error: {
          code: 'PULL_REQUEST_ALREADY_TRACKED',
          message: 'This pull request is already being tracked.',
        },
      });
      return;
    }

    const result = await prisma.$transaction(async (tx) => {
      const pullRequest = await tx.pullRequest.create({
        data: {
          repositoryId: repository.id,
          externalId: providerData.externalId,

          title: providerData.title,
          description: providerData.description,
          url: providerData.url,

          platformStatus: providerData.platformStatus,
          reviewStatus: providerData.reviewStatus,
          workflowStatus: getInitialWorkflowStatus(providerData.platformStatus),

          authorLogin: providerData.authorLogin,
          labels: providerData.labels,
          reviewers: providerData.reviewers,
          headRepositoryFullName: providerData.headRepositoryFullName,
          headBranch: providerData.headBranch,
          baseBranch: providerData.baseBranch,
          isDraft: providerData.isDraft,

          providerCreatedAt: providerData.providerCreatedAt,
          providerUpdatedAt: providerData.providerUpdatedAt,
          mergedAt: providerData.mergedAt,
          closedAt: providerData.closedAt,
          lastSyncedAt: new Date(),
        },
      });

      const activity = await tx.activity.create({
        data: {
          userId,
          repositoryId: repository.id,
          pullRequestId: pullRequest.id,
          type: 'PULL_REQUEST_TRACKED',
          description: `Started tracking pull request: ${pullRequest.title}`,
        },
      });

      return { pullRequest, activity };
    });

    res.status(201).json({
      message: 'Pull request tracked successfully.',
      ...result,
    });
  } catch (error) {
    if (isPrismaError(error, 'P2002')) {
      res.status(409).json({
        error: {
          code: 'PULL_REQUEST_ALREADY_TRACKED',
          message: 'This pull request is already being tracked.',
        },
      });
      return;
    }

    sendPullRequestError(error, res, next);
  }
}

// List pull requests, with optional filtering and pagination.
// Also supports the existing repository detail endpoint.
export async function getPullRequests(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const userId = req.session.userId as string;

    const query = (res.locals.validatedQuery ??
      {}) as PullRequestPaginationInput;

    const page = query.page ?? 1;
    const limit = query.limit ?? 10;
    const skip = (page - 1) * limit;

    const repositoryId =
      query.repositoryId ?? (req.params.repositoryId as string | undefined);

    const where = {
      repository: {
        userId,
      },
      ...(repositoryId ? { repositoryId } : {}),
      ...(query.platformStatus ? { platformStatus: query.platformStatus } : {}),
      ...(query.reviewStatus ? { reviewStatus: query.reviewStatus } : {}),
      ...(query.workflowStatus ? { workflowStatus: query.workflowStatus } : {}),
      ...(query.search
        ? {
            OR: [
              {
                title: {
                  contains: query.search,
                  mode: 'insensitive' as const,
                },
              },
              {
                repository: {
                  fullName: {
                    contains: query.search,
                    mode: 'insensitive' as const,
                  },
                },
              },
            ],
          }
        : {}),
    };

    const [pullRequests, total] = await prisma.$transaction([
      prisma.pullRequest.findMany({
        where,
        include: {
          repository: {
            select: {
              id: true,
              name: true,
              fullName: true,
              platform: true,
            },
          },
        },
        orderBy: {
          createdAt: 'desc',
        },
        skip,
        take: limit,
      }),
      prisma.pullRequest.count({ where }),
    ]);

    res.status(200).json({
      pullRequests,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    });
  } catch (error) {
    next(error);
  }
}

// Retrieve one pull request belonging to the authenticated user.
export async function getPullRequestById(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const userId = req.session.userId as string;
    const pullRequestId = req.params.id as string;

    const pullRequest = await prisma.pullRequest.findFirst({
      where: {
        id: pullRequestId,
        repository: {
          userId,
        },
      },
      include: {
        repository: {
          select: {
            id: true,
            name: true,
            fullName: true,
            platform: true,
          },
        },
        activities: {
          orderBy: {
            createdAt: 'desc',
          },
        },
      },
    });

    if (!pullRequest) {
      res.status(404).json({
        error: {
          code: 'PULL_REQUEST_NOT_FOUND',
          message: 'Pull request not found.',
        },
      });
      return;
    }

    res.status(200).json({ pullRequest });
  } catch (error) {
    next(error);
  }
}

// Synchronize provider information for one tracked pull request.
export async function syncPullRequest(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const userId = req.session.userId as string;
    const pullRequestId = req.params.id as string;

    // Find the PR only if it belongs to the authenticated user.
    const existingPullRequest = await prisma.pullRequest.findFirst({
      where: {
        id: pullRequestId,
        repository: {
          userId,
        },
      },
      select: {
        id: true,
        externalId: true,
        url: true,
        repository: {
          select: {
            fullName: true,
            platform: true,
          },
        },
      },
    });

    if (!existingPullRequest) {
      res.status(404).json({
        error: {
          code: 'PULL_REQUEST_NOT_FOUND',
          message: 'Pull request not found.',
        },
      });
      return;
    }

    // A tracked PR must have enough provider information to synchronize.
    if (!existingPullRequest.url || !existingPullRequest.externalId) {
      res.status(409).json({
        error: {
          code: 'PULL_REQUEST_SYNC_UNAVAILABLE',
          message:
            'This pull request is missing provider information required for synchronization.',
        },
      });
      return;
    }

    // Reconstruct and validate the provider URL.
    const parsedUrl = parsePullRequestUrl(existingPullRequest.url);

    if (
      parsedUrl.platform !== existingPullRequest.repository.platform ||
      parsedUrl.repositoryFullName.toLowerCase() !==
        existingPullRequest.repository.fullName.toLowerCase() ||
      parsedUrl.externalId !== existingPullRequest.externalId
    ) {
      res.status(409).json({
        error: {
          code: 'PULL_REQUEST_SYNC_UNAVAILABLE',
          message:
            'The stored provider information does not match this pull request.',
        },
      });
      return;
    }

    // Fetch the latest authoritative information from GitHub or GitLab.
    const providerData = await fetchProviderPullRequest(parsedUrl, userId);

    // Update provider-controlled fields only.
    const pullRequest = await prisma.pullRequest.update({
      where: {
        id: existingPullRequest.id,
      },
      data: {
        title: providerData.title,
        description: providerData.description,
        url: providerData.url,

        platformStatus: providerData.platformStatus,
        reviewStatus: providerData.reviewStatus,

        authorLogin: providerData.authorLogin,
        labels: providerData.labels,
        reviewers: providerData.reviewers,
        headRepositoryFullName: providerData.headRepositoryFullName,
        headBranch: providerData.headBranch,
        baseBranch: providerData.baseBranch,
        isDraft: providerData.isDraft,

        providerCreatedAt: providerData.providerCreatedAt,
        providerUpdatedAt: providerData.providerUpdatedAt,
        mergedAt: providerData.mergedAt,
        closedAt: providerData.closedAt,

        lastSyncedAt: new Date(),
      },
    });

    res.status(200).json({
      message: 'Pull request synchronized successfully.',
      pullRequest,
    });
  } catch (error) {
    sendPullRequestError(error, res, next);
  }
}

// Update only the user's personal workflow status.
export async function updatePullRequestWorkflow(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const userId = req.session.userId as string;
    const pullRequestId = req.params.id as string;

    const { workflowStatus } = req.body as UpdatePullRequestWorkflowInput;

    const existingPullRequest = await prisma.pullRequest.findFirst({
      where: {
        id: pullRequestId,
        repository: {
          userId,
        },
      },
      select: {
        id: true,
        repositoryId: true,
        issueId: true,
        title: true,
        workflowStatus: true,
        platformStatus: true,
      },
    });

    if (!existingPullRequest) {
      res.status(404).json({
        error: {
          code: 'PULL_REQUEST_NOT_FOUND',
          message: 'Pull request not found.',
        },
      });
      return;
    }

    if (
      existingPullRequest.platformStatus === 'MERGED' ||
      existingPullRequest.platformStatus === 'CLOSED'
    ) {
      res.status(409).json({
        error: {
          code: 'PULL_REQUEST_TERMINAL',
          message:
            'Merged or closed pull requests cannot have their workflow status changed.',
        },
      });
      return;
    }

    if (existingPullRequest.workflowStatus === workflowStatus) {
      res.status(200).json({
        message: 'Workflow status is already up to date.',
      });
      return;
    }

    const result = await prisma.$transaction(async (tx) => {
      const pullRequest = await tx.pullRequest.update({
        where: {
          id: existingPullRequest.id,
        },
        data: {
          workflowStatus,
        },
      });

      const activity = await tx.activity.create({
        data: {
          userId,
          repositoryId: existingPullRequest.repositoryId,
          issueId: existingPullRequest.issueId,
          pullRequestId: pullRequest.id,
          type: 'PULL_REQUEST_WORKFLOW_UPDATED',
          description: `Changed pull request workflow status to ${workflowStatus}`,
        },
      });

      return { pullRequest, activity };
    });

    res.status(200).json({
      message: 'Pull request workflow updated.',
      ...result,
    });
  } catch (error) {
    next(error);
  }
}

// Stop tracking a pull request without deleting it from the provider.
export async function deletePullRequest(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const userId = req.session.userId as string;
    const pullRequestId = req.params.id as string;

    const result = await prisma.pullRequest.deleteMany({
      where: {
        id: pullRequestId,
        repository: {
          userId,
        },
      },
    });

    if (result.count === 0) {
      res.status(404).json({
        error: {
          code: 'PULL_REQUEST_NOT_FOUND',
          message: 'Pull request not found.',
        },
      });
      return;
    }

    res.status(204).send();
  } catch (error) {
    next(error);
  }
}
