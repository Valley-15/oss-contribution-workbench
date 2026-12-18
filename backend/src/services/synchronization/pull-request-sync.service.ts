import { prisma } from '../../lib/prisma.js';
import { AppError } from '../../lib/app-error.js';
import {
  fetchProviderPullRequest,
  parsePullRequestUrl,
} from '../pull-requests/index.js';

export async function synchronizePullRequest(
  pullRequestId: string,
  userId: string,
) {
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
      providerUpdatedAt: true,
      repository: {
        select: {
          fullName: true,
          platform: true,
        },
      },
    },
  });

  if (!existingPullRequest) {
    throw new AppError(
      404,
      'PULL_REQUEST_NOT_FOUND',
      'Pull request not found.',
    );
  }

  if (!existingPullRequest.url || !existingPullRequest.externalId) {
    throw new AppError(
      409,
      'PULL_REQUEST_SYNC_UNAVAILABLE',
      'This pull request is missing provider information required for synchronization.',
    );
  }

  const parsedUrl = parsePullRequestUrl(existingPullRequest.url);

  if (
    parsedUrl.platform !== existingPullRequest.repository.platform ||
    parsedUrl.repositoryFullName.toLowerCase() !==
      existingPullRequest.repository.fullName.toLowerCase() ||
    parsedUrl.externalId !== existingPullRequest.externalId
  ) {
    throw new AppError(
      409,
      'PULL_REQUEST_SYNC_UNAVAILABLE',
      'The stored provider information does not match this pull request.',
    );
  }

  let providerData;

  try {
    providerData = await fetchProviderPullRequest(parsedUrl, userId, {
      forceRefresh: true,
    });
  } catch (error) {
    const errorType = error instanceof Error ? error.name : 'UnknownError';
    const errorMessage =
      error instanceof Error ? error.message : 'Non-Error value thrown';

    console.error('[PR SYNC DIAGNOSTIC]', {
      stage: 'provider-fetch',
      platform: parsedUrl.platform,
      errorType,
      errorMessage,
    });

    const code = errorMessage;

    switch (code) {
      case 'PROVIDER_PR_NOT_FOUND':
        throw new AppError(404, code, 'The pull request could not be found.');

      case 'GITHUB_AUTHENTICATION_FAILED':
        throw new AppError(
          401,
          code,
          'GitHub authentication failed. Please reconnect your account.',
        );

      case 'GITHUB_ACCESS_DENIED':
        throw new AppError(
          403,
          code,
          'Your connected GitHub account cannot access this pull request.',
        );

      case 'GITLAB_AUTHENTICATION_FAILED':
        throw new AppError(
          401,
          code,
          'GitLab authentication failed. Please reconnect your account.',
        );

      case 'GITLAB_ACCESS_DENIED':
        throw new AppError(
          403,
          code,
          'Your connected GitLab account cannot access this merge request.',
        );

      case 'GITLAB account is not connected.':
      case 'GitLab account is not connected.':
        throw new AppError(
          409,
          'GITLAB_NOT_CONNECTED',
          'Connect your GitLab account before synchronizing this merge request.',
        );

      case 'PROVIDER_RATE_LIMITED':
        throw new AppError(
          429,
          code,
          'The provider API rate limit has been reached. Please try again later.',
        );

      case 'PROVIDER_REVIEW_LIMIT_EXCEEDED':
        throw new AppError(
          502,
          code,
          'The provider returned too much review history to process.',
        );

      case 'INVALID_PROVIDER_RESPONSE':
        throw new AppError(
          502,
          code,
          'The provider returned an unexpected response.',
        );

      case 'PROVIDER_API_ERROR':
        throw new AppError(
          502,
          code,
          'Unable to retrieve pull request information from the provider.',
        );

      default:
        throw error;
    }
  }

  // Update provider-controlled fields only.
  // workflowStatus is intentionally preserved.
  // Older provider responses must not overwrite newer database data.

  const updateData = {
    title: providerData.title,
    description: providerData.description,
    url: providerData.url,

    platformStatus: providerData.platformStatus,
    reviewStatus: providerData.reviewStatus,

    authorLogin: providerData.authorLogin,
    ...(providerData.authorProviderId
      ? { authorProviderId: providerData.authorProviderId }
      : {}),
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
  };

  if (providerData.providerUpdatedAt) {
    await prisma.pullRequest.updateMany({
      where: {
        id: existingPullRequest.id,
        OR: [
          { providerUpdatedAt: null },
          {
            providerUpdatedAt: {
              lte: providerData.providerUpdatedAt,
            },
          },
        ],
      },
      data: updateData,
    });
  } else if (!existingPullRequest.providerUpdatedAt) {
    await prisma.pullRequest.update({
      where: {
        id: existingPullRequest.id,
      },
      data: updateData,
    });
  }

  return prisma.pullRequest.findUniqueOrThrow({
    where: {
      id: existingPullRequest.id,
    },
  });
}
