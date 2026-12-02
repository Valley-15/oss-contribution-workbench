'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Columns3,
  ExternalLink,
  GitPullRequest,
  GripVertical,
  LayoutList,
  Plus,
  RefreshCw,
  Search,
  SlidersHorizontal,
} from 'lucide-react';

import { ApiConnectionError, ApiError } from '@/lib/api';
import {
  getPullRequests,
  updatePullRequestWorkflow,
} from '@/lib/pull-request-api';
import TrackPullRequestDialog from '@/components/pull-requests/track-pull-request-dialog';

import type {
  PullRequest,
  PullRequestFilters,
  PullRequestListResponse,
  PullRequestPlatformStatus,
  PullRequestReviewStatus,
  PullRequestWorkflowStatus,
} from '@/types/pull-requests';

const PAGE_SIZE_OPTIONS = [5, 10, 20, 50] as const;

type ViewMode = 'list' | 'board';

type ManagedWorkflowStatus = Exclude<
  PullRequestWorkflowStatus,
  'MERGED' | 'CLOSED'
>;

type BoardColumnStatus = PullRequestWorkflowStatus;

const BOARD_COLUMNS: {
  status: BoardColumnStatus;
  title: string;
  description: string;
}[] = [
  {
    status: 'TODO',
    title: 'To Do',
    description: 'Waiting to be started',
  },
  {
    status: 'IN_PROGRESS',
    title: 'In Progress',
    description: 'Work currently underway',
  },
  {
    status: 'IN_REVIEW',
    title: 'In Review',
    description: 'Waiting for review',
  },
  {
    status: 'CHANGES_REQUESTED',
    title: 'Changes Requested',
    description: 'Needs further changes',
  },
  {
    status: 'MERGED',
    title: 'Merged',
    description: 'Successfully merged',
  },
  {
    status: 'CLOSED',
    title: 'Closed',
    description: 'Closed without merging',
  },
];

function isManagedWorkflowStatus(
  status: PullRequestWorkflowStatus,
): status is ManagedWorkflowStatus {
  return (
    status === 'TODO' ||
    status === 'IN_PROGRESS' ||
    status === 'IN_REVIEW' ||
    status === 'CHANGES_REQUESTED'
  );
}

function getBoardColumnStatus(pullRequest: PullRequest): BoardColumnStatus {
  if (pullRequest.platformStatus === 'MERGED') {
    return 'MERGED';
  }

  if (pullRequest.platformStatus === 'CLOSED') {
    return 'CLOSED';
  }

  return pullRequest.workflowStatus;
}

function canMovePullRequest(pullRequest: PullRequest) {
  return (
    pullRequest.platformStatus === 'OPEN' &&
    isManagedWorkflowStatus(pullRequest.workflowStatus)
  );
}

async function getAllMatchingPullRequests(
  filters: PullRequestFilters,
): Promise<{
  pullRequests: PullRequest[];
  firstPage: PullRequestListResponse;
}> {
  const firstPage = await getPullRequests({
    ...filters,
    page: 1,
    limit: 50,
  });

  const allPullRequests = [...firstPage.pullRequests];

  for (
    let currentPage = 2;
    currentPage <= firstPage.pagination.totalPages;
    currentPage += 1
  ) {
    const response = await getPullRequests({
      ...filters,
      page: currentPage,
      limit: 50,
    });

    allPullRequests.push(...response.pullRequests);
  }

  return {
    pullRequests: allPullRequests,
    firstPage,
  };
}

function getErrorMessage(error: unknown): string {
  if (error instanceof ApiError && error.status === 401) {
    return 'Your session has expired. Please sign in again.';
  }

  if (error instanceof ApiError && error.status === 403) {
    return "You don't have permission to access these pull requests.";
  }

  if (error instanceof ApiConnectionError) {
    return "We couldn't reach your workspace. Check your connection and try again.";
  }

  if (error instanceof ApiError && error.status >= 500) {
    return 'The service is temporarily unavailable. Please try again.';
  }

  if (error instanceof Error) {
    return error.message;
  }

  return 'Something went wrong while loading pull requests.';
}

function formatPlatformStatus(status: PullRequestPlatformStatus | null) {
  switch (status) {
    case 'MERGED':
      return 'Merged';
    case 'CLOSED':
      return 'Closed';
    case 'OPEN':
      return 'Open';
    default:
      return 'Unknown';
  }
}

function formatReviewStatus(status: PullRequestReviewStatus) {
  switch (status) {
    case 'APPROVED':
      return 'Approved';
    case 'CHANGES_REQUESTED':
      return 'Changes requested';
    case 'COMMENTED':
      return 'Reviewed';
    default:
      return 'Awaiting review';
  }
}

function formatWorkflowStatus(status: PullRequestWorkflowStatus) {
  switch (status) {
    case 'TODO':
      return 'To do';
    case 'IN_PROGRESS':
      return 'In progress';
    case 'IN_REVIEW':
      return 'In review';
    case 'CHANGES_REQUESTED':
      return 'Changes requested';
    case 'MERGED':
      return 'Merged';
    case 'CLOSED':
      return 'Closed';
  }
}

