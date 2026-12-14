import type {
  IssueProviderAdapter,
  ParsedIssueUrl,
  ProviderIssue,
} from './types.js';

import { getValidGitLabAccessToken } from '../gitlab-token.service.js';
import { GitLabApiError, requestGitLab } from '../gitlab-api.service.js';

type GitLabIssue = {
  iid: number;
  title: string;
  description: string | null;
  web_url: string;
  state: 'opened' | 'closed' | 'locked';
  created_at: string;
  updated_at: string;
  author: {
    username: string;
  } | null;
  labels: string[];
  assignees: Array<{
    username: string;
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

function isGitLabIssue(value: unknown): value is GitLabIssue {
  if (!isRecord(value)) {
    return false;
  }

  return (
    typeof value.iid === 'number' &&
    typeof value.title === 'string' &&
    (typeof value.description === 'string' || value.description === null) &&
    typeof value.web_url === 'string' &&
    ['opened', 'closed', 'locked'].includes(String(value.state)) &&
    typeof value.created_at === 'string' &&
    typeof value.updated_at === 'string' &&
    (value.author === null ||
      (isRecord(value.author) && typeof value.author.username === 'string')) &&
    Array.isArray(value.labels) &&
    value.labels.every((label) => typeof label === 'string') &&
    Array.isArray(value.assignees) &&
    value.assignees.every(
      (assignee) => isRecord(assignee) && typeof assignee.username === 'string',
    )
  );
}

function mapGitLabApiError(error: GitLabApiError): Error {
  switch (error.code) {
    case 'NOT_FOUND':
      return new Error('PROVIDER_ISSUE_NOT_FOUND');

    case 'UNAUTHORIZED':
      return new Error('GITLAB_AUTHENTICATION_FAILED');

    case 'FORBIDDEN':
      return new Error('GITLAB_ACCESS_DENIED');

    case 'RATE_LIMITED':
      return new Error('PROVIDER_RATE_LIMITED');

    default:
      return new Error('PROVIDER_API_ERROR');
  }
}

export const gitlabIssueProvider: IssueProviderAdapter = {
  async fetchIssue(
    parsedUrl: ParsedIssueUrl,
    userId: string,
    options,
  ): Promise<ProviderIssue> {
    if (
      parsedUrl.platform !== 'GITLAB' ||
      !parsedUrl.repositoryFullName ||
      !/^[1-9]\d*$/.test(parsedUrl.externalId)
    ) {
      throw new Error('INVALID_ISSUE_URL');
    }

    const accessToken = await getValidGitLabAccessToken(userId);

    const encodedProjectPath = encodeURIComponent(parsedUrl.repositoryFullName);

    const issueData: unknown = await requestGitLab(
      `/projects/${encodedProjectPath}/issues/${parsedUrl.externalId}`,
      {
        accessToken,
        userId,
        forceRefresh: options?.forceRefresh,
      },
    ).catch((error: unknown) => {
      if (error instanceof GitLabApiError) {
        throw mapGitLabApiError(error);
      }

      throw error;
    });

    if (!isGitLabIssue(issueData)) {
      throw new Error('INVALID_PROVIDER_RESPONSE');
    }

    return {
      externalId: String(issueData.iid),
      title: issueData.title,
      description: issueData.description,
      url: issueData.web_url,
      platformStatus: issueData.state === 'opened' ? 'OPEN' : 'CLOSED',
      labels: issueData.labels,
      assignees: issueData.assignees.map((assignee) => assignee.username),
      authorLogin: issueData.author?.username ?? null,
      providerCreatedAt: parseDate(issueData.created_at),
      providerUpdatedAt: parseDate(issueData.updated_at),
    };
  },
};
