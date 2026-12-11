export type RepositoryBreakdown = {
  repositoryId: string;
  name: string;
  fullName: string;
  platform: 'GITHUB' | 'GITLAB' | null;
  count: number;
};

export type RepositoryPlatformDistribution = {
  platform: 'GITHUB' | 'GITLAB';
  count: number;
};

export type AnalyticsResponse = {
  repositories: {
    total: number;
    platformDistribution: RepositoryPlatformDistribution[] | null;
  };

  issues: {
    total: number;
    statusDistribution: {
      TODO: number;
      IN_PROGRESS: number;
      DONE: number;
    };
    byRepository: RepositoryBreakdown[];
  };

  pullRequests: {
    total: number;
    platformStatusDistribution: {
      OPEN: number;
      MERGED: number;
      CLOSED: number;
      UNKNOWN: number;
    };
    reviewStatusDistribution: {
      PENDING: number;
      APPROVED: number;
      CHANGES_REQUESTED: number;
      COMMENTED: number;
    };
    workflowStatusDistribution: {
      TODO: number;
      IN_PROGRESS: number;
      IN_REVIEW: number;
      CHANGES_REQUESTED: number;
      MERGED: number;
      CLOSED: number;
    };
    byRepository: RepositoryBreakdown[];
  };
};
