export type PullRequestProvider = 'GITHUB' | 'GITLAB';

export type PullRequestPlatformStatus = 'OPEN' | 'CLOSED' | 'MERGED';

export type PullRequestReviewStatus =
  'PENDING' | 'APPROVED' | 'CHANGES_REQUESTED' | 'COMMENTED';

export type ParsedPullRequestUrl = {
  platform: PullRequestProvider;
  repositoryFullName: string;
  externalId: string;
  pullRequestUrl: string;
};

export type ProviderPullRequest = {
  externalId: string;
  title: string;
  description: string | null;
  url: string;

  platformStatus: PullRequestPlatformStatus;
  reviewStatus: PullRequestReviewStatus;

  authorLogin: string | null;
  authorProviderId: string | null;

  labels: string[];
  reviewers: string[];

  headRepositoryFullName: string | null;
  headBranch: string | null;
  baseBranch: string | null;

  isDraft: boolean;

  providerCreatedAt: Date | null;
  providerUpdatedAt: Date | null;
  mergedAt: Date | null;
  closedAt: Date | null;
};

export type PullRequestFetchOptions = {
  forceRefresh?: boolean;
};

export type PullRequestProviderAdapter = {
  fetchPullRequest(
    parsedUrl: ParsedPullRequestUrl,
    userId: string,
    options?: PullRequestFetchOptions,
  ): Promise<ProviderPullRequest>;
};
