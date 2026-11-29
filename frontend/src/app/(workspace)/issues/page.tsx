'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  ExternalLink,
  CircleDot,
  ArrowRight,
  Plus,
  Trash2,
} from 'lucide-react';
import { apiGet, apiPatch, ApiError, ApiConnectionError } from '@/lib/api';
import TrackIssueDialog from '@/components/issues/track-issue-dialog';
import UntrackIssueDialog from '@/components/issues/untrack-issue-dialog';

type PersonalStatus = 'TODO' | 'IN_PROGRESS' | 'DONE';

type Issue = {
  id: string;
  repositoryId: string;
  externalId: string | null;
  title: string;
  description: string | null;
  url: string | null;
  platformStatus: string | null;
  personalStatus: PersonalStatus;
  createdAt: string;
  updatedAt: string;
};

type Repository = {
  id: string;
  fullName: string;
  platform: 'GITHUB' | 'GITLAB';
};

type Pagination = {
  page: number;
  limit: number;
  totalItems: number;
  totalPages: number;
};

type IssueSummary = {
  tracked: number;
  active: number;
  completed: number;
};

type IssuesResponse = {
  issues: Issue[];
  pagination: Pagination;
  summary: IssueSummary;
};

type RepositoriesResponse = {
  repositories: Repository[];
};

type UpdateIssueResponse = {
  issue: Issue;
};

type IssueWorkspace = {
  issues: Issue[];
  repositories: Repository[];
  pagination: Pagination;
  summary: IssueSummary;
};

function getErrorMessage(error: unknown) {
  if (error instanceof ApiError && error.status === 401) {
    return 'Your session has expired. Please sign in again.';
  }

  if (error instanceof ApiError && error.status === 403) {
    return "You don't have permission to access your issues.";
  }

  if (error instanceof ApiConnectionError) {
    return "We couldn't connect to your workspace. Check your connection and try again.";
  }

  if (error instanceof ApiError && error.status >= 500) {
    return 'Your workspace is temporarily unavailable. Please try again.';
  }

  return 'Something went wrong while loading your issues. Please try again.';
}

function formatDate(value: string) {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return 'Date unavailable';
  }

  return new Intl.DateTimeFormat(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(date);
}

function StatusLabel({ value }: { value: string }) {
  const labels: Record<string, string> = {
    TODO: 'To do',
    IN_PROGRESS: 'In progress',
    DONE: 'Done',
    OPEN: 'Open',
    CLOSED: 'Closed',
  };

  return (
    <span
      title={
        'This is the issue status on GitHub or GitLab. It is controlled by the provider and cannot be changed here.'
      }
      className="inline-flex h-9 shrink-0 cursor-help items-center justify-center whitespace-nowrap rounded-md border border-[#c9ad7d] bg-[#f1dfbd]/70 px-3 font-serif text-xs font-semibold text-muted"
    >
      {labels[value] ?? value.replaceAll('_', ' ')}
    </span>
  );
}

