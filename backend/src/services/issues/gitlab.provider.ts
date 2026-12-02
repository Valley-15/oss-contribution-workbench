import type {
  IssueProviderAdapter,
  ParsedIssueUrl,
  ProviderIssue,
} from './types.js';

import { getValidGitLabAccessToken } from '../gitlab-token.service.js';

const GITLAB_API_BASE = 'https://gitlab.com/api/v4';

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

async function fetchGitLabJson(
  url: string,
  accessToken: string,
): Promise<unknown> {
  let response: Response;

  try {
    response = await fetch(url, {
      headers: {
        Accept: 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
      signal: AbortSignal.timeout(15000),
    });
  } catch {
    throw new Error('PROVIDER_API_ERROR');
  }

  if (response.status === 404) {
    throw new Error('PROVIDER_ISSUE_NOT_FOUND');
  }

  if (response.status === 401) {
    throw new Error('GITLAB_AUTHENTICATION_FAILED');
  }

  if (response.status === 403) {
    throw new Error('GITLAB_ACCESS_DENIED');
  }

  if (response.status === 429) {
    throw new Error('PROVIDER_RATE_LIMITED');
  }

  if (!response.ok) {
    throw new Error('PROVIDER_API_ERROR');
  }

  try {
    return await response.json();
  } catch {
    throw new Error('INVALID_PROVIDER_RESPONSE');
  }
}

export const gitlabIssueProvider: IssueProviderAdapter = {
  async fetchIssue(
    parsedUrl: ParsedIssueUrl,
    userId: string,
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

    const issueUrl =
      `${GITLAB_API_BASE}/projects/${encodedProjectPath}` +
      `/issues/${parsedUrl.externalId}`;

    const issueData = await fetchGitLabJson(issueUrl, accessToken);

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
