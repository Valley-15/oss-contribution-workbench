import { githubProvider } from './github.provider.js';
import { gitlabProvider } from './gitlab.provider.js';

import type {
  ParsedPullRequestUrl,
  PullRequestFetchOptions,
  PullRequestProviderAdapter,
  ProviderPullRequest,
} from './types.js';

function decodePathSegments(segments: string[]): string[] {
  try {
    return segments.map((segment) => decodeURIComponent(segment));
  } catch {
    throw new Error('INVALID_PULL_REQUEST_URL');
  }
}

export function parsePullRequestUrl(input: string): ParsedPullRequestUrl {
  let url: URL;

  try {
    url = new URL(input);
  } catch {
    throw new Error('INVALID_PULL_REQUEST_URL');
  }

  if (url.protocol !== 'https:' || url.username || url.password || url.port) {
    throw new Error('INVALID_PULL_REQUEST_URL');
  }

  const segments = decodePathSegments(url.pathname.split('/').filter(Boolean));

  // GitHub: /owner/repository/pull/123
  if (url.hostname === 'github.com') {
    if (
      segments.length !== 4 ||
      segments[2] !== 'pull' ||
      !/^[1-9]\d*$/.test(segments[3])
    ) {
      throw new Error('INVALID_PULL_REQUEST_URL');
    }

    const [owner, repository, , pullRequestNumber] = segments;

    if (!owner || !repository) {
      throw new Error('INVALID_PULL_REQUEST_URL');
    }

    return {
      platform: 'GITHUB',
      repositoryFullName: `${owner}/${repository}`,
      externalId: pullRequestNumber,
      pullRequestUrl: `https://github.com/${encodeURIComponent(owner)}/${encodeURIComponent(repository)}/pull/${pullRequestNumber}`,
    };
  }

  // GitLab: /group/subgroup/project/-/merge_requests/123
  if (url.hostname === 'gitlab.com') {
    const markerIndex = segments.indexOf('-');

    if (
      markerIndex < 1 ||
      segments[markerIndex + 1] !== 'merge_requests' ||
      markerIndex + 3 !== segments.length ||
      !/^[1-9]\d*$/.test(segments[markerIndex + 2])
    ) {
      throw new Error('INVALID_PULL_REQUEST_URL');
    }

    const repositorySegments = segments.slice(0, markerIndex);

    if (repositorySegments.some((segment) => !segment)) {
      throw new Error('INVALID_PULL_REQUEST_URL');
    }

    const repositoryFullName = repositorySegments.join('/');
    const pullRequestNumber = segments[markerIndex + 2];

    return {
      platform: 'GITLAB',
      repositoryFullName,
      externalId: pullRequestNumber,
      pullRequestUrl: `https://gitlab.com/${repositorySegments
        .map((segment) => encodeURIComponent(segment))
        .join('/')}/-/merge_requests/${pullRequestNumber}`,
    };
  }

  throw new Error('INVALID_PULL_REQUEST_URL');
}

function getProviderAdapter(
  platform: ParsedPullRequestUrl['platform'],
): PullRequestProviderAdapter {
  switch (platform) {
    case 'GITHUB':
      return githubProvider;

    case 'GITLAB':
      return gitlabProvider;

    default:
      throw new Error('UNSUPPORTED_PULL_REQUEST_PROVIDER');
  }
}

export async function fetchProviderPullRequest(
  parsedUrl: ParsedPullRequestUrl,
  userId: string,
  options?: PullRequestFetchOptions,
): Promise<ProviderPullRequest> {
  const provider = getProviderAdapter(parsedUrl.platform);

  return provider.fetchPullRequest(parsedUrl, userId, options);
}
