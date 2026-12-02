import type { Request, Response, NextFunction } from 'express';
import { prisma } from '../lib/prisma.js';
import { fetchProviderIssue, parseIssueUrl } from '../services/issues/index.js';
import type {
  CreateIssueInput,
  IssuePaginationInput,
  UpdateIssueInput,
} from '../validation/issues.js';

export async function getIssues(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const query = res.locals.validatedQuery as IssuePaginationInput;

    const { page, limit, search, platformStatus, personalStatus } = query;

    const paginationRequested =
      req.query.page !== undefined ||
      req.query.limit !== undefined ||
      req.query.search !== undefined ||
      req.query.platformStatus !== undefined ||
      req.query.personalStatus !== undefined;

    // Base condition: only issues belonging to the logged-in user.
    const baseWhere = {
      repository: {
        userId: req.session.userId,
      },
    };

    // Apply search and filters to the displayed results.
    const where = {
      ...baseWhere,

      ...(search
        ? {
            OR: [
              {
                title: {
                  contains: search,
                  mode: 'insensitive' as const,
                },
              },
              {
                repository: {
                  fullName: {
                    contains: search,
                    mode: 'insensitive' as const,
                  },
                },
              },
            ],
          }
        : {}),

      ...(platformStatus
        ? {
            platformStatus: {
              equals: platformStatus,
              mode: 'insensitive' as const,
            },
          }
        : {}),

      ...(personalStatus ? { personalStatus } : {}),
    };

    // Preserve the original unpaginated response for requests
    // without pagination, search, or filters.
    if (!paginationRequested) {
      const issues = await prisma.issue.findMany({
        where: baseWhere,
        orderBy: {
          createdAt: 'desc',
        },
      });

      res.status(200).json({ issues });
      return;
    }

    const currentPage = page ?? 1;
    const pageSize = limit ?? 5;
    const skip = (currentPage - 1) * pageSize;

    // Displayed results use filters, but summary counts remain global.
    const [issues, totalItems, totalTrackedIssues, completedIssues] =
      await Promise.all([
        prisma.issue.findMany({
          where,
          orderBy: {
            createdAt: 'desc',
          },
          skip,
          take: pageSize,
        }),

        prisma.issue.count({ where }),

        prisma.issue.count({
          where: baseWhere,
        }),

        prisma.issue.count({
          where: {
            ...baseWhere,
            personalStatus: 'DONE',
          },
        }),
      ]);

    const totalPages = Math.ceil(totalItems / pageSize);

    res.status(200).json({
      issues,

      pagination: {
        page: currentPage,
        limit: pageSize,
        totalItems,
        totalPages,
      },

      summary: {
        tracked: totalTrackedIssues,
        active: totalTrackedIssues - completedIssues,
        completed: completedIssues,
      },
    });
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

      const issue = await tx.issue.update({
        where: {
          id: issueId,
        },
        data: {
          personalStatus: updateData.personalStatus,
        },
      });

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
    const { url } = req.body as CreateIssueInput;
    const userId = req.session.userId;

    // 1. Parse and validate the provider issue URL.
    let parsedIssue;

    try {
      parsedIssue = parseIssueUrl(url);
    } catch {
      res.status(400).json({
        error: {
          code: 'INVALID_ISSUE_URL',
          message: 'Please provide a valid GitHub or GitLab issue URL.',
        },
      });
      return;
    }

    // 2. Find the repository in the user's workspace.
    const repository = await prisma.repository.findFirst({
      where: {
        userId,
        platform: parsedIssue.platform,
        fullName: {
          equals: parsedIssue.repositoryFullName,
          mode: 'insensitive',
        },
      },
      select: {
        id: true,
      },
    });

    if (!repository) {
      res.status(404).json({
        error: {
          code: 'REPOSITORY_NOT_FOUND',
          message:
            'Add this repository to your workspace before tracking its issues.',
        },
      });
      return;
    }

    // 3. Check whether the issue is already tracked.
    const existingIssue = await prisma.issue.findUnique({
      where: {
        repositoryId_externalId: {
          repositoryId: repository.id,
          externalId: parsedIssue.externalId,
        },
      },
    });

    if (existingIssue) {
      res.status(409).json({
        error: {
          code: 'ISSUE_ALREADY_TRACKED',
          message: 'This issue is already being tracked.',
        },
      });
      return;
    }

    // 4. Fetch authenticated issue information from the provider.
    let providerIssue;

    try {
      providerIssue = await fetchProviderIssue(parsedIssue, userId as string);
    } catch (error) {
      const code = error instanceof Error ? error.message : '';

      if (code === 'GITHUB_PULL_REQUEST_NOT_ISSUE') {
        res.status(400).json({
          error: {
            code: 'PULL_REQUEST_NOT_SUPPORTED',
            message: 'This URL points to a pull request, not an issue.',
          },
        });
        return;
      }

      if (code === 'PROVIDER_ISSUE_NOT_FOUND') {
        res.status(404).json({
          error: {
            code: 'PROVIDER_ISSUE_NOT_FOUND',
            message: 'This issue could not be found or accessed.',
          },
        });
        return;
      }

      if (code === 'GITHUB_NOT_CONNECTED' || code === 'GITLAB_NOT_CONNECTED') {
        res.status(409).json({
          error: {
            code,
            message: `Connect your ${parsedIssue.platform === 'GITHUB' ? 'GitHub' : 'GitLab'} account in Settings to track this issue.`,
          },
        });
        return;
      }

      if (
        code === 'GITHUB_REAUTH_REQUIRED' ||
        code === 'GITLAB_REAUTH_REQUIRED'
      ) {
        res.status(409).json({
          error: {
            code,
            message: `Reconnect your ${parsedIssue.platform === 'GITHUB' ? 'GitHub' : 'GitLab'} account in Settings.`,
          },
        });
        return;
      }

      if (code === 'GITHUB_ACCESS_DENIED' || code === 'GITLAB_ACCESS_DENIED') {
        res.status(403).json({
          error: {
            code,
            message:
              'Your connected account does not have permission to access this issue.',
          },
        });
        return;
      }

      if (code === 'PROVIDER_RATE_LIMITED') {
        res.status(429).json({
          error: {
            code,
            message:
              'The provider API rate limit has been reached. Please try again later.',
          },
        });
        return;
      }

      if (
        code === 'GITHUB_AUTHENTICATION_FAILED' ||
        code === 'GITLAB_AUTHENTICATION_FAILED'
      ) {
        res.status(502).json({
          error: {
            code,
            message:
              'Provider authentication failed. Please reconnect your account in Settings.',
          },
        });
        return;
      }

      console.error('Issue provider fetch failed:', error);

      res.status(502).json({
        error: {
          code: 'PROVIDER_API_ERROR',
          message:
            'Could not retrieve issue information from GitHub or GitLab. Please try again later.',
        },
      });
      return;
    }

    // 5. Save provider metadata and activity together.
    const result = await prisma.$transaction(async (tx) => {
      const issue = await tx.issue.create({
        data: {
          externalId: providerIssue.externalId,
          title: providerIssue.title,
          description: providerIssue.description,
          url: providerIssue.url,
          platformStatus: providerIssue.platformStatus,
          personalStatus: 'TODO',

          labels: providerIssue.labels,
          assignees: providerIssue.assignees,
          authorLogin: providerIssue.authorLogin,
          providerCreatedAt: providerIssue.providerCreatedAt,
          providerUpdatedAt: providerIssue.providerUpdatedAt,
          lastSyncedAt: new Date(),

          repositoryId: repository.id,
        },
      });

      const activity = await tx.activity.create({
        data: {
          userId: userId as string,
          repositoryId: repository.id,
          issueId: issue.id,
          type: 'ISSUE_TRACKED',
          description: `Started tracking issue: ${issue.title}`,
        },
      });

      return { issue, activity };
    });

    res.status(201).json({
      message: 'Issue tracking started',
      ...result,
    });
  } catch (error) {
    next(error);
  }
}

