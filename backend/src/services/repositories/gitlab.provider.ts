import { getValidGitLabAccessToken } from '../gitlab-token.service.js';
import { GitLabApiError, requestGitLab } from '../gitlab-api.service.js';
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

  let data: GitLabRepositoryResponse;

  try {
    data = await requestGitLab<GitLabRepositoryResponse>(
      `/projects/${encodedProjectPath}`,
      {
        accessToken,
        userId,
        cacheTtlMs: 5 * 60_000,
      },
    );
  } catch (error) {
    if (error instanceof GitLabApiError) {
      switch (error.code) {
        case 'TIMEOUT':
          throw new AppError(
            504,
            'GITLAB_API_TIMEOUT',
            'GitLab took too long to respond. Please try again.',
          );

        case 'NETWORK_ERROR':
          throw new AppError(
            502,
            'GITLAB_API_NETWORK_ERROR',
            'Could not communicate with GitLab. Please try again.',
          );

        case 'UNAUTHORIZED':
          throw new AppError(
            401,
            'GITLAB_UNAUTHORIZED',
            'Your GitLab authorization has expired. Reconnect GitLab in Settings.',
          );

        case 'FORBIDDEN':
          throw new AppError(
            403,
            'GITLAB_FORBIDDEN',
            'GitLab denied access to this repository.',
          );

        case 'NOT_FOUND':
          throw new AppError(
            404,
            'GITLAB_REPOSITORY_NOT_FOUND',
            'The repository could not be found on GitLab.',
          );

        case 'RATE_LIMITED':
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

    throw error;
  }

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
