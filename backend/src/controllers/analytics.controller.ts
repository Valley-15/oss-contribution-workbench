import type { Request, Response, NextFunction } from 'express';
import { prisma } from '../lib/prisma.js';

export async function getAnalytics(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const userId = req.session.userId;

    // 1. Fetch repository, issue and pull-request aggregations.
    const [
      repositoryTotal,
      repositoryPlatformGroups,
      issueStatusGroups,
      issueRepositoryGroups,
      pullRequestPlatformStatusGroups,
      pullRequestReviewStatusGroups,
      pullRequestWorkflowStatusGroups,
      pullRequestRepositoryGroups,
    ] = await Promise.all([
      prisma.repository.count({
        where: { userId },
      }),

      prisma.repository.groupBy({
        by: ['platform'],
        where: { userId },
        _count: { _all: true },
      }),

      prisma.issue.groupBy({
        by: ['personalStatus'],
        where: {
          repository: { userId },
        },
        _count: { _all: true },
      }),

      prisma.issue.groupBy({
        by: ['repositoryId'],
        where: {
          repository: { userId },
        },
        _count: { _all: true },
      }),

      prisma.pullRequest.groupBy({
        by: ['platformStatus'],
        where: {
          repository: { userId },
        },
        _count: { _all: true },
      }),

      prisma.pullRequest.groupBy({
        by: ['reviewStatus'],
        where: {
          repository: { userId },
        },
        _count: { _all: true },
      }),

      prisma.pullRequest.groupBy({
        by: ['workflowStatus'],
        where: {
          repository: { userId },
        },
        _count: { _all: true },
      }),

      prisma.pullRequest.groupBy({
        by: ['repositoryId'],
        where: {
          repository: { userId },
        },
        _count: { _all: true },
      }),
    ]);

    // 2. Prepare repository platform distribution.
    const repositoryPlatforms = {
      GITHUB: 0,
      GITLAB: 0,
    };

    for (const group of repositoryPlatformGroups) {
      repositoryPlatforms[group.platform] = group._count._all;
    }

    const platformDistribution =
      repositoryPlatforms.GITHUB > 0 && repositoryPlatforms.GITLAB > 0
        ? [
            { platform: 'GITHUB', count: repositoryPlatforms.GITHUB },
            { platform: 'GITLAB', count: repositoryPlatforms.GITLAB },
          ]
        : null;

    // 3. Prepare issue personal-status distribution.
    const issueStatusDistribution = {
      TODO: 0,
      IN_PROGRESS: 0,
      DONE: 0,
    };

    for (const group of issueStatusGroups) {
      issueStatusDistribution[group.personalStatus] = group._count._all;
    }

    const totalIssues = Object.values(issueStatusDistribution).reduce(
      (total, count) => total + count,
      0,
    );

    // 4. Prepare pull-request platform-status distribution.
    const pullRequestPlatformStatusDistribution = {
      OPEN: 0,
      MERGED: 0,
      CLOSED: 0,
      UNKNOWN: 0,
    };

    for (const group of pullRequestPlatformStatusGroups) {
      if (group.platformStatus === null) {
        pullRequestPlatformStatusDistribution.UNKNOWN = group._count._all;
      } else {
        pullRequestPlatformStatusDistribution[group.platformStatus] =
          group._count._all;
      }
    }

    // 5. Prepare pull-request review-status distribution.
    const pullRequestReviewStatusDistribution = {
      PENDING: 0,
      APPROVED: 0,
      CHANGES_REQUESTED: 0,
      COMMENTED: 0,
    };

    for (const group of pullRequestReviewStatusGroups) {
      pullRequestReviewStatusDistribution[group.reviewStatus] =
        group._count._all;
    }

    // 6. Prepare pull-request personal workflow distribution.
    const pullRequestWorkflowStatusDistribution = {
      TODO: 0,
      IN_PROGRESS: 0,
      IN_REVIEW: 0,
      CHANGES_REQUESTED: 0,
      MERGED: 0,
      CLOSED: 0,
    };

    for (const group of pullRequestWorkflowStatusGroups) {
      pullRequestWorkflowStatusDistribution[group.workflowStatus] =
        group._count._all;
    }

    const totalPullRequests = Object.values(
      pullRequestPlatformStatusDistribution,
    ).reduce((total, count) => total + count, 0);

    // 7. Fetch repository details for issue and PR breakdowns.
    const repositoryIds = [
      ...new Set([
        ...issueRepositoryGroups.map((group) => group.repositoryId),
        ...pullRequestRepositoryGroups.map((group) => group.repositoryId),
      ]),
    ];

    const repositories =
      repositoryIds.length > 0
        ? await prisma.repository.findMany({
            where: {
              userId,
              id: { in: repositoryIds },
            },
            select: {
              id: true,
              name: true,
              fullName: true,
              platform: true,
            },
          })
        : [];

    const repositoryMap = new Map(
      repositories.map((repository) => [repository.id, repository]),
    );

    const issuesByRepository = issueRepositoryGroups.map((group) => {
      const repository = repositoryMap.get(group.repositoryId);

      return {
        repositoryId: group.repositoryId,
        name: repository?.name ?? 'Unknown repository',
        fullName: repository?.fullName ?? 'Unknown repository',
        platform: repository?.platform ?? null,
        count: group._count._all,
      };
    });

    const pullRequestsByRepository = pullRequestRepositoryGroups.map(
      (group) => {
        const repository = repositoryMap.get(group.repositoryId);

        return {
          repositoryId: group.repositoryId,
          name: repository?.name ?? 'Unknown repository',
          fullName: repository?.fullName ?? 'Unknown repository',
          platform: repository?.platform ?? null,
          count: group._count._all,
        };
      },
    );

    // 8. Return the analytics response.
    res.status(200).json({
      repositories: {
        total: repositoryTotal,
        platformDistribution,
      },

      issues: {
        total: totalIssues,
        statusDistribution: issueStatusDistribution,
        byRepository: issuesByRepository,
      },

      pullRequests: {
        total: totalPullRequests,
        platformStatusDistribution: pullRequestPlatformStatusDistribution,
        reviewStatusDistribution: pullRequestReviewStatusDistribution,
        workflowStatusDistribution: pullRequestWorkflowStatusDistribution,
        byRepository: pullRequestsByRepository,
      },
    });
  } catch (error) {
    next(error);
  }
}