function formatDate(value: string | null) {
  if (!value) return 'Date unavailable';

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

function StatusLabel({
  children,
  tone = 'neutral',
  tooltip,
}: {
  children: React.ReactNode;
  tone?: 'neutral' | 'olive' | 'gold' | 'rose';
  tooltip?: string;
}) {
  const tones = {
    neutral: 'border-[#c9ad7d] bg-[#f0e4ce] text-[#68543a]',
    olive: 'border-[#a1a984] bg-[#e5e9d9] text-[#52613a]',
    gold: 'border-[#c6a66f] bg-[#f1dfb9] text-[#75552b]',
    rose: 'border-[#c99b89] bg-[#f3e0d8] text-[#884c3d]',
  };

  return (
    <span
      title={tooltip}
      aria-label={tooltip}
      tabIndex={tooltip ? 0 : undefined}
      className={`inline-flex shrink-0 cursor-help items-center whitespace-nowrap rounded-full border px-2 py-1 font-serif text-[11px] font-semibold ${tones[tone]}`}
    >
      {children}
    </span>
  );
}

function ParchmentPanel({ children }: { children: React.ReactNode }) {
  return (
    <div
      className="overflow-hidden rounded-xl border border-[#c49b5e] shadow-[0_2px_7px_rgba(81,51,21,0.09)]"
      style={{
        backgroundImage: "url('/artwork/parchment-light.png')",
        backgroundSize: 'cover',
        backgroundPosition: 'center',
      }}
    >
      {children}
    </div>
  );
}

function getWorkflowTone(status: PullRequestWorkflowStatus) {
  if (status === 'IN_PROGRESS' || status === 'IN_REVIEW') {
    return 'olive';
  }

  if (status === 'CHANGES_REQUESTED') {
    return 'rose';
  }

  if (status === 'MERGED') {
    return 'gold';
  }

  return 'neutral';
}

function PullRequestCard({ pullRequest }: { pullRequest: PullRequest }) {
  const platformName =
    pullRequest.repository?.platform === 'GITLAB' ? 'GitLab' : 'GitHub';

  return (
    <article className="px-5 py-5 transition-colors hover:bg-[#ead8b8]/25 sm:px-6">
      <div className="flex items-start gap-3">
        <GitPullRequest
          size={21}
          strokeWidth={1.8}
          className="mt-1 shrink-0 text-[#876027]"
        />

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-serif text-base font-semibold leading-snug text-[#493321]">
              {pullRequest.title}
            </h2>

            {pullRequest.isDraft && <StatusLabel>Draft</StatusLabel>}
          </div>

          <p className="mt-1 font-serif text-sm italic text-muted">
            {pullRequest.repository?.fullName ?? 'Unknown repository'}
            {' · '}
            {platformName}
            {' · '}#{pullRequest.externalId}
          </p>

          <div className="mt-3 flex flex-wrap items-center gap-1.5 lg:flex-nowrap">
            <StatusLabel
              tone={
                pullRequest.platformStatus === 'MERGED'
                  ? 'gold'
                  : pullRequest.platformStatus === 'OPEN'
                    ? 'olive'
                    : 'neutral'
              }
              tooltip="Provider status: The actual status on GitHub or GitLab — whether this pull request is open, merged, or closed."
            >
              Provider status:{' '}
              {formatPlatformStatus(pullRequest.platformStatus)}
            </StatusLabel>

            <StatusLabel
              tone={
                pullRequest.reviewStatus === 'APPROVED'
                  ? 'olive'
                  : pullRequest.reviewStatus === 'CHANGES_REQUESTED'
                    ? 'rose'
                    : 'neutral'
              }
              tooltip="Review status: Feedback from reviewers — whether this pull request was approved, received a request for changes, or received comments."
            >
              Review status: {formatReviewStatus(pullRequest.reviewStatus)}
            </StatusLabel>

            <StatusLabel
              tone={getWorkflowTone(pullRequest.workflowStatus)}
              tooltip="Your workflow: Your personal progress tracker. It shows how you are organizing this pull request in your workspace, independently of its GitHub or GitLab status."
            >
              Workflow status:{' '}
              {formatWorkflowStatus(pullRequest.workflowStatus)}
            </StatusLabel>
          </div>

          {(pullRequest.labels?.length ?? 0) > 0 && (
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <span className="font-serif text-xs font-semibold text-muted">
                Labels:
              </span>

              {pullRequest.labels.map((label) => (
                <span
                  key={label}
                  className="inline-flex items-center rounded-full border border-[#c9ad7d] bg-[#f1dfbd]/70 px-2.5 py-1 font-serif text-[11px] font-medium text-[#594323]"
                >
                  {label}
                </span>
              ))}
            </div>
          )}

          {(pullRequest.reviewers?.length ?? 0) > 0 && (
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <span className="font-serif text-xs font-semibold text-muted">
                Reviewers:
              </span>

              {pullRequest.reviewers.map((reviewer) => (
                <span
                  key={reviewer}
                  className="inline-flex items-center rounded-md border border-[#c9ad7d]/80 bg-[#fffaf0]/70 px-2 py-1 font-serif text-[11px] text-[#594323]"
                >
                  {reviewer}
                </span>
              ))}
            </div>
          )}

          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 font-serif text-xs text-muted">
            {pullRequest.authorLogin && (
              <span>By {pullRequest.authorLogin}</span>
            )}

            {pullRequest.baseBranch && (
              <span>
                {pullRequest.headBranch ?? 'Unknown branch'}
                {' → '}
                {pullRequest.baseBranch}
              </span>
            )}

            <span>Updated {formatDate(pullRequest.providerUpdatedAt)}</span>
          </div>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-4">
          <Link
            href={`/pull-requests/${encodeURIComponent(pullRequest.id)}`}
            className="inline-flex min-h-10 items-center gap-2 rounded-md border border-[#9b7b45] bg-[#52613a] px-4 font-serif text-xs font-semibold text-white transition-colors hover:bg-[#43502f] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#657044]"
          >
            View details
            <ArrowRight size={14} />
          </Link>

          <a
            href={pullRequest.url}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`Open ${pullRequest.title} on ${platformName}`}
            className="inline-flex min-h-10 items-center gap-2 font-serif text-xs font-semibold text-[#493321] transition-colors hover:text-[#52613a] hover:underline"
          >
            Open on {platformName}
            <ExternalLink size={14} />
          </a>
        </div>
      </div>
    </article>
  );
}

function BoardPullRequestCard({
  pullRequest,
  updating,
  dragging,
  onDragStart,
  onDragEnd,
  onRestoreWorkflow,
  onMoveWorkflow,
}: {
  pullRequest: PullRequest;
  updating: boolean;
  dragging: boolean;
  onDragStart: (event: React.DragEvent<HTMLElement>) => void;
  onDragEnd: () => void;
  onRestoreWorkflow: () => void;
  onMoveWorkflow: (status: ManagedWorkflowStatus) => void;
}) {
  const platformName =
    pullRequest.repository?.platform === 'GITLAB' ? 'GitLab' : 'GitHub';

  const draggable = canMovePullRequest(pullRequest);

  return (
    <article
      draggable={draggable && !updating}
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
      className={`rounded-lg border border-[#c9ad7d] bg-[#fff7e8]/80 p-3 shadow-[0_1px_4px_rgba(81,51,21,0.08)] transition-all duration-150 ${
        draggable
          ? 'cursor-grab active:cursor-grabbing hover:shadow-md'
          : 'cursor-default'
      } ${updating ? 'opacity-60' : ''} ${
        dragging ? 'scale-[0.98] opacity-40' : ''
      }`}
    >
      <div className="flex items-start gap-2">
        {draggable && (
          <GripVertical size={16} className="mt-0.5 shrink-0 text-[#a18455]" />
        )}

        <div className="min-w-0 flex-1">
          <Link
            href={`/pull-requests/${encodeURIComponent(pullRequest.id)}`}
            draggable={false}
            className="font-serif text-sm font-semibold leading-snug text-[#493321] hover:text-[#52613a] hover:underline"
          >
            {pullRequest.title}
          </Link>

          <p className="mt-2 truncate font-serif text-xs italic text-muted">
            {pullRequest.repository?.fullName ?? 'Unknown repository'}
          </p>

          <div className="mt-2 flex flex-wrap items-center gap-2">
            <StatusLabel
              tone={
                pullRequest.platformStatus === 'MERGED'
                  ? 'gold'
                  : pullRequest.platformStatus === 'OPEN'
                    ? 'olive'
                    : 'neutral'
              }
            >
              {formatPlatformStatus(pullRequest.platformStatus)}
            </StatusLabel>

            {pullRequest.isDraft && <StatusLabel>Draft</StatusLabel>}
          </div>

          {(pullRequest.labels?.length ?? 0) > 0 && (
            <div className="mt-3 flex flex-wrap items-center gap-1.5">
              {pullRequest.labels.map((label) => (
                <span
                  key={label}
                  className="inline-flex items-center rounded-full border border-[#c9ad7d] bg-[#f1dfbd]/70 px-2 py-0.5 font-serif text-[10px] font-medium text-[#594323]"
                >
                  {label}
                </span>
              ))}
            </div>
          )}

          {(pullRequest.reviewers?.length ?? 0) > 0 && (
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              <span className="font-serif text-[10px] font-semibold text-muted">
                Reviewers:
              </span>

              {pullRequest.reviewers.map((reviewer) => (
                <span
                  key={reviewer}
                  className="inline-flex items-center rounded-md border border-[#c9ad7d]/80 bg-[#fffaf0]/70 px-2 py-0.5 font-serif text-[10px] text-[#594323]"
                >
                  {reviewer}
                </span>
              ))}
            </div>
          )}

          <div className="mt-3 flex items-center justify-between gap-2">
            <span className="font-serif text-xs text-muted">
              {platformName} · #{pullRequest.externalId}
            </span>

            <a
              href={pullRequest.url}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`Open ${pullRequest.title} on ${platformName}`}
              draggable={false}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#80602d] hover:text-[#52613a]"
            >
              <ExternalLink size={13} />
            </a>
          </div>

          {updating && (
            <p className="mt-2 font-serif text-xs italic text-muted">
              Saving status...
            </p>
          )}

          {pullRequest.platformStatus === 'OPEN' &&
            (pullRequest.workflowStatus === 'MERGED' ||
              pullRequest.workflowStatus === 'CLOSED') && (
              <button
                type="button"
                onClick={onRestoreWorkflow}
                disabled={updating}
                className="mt-3 inline-flex min-h-9 items-center rounded-md border border-[#a1a984] bg-[#e5e9d9] px-3 font-serif text-xs font-semibold text-[#52613a] transition-colors hover:bg-[#d9e1c9] disabled:cursor-not-allowed disabled:opacity-50"
              >
                Move to To Do
              </button>
            )}

          {canMovePullRequest(pullRequest) && (
            <div className="mt-3 flex items-center gap-2">
              <label
                htmlFor={`workflow-${pullRequest.id}`}
                className="shrink-0 font-serif text-xs font-semibold text-muted"
              >
                Move to:
              </label>

              <select
                id={`workflow-${pullRequest.id}`}
                title={formatWorkflowStatus(pullRequest.workflowStatus)}
                value={pullRequest.workflowStatus}
                onChange={(event) =>
                  onMoveWorkflow(event.target.value as ManagedWorkflowStatus)
                }
                disabled={updating}
                className="min-h-9 min-w-0 flex-1 rounded-md border border-[#c9ad7d] bg-[#fffaf0] px-2 font-serif text-xs text-[#594323] outline-none transition-colors focus:border-[#657044] focus:ring-2 focus:ring-[#657044]/20 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <option value="TODO">To Do</option>
                <option value="IN_PROGRESS">In Progress</option>
                <option value="IN_REVIEW">In Review</option>
                <option value="CHANGES_REQUESTED">Changes</option>
              </select>
            </div>
          )}
        </div>
      </div>
    </article>
  );
}

