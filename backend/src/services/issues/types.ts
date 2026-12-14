export type IssueProvider = 'GITHUB' | 'GITLAB';

export type IssuePlatformStatus = 'OPEN' | 'CLOSED';

export type ParsedIssueUrl = {
  platform: IssueProvider;
  repositoryFullName: string;
  externalId: string;
  issueUrl: string;
};

export type ProviderIssue = {
  externalId: string;
  title: string;
  description: string | null;
  url: string;
  platformStatus: IssuePlatformStatus;
  labels: string[];
  assignees: string[];
  authorLogin: string | null;
  providerCreatedAt: Date | null;
  providerUpdatedAt: Date | null;
};

export type IssueFetchOptions = {
  forceRefresh?: boolean;
};

export type IssueProviderAdapter = {
  fetchIssue(
    parsedUrl: ParsedIssueUrl,
    userId: string,
    options?: IssueFetchOptions,
  ): Promise<ProviderIssue>;
};
