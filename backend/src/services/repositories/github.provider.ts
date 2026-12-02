import { getValidGitHubAccessToken } from '../github-token.service.js';
import {
  requestGitHub,
  type GitHubApiRequestOptions,
} from '../github-api.service.js';

import type { RepositoryMetadata } from './types.js';

type GitHubRepositoryResponse = {
  id: number;
  name: string;
  full_name: string;
  html_url: string;
  description: string | null;
  default_branch: string | null;
};

export async function getGitHubRepository(
  userId: string,
  owner: string,
  repository: string,
): Promise<RepositoryMetadata> {
  if (!owner.trim() || !repository.trim()) {
    throw new Error('INVALID_GITHUB_REPOSITORY');
  }

  const accessToken = await getValidGitHubAccessToken(userId);

  const options: GitHubApiRequestOptions = {
    accessToken,
    userId,
  };

  const path = `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repository)}`;

  const response = await requestGitHub<GitHubRepositoryResponse>(path, options);

  const data = response.data;

  if (
    !data ||
    !Number.isSafeInteger(data.id) ||
    data.id <= 0 ||
    typeof data.name !== 'string' ||
    typeof data.full_name !== 'string' ||
    typeof data.html_url !== 'string' ||
    (data.description !== null && typeof data.description !== 'string') ||
    (data.default_branch !== null && typeof data.default_branch !== 'string')
  ) {
    throw new Error('INVALID_GITHUB_REPOSITORY_RESPONSE');
  }

  return {
    externalId: String(data.id),
    name: data.name,
    fullName: data.full_name,
    url: data.html_url,
    description: data.description,
    defaultBranch: data.default_branch,
  };
}
