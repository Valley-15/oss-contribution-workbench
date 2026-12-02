import type { Request, Response, NextFunction } from 'express';
import type {
  CreateRepositoryInput,
  UpdateRepositoryInput,
  RepositoryPaginationInput,
} from '../validation/repositories.js';
import { prisma } from '../lib/prisma.js';
import { getGitHubRepository } from '../services/repositories/github.provider.js';
import { getGitLabRepository } from '../services/repositories/gitlab.provider.js';

export async function getRepositories(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const query = res.locals.validatedQuery as RepositoryPaginationInput;

    const { page, limit, search } = query;

    // Pagination is enabled only when page or limit is explicitly provided.
    const paginationRequested =
      req.query.page !== undefined || req.query.limit !== undefined;

    const where = {
      userId: req.session.userId,
      ...(search
        ? {
            OR: [
              { name: { contains: search, mode: 'insensitive' as const } },
              { fullName: { contains: search, mode: 'insensitive' as const } },
              {
                description: {
                  contains: search,
                  mode: 'insensitive' as const,
                },
              },
            ],
          }
        : {}),
    };

    // Existing behaviour: return all matching repositories.
    if (!paginationRequested) {
      const repositories = await prisma.repository.findMany({
        where,
        orderBy: { createdAt: 'desc' },
      });

      res.status(200).json({ repositories });
      return;
    }

    // New behaviour: return only the requested page.
    const currentPage = page ?? 1;
    const pageSize = limit ?? 5;
    const skip = (currentPage - 1) * pageSize;

    const [repositories, totalItems] = await Promise.all([
      prisma.repository.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take: pageSize,
      }),
      prisma.repository.count({ where }),
    ]);

    res.status(200).json({
      repositories,
      pagination: {
        page: currentPage,
        limit: pageSize,
        totalItems,
        totalPages: Math.ceil(totalItems / pageSize),
      },
    });
  } catch (error) {
    next(error);
  }
}

export async function getRepositoryById(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const userId = req.session.userId;

    // Ensure the user is authenticated.
    if (!userId) {
      res.status(401).json({
        error: {
          code: 'UNAUTHENTICATED',
          message: 'Authentication required',
        },
      });
      return;
    }

    const repositoryId = req.params.id as string;

    const repository = await prisma.repository.findFirst({
      where: {
        id: repositoryId,
        userId,
      },
    });

    // Return 404 if the repository doesn't exist or belongs to another user.
    if (!repository) {
      res.status(404).json({
        error: {
          code: 'REPOSITORY_NOT_FOUND',
          message: 'Repository not found',
        },
      });
      return;
    }

    res.status(200).json({ repository });
  } catch (error) {
    next(error);
  }
}

export async function updateRepository(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const userId = req.session.userId;

    // Ensure the user is authenticated.
    if (!userId) {
      res.status(401).json({
        error: {
          code: 'UNAUTHENTICATED',
          message: 'Authentication required',
        },
      });
      return;
    }

    const repositoryId = req.params.id as string;
    const updateData = req.body as UpdateRepositoryInput;

    const result = await prisma.repository.updateMany({
      where: {
        id: repositoryId,
        userId,
      },
      data: updateData,
    });

    // Return 404 if the repository doesn't exist or belongs to another user.
    if (result.count === 0) {
      res.status(404).json({
        error: {
          code: 'REPOSITORY_NOT_FOUND',
          message: 'Repository not found',
        },
      });
      return;
    }

    const repository = await prisma.repository.findFirst({
      where: {
        id: repositoryId,
        userId,
      },
    });

    res.status(200).json({
      message: 'Repository updated successfully',
      repository,
    });
  } catch (error) {
    next(error);
  }
}

export async function createRepository(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const userId = req.session.userId;

    // Ensure the user is authenticated.
    if (!userId) {
      res.status(401).json({
        error: {
          code: 'UNAUTHENTICATED',
          message: 'Authentication required',
        },
      });
      return;
    }

    const repositoryData = req.body as CreateRepositoryInput;

    const result = await prisma.$transaction(async (tx) => {
      // Create the repository in the user's tracker.
      const repository = await tx.repository.create({
        data: {
          ...repositoryData,
          user: {
            connect: {
              id: userId,
            },
          },
        },
      });

      // Record that the repository was added.
      const activity = await tx.activity.create({
        data: {
          userId,
          repositoryId: repository.id,
          type: 'REPOSITORY_ADDED',
          description: 'Added repository to your workspace',
        },
      });

      return { repository, activity };
    });

    res.status(201).json({
      message: 'Repository created successfully',
      ...result,
    });
  } catch (error) {
    // Handle duplicate repositories.
    if (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      error.code === 'P2002'
    ) {
      res.status(409).json({
        error: {
          code: 'REPOSITORY_ALREADY_EXISTS',
          message: 'This repository has already been added',
        },
      });
      return;
    }

    next(error);
  }
}

export async function deleteRepository(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const userId = req.session.userId;

    // Ensure the user is authenticated.
    if (!userId) {
      res.status(401).json({
        error: {
          code: 'UNAUTHENTICATED',
          message: 'Authentication required',
        },
      });
      return;
    }

    const repositoryId = req.params.id as string;

    const result = await prisma.repository.deleteMany({
      where: {
        id: repositoryId,
        userId,
      },
    });

    // Return 404 if the repository doesn't exist or belongs to another user.
    if (result.count === 0) {
      res.status(404).json({
        error: {
          code: 'REPOSITORY_NOT_FOUND',
          message: 'Repository not found',
        },
      });
      return;
    }

    res.status(204).send();
  } catch (error) {
    next(error);
  }
}

export async function syncRepository(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const userId = req.session.userId;

    if (!userId) {
      res.status(401).json({
        error: {
          code: 'UNAUTHENTICATED',
          message: 'Authentication required',
        },
      });
      return;
    }

    const repositoryId = req.params.id as string;

    const repository = await prisma.repository.findFirst({
      where: {
        id: repositoryId,
        userId,
      },
    });

    if (!repository) {
      res.status(404).json({
        error: {
          code: 'REPOSITORY_NOT_FOUND',
          message: 'Repository not found',
        },
      });
      return;
    }

    const pathParts = repository.fullName.split('/');
    const repositoryName = pathParts.pop();
    const namespace = pathParts.join('/');

    if (!namespace || !repositoryName) {
      res.status(400).json({
        error: {
          code: 'INVALID_REPOSITORY_PATH',
          message: 'Repository path is invalid',
        },
      });
      return;
    }

    const metadata =
      repository.platform === 'GITHUB'
        ? await getGitHubRepository(userId, namespace, repositoryName)
        : await getGitLabRepository(userId, namespace, repositoryName);

    if (metadata.externalId !== repository.externalId) {
      res.status(409).json({
        error: {
          code: 'REPOSITORY_ID_MISMATCH',
          message: 'The repository identity has changed',
        },
      });
      return;
    }

    const updatedRepository = await prisma.repository.update({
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

    res.status(200).json({
      message: 'Repository synchronized successfully',
      repository: updatedRepository,
    });
  } catch (error) {
    next(error);
  }
}
