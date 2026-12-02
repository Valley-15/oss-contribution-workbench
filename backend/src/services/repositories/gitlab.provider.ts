import { getValidGitLabAccessToken } from '../gitlab-token.service.js';
import { AppError } from '../../lib/app-error.js';
import type { RepositoryMetadata } from './types.js';

type GitLabRepositoryResponse = {
  id: number;
  name: string;
  path_with_namespace: string;
  web_url: string;
  description: string | null;
  default_branch: string | null;
};

export async function getGitLabRepository(
  userId: string,
  namespace: string,
  repository: string,
): Promise<RepositoryMetadata> {
  if (!namespace.trim() || !repository.trim()) {
    throw new Error('INVALID_GITLAB_REPOSITORY');
  }

  const accessToken = await getValidGitLabAccessToken(userId);

  const projectPath = `${namespace}/${repository}`;
  const encodedProjectPath = encodeURIComponent(projectPath);

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15_000);

  let response: Response;

  try {
    response = await fetch(
      `https://gitlab.com/api/v4/projects/${encodedProjectPath}`,
      {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        signal: controller.signal,
      },
    );
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') {
      throw new AppError(
        504,
        'GITLAB_API_TIMEOUT',
        'GitLab took too long to respond. Please try again.',
      );
    }

    throw new AppError(
      502,
      'GITLAB_API_NETWORK_ERROR',
      'Could not communicate with GitLab. Please try again.',
    );
  } finally {
    clearTimeout(timeout);
  }

  if (!response.ok) {
    switch (response.status) {
      case 401:
        throw new AppError(
          401,
          'GITLAB_UNAUTHORIZED',
          'Your GitLab authorization has expired. Reconnect GitLab in Settings.',
        );
      case 403:
        throw new AppError(
          403,
          'GITLAB_FORBIDDEN',
          'GitLab denied access to this repository.',
        );
      case 404:
        throw new AppError(
          404,
          'GITLAB_REPOSITORY_NOT_FOUND',
          'The repository could not be found on GitLab.',
        );
      case 429:
        throw new AppError(
          429,
          'GITLAB_RATE_LIMITED',
          'GitLab rate limit reached. Please try again later.',
        );
      default:
        throw new AppError(
          502,
          'GITLAB_API_ERROR',
          'GitLab could not complete the synchronization request.',
        );
    }
  }

  const data = (await response.json()) as GitLabRepositoryResponse;

  if (
    !data ||
    !Number.isSafeInteger(data.id) ||
    data.id <= 0 ||
    typeof data.name !== 'string' ||
    typeof data.path_with_namespace !== 'string' ||
    typeof data.web_url !== 'string' ||
    (data.description !== null && typeof data.description !== 'string') ||
    (data.default_branch !== null && typeof data.default_branch !== 'string')
  ) {
    throw new Error('INVALID_GITLAB_REPOSITORY_RESPONSE');
  }

  return {
    externalId: String(data.id),
    name: data.name,
    fullName: data.path_with_namespace,
    url: data.web_url,
    description: data.description,
    defaultBranch: data.default_branch,
  };
}
