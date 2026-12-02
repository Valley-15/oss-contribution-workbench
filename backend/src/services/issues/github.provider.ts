import type {
  IssueProviderAdapter,
  ParsedIssueUrl,
  ProviderIssue,
} from './types.js';

import { getValidGitHubAccessToken } from '../github-token.service.js';

const GITHUB_API_BASE = 'https://api.github.com';

const GITHUB_HEADERS = {
  Accept: 'application/vnd.github+json',
  'X-GitHub-Api-Version': '2022-11-28',
};

type GitHubIssue = {
  number: number;
  title: string;
  body: string | null;
  html_url: string;
  state: 'open' | 'closed';
  created_at: string;
  updated_at: string;
  user: {
    login: string;
  } | null;
  labels: Array<{
    name: string;
  }>;
  assignees: Array<{
    login: string;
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

function isGitHubIssue(value: unknown): value is GitHubIssue {
  if (!isRecord(value)) {
    return false;
  }

  // GitHub's Issues API also returns pull requests.
  if ('pull_request' in value) {
    throw new Error('GITHUB_PULL_REQUEST_NOT_ISSUE');
  }

  return (
    typeof value.number === 'number' &&
    typeof value.title === 'string' &&
    (typeof value.body === 'string' || value.body === null) &&
    typeof value.html_url === 'string' &&
    (value.state === 'open' || value.state === 'closed') &&
    typeof value.created_at === 'string' &&
    typeof value.updated_at === 'string' &&
    (value.user === null ||
      (isRecord(value.user) && typeof value.user.login === 'string')) &&
    Array.isArray(value.labels) &&
    value.labels.every(
      (label) => isRecord(label) && typeof label.name === 'string',
    ) &&
    Array.isArray(value.assignees) &&
    value.assignees.every(
      (assignee) => isRecord(assignee) && typeof assignee.login === 'string',
    )
  );
}

async function fetchGitHubJson(
  url: string,
  accessToken: string,
): Promise<unknown> {
  let response: Response;

  try {
    response = await fetch(url, {
      headers: {
        ...GITHUB_HEADERS,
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
    throw new Error('GITHUB_AUTHENTICATION_FAILED');
  }

  if (response.status === 403) {
    throw new Error('GITHUB_ACCESS_DENIED');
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

export const githubIssueProvider: IssueProviderAdapter = {
  async fetchIssue(
    parsedUrl: ParsedIssueUrl,
    userId: string,
  ): Promise<ProviderIssue> {
    const [owner, repository] = parsedUrl.repositoryFullName.split('/');

    if (
      parsedUrl.platform !== 'GITHUB' ||
      !owner ||
      !repository ||
      !/^[1-9]\d*$/.test(parsedUrl.externalId)
    ) {
      throw new Error('INVALID_ISSUE_URL');
    }

    const accessToken = await getValidGitHubAccessToken(userId);

    const issueUrl =
      `${GITHUB_API_BASE}/repos/${encodeURIComponent(owner)}` +
      `/${encodeURIComponent(repository)}/issues/${parsedUrl.externalId}`;

    const issueData = await fetchGitHubJson(issueUrl, accessToken);

    if (!isGitHubIssue(issueData)) {
      throw new Error('INVALID_PROVIDER_RESPONSE');
    }

    return {
      externalId: String(issueData.number),
      title: issueData.title,
      description: issueData.body,
      url: issueData.html_url,
      platformStatus: issueData.state === 'open' ? 'OPEN' : 'CLOSED',
      labels: issueData.labels.map((label) => label.name),
      assignees: issueData.assignees.map((assignee) => assignee.login),
      authorLogin: issueData.user?.login ?? null,
      providerCreatedAt: parseDate(issueData.created_at),
      providerUpdatedAt: parseDate(issueData.updated_at),
    };
  },
};
