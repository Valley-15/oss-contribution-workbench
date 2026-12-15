import { prisma } from '../../lib/prisma.js';
import { logSanitizedError } from '../../lib/safe-error-logger.js';
import { AppError } from '../../lib/app-error.js';
import { fetchProviderIssue, parseIssueUrl } from '../issues/index.js';

export async function synchronizeIssue(issueId: string, userId: string) {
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
    throw new AppError(404, 'ISSUE_NOT_FOUND', 'Issue not found.');
  }

  if (!existingIssue.externalId || !existingIssue.url) {
    throw new AppError(
      400,
      'ISSUE_SYNC_UNAVAILABLE',
      'This issue cannot be synchronized.',
    );
  }

  // 2. Parse and validate the original provider URL.
  const parsedIssue = parseIssueUrl(existingIssue.url);

  if (
    parsedIssue.platform !== existingIssue.repository.platform ||
    parsedIssue.externalId !== existingIssue.externalId
  ) {
    throw new AppError(
      400,
      'ISSUE_SYNC_INVALID',
      'The stored issue information is invalid.',
    );
  }

  // 3. Fetch the latest provider information.
  let providerIssue;

  try {
    providerIssue = await fetchProviderIssue(parsedIssue, userId, {
      forceRefresh: true,
    });
  } catch (error) {
    const code = error instanceof Error ? error.message : '';

    if (code === 'PROVIDER_ISSUE_NOT_FOUND') {
      throw new AppError(
        404,
        code,
        'This issue could not be found or accessed. Your tracked record has been preserved.',
      );
    }

    if (
      code === 'GITHUB_NOT_CONNECTED' ||
      code === 'GITLAB_NOT_CONNECTED' ||
      code === 'GITHUB_REAUTH_REQUIRED' ||
      code === 'GITLAB_REAUTH_REQUIRED'
    ) {
      throw new AppError(
        409,
        code,
        'Reconnect your provider account in Settings.',
      );
    }

    if (code === 'GITHUB_ACCESS_DENIED' || code === 'GITLAB_ACCESS_DENIED') {
      throw new AppError(
        403,
        code,
        'Your connected account does not have permission to access this issue.',
      );
    }

    if (code === 'PROVIDER_RATE_LIMITED') {
      throw new AppError(
        429,
        code,
        'Provider API rate limit reached. Try again later.',
      );
    }

    if (
      code === 'GITHUB_AUTHENTICATION_FAILED' ||
      code === 'GITLAB_AUTHENTICATION_FAILED'
    ) {
      throw new AppError(
        502,
        code,
        'Provider authentication failed. Reconnect your account.',
      );
    }

    logSanitizedError('Issue synchronization failed:', error);

    throw new AppError(
      502,
      'PROVIDER_API_ERROR',
      'Could not synchronize this issue. Please try again later.',
    );
  }

  // 4. Update provider metadata only.
  // personalStatus is intentionally preserved.
  if (providerIssue.providerUpdatedAt) {
    await prisma.issue.updateMany({
      where: {
        id: existingIssue.id,
        OR: [
          { providerUpdatedAt: null },
          {
            providerUpdatedAt: {
              lte: providerIssue.providerUpdatedAt,
            },
          },
        ],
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
  } else if (!existingIssue.providerUpdatedAt) {
    await prisma.issue.update({
      where: { id: existingIssue.id },
      data: {
        title: providerIssue.title,
        description: providerIssue.description,
        url: providerIssue.url,
        platformStatus: providerIssue.platformStatus,
        labels: providerIssue.labels,
        assignees: providerIssue.assignees,
        authorLogin: providerIssue.authorLogin,
        providerCreatedAt: providerIssue.providerCreatedAt,
        providerUpdatedAt: null,
        lastSyncedAt: new Date(),
      },
    });
  }

  return prisma.issue.findUniqueOrThrow({
    where: { id: existingIssue.id },
  });
}
