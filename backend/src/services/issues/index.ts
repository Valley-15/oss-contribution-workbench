import { githubIssueProvider } from './github.provider.js';
import { gitlabIssueProvider } from './gitlab.provider.js';

import type {
  IssueFetchOptions,
  IssueProviderAdapter,
  ParsedIssueUrl,
  ProviderIssue,
} from './types.js';

function decodePathSegments(segments: string[]): string[] {
  try {
    return segments.map((segment) => decodeURIComponent(segment));
  } catch {
    throw new Error('INVALID_ISSUE_URL');
  }
}

export function parseIssueUrl(input: string): ParsedIssueUrl {
  let url: URL;

  try {
    url = new URL(input);
  } catch {
    throw new Error('INVALID_ISSUE_URL');
  }

  if (url.protocol !== 'https:' || url.username || url.password || url.port) {
    throw new Error('INVALID_ISSUE_URL');
  }

  const segments = decodePathSegments(url.pathname.split('/').filter(Boolean));

  // GitHub: /owner/repository/issues/123
  if (url.hostname === 'github.com') {
    if (
      segments.length !== 4 ||
      segments[2] !== 'issues' ||
      !/^[1-9]\d*$/.test(segments[3])
    ) {
      throw new Error('INVALID_ISSUE_URL');
    }

    const [owner, repository, , issueNumber] = segments;

    if (!owner || !repository) {
      throw new Error('INVALID_ISSUE_URL');
    }

    return {
      platform: 'GITHUB',
      repositoryFullName: `${owner}/${repository}`,
      externalId: issueNumber,
      issueUrl:
        `https://github.com/${encodeURIComponent(owner)}` +
        `/${encodeURIComponent(repository)}/issues/${issueNumber}`,
    };
  }

  // GitLab: /group/subgroup/project/-/issues/123
  if (url.hostname === 'gitlab.com') {
    const markerIndex = segments.indexOf('-');

    if (
      markerIndex < 1 ||
      segments[markerIndex + 1] !== 'issues' ||
      markerIndex + 3 !== segments.length ||
      !/^[1-9]\d*$/.test(segments[markerIndex + 2])
    ) {
      throw new Error('INVALID_ISSUE_URL');
    }

    const repositorySegments = segments.slice(0, markerIndex);

    if (repositorySegments.some((segment) => !segment)) {
      throw new Error('INVALID_ISSUE_URL');
    }

    const repositoryFullName = repositorySegments.join('/');
    const issueNumber = segments[markerIndex + 2];

    return {
      platform: 'GITLAB',
      repositoryFullName,
      externalId: issueNumber,
      issueUrl: `https://gitlab.com/${repositorySegments
        .map((segment) => encodeURIComponent(segment))
        .join('/')}/-/issues/${issueNumber}`,
    };
  }

  throw new Error('INVALID_ISSUE_URL');
}

function getProviderAdapter(
  platform: ParsedIssueUrl['platform'],
): IssueProviderAdapter {
  switch (platform) {
    case 'GITHUB':
      return githubIssueProvider;

    case 'GITLAB':
      return gitlabIssueProvider;

    default:
      throw new Error('UNSUPPORTED_ISSUE_PROVIDER');
  }
}

export async function fetchProviderIssue(
  parsedUrl: ParsedIssueUrl,
  userId: string,
  options?: IssueFetchOptions,
): Promise<ProviderIssue> {
  const provider = getProviderAdapter(parsedUrl.platform);

  return provider.fetchIssue(parsedUrl, userId, options);
}
