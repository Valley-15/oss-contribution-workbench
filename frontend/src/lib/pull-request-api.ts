import { apiDelete, apiGet, apiPatch, apiPost } from './api';

import type {
  CreatePullRequestInput,
  CreatePullRequestResponse,
  PullRequestDetailResponse,
  PullRequestFilters,
  PullRequestListResponse,
  PullRequest,
  UpdatePullRequestWorkflowInput,
  UpdatePullRequestWorkflowResponse,
} from '../types/pull-requests';

// Track a pull request using its GitHub or GitLab URL.
export function trackPullRequest(
  input: CreatePullRequestInput,
): Promise<CreatePullRequestResponse> {
  return apiPost('/pull-requests', input);
}

// Fetch pull requests with optional filters and pagination.
export function getPullRequests(
  filters: PullRequestFilters = {},
): Promise<PullRequestListResponse> {
  const params = new URLSearchParams();

  Object.entries(filters).forEach(([key, value]) => {
    if (value !== undefined && value !== '') {
      params.set(key, String(value));
    }
  });

  const queryString = params.toString();

  const path = queryString ? `/pull-requests?${queryString}` : '/pull-requests';

  return apiGet(path);
}

// Fetch details of a specific pull request.
export function getPullRequestById(
  id: string,
): Promise<PullRequestDetailResponse> {
  return apiGet(`/pull-requests/${encodeURIComponent(id)}`);
}

// Response returned when synchronizing a pull request.
export type SyncPullRequestResponse = {
  message: string;
  pullRequest: PullRequest;
};

// Synchronize provider information from GitHub or GitLab.
export function syncPullRequest(id: string): Promise<SyncPullRequestResponse> {
  return apiPost(`/pull-requests/${encodeURIComponent(id)}/sync`, {});
}

// Update the user's personal workflow status.
export function updatePullRequestWorkflow(
  id: string,
  input: UpdatePullRequestWorkflowInput,
): Promise<UpdatePullRequestWorkflowResponse> {
  return apiPatch(`/pull-requests/${encodeURIComponent(id)}/workflow`, input);
}

// Stop tracking a pull request.
export function untrackPullRequest(id: string): Promise<void> {
  return apiDelete(`/pull-requests/${encodeURIComponent(id)}`);
}