export async function syncIssue(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const issueId = req.params.id as string;
    const userId = req.session.userId;

    // 1. Find the issue and verify ownership.
    const existingIssue = await prisma.issue.findFirst({
      where: {
        id: issueId,
        repository: {
          userId,
        },
      },
      include: {
        repository: {
          select: {
            platform: true,
            fullName: true,
          },
        },
      },
    });

    if (!existingIssue) {
      res.status(404).json({
        error: {
          code: 'ISSUE_NOT_FOUND',
          message: 'Issue not found.',
        },
      });
      return;
    }

    if (!existingIssue.externalId || !existingIssue.url) {
      res.status(400).json({
        error: {
          code: 'ISSUE_SYNC_UNAVAILABLE',
          message: 'This issue cannot be synchronized.',
        },
      });
      return;
    }

    // 2. Parse its original provider URL.
    const parsedIssue = parseIssueUrl(existingIssue.url);

    if (
      parsedIssue.platform !== existingIssue.repository.platform ||
      parsedIssue.externalId !== existingIssue.externalId
    ) {
      res.status(400).json({
        error: {
          code: 'ISSUE_SYNC_INVALID',
          message: 'The stored issue information is invalid.',
        },
      });
      return;
    }

    // 3. Fetch the latest provider information.
    let providerIssue;

    try {
      providerIssue = await fetchProviderIssue(parsedIssue, userId as string);
    } catch (error) {
      const code = error instanceof Error ? error.message : '';

      if (code === 'PROVIDER_ISSUE_NOT_FOUND') {
        res.status(404).json({
          error: {
            code,
            message:
              'This issue could not be found or accessed. Your tracked record has been preserved.',
          },
        });
        return;
      }

      if (
        code === 'GITHUB_NOT_CONNECTED' ||
        code === 'GITLAB_NOT_CONNECTED' ||
        code === 'GITHUB_REAUTH_REQUIRED' ||
        code === 'GITLAB_REAUTH_REQUIRED'
      ) {
        res.status(409).json({
          error: {
            code,
            message: 'Reconnect your provider account in Settings.',
          },
        });
        return;
      }

      if (code === 'GITHUB_ACCESS_DENIED' || code === 'GITLAB_ACCESS_DENIED') {
        res.status(403).json({
          error: {
            code,
            message:
              'Your connected account does not have permission to access this issue.',
          },
        });
        return;
      }

      if (code === 'PROVIDER_RATE_LIMITED') {
        res.status(429).json({
          error: {
            code,
            message: 'Provider API rate limit reached. Try again later.',
          },
        });
        return;
      }

      if (
        code === 'GITHUB_AUTHENTICATION_FAILED' ||
        code === 'GITLAB_AUTHENTICATION_FAILED'
      ) {
        res.status(502).json({
          error: {
            code,
            message: 'Provider authentication failed. Reconnect your account.',
          },
        });
        return;
      }

      console.error('Issue synchronization failed:', error);

      res.status(502).json({
        error: {
          code: 'PROVIDER_API_ERROR',
          message: 'Could not synchronize this issue. Please try again later.',
        },
      });
      return;
    }

    // 4. Update provider metadata only.
    const issue = await prisma.issue.update({
      where: {
        id: existingIssue.id,
      },
      data: {
        title: providerIssue.title,
        description: providerIssue.description,
        url: providerIssue.url,
        platformStatus: providerIssue.platformStatus,
        labels: providerIssue.labels,
        assignees: providerIssue.assignees,
        authorLogin: providerIssue.authorLogin,
        providerCreatedAt: providerIssue.providerCreatedAt,
        providerUpdatedAt: providerIssue.providerUpdatedAt,
        lastSyncedAt: new Date(),
      },
    });

    res.status(200).json({
      message: 'Issue synchronized successfully.',
      issue,
    });
  } catch (error) {
    next(error);
  }
}