export default function PullRequestsPage() {
  const [data, setData] = useState<PullRequestListResponse | null>(null);
  const [boardPullRequests, setBoardPullRequests] = useState<PullRequest[]>([]);

  const [error, setError] = useState<string | null>(null);
  const [boardActionError, setBoardActionError] = useState<string | null>(null);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState<(typeof PAGE_SIZE_OPTIONS)[number]>(5);

  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');

  const [platformStatus, setPlatformStatus] = useState<
    PullRequestPlatformStatus | ''
  >('');
  const [reviewStatus, setReviewStatus] = useState<
    PullRequestReviewStatus | ''
  >('');
  const [workflowStatus, setWorkflowStatus] = useState<
    PullRequestWorkflowStatus | ''
  >('');

  const [viewMode, setViewMode] = useState<ViewMode>('list');
  const [draggedPullRequestId, setDraggedPullRequestId] = useState<
    string | null
  >(null);
  const [dragOverColumn, setDragOverColumn] =
    useState<BoardColumnStatus | null>(null);
  const [updatingPullRequestIds, setUpdatingPullRequestIds] = useState<
    string[]
  >([]);

  const [showTrackDialog, setShowTrackDialog] = useState(false);
  const [refreshCount, setRefreshCount] = useState(0);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(1);
    }, 350);

    return () => window.clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    let active = true;

    async function fetchData() {
      try {
        setError(null);
        setBoardActionError(null);

        const filters: PullRequestFilters = {
          ...(search ? { search } : {}),
          ...(platformStatus ? { platformStatus } : {}),
          ...(reviewStatus ? { reviewStatus } : {}),
          ...(workflowStatus ? { workflowStatus } : {}),
        };

        if (viewMode === 'board') {
          const result = await getAllMatchingPullRequests(filters);

          if (active) {
            setBoardPullRequests(result.pullRequests);
            setData(result.firstPage);
          }
        } else {
          const response = await getPullRequests({
            ...filters,
            page,
            limit,
          });

          if (active) {
            setData(response);
          }
        }
      } catch (err) {
        if (active) {
          setError(getErrorMessage(err));
        }
      } finally {
        if (active) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    }

    fetchData();

    return () => {
      active = false;
    };
  }, [
    page,
    limit,
    search,
    platformStatus,
    reviewStatus,
    workflowStatus,
    refreshCount,
    viewMode,
  ]);

  function handleTracked() {
    setShowTrackDialog(false);
    setSuccessMessage('Pull request added to your workspace.');
    setPage(1);
    setRefreshCount((count) => count + 1);
  }

  function clearFilters() {
    setSearchInput('');
    setSearch('');
    setPlatformStatus('');
    setReviewStatus('');
    setWorkflowStatus('');
    setPage(1);
  }

  function handleViewChange(nextView: ViewMode) {
    if (nextView === viewMode) return;

    setLoading(true);
    setError(null);
    setViewMode(nextView);
  }

  async function handleWorkflowDrop(
    pullRequestId: string,
    targetStatus: BoardColumnStatus,
  ) {
    if (!isManagedWorkflowStatus(targetStatus)) {
      return;
    }

    const originalPullRequest = boardPullRequests.find(
      (pullRequest) => pullRequest.id === pullRequestId,
    );

    const isReopenedPullRequest =
      originalPullRequest?.platformStatus === 'OPEN' &&
      (originalPullRequest.workflowStatus === 'MERGED' ||
        originalPullRequest.workflowStatus === 'CLOSED');

    if (
      !originalPullRequest ||
      (!canMovePullRequest(originalPullRequest) && !isReopenedPullRequest) ||
      originalPullRequest.workflowStatus === targetStatus ||
      updatingPullRequestIds.includes(pullRequestId)
    ) {
      return;
    }

    const previousStatus = originalPullRequest.workflowStatus;

    setBoardActionError(null);
    setSuccessMessage(null);
    setUpdatingPullRequestIds((current) => [...current, pullRequestId]);

    // Update the card immediately so the board feels responsive.
    setBoardPullRequests((current) =>
      current.map((pullRequest) =>
        pullRequest.id === pullRequestId
          ? { ...pullRequest, workflowStatus: targetStatus }
          : pullRequest,
      ),
    );

    try {
      const response = await updatePullRequestWorkflow(pullRequestId, {
        workflowStatus: targetStatus,
      });

      if (response.pullRequest) {
        const updatedPullRequest = response.pullRequest;

        setBoardPullRequests((current) =>
          current.map((pullRequest) =>
            pullRequest.id === pullRequestId
              ? {
                  ...pullRequest,
                  ...updatedPullRequest,
                  repository:
                    updatedPullRequest.repository ?? pullRequest.repository,
                  activities:
                    updatedPullRequest.activities ?? pullRequest.activities,
                }
              : pullRequest,
          ),
        );
      }

      setSuccessMessage(
        `Pull request moved to ${formatWorkflowStatus(targetStatus)}.`,
      );
    } catch (err) {
      // Restore the original status if the server rejects the update.
      setBoardPullRequests((current) =>
        current.map((pullRequest) =>
          pullRequest.id === pullRequestId
            ? { ...pullRequest, workflowStatus: previousStatus }
            : pullRequest,
        ),
      );

      setBoardActionError(getErrorMessage(err));
    } finally {
      setUpdatingPullRequestIds((current) =>
        current.filter((id) => id !== pullRequestId),
      );
      setDraggedPullRequestId(null);
      setDragOverColumn(null);
    }
  }

  if (loading) {
    return (
      <div className="mx-auto max-w-[1200px] px-6 py-12 md:px-10">
        <p className="font-serif text-base italic text-muted">
          Gathering your pull requests...
        </p>
      </div>
    );
  }

  if (error) {
    const sessionExpired = error.includes('session');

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
              : 'Pull requests unavailable'}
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
                setRefreshCount((count) => count + 1);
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

  const hasFilters =
    searchInput !== '' ||
    platformStatus !== '' ||
    reviewStatus !== '' ||
    workflowStatus !== '';

  const displayedPullRequests =
    viewMode === 'board' ? boardPullRequests : (data?.pullRequests ?? []);

  return (
    <div className="mx-auto max-w-[1400px] space-y-7 px-5 py-7 md:px-8 md:py-9 xl:px-10">
      {/* Page introduction */}
      <section
        className="relative isolate overflow-hidden rounded-xl border border-[#c49b5e] px-6 py-4.5 shadow-sm md:px-9"
        style={{
          backgroundImage: "url('/artwork/parchment-light.png')",
          backgroundSize: 'cover',
          backgroundPosition: 'center',
        }}
      >
        <div className="relative z-10 max-w-2xl">
          <p className="font-serif text-[10px] font-bold uppercase tracking-[0.2em] text-muted">
            Your workspace
          </p>

          <h1 className="mt-1 font-serif text-2xl font-bold tracking-tight text-[#49301c] md:text-3xl">
            Pull requests
          </h1>

          <p className="mt-1 font-serif text-sm italic text-muted md:text-base">
            Follow your contributions and keep track of every review.
          </p>

          <button
            type="button"
            onClick={() => {
              setSuccessMessage(null);
              setShowTrackDialog(true);
            }}
            className="mt-3 inline-flex min-h-9 items-center gap-2 rounded-lg border border-[#80602d] bg-[#657044] px-4 font-serif text-xs font-semibold text-[#fff9ec] shadow-sm transition-colors hover:bg-[#53603a] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#657044]"
          >
            <Plus size={15} />
            Track a pull request
          </button>
        </div>
      </section>

      {successMessage && (
        <div
          role="status"
          className="flex items-center justify-between gap-3 rounded-lg border border-[#a1a984] bg-[#e5e9d9]/80 px-4 py-3 font-serif text-sm text-[#52613a]"
        >
          {successMessage}

          <button
            type="button"
            onClick={() => setSuccessMessage(null)}
            className="font-semibold underline underline-offset-4"
          >
            Dismiss
          </button>
        </div>
      )}

      {boardActionError && (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 rounded-lg border border-[#c99b89] bg-[#f3e0d8]/80 px-4 py-3 font-serif text-sm text-[#884c3d]"
        >
          {boardActionError}

          <button
            type="button"
            onClick={() => setBoardActionError(null)}
            className="font-semibold underline underline-offset-4"
          >
            Dismiss
          </button>
        </div>
      )}

      <ParchmentPanel>
        {/* Panel heading and view toggle */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#c9ad7d]/80 px-5 py-4 sm:px-6">
          <div>
            <h2 className="font-serif text-xl font-semibold text-[#493321]">
              Your pull requests
            </h2>

            <p className="mt-1 font-serif text-sm italic text-muted">
              Browse and manage your tracked contributions.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div
              className="inline-flex rounded-lg border border-[#c9ad7d] bg-[#fff7e8]/70 p-1"
              aria-label="Pull request view"
            >
              <button
                type="button"
                onClick={() => handleViewChange('list')}
                aria-pressed={viewMode === 'list'}
                className={`inline-flex min-h-8 items-center gap-2 rounded-md px-3 font-serif text-xs font-semibold transition-colors ${
                  viewMode === 'list'
                    ? 'bg-[#657044] text-white shadow-sm'
                    : 'text-[#594323] hover:bg-[#ead8b8]/70'
                }`}
              >
                <LayoutList size={15} />
                List
              </button>

              <button
                type="button"
                onClick={() => handleViewChange('board')}
                aria-pressed={viewMode === 'board'}
                className={`inline-flex min-h-8 items-center gap-2 rounded-md px-3 font-serif text-xs font-semibold transition-colors ${
                  viewMode === 'board'
                    ? 'bg-[#657044] text-white shadow-sm'
                    : 'text-[#594323] hover:bg-[#ead8b8]/70'
                }`}
              >
                <Columns3 size={15} />
                Board
              </button>
            </div>

            <button
              type="button"
              onClick={() => {
                setRefreshing(true);
                setRefreshCount((count) => count + 1);
              }}
              disabled={loading || refreshing}
              className="inline-flex min-h-9 items-center gap-2 rounded-md border border-[#b99a68] px-3 font-serif text-sm font-semibold text-[#594323] transition-colors hover:bg-[#ead8b8]/70 disabled:opacity-50"
            >
              <RefreshCw
                size={15}
                className={refreshing ? 'animate-spin' : ''}
              />
              Refresh
            </button>
          </div>
        </div>

        {/* Shared search and filters */}
        <div className="space-y-4 border-b border-[#c9ad7d]/70 px-5 py-5 sm:px-6">
          <div className="relative">
            <Search
              size={17}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-[#80602d]"
            />

            <input
              type="search"
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
              placeholder="Search pull requests or repositories..."
              aria-label="Search pull requests"
              className="min-h-11 w-full rounded-lg border border-[#c9ad7d] bg-[#fffaf0]/75 pl-10 pr-3 font-serif text-sm text-[#493321] outline-none transition-shadow placeholder:text-[#9b8a70] focus:border-[#80602d] focus:ring-2 focus:ring-[#c49b5e]/30"
            />
          </div>

          <div className="flex items-center gap-2">
            <SlidersHorizontal size={16} className="shrink-0 text-[#80602d]" />

            <div className="grid flex-1 grid-cols-1 gap-3 sm:grid-cols-3">
              <select
                value={platformStatus}
                onChange={(event) => {
                  setPlatformStatus(
                    event.target.value as PullRequestPlatformStatus | '',
                  );
                  setPage(1);
                }}
                aria-label="Filter by provider status"
                className="min-h-10 cursor-pointer rounded-lg border border-[#c9ad7d] bg-[#fffaf0]/75 px-3 font-serif text-sm text-[#594323] outline-none focus:border-[#80602d]"
              >
                <option value="">All provider statuses</option>
                <option value="OPEN">Open</option>
                <option value="MERGED">Merged</option>
                <option value="CLOSED">Closed</option>
              </select>

              <select
                value={reviewStatus}
                onChange={(event) => {
                  setReviewStatus(
                    event.target.value as PullRequestReviewStatus | '',
                  );
                  setPage(1);
                }}
                aria-label="Filter by review status"
                className="min-h-10 cursor-pointer rounded-lg border border-[#c9ad7d] bg-[#fffaf0]/75 px-3 font-serif text-sm text-[#594323] outline-none focus:border-[#80602d]"
              >
                <option value="">All review statuses</option>
                <option value="PENDING">Awaiting review</option>
                <option value="APPROVED">Approved</option>
                <option value="CHANGES_REQUESTED">Changes requested</option>
                <option value="COMMENTED">Reviewed</option>
              </select>

              <select
                value={workflowStatus}
                onChange={(event) => {
                  setWorkflowStatus(
                    event.target.value as PullRequestWorkflowStatus | '',
                  );
                  setPage(1);
                }}
                aria-label="Filter by workflow status"
                className="min-h-10 cursor-pointer rounded-lg border border-[#c9ad7d] bg-[#fffaf0]/75 px-3 font-serif text-sm text-[#594323] outline-none focus:border-[#80602d]"
              >
                <option value="">All workflow statuses</option>
                <option value="TODO">To do</option>
                <option value="IN_PROGRESS">In progress</option>
                <option value="IN_REVIEW">In review</option>
                <option value="CHANGES_REQUESTED">Changes requested</option>
                <option value="MERGED">Merged</option>
                <option value="CLOSED">Closed</option>
              </select>
            </div>
          </div>

          {hasFilters && (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={clearFilters}
                className="font-serif text-xs font-semibold text-[#52613a] underline underline-offset-4 hover:text-[#39472b]"
              >
                Clear filters
              </button>
            </div>
          )}
        </div>

        {displayedPullRequests.length > 0 ? (
          viewMode === 'list' ? (
            /* List view */
            <>
              <div className="divide-y divide-[#c9ad7d]/70">
                {displayedPullRequests.map((pullRequest) => (
                  <PullRequestCard
                    key={pullRequest.id}
                    pullRequest={pullRequest}
                  />
                ))}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-4 border-t border-[#c9ad7d]/70 px-5 py-4 sm:px-6">
                {/* Results summary and page-size control */}
                <div className="flex flex-wrap items-center gap-4">
                  <span className="font-serif text-sm text-muted">
                    Showing {(page - 1) * limit + 1}
                    {'–'}
                    {Math.min(page * limit, data?.pagination.total ?? 0)}
                    {' of '}
                    {data?.pagination.total ?? 0}
                    {' pull requests'}
                  </span>

                  <label className="flex items-center gap-2 border-l border-[#c9ad7d]/70 pl-4 font-serif text-sm text-muted">
                    <span>Per page</span>

                    <select
                      value={limit}
                      onChange={(event) => {
                        setLimit(
                          Number(
                            event.target.value,
                          ) as (typeof PAGE_SIZE_OPTIONS)[number],
                        );
                        setPage(1);
                      }}
                      className="min-h-8 cursor-pointer rounded-md border border-[#c9ad7d] bg-[#fffaf0]/75 px-2 text-[#594323] outline-none focus:border-[#80602d]"
                      aria-label="Pull requests per page"
                    >
                      {PAGE_SIZE_OPTIONS.map((size) => (
                        <option key={size} value={size}>
                          {size}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                {/* Pagination navigation */}
                <div className="flex items-center gap-3 border-l border-[#c9ad7d]/70 pl-4">
                  <span className="font-serif text-sm text-muted">
                    Page {data?.pagination.page ?? 1} of{' '}
                    {Math.max(data?.pagination.totalPages ?? 1, 1)}
                  </span>

                  <button
                    type="button"
                    disabled={page <= 1}
                    onClick={() => setPage((current) => current - 1)}
                    aria-label="Previous page"
                    className="rounded-md border border-[#b99a68] p-2 text-[#594323] transition-colors hover:bg-[#ead8b8]/70 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <ChevronLeft size={17} />
                  </button>

                  <button
                    type="button"
                    disabled={page >= (data?.pagination.totalPages ?? 1)}
                    onClick={() => setPage((current) => current + 1)}
                    aria-label="Next page"
                    className="rounded-md border border-[#b99a68] p-2 text-[#594323] transition-colors hover:bg-[#ead8b8]/70 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <ChevronRight size={17} />
                  </button>
                </div>
              </div>
            </>
          ) : (
            /* Board view */
            <div className="p-4 sm:p-5">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-serif text-base font-semibold text-[#493321]">
                    Pull request workflow
                  </h3>
                  <p className="mt-1 font-serif atelier-text-supporting italic text-muted">
                    Drag open pull requests between the first four columns to
                    update your personal workflow.
                  </p>
                </div>

                <span className="font-serif atelier-text-supporting text-muted">
                  {boardPullRequests.length} matching pull requests
                </span>
              </div>

              <div className="overflow-x-auto pb-3">
                <div className="flex min-h-[430px] w-max items-start gap-4">
                  {BOARD_COLUMNS.map((column) => {
                    const columnPullRequests = boardPullRequests.filter(
                      (pullRequest) =>
                        getBoardColumnStatus(pullRequest) === column.status,
                    );

                    const isDropTarget =
                      dragOverColumn === column.status &&
                      isManagedWorkflowStatus(column.status);

                    return (
                      <section
                        key={column.status}
                        onDragOver={(event) => {
                          if (!isManagedWorkflowStatus(column.status)) return;

                          event.preventDefault();
                          event.dataTransfer.dropEffect = 'move';
                          setDragOverColumn(column.status);
                        }}
                        onDragLeave={() => {
                          setDragOverColumn((current) =>
                            current === column.status ? null : current,
                          );
                        }}
                        onDrop={(event) => {
                          event.preventDefault();

                          const pullRequestId =
                            event.dataTransfer.getData('text/plain') ||
                            draggedPullRequestId;

                          setDragOverColumn(null);

                          if (
                            pullRequestId &&
                            isManagedWorkflowStatus(column.status)
                          ) {
                            void handleWorkflowDrop(
                              pullRequestId,
                              column.status,
                            );
                          }
                        }}
                        className={`flex w-[270px] shrink-0 flex-col overflow-hidden rounded-xl border-2 transition-all duration-150 ${
                          isDropTarget
                            ? 'border-[#657044] bg-[#e5e9d9]/80 shadow-inner'
                            : 'border-[#c9ad7d] bg-[#f8eedb]/65'
                        }`}
                      >
                        <div className="border-b border-[#c9ad7d]/80 px-4 py-3">
                          <div className="flex items-center justify-between gap-2">
                            <h4 className="font-serif text-sm font-bold text-[#493321]">
                              {column.title}
                            </h4>

                            <span className="inline-flex min-w-6 items-center justify-center rounded-full border border-[#c9ad7d] bg-[#fff7e8] px-2 py-0.5 font-serif text-xs font-semibold text-[#594323]">
                              {columnPullRequests.length}
                            </span>
                          </div>

                          <p className="mt-1 font-serif text-xs italic text-muted">
                            {column.description}
                          </p>

                          {!isManagedWorkflowStatus(column.status) && (
                            <p className="mt-2 font-serif text-[10px] font-semibold uppercase tracking-wide text-[#80602d]">
                              Provider controlled
                            </p>
                          )}
                        </div>

                        <div className="flex max-h-[620px] min-h-[300px] flex-col gap-3 overflow-y-auto p-3">
                          {columnPullRequests.length > 0 ? (
                            columnPullRequests.map((pullRequest) => (
                              <BoardPullRequestCard
                                key={pullRequest.id}
                                pullRequest={pullRequest}
                                dragging={
                                  draggedPullRequestId === pullRequest.id
                                }
                                updating={updatingPullRequestIds.includes(
                                  pullRequest.id,
                                )}

                                onDragStart={(event) => {
                                  if (!canMovePullRequest(pullRequest)) {
                                    event.preventDefault();
                                    return;
                                  }

                                  setDraggedPullRequestId(pullRequest.id);

                                  event.dataTransfer.effectAllowed = 'move';
                                  event.dataTransfer.setData(
                                    'text/plain',
                                    pullRequest.id,
                                  );

                                  // Create a separate, solid drag preview.
                                  const dragPreview =
                                    event.currentTarget.cloneNode(
                                      true,
                                    ) as HTMLElement;

                                  // Remove styles used to fade the original card.
                                  dragPreview.classList.remove(
                                    'opacity-40',
                                    'opacity-60',
                                    'scale-[0.98]',
                                  );

                                  dragPreview.style.width = `${event.currentTarget.offsetWidth}px`;
                                  dragPreview.style.position = 'fixed';
                                  dragPreview.style.top = '-1000px';
                                  dragPreview.style.left = '-1000px';
                                  dragPreview.style.opacity = '1';
                                  dragPreview.style.transform = 'rotate(1deg)';
                                  dragPreview.style.background = '#fff7e8';
                                  dragPreview.style.border =
                                    '1px solid #b99a68';
                                  dragPreview.style.borderRadius = '10px';
                                  dragPreview.style.boxShadow =
                                    '0 8px 20px rgba(81, 51, 21, 0.2)';
                                  dragPreview.style.pointerEvents = 'none';

                                  document.body.appendChild(dragPreview);

                                  event.dataTransfer.setDragImage(
                                    dragPreview,
                                    35,
                                    25,
                                  );

                                  window.setTimeout(() => {
                                    dragPreview.remove();
                                  }, 0);
                                }}

                                onDragEnd={() => {
                                  setDraggedPullRequestId(null);
                                  setDragOverColumn(null);
                                }}

                                onRestoreWorkflow={() => {
                                  void handleWorkflowDrop(
                                    pullRequest.id,
                                    'TODO',
                                  );
                                }}

                                onMoveWorkflow={(status) => {
                                  void handleWorkflowDrop(
                                    pullRequest.id,
                                    status,
                                  );
                                }}
                              />
                            ))
                          ) : (
                            <div className="flex flex-1 items-center justify-center rounded-lg border border-dashed border-[#c9ad7d]/80 px-3 py-8 text-center">
                              <p className="font-serif text-xs italic text-muted">
                                {isDropTarget
                                  ? 'Release to move here.'
                                  : 'No pull requests here.'}
                              </p>
                            </div>
                          )}
                        </div>
                      </section>
                    );
                  })}
                </div>
              </div>

              <p className="mt-3 font-serif atelier-text-supporting italic text-muted">
                Merged and Closed pull requests are controlled by GitHub or
                GitLab and cannot be moved manually.
              </p>
            </div>
          )
        ) : (
          /* Empty state */
          <div className="px-5 py-14 text-center sm:px-8">
            <GitPullRequest
              size={35}
              strokeWidth={1.4}
              className="mx-auto text-[#a17a43]"
            />

            <h3 className="mt-4 font-serif text-xl font-semibold text-[#493321]">
              {hasFilters
                ? 'No matching pull requests'
                : 'Your workspace is waiting'}
            </h3>

            <p className="mx-auto mt-2 max-w-md font-serif text-sm italic leading-relaxed text-muted">
              {hasFilters
                ? 'Try changing your search or filters to find what you are looking for.'
                : 'Track your first GitHub or GitLab pull request to start following your contributions.'}
            </p>

            {hasFilters ? (
              <button
                type="button"
                onClick={clearFilters}
                className="mt-5 font-serif text-sm font-semibold text-[#52613a] underline underline-offset-4 hover:text-[#39472b]"
              >
                Clear filters
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setShowTrackDialog(true)}
                className="mt-5 inline-flex min-h-10 items-center gap-2 rounded-lg border border-[#80602d] bg-[#657044] px-4 font-serif text-sm font-semibold text-[#fff9ec] transition-colors hover:bg-[#53603a]"
              >
                <Plus size={16} />
                Track your first pull request
              </button>
            )}
          </div>
        )}
      </ParchmentPanel>

      {showTrackDialog && (
        <TrackPullRequestDialog
          onClose={() => setShowTrackDialog(false)}
          onTracked={handleTracked}
        />
      )}
    </div>
  );
}
