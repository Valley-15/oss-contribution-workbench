export type PullRequestPlatform = 'GITHUB' | 'GITLAB';

export type PullRequestPlatformStatus = 'OPEN' | 'CLOSED' | 'MERGED';

export type PullRequestReviewStatus =
  'PENDING' | 'APPROVED' | 'CHANGES_REQUESTED' | 'COMMENTED';

export type PullRequestWorkflowStatus =
  | 'TODO'
  | 'IN_PROGRESS'
  | 'IN_REVIEW'
  | 'CHANGES_REQUESTED'
  | 'MERGED'
  | 'CLOSED';

export type PullRequestActivityType =
  | 'PULL_REQUEST_TRACKED'
  | 'PULL_REQUEST_UPDATED'
  | 'PULL_REQUEST_MERGED'
  | 'PULL_REQUEST_REVIEWED'
  | 'PULL_REQUEST_WORKFLOW_UPDATED';

export interface PullRequestRepository {
  id: string;
  name: string;
  fullName: string;
  platform: PullRequestPlatform;
}

export interface PullRequestActivity {
  id: string;
  userId: string;
  repositoryId: string;
  issueId: string | null;
  pullRequestId: string | null;
  type: PullRequestActivityType;
  description: string;
  createdAt: string;
}

export interface PullRequest {
  id: string;
  repositoryId: string;
  externalId: string;
  issueId: string | null;

  title: string;
  description: string | null;
  url: string;

  platformStatus: PullRequestPlatformStatus | null;
  reviewStatus: PullRequestReviewStatus;
  workflowStatus: PullRequestWorkflowStatus;

  authorLogin: string | null;

  labels: string[];
  reviewers: string[];

  headRepositoryFullName: string | null;
  headBranch: string | null;
  baseBranch: string | null;
  isDraft: boolean;

  providerCreatedAt: string | null;
  providerUpdatedAt: string | null;
  mergedAt: string | null;
  closedAt: string | null;
  lastSyncedAt: string | null;

  createdAt: string;
  updatedAt: string;

  repository?: PullRequestRepository;
  activities?: PullRequestActivity[];
}

export interface PullRequestPagination {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface PullRequestListResponse {
  pullRequests: PullRequest[];
  pagination: PullRequestPagination;
}

export interface PullRequestDetailResponse {
  pullRequest: PullRequest;
}

export interface CreatePullRequestResponse {
  message: string;
  pullRequest: PullRequest;
  activity: PullRequestActivity;
}

export interface UpdatePullRequestWorkflowResponse {
  message: string;
  pullRequest?: PullRequest;
  activity?: PullRequestActivity;
}

export interface CreatePullRequestInput {
  url: string;
}

export interface UpdatePullRequestWorkflowInput {
  workflowStatus: Exclude<PullRequestWorkflowStatus, 'MERGED' | 'CLOSED'>;
}

export interface PullRequestFilters {
  page?: number;
  limit?: 5 | 10 | 20 | 50;
  search?: string;
  repositoryId?: string;
  platformStatus?: PullRequestPlatformStatus;
  reviewStatus?: PullRequestReviewStatus;
  workflowStatus?: PullRequestWorkflowStatus;
}
