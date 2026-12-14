import type {
  ParsedPullRequestUrl,
  ProviderPullRequest,
  PullRequestProviderAdapter,
  PullRequestReviewStatus,
} from './types.js';

import { getValidGitLabAccessToken } from '../gitlab-token.service.js';
import { GitLabApiError, requestGitLab } from '../gitlab-api.service.js';

type GitLabMergeRequest = {
  iid: number;
  title: string;
  description: string | null;
  web_url: string;
  state: 'opened' | 'closed' | 'locked' | 'merged';
  draft?: boolean;
  work_in_progress?: boolean;
  created_at: string;
  updated_at: string;
  closed_at: string | null;
  merged_at: string | null;
  author: {
    username: string;
    id?: number;
  } | null;
  labels: string[];
  reviewers: Array<{
    username: string;
  }>;
  source_project: {
    path_with_namespace: string;
  } | null;
  source_branch: string;
  target_branch: string;
};

type GitLabApprovalResponse = {
  approved_by: Array<{
    user: {
      id: number;
      username: string;
    };
    approved_at?: string;
  }>;
};

type GitLabDiscussion = {
  notes: Array<{
    system: boolean;
  }>;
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

async function fetchGitLabJson(
  path: string,
  accessToken: string,
  userId: string,
  options: {
    forceRefresh?: boolean;
    cacheTtlMs?: number;
  } = {},
): Promise<unknown> {
  try {
    return await requestGitLab<unknown>(path, {
      accessToken,
      userId,
      forceRefresh: options.forceRefresh,
      cacheTtlMs: options.cacheTtlMs,
    });
  } catch (error) {
    if (!(error instanceof GitLabApiError)) {
      throw new Error('PROVIDER_API_ERROR', { cause: error });
    }

    let message: string;

    switch (error.code) {
      case 'NOT_FOUND':
        message = 'PROVIDER_PR_NOT_FOUND';
        break;

      case 'UNAUTHORIZED':
        message = 'GITLAB_AUTHENTICATION_FAILED';
        break;

      case 'FORBIDDEN':
        message = 'GITLAB_ACCESS_DENIED';
        break;

      case 'RATE_LIMITED':
        message = 'PROVIDER_RATE_LIMITED';
        break;

      case 'INVALID_RESPONSE':
        message = 'INVALID_PROVIDER_RESPONSE';
        break;

      default:
        message = 'PROVIDER_API_ERROR';
    }

    throw new Error(message, { cause: error });
  }
}

function isGitLabMergeRequest(value: unknown): value is GitLabMergeRequest {
  if (!isRecord(value)) {
    return false;
  }

  return (
    typeof value.iid === 'number' &&
    typeof value.title === 'string' &&
    (typeof value.description === 'string' || value.description === null) &&
    typeof value.web_url === 'string' &&
    ['opened', 'closed', 'locked', 'merged'].includes(String(value.state)) &&
    typeof value.created_at === 'string' &&
    typeof value.updated_at === 'string' &&
    (value.draft === undefined || typeof value.draft === 'boolean') &&
    (value.work_in_progress === undefined ||
      typeof value.work_in_progress === 'boolean') &&
    (typeof value.closed_at === 'string' || value.closed_at === null) &&
    (typeof value.merged_at === 'string' || value.merged_at === null) &&
    (value.author === null ||
      (isRecord(value.author) &&
        typeof value.author.username === 'string' &&
        (value.author.id === undefined ||
          (typeof value.author.id === 'number' &&
            Number.isSafeInteger(value.author.id) &&
            value.author.id > 0)))) &&
    Array.isArray(value.labels) &&
    value.labels.every((label) => typeof label === 'string') &&
    Array.isArray(value.reviewers) &&
    value.reviewers.every(
      (reviewer) => isRecord(reviewer) && typeof reviewer.username === 'string',
    ) &&
    (value.source_project === null ||
      (isRecord(value.source_project) &&
        typeof value.source_project.path_with_namespace === 'string')) &&
    typeof value.source_branch === 'string' &&
    typeof value.target_branch === 'string'
  );
}

function parseApprovalResponse(value: unknown): GitLabApprovalResponse {
  if (!isRecord(value) || !Array.isArray(value.approved_by)) {
    throw new Error('INVALID_PROVIDER_RESPONSE');
  }

  const approvedBy = value.approved_by.map((item) => {
    if (
      !isRecord(item) ||
      !isRecord(item.user) ||
      typeof item.user.id !== 'number' ||
      typeof item.user.username !== 'string'
    ) {
      throw new Error('INVALID_PROVIDER_RESPONSE');
    }

    return {
      user: {
        id: item.user.id,
        username: item.user.username,
      },
      approved_at:
        typeof item.approved_at === 'string' ? item.approved_at : undefined,
    };
  });

  return { approved_by: approvedBy };
}

async function hasGitLabDiscussions(
  projectPath: string,
  mergeRequestIid: string,
  accessToken: string,
  userId: string,
  forceRefresh = false,
): Promise<boolean> {
  const discussions: GitLabDiscussion[] = [];

  for (let page = 1; page <= 20; page += 1) {
    const path =
      `/projects/${encodeURIComponent(projectPath)}` +
      `/merge_requests/${mergeRequestIid}/discussions` +
      `?per_page=100&page=${page}`;

    const response = await fetchGitLabJson(path, accessToken, userId, {
      forceRefresh,
      cacheTtlMs: 30_000,
    });

    if (!Array.isArray(response)) {
      throw new Error('INVALID_PROVIDER_RESPONSE');
    }

    const pageDiscussions = response.map((item): GitLabDiscussion => {
      if (!isRecord(item) || !Array.isArray(item.notes)) {
        throw new Error('INVALID_PROVIDER_RESPONSE');
      }

      const notes = item.notes.map((note) => {
        if (!isRecord(note) || typeof note.system !== 'boolean') {
          throw new Error('INVALID_PROVIDER_RESPONSE');
        }

        return { system: note.system };
      });

      return { notes };
    });

    discussions.push(...pageDiscussions);

    if (pageDiscussions.length < 100) {
      return discussions.some((discussion) =>
        discussion.notes.some((note) => !note.system),
      );
    }
  }

  throw new Error('PROVIDER_REVIEW_LIMIT_EXCEEDED');
}

async function calculateGitLabReviewStatus(
  projectPath: string,
  mergeRequestIid: string,
  accessToken: string,
  userId: string,
  forceRefresh = false,
): Promise<PullRequestReviewStatus> {
  const approvalsPath =
    `/projects/${encodeURIComponent(projectPath)}` +
    `/merge_requests/${mergeRequestIid}/approvals`;

  const approvalData = await fetchGitLabJson(
    approvalsPath,
    accessToken,
    userId,
    {
      forceRefresh,
      cacheTtlMs: 30_000,
    },
  );

  const approvals = parseApprovalResponse(approvalData);

  // Only an actual recorded approval counts as APPROVED.
  if (approvals.approved_by.length > 0) {
    return 'APPROVED';
  }

  // Ordinary discussion comments are not formal approvals.
  if (
    await hasGitLabDiscussions(
      projectPath,
      mergeRequestIid,
      accessToken,
      userId,
      forceRefresh,
    )
  ) {
    return 'COMMENTED';
  }

  return 'PENDING';
}

export const gitlabProvider: PullRequestProviderAdapter = {
  async fetchPullRequest(
    parsedUrl: ParsedPullRequestUrl,
    userId: string,
    options?: { forceRefresh?: boolean },
  ): Promise<ProviderPullRequest> {
    if (
      parsedUrl.platform !== 'GITLAB' ||
      !parsedUrl.repositoryFullName ||
      !/^[1-9]\d*$/.test(parsedUrl.externalId)
    ) {
      throw new Error('INVALID_PULL_REQUEST_URL');
    }

    const accessToken = await getValidGitLabAccessToken(userId);

    const encodedProjectPath = encodeURIComponent(parsedUrl.repositoryFullName);

    const mergeRequestPath =
      `/projects/${encodedProjectPath}` +
      `/merge_requests/${parsedUrl.externalId}`;

    const mergeRequestData = await fetchGitLabJson(
      mergeRequestPath,
      accessToken,
      userId,
      {
        forceRefresh: options?.forceRefresh,
        cacheTtlMs: 60_000,
      },
    );

    if (!isGitLabMergeRequest(mergeRequestData)) {
      throw new Error('INVALID_PROVIDER_RESPONSE');
    }

    const reviewStatus = await calculateGitLabReviewStatus(
      parsedUrl.repositoryFullName,
      parsedUrl.externalId,
      accessToken,
      userId,
      options?.forceRefresh,
    );
    const platformStatus =
      mergeRequestData.merged_at !== null || mergeRequestData.state === 'merged'
        ? 'MERGED'
        : mergeRequestData.state === 'closed'
          ? 'CLOSED'
          : 'OPEN';

    return {
      externalId: String(mergeRequestData.iid),
      title: mergeRequestData.title,
      description: mergeRequestData.description,
      url: mergeRequestData.web_url,

      platformStatus,
      reviewStatus,

      authorLogin: mergeRequestData.author?.username ?? null,
      authorProviderId:
        mergeRequestData.author?.id != null
          ? String(mergeRequestData.author.id)
          : null,

      labels: mergeRequestData.labels,
      reviewers: mergeRequestData.reviewers.map(
        (reviewer) => reviewer.username,
      ),

      headRepositoryFullName:
        mergeRequestData.source_project?.path_with_namespace ?? null,
      headBranch: mergeRequestData.source_branch,
      baseBranch: mergeRequestData.target_branch,

      isDraft:
        mergeRequestData.draft ?? mergeRequestData.work_in_progress ?? false,

      providerCreatedAt: parseDate(mergeRequestData.created_at),
      providerUpdatedAt: parseDate(mergeRequestData.updated_at),
      mergedAt: parseDate(mergeRequestData.merged_at),
      closedAt: parseDate(mergeRequestData.closed_at),
    };
  },
};
