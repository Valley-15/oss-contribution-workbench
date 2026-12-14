import type {
  ParsedPullRequestUrl,
  ProviderPullRequest,
  PullRequestFetchOptions,
  PullRequestProviderAdapter,
  PullRequestReviewStatus,
} from './types.js';

import { getValidGitHubAccessToken } from '../github-token.service.js';

import {
  GitHubApiError,
  requestGitHub,
  paginateGitHub,
} from '../github-api.service.js';

type GitHubPullRequest = {
  number: number;
  title: string;
  body: string | null;
  html_url: string;
  state: 'open' | 'closed';
  draft: boolean;
  created_at: string;
  updated_at: string;
  closed_at: string | null;
  merged_at: string | null;
  user: {
    login: string;
    id?: number;
  } | null;
  labels: Array<{
    name: string;
  }>;
  requested_reviewers: Array<{
    login: string;
  }>;
  head: {
    ref: string;
    repo: {
      full_name: string;
    } | null;
  };
  base: {
    ref: string;
  };
};

type GitHubReview = {
  id: number;
  state: string;
  submitted_at: string | null;
  user: {
    login: string;
  } | null;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function parseDate(value: string | null | undefined): Date | null {
  if (!value) {
    return null;
  }

  const date = new Date(value);

  return Number.isNaN(date.getTime()) ? null : date;
}

function mapGitHubApiError(error: unknown): never {
  if (!(error instanceof GitHubApiError)) {
    throw error;
  }

  switch (error.code) {
    case 'NOT_FOUND':
      throw new Error('PROVIDER_PR_NOT_FOUND');

    case 'UNAUTHORIZED':
      throw new Error('GITHUB_AUTHENTICATION_FAILED');

    case 'FORBIDDEN':
      throw new Error('GITHUB_ACCESS_DENIED');

    case 'RATE_LIMITED':
      throw new Error('PROVIDER_RATE_LIMITED');

    case 'INVALID_RESPONSE':
      throw new Error('INVALID_PROVIDER_RESPONSE');

    default:
      throw new Error('PROVIDER_API_ERROR');
  }
}

function calculateReviewStatus(
  reviews: GitHubReview[],
): PullRequestReviewStatus {
  // Keep only the latest review from each reviewer.
  const latestReviews = new Map<string, GitHubReview>();

  for (const review of reviews) {
    const reviewer = review.user?.login;

    if (!reviewer) {
      continue;
    }

    const existingReview = latestReviews.get(reviewer);

    const reviewTime = review.submitted_at
      ? new Date(review.submitted_at).getTime()
      : 0;

    const existingTime = existingReview?.submitted_at
      ? new Date(existingReview.submitted_at).getTime()
      : -1;

    if (!existingReview || reviewTime >= existingTime) {
      latestReviews.set(reviewer, review);
    }
  }

  const currentReviews = [...latestReviews.values()].filter(
    (review) => review.state !== 'DISMISSED',
  );

  // A formal request for changes takes precedence.
  if (currentReviews.some((review) => review.state === 'CHANGES_REQUESTED')) {
    return 'CHANGES_REQUESTED';
  }

  // Otherwise, check for an approval.
  if (currentReviews.some((review) => review.state === 'APPROVED')) {
    return 'APPROVED';
  }

  // A submitted general review means the PR has received comments.
  if (currentReviews.some((review) => review.state === 'COMMENTED')) {
    return 'COMMENTED';
  }

  return 'PENDING';
}

function isGitHubPullRequest(value: unknown): value is GitHubPullRequest {
  if (!isRecord(value)) {
    return false;
  }

  return (
    typeof value.number === 'number' &&
    typeof value.title === 'string' &&
    (typeof value.body === 'string' || value.body === null) &&
    typeof value.html_url === 'string' &&
    (value.state === 'open' || value.state === 'closed') &&
    typeof value.draft === 'boolean' &&
    typeof value.created_at === 'string' &&
    typeof value.updated_at === 'string' &&
    (typeof value.closed_at === 'string' || value.closed_at === null) &&
    (typeof value.merged_at === 'string' || value.merged_at === null) &&
    (value.user === null ||
      (isRecord(value.user) &&
        typeof value.user.login === 'string' &&
        (value.user.id === undefined ||
          (typeof value.user.id === 'number' &&
            Number.isSafeInteger(value.user.id) &&
            value.user.id > 0)))) &&
    Array.isArray(value.labels) &&
    value.labels.every(
      (label) => isRecord(label) && typeof label.name === 'string',
    ) &&
    Array.isArray(value.requested_reviewers) &&
    value.requested_reviewers.every(
      (reviewer) => isRecord(reviewer) && typeof reviewer.login === 'string',
    ) &&
    isRecord(value.head) &&
    typeof value.head.ref === 'string' &&
    (value.head.repo === null ||
      (isRecord(value.head.repo) &&
        typeof value.head.repo.full_name === 'string')) &&
    isRecord(value.base) &&
    typeof value.base.ref === 'string'
  );
}

function parseGitHubReviews(value: unknown): GitHubReview[] {
  if (!Array.isArray(value)) {
    throw new Error('INVALID_PROVIDER_RESPONSE');
  }

  return value.map((item): GitHubReview => {
    if (
      !isRecord(item) ||
      typeof item.id !== 'number' ||
      typeof item.state !== 'string' ||
      (typeof item.submitted_at !== 'string' && item.submitted_at !== null) ||
      (item.user !== null &&
        (!isRecord(item.user) || typeof item.user.login !== 'string'))
    ) {
      throw new Error('INVALID_PROVIDER_RESPONSE');
    }

    return {
      id: item.id,
      state: item.state,
      submitted_at: item.submitted_at,
      user:
        item.user === null
          ? null
          : { login: (item.user as { login: string }).login },
    };
  });
}

async function fetchAllGitHubReviews(
  owner: string,
  repository: string,
  pullRequestNumber: string,
  accessToken: string,
  userId: string,
  options?: PullRequestFetchOptions,
): Promise<GitHubReview[]> {
  const reviewPath =
    `/repos/${encodeURIComponent(owner)}` +
    `/${encodeURIComponent(repository)}` +
    `/pulls/${pullRequestNumber}/reviews?per_page=100`;

  try {
    const reviews = await paginateGitHub<unknown>(
      reviewPath,
      {
        accessToken,
        userId,
        forceRefresh: options?.forceRefresh,
      },
      20,
    );

    return parseGitHubReviews(reviews);
  } catch (error) {
    mapGitHubApiError(error);
  }
}

export const githubProvider: PullRequestProviderAdapter = {
  async fetchPullRequest(
    parsedUrl: ParsedPullRequestUrl,
    userId: string,
    options?: PullRequestFetchOptions,
  ): Promise<ProviderPullRequest> {
    const [owner, repository] = parsedUrl.repositoryFullName.split('/');

    if (
      parsedUrl.platform !== 'GITHUB' ||
      !owner ||
      !repository ||
      !/^\d+$/.test(parsedUrl.externalId)
    ) {
      throw new Error('INVALID_PULL_REQUEST_URL');
    }

    const accessToken = await getValidGitHubAccessToken(userId);

    const encodedOwner = encodeURIComponent(owner);
    const encodedRepository = encodeURIComponent(repository);

    const pullRequestPath =
      `/repos/${encodedOwner}/${encodedRepository}` +
      `/pulls/${parsedUrl.externalId}`;

    let pullRequestData: unknown;

    try {
      const response = await requestGitHub<unknown>(pullRequestPath, {
        accessToken,
        userId,
        forceRefresh: options?.forceRefresh,
      });

      if (response.data === null) {
        throw new Error('INVALID_PROVIDER_RESPONSE');
      }

      pullRequestData = response.data;
    } catch (error) {
      mapGitHubApiError(error);
    }

    if (!isGitHubPullRequest(pullRequestData)) {
      throw new Error('INVALID_PROVIDER_RESPONSE');
    }

    // Fetch the actual review history separately.
    const reviews = await fetchAllGitHubReviews(
      owner,
      repository,
      parsedUrl.externalId,
      accessToken,
      userId,
      options,
    );

    const platformStatus =
      pullRequestData.merged_at !== null
        ? 'MERGED'
        : pullRequestData.state === 'closed'
          ? 'CLOSED'
          : 'OPEN';

    // Include both currently requested reviewers and people
    // who have already submitted a review.
    const reviewerLogins = new Map<string, string>();

    for (const reviewer of pullRequestData.requested_reviewers) {
      reviewerLogins.set(reviewer.login.toLowerCase(), reviewer.login);
    }

    for (const review of reviews) {
      const login = review.user?.login;

      if (login) {
        reviewerLogins.set(login.toLowerCase(), login);
      }
    }

    return {
      externalId: String(pullRequestData.number),
      title: pullRequestData.title,
      description: pullRequestData.body,
      url: pullRequestData.html_url,

      platformStatus,
      reviewStatus: calculateReviewStatus(reviews),

      authorLogin: pullRequestData.user?.login ?? null,
      authorProviderId:
        pullRequestData.user?.id != null
          ? String(pullRequestData.user.id)
          : null,

      labels: pullRequestData.labels.map((label) => label.name),
      reviewers: [...reviewerLogins.values()],

      headRepositoryFullName: pullRequestData.head.repo?.full_name ?? null,
      headBranch: pullRequestData.head.ref,
      baseBranch: pullRequestData.base.ref,

      isDraft: pullRequestData.draft,

      providerCreatedAt: parseDate(pullRequestData.created_at),
      providerUpdatedAt: parseDate(pullRequestData.updated_at),
      mergedAt: parseDate(pullRequestData.merged_at),
      closedAt: parseDate(pullRequestData.closed_at),
    };
  },
};
