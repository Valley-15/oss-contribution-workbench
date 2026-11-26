import type { Request, Response, NextFunction } from 'express';
import { prisma } from '../lib/prisma.js';
import type {
  CreateIssueInput,
  IssuePaginationInput,
  UpdateIssueInput,
} from '../validation/issues.js';

type ParsedIssueUrl = {
  platform: 'GITHUB' | 'GITLAB';
  repositoryFullName: string;
  externalId: string;
  apiUrl: string;
  issueUrl: string;
};

type ProviderIssue = {
  title: string;
  description: string | null;
  platformStatus: string;
  url: string;
};

function parseIssueUrl(value: string): ParsedIssueUrl | null {
  try {
    const parsedUrl = new URL(value);
    const hostname = parsedUrl.hostname.toLowerCase();

    if (
      parsedUrl.protocol !== 'https:' ||
      parsedUrl.port ||
      parsedUrl.username ||
      parsedUrl.password
    ) {
      return null;
    }

    const segments = parsedUrl.pathname
      .split('/')
      .filter(Boolean)
      .map((segment) => decodeURIComponent(segment));

    // GitHub: /owner/repository/issues/123
    if (hostname === 'github.com') {
      if (
        segments.length !== 4 ||
        segments[2].toLowerCase() !== 'issues' ||
        !/^\d+$/.test(segments[3])
      ) {
        return null;
      }

      const [owner, repository, , issueNumber] = segments;

      if (!owner || !repository || Number(issueNumber) < 1) {
        return null;
      }

      return {
        platform: 'GITHUB',
        repositoryFullName: `${owner}/${repository}`,
        externalId: issueNumber,
        apiUrl: `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repository)}/issues/${issueNumber}`,
        issueUrl: parsedUrl.toString(),
      };
    }

    // GitLab: /group/project/-/issues/123
    // Also supports nested groups.
    if (hostname === 'gitlab.com') {
      const separatorIndex = segments.findIndex((segment) => segment === '-');

      if (
        separatorIndex < 1 ||
        segments[separatorIndex + 1]?.toLowerCase() !== 'issues' ||
        !/^\d+$/.test(segments[separatorIndex + 2] ?? '') ||
        segments.length !== separatorIndex + 3
      ) {
        return null;
      }

      const repositoryFullName = segments.slice(0, separatorIndex).join('/');

      const issueNumber = segments[separatorIndex + 2];

      if (!repositoryFullName || Number(issueNumber) < 1) {
        return null;
      }

      return {
        platform: 'GITLAB',
        repositoryFullName,
        externalId: issueNumber,
        apiUrl: `https://gitlab.com/api/v4/projects/${encodeURIComponent(repositoryFullName)}/issues/${issueNumber}`,
        issueUrl: parsedUrl.toString(),
      };
    }

    return null;
  } catch {
    return null;
  }
}

async function fetchProviderIssue(
  parsedIssue: ParsedIssueUrl,
): Promise<ProviderIssue | null> {
  const response = await fetch(parsedIssue.apiUrl, {
    headers:
      parsedIssue.platform === 'GITHUB'
        ? {
            Accept: 'application/vnd.github+json',
            'X-GitHub-Api-Version': '2022-11-28',
          }
        : {},
  });

  if (!response.ok) {
    throw new Error(`PROVIDER_API_${response.status}`);
  }

  const data = await response.json();

  if (typeof data.title !== 'string' || typeof data.state !== 'string') {
    throw new Error('INVALID_PROVIDER_RESPONSE');
  }

  // GitHub's Issues API also returns pull requests.
  if (parsedIssue.platform === 'GITHUB' && data.pull_request) {
    return null;
  }

  return {
    title: data.title,
    description:
      typeof data.body === 'string'
        ? data.body
        : typeof data.description === 'string'
          ? data.description
          : null,
    platformStatus: data.state,
    url:
      typeof data.html_url === 'string'
        ? data.html_url
        : typeof data.web_url === 'string'
          ? data.web_url
          : parsedIssue.issueUrl,
  };
}

export async function getIssues(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const query = res.locals.validatedQuery as IssuePaginationInput;
    const { page, limit } = query;

    const paginationRequested =
      req.query.page !== undefined || req.query.limit !== undefined;

    const where = {
      repository: {
        userId: req.session.userId,
      },
    };

    // Preserve existing behaviour for requests without pagination.
    if (!paginationRequested) {
      const issues = await prisma.issue.findMany({
        where,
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

    // Fetch the requested page and calculate metrics across ALL issues.
    const [issues, totalItems, completedIssues] = await Promise.all([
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
        where: {
          ...where,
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
        tracked: totalItems,
        active: totalItems - completedIssues,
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

    // 1. Parse and validate the public issue URL.
    const parsedIssue = parseIssueUrl(url);

    if (!parsedIssue) {
      res.status(400).json({
        error: {
          code: 'INVALID_ISSUE_URL',
          message: 'Please provide a valid public GitHub or GitLab issue URL.',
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

    // 4. Fetch issue information from GitHub or GitLab.
    let providerIssue: ProviderIssue | null;

    try {
      providerIssue = await fetchProviderIssue(parsedIssue);
    } catch (error) {
      const message = error instanceof Error ? error.message : '';

      if (message === 'PROVIDER_API_404') {
        res.status(404).json({
          error: {
            code: 'PROVIDER_ISSUE_NOT_FOUND',
            message: 'This issue could not be found on GitHub or GitLab.',
          },
        });
        return;
      }

      res.status(502).json({
        error: {
          code: 'PROVIDER_API_ERROR',
          message:
            'Could not retrieve issue information from GitHub or GitLab. Please try again later.',
        },
      });
      return;
    }

    if (!providerIssue) {
      res.status(400).json({
        error: {
          code: 'PULL_REQUEST_NOT_SUPPORTED',
          message: 'This URL points to a pull request, not an issue.',
        },
      });
      return;
    }

    // 5. Save the issue and its activity together.
    const result = await prisma.$transaction(async (tx) => {
      const issue = await tx.issue.create({
        data: {
          externalId: parsedIssue.externalId,
          title: providerIssue.title,
          description: providerIssue.description,
          url: providerIssue.url,
          platformStatus: providerIssue.platformStatus,
          personalStatus: 'TODO',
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