export default function IssuesPage() {
  const [workspace, setWorkspace] = useState<IssueWorkspace | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [retryCount, setRetryCount] = useState(0);

  const [trackDialogOpen, setTrackDialogOpen] = useState(false);
  const [issueToUntrack, setIssueToUntrack] = useState<Issue | null>(null);

  const [updatingIssueId, setUpdatingIssueId] = useState<string | null>(null);
  const [statusError, setStatusError] = useState<string | null>(null);

  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(5);

  useEffect(() => {
    let active = true;

    async function fetchIssueWorkspace() {
      try {
        const [issuesResponse, repositoriesResponse] = await Promise.all([
          apiGet<IssuesResponse>(
            `/issues?page=${currentPage}&limit=${pageSize}`,
          ),
          apiGet<RepositoriesResponse>('/repositories'),
        ]);

        if (!active) return;

        const lastPage = Math.max(1, issuesResponse.pagination.totalPages);

        // If deleting an issue made the current page invalid,
        // move to the last available page.
        if (currentPage > lastPage) {
          setCurrentPage(lastPage);
          return;
        }

        setWorkspace({
          issues: issuesResponse.issues,
          repositories: repositoriesResponse.repositories,
          pagination: issuesResponse.pagination,
          summary: issuesResponse.summary,
        });

        setError(null);
      } catch (err) {
        if (active) {
          setError(getErrorMessage(err));
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    fetchIssueWorkspace();

    return () => {
      active = false;
    };
  }, [currentPage, pageSize, retryCount]);

  async function handleStatusChange(
    issueId: string,
    personalStatus: PersonalStatus,
  ) {
    if (!workspace) return;

    const currentIssue = workspace.issues.find((issue) => issue.id === issueId);

    if (!currentIssue || currentIssue.personalStatus === personalStatus) {
      return;
    }

    setUpdatingIssueId(issueId);
    setStatusError(null);

    try {
      const response = await apiPatch<UpdateIssueResponse>(
        `/issues/${issueId}`,
        { personalStatus },
      );

      setWorkspace((current) => {
        if (!current) return current;

        const wasCompleted = currentIssue.personalStatus === 'DONE';
        const isCompleted = response.issue.personalStatus === 'DONE';

        let activeChange = 0;
        let completedChange = 0;

        if (!wasCompleted && isCompleted) {
          activeChange = -1;
          completedChange = 1;
        } else if (wasCompleted && !isCompleted) {
          activeChange = 1;
          completedChange = -1;
        }

        return {
          ...current,
          issues: current.issues.map((issue) =>
            issue.id === issueId ? response.issue : issue,
          ),
          summary: {
            ...current.summary,
            active: current.summary.active + activeChange,
            completed: current.summary.completed + completedChange,
          },
        };
      });
    } catch (err) {
      if (err instanceof ApiError || err instanceof ApiConnectionError) {
        setStatusError(
          err instanceof ApiError
            ? err.message
            : "Couldn't connect to your workspace. Please try again.",
        );
      } else {
        setStatusError('Unable to update the issue status. Please try again.');
      }
    } finally {
      setUpdatingIssueId(null);
    }
  }

  if (loading) {
    return (
      <div className="mx-auto max-w-[1200px] px-6 py-12 md:px-10">
        <p className="font-serif text-base italic text-muted">
          Gathering your tracked issues...
        </p>
      </div>
    );
  }

  if (error || !workspace) {
    const sessionExpired = error?.includes('session') ?? false;

    return (
      <div className="mx-auto max-w-[1200px] px-6 py-12 md:px-10">
        <div
          className="rounded-xl border border-[#c49b5e] p-7 md:p-9"
          style={{
            backgroundImage: "url('/artwork/parchment-light.png')",
            backgroundSize: 'cover',
            backgroundPosition: 'center',
          }}
        >
          <h1 className="font-serif text-3xl font-bold text-[#493321]">
            {sessionExpired
              ? 'Your session has expired'
              : 'Repositories unavailable'}
          </h1>

          <p className="mt-3 max-w-xl text-sm leading-relaxed text-muted">
            {error}
          </p>

          {sessionExpired ? (
            <div className="mt-6 flex flex-wrap items-center gap-5">
              <Link
                href="/login"
                className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-[#9b7b45] bg-[#f0dfbd]/90 px-5 font-serif text-sm font-semibold text-[#594323] shadow-sm hover:bg-[#e7d1a7]"
              >
                Sign in
                <ArrowRight size={16} />
              </Link>

              <Link
                href="/register"
                className="font-serif text-sm font-semibold text-[#52613a] underline underline-offset-4"
              >
                Create an account
              </Link>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => {
                setError(null);
                setLoading(true);
                setRetryCount((count) => count + 1);
              }}
              className="mt-6 inline-flex min-h-11 items-center gap-2 rounded-lg border border-[#9b7b45] bg-[#f0dfbd]/90 px-5 font-serif text-sm font-semibold text-[#594323] shadow-sm hover:bg-[#e7d1a7]"
            >
              Try again
              <ArrowRight size={16} />
            </button>
          )}
        </div>
      </div>
    );
  }

  const { issues, repositories } = workspace;

  const repositoryMap = new Map(
    repositories.map((repository) => [repository.id, repository]),
  );

  const { tracked, active, completed } = workspace.summary;

  return (
    <div className="mx-auto max-w-[1200px] px-6 py-9 md:px-10 md:py-11">
      <section className="flex flex-wrap items-end justify-between gap-5">
        <div>
          <p className="font-serif text-xs font-medium uppercase tracking-[0.13em] text-muted">
            Workspace
          </p>

          <h1 className="mt-3 font-serif text-4xl font-semibold tracking-tight text-[#493321]">
            Issues
          </h1>

          <p className="mt-2 max-w-lg font-serif text-sm leading-6 text-muted">
            Keep track of open-source issues you are working on.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setTrackDialogOpen(true)}
          className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-md border border-[#9b7b45] bg-[#52613a] px-4 font-serif text-xs font-semibold text-white transition-colors hover:bg-[#43502f] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#526b56]"
        >
          <Plus size={16} />
          Track issue
        </button>
      </section>

      <section
        className="mt-8 rounded-xl border border-[#c49b5e] p-5 shadow-[0_2px_7px_rgba(81,51,21,0.09)] md:p-6"
        style={{
          backgroundImage: "url('/artwork/parchment-light.png')",
          backgroundSize: 'cover',
          backgroundPosition: 'center',
        }}
      >
        <h2 className="font-serif text-xl font-semibold text-[#493321]">
          Your issue overview
        </h2>

        <p className="mt-1 font-serif text-sm italic text-muted">
          A personal overview of the issues you are managing
        </p>

        <div className="mt-5 grid grid-cols-2 gap-3 md:grid-cols-3">
          {[
            { label: 'Tracked issues', value: tracked },
            { label: 'Active issues', value: active },
            { label: 'Completed issues', value: completed },
          ].map((item) => (
            <div
              key={item.label}
              className="rounded-lg border border-[#c9ad7d]/80 p-4 shadow-[0_1px_3px_rgba(81,51,21,0.06)]"
              style={{
                backgroundImage: "url('/artwork/parchment-light.png')",
                backgroundSize: 'cover',
                backgroundPosition: 'center',
              }}
            >
              <p className="font-serif text-2xl font-semibold tabular-nums text-[#493321]">
                {item.value}
              </p>

              <p className="mt-1 font-serif text-[13px] text-muted">
                {item.label}
              </p>
            </div>
          ))}
        </div>
      </section>

      <section
        className="mt-8 overflow-hidden rounded-xl border border-[#c49b5e] shadow-[0_2px_7px_rgba(81,51,21,0.09)]"
        style={{
          backgroundImage: "url('/artwork/parchment-light.png')",
          backgroundSize: 'cover',
          backgroundPosition: 'center',
        }}
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#c9ad7d]/80 px-5 py-4">
          <div>
            <h2 className="font-serif text-xl font-semibold text-[#493321]">
              Your tracked issues
            </h2>

            <p className="mt-1 font-serif text-sm italic text-muted">
              Issues you are personally managing
            </p>
          </div>

          <span className="font-serif text-[13px] tabular-nums text-muted">
            {workspace.pagination.totalItems}{' '}
            {workspace.pagination.totalItems === 1 ? 'issue' : 'issues'}
          </span>
        </div>

        {statusError && (
          <p
            role="alert"
            className="border-b border-[#b77a62]/60 bg-[#f4dfd3]/60 px-5 py-3 font-serif text-xs text-[#8b4937]"
          >
            {statusError}
          </p>
        )}

        {issues.length === 0 ? (
          <div className="flex min-h-[250px] flex-col items-center justify-center px-6 text-center">
            <CircleDot size={25} className="text-muted" />

            <h3 className="mt-4 font-serif text-base font-semibold text-[#493321]">
              No tracked issues yet
            </h3>

            <p className="mt-2 max-w-sm font-serif text-sm leading-6 text-muted">
              Find an open-source issue you want to work on and start tracking
              it here.
            </p>

            <button
              type="button"
              onClick={() => setTrackDialogOpen(true)}
              className="mt-4 inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-md px-3 font-serif text-xs font-semibold text-[#52613a] hover:bg-[#ead8b8]/70 hover:underline"
            >
              Track your first issue
              <Plus size={15} />
            </button>
          </div>
        ) : (
          <ul className="divide-y divide-[#c9ad7d]/70">
            {issues.map((issue) => {
              const repository = repositoryMap.get(issue.repositoryId);
              const isUpdating = updatingIssueId === issue.id;

              return (
                <li
                  key={issue.id}
                  className="px-5 py-5 transition-colors hover:bg-[#f1dfbd]/30"
                >
                  <div className="flex items-start gap-3">
                    <CircleDot size={18} className="mt-1 shrink-0 text-muted" />

                    <div className="min-w-0 flex-1">
                      <h3 className="font-serif text-sm font-semibold text-[#493321]">
                        {issue.title}
                      </h3>

                      <p className="mt-1 font-serif text-[13px] text-muted">
                        {repository?.fullName ?? 'Repository unavailable'}
                      </p>

                      <div className="mt-4 flex flex-wrap items-center gap-3">
                        <div className="flex flex-wrap items-center gap-2">
                          <label
                            htmlFor={`personal-status-${issue.id}`}
                            className="font-serif text-xs font-semibold text-muted"
                          >
                            My status:
                          </label>

                          <select
                            id={`personal-status-${issue.id}`}
                            value={issue.personalStatus}
                            disabled={isUpdating}
                            onChange={(event) =>
                              handleStatusChange(
                                issue.id,
                                event.target.value as PersonalStatus,
                              )
                            }
                            className="h-9 cursor-pointer rounded-md border border-[#c9ad7d] bg-[#fffaf0]/90 px-3 font-serif text-xs font-semibold text-[#493321] outline-none focus:border-[#657044] focus:ring-2 focus:ring-[#657044]/15 disabled:cursor-wait disabled:opacity-60"
                          >
                            <option value="TODO">To do</option>
                            <option value="IN_PROGRESS">In progress</option>
                            <option value="DONE">Done</option>
                          </select>

                          {isUpdating && (
                            <span className="font-serif text-xs italic text-muted">
                              Saving...
                            </span>
                          )}
                        </div>

                        {issue.platformStatus && (
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-serif text-xs font-semibold text-muted">
                              Platform status:
                            </span>

                            <StatusLabel value={issue.platformStatus} />
                          </div>
                        )}
                      </div>

                      <p className="mt-3 font-serif text-xs text-muted-soft">
                        Tracking since {formatDate(issue.createdAt)}
                      </p>
                    </div>

                    <div className="flex shrink-0 items-center gap-3">
                      {issue.url && (
                        <a
                          href={issue.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label={`Open original issue: ${issue.title}`}
                          className="inline-flex items-center gap-1 font-serif text-[13px] font-semibold text-[#52613a] hover:underline"
                        >
                          <span className="hidden sm:inline">Open issue</span>
                          <ExternalLink size={14} />
                        </a>
                      )}

                      <button
                        type="button"
                        onClick={() => setIssueToUntrack(issue)}
                        disabled={isUpdating}
                        aria-label={`Untrack issue: ${issue.title}`}
                        title="Untrack issue"
                        className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-md text-[#92604c] transition-colors hover:bg-[#f1dfbd] hover:text-[#8b4937] disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}

        {workspace.pagination.totalItems > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-4 border-t border-[#c9ad7d]/80 px-5 py-4">
            <div className="flex items-center gap-2">
              <label
                htmlFor="issue-page-size"
                className="font-serif text-sm text-muted"
              >
                Issues per page
              </label>

              <select
                id="issue-page-size"
                value={pageSize}
                onChange={(event) => {
                  setPageSize(Number(event.target.value));
                  setCurrentPage(1);
                }}
                className="h-9 cursor-pointer rounded-md border border-[#c9ad7d] bg-[#fffaf0]/90 px-2 font-serif text-xs text-[#493321] outline-none focus:border-[#657044] focus:ring-2 focus:ring-[#657044]/15"
              >
                <option value={5}>5</option>
                <option value={10}>10</option>
                <option value={20}>20</option>
                <option value={50}>50</option>
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <span className="font-serif text-sm tabular-nums text-muted">
                Page {workspace.pagination.page} of{' '}
                {workspace.pagination.totalPages}
              </span>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setCurrentPage((page) => Math.max(1, page - 1))
                  }
                  disabled={currentPage <= 1}
                  className="inline-flex h-9 items-center rounded-md border border-[#c9ad7d] px-3 font-serif text-xs font-semibold text-muted transition-colors hover:bg-[#f1dfbd]/70 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  Previous
                </button>

                <button
                  type="button"
                  onClick={() =>
                    setCurrentPage((page) =>
                      Math.min(workspace.pagination.totalPages, page + 1),
                    )
                  }
                  disabled={currentPage >= workspace.pagination.totalPages}
                  className="inline-flex h-9 items-center rounded-md border border-[#c9ad7d] px-3 font-serif text-xs font-semibold text-muted transition-colors hover:bg-[#f1dfbd]/70 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  Next
                </button>
              </div>
            </div>
          </div>
        )}
      </section>

      <div className="mt-6">
        <Link
          href="/repositories"
          className="inline-flex items-center gap-2 font-serif text-[13px] font-semibold text-[#52613a] hover:underline"
        >
          Browse your repositories
          <ArrowRight size={14} />
        </Link>
      </div>

      <TrackIssueDialog
        open={trackDialogOpen}
        onClose={() => setTrackDialogOpen(false)}
        onTracked={() => {
          setLoading(true);
          setCurrentPage(1);
          setRetryCount((count) => count + 1);
        }}
      />

      <UntrackIssueDialog
        open={issueToUntrack !== null}
        issueId={issueToUntrack?.id ?? ''}
        issueTitle={issueToUntrack?.title ?? ''}
        onClose={() => setIssueToUntrack(null)}
        onUntracked={() => {
          setLoading(true);
          setRetryCount((count) => count + 1);
        }}
      />
    </div>
  );
}
