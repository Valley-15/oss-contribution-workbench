import { prisma } from '../../lib/prisma.js';
import { AppError } from '../../lib/app-error.js';
import { getGitHubRepository } from '../repositories/github.provider.js';
import { getGitLabRepository } from '../repositories/gitlab.provider.js';

export async function synchronizeRepository(
  repositoryId: string,
  userId: string,
) {
  const repository = await prisma.repository.findFirst({
    where: {
      id: repositoryId,
      userId,
    },
  });

  if (!repository) {
    throw new AppError(404, 'REPOSITORY_NOT_FOUND', 'Repository not found');
  }

  const pathParts = repository.fullName.split('/');
  const repositoryName = pathParts.pop();
  const namespace = pathParts.join('/');

  if (!namespace || !repositoryName) {
    throw new AppError(
      400,
      'INVALID_REPOSITORY_PATH',
      'Repository path is invalid',
    );
  }

  const metadata =
    repository.platform === 'GITHUB'
      ? await getGitHubRepository(userId, namespace, repositoryName)
      : await getGitLabRepository(userId, namespace, repositoryName);

  if (metadata.externalId !== repository.externalId) {
    throw new AppError(
      409,
      'REPOSITORY_ID_MISMATCH',
      'The repository identity has changed',
    );
  }

  return prisma.repository.update({
    where: {
      id: repository.id,
    },
    data: {
      name: metadata.name,
      fullName: metadata.fullName,
      url: metadata.url,
      description: metadata.description,
      defaultBranch: metadata.defaultBranch,
      lastSyncedAt: new Date(),
    },
  });
}
