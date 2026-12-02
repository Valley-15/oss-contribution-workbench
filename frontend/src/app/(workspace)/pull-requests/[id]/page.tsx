'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import {
  ArrowLeft,
  ExternalLink,
  GitBranch,
  CalendarDays,
  Clock3,
  UserRound,
  GitMerge,
  MessageSquareText,
  RefreshCw,
  ChevronLeft,
  ChevronRight,
  Trash2,
} from 'lucide-react';
import { apiGet, apiDelete, ApiError, ApiConnectionError } from '@/lib/api';

import { syncPullRequest } from '@/lib/pull-request-api';
import RemovePullRequestDialog from '@/components/pull-requests/RemovePullRequestDialog';

type PullRequest = {
  id: string;
  title: string;
  url: string;
  externalId: string;
  platformStatus: 'OPEN' | 'CLOSED' | 'MERGED' | null;
  reviewStatus: 'PENDING' | 'APPROVED' | 'CHANGES_REQUESTED' | 'COMMENTED';
  workflowStatus:
    | 'TODO'
    | 'IN_PROGRESS'
    | 'IN_REVIEW'
    | 'CHANGES_REQUESTED'
    | 'MERGED'
    | 'CLOSED';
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
  repository: {
    id: string;
    fullName: string;
    platform: 'GITHUB' | 'GITLAB';
    url: string;
  };
  activities?: {
    id: string;
    type: string;
    description: string;
    createdAt: string;
  }[];
};

type PullRequestResponse = {
  pullRequest: PullRequest;
};

const ACTIVITIES_PER_PAGE = 5;

function formatDate(value: string | null) {
  if (!value) return 'Not available';

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return 'Not available';

  return new Intl.DateTimeFormat(undefined, {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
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
      className={`inline-flex cursor-help items-center rounded-full border px-3 py-1 font-serif text-xs font-semibold ${tones[tone]}`}
    >
      {children}
    </span>
  );
}

function formatPlatformStatus(status: PullRequest['platformStatus']) {
  if (status === 'MERGED') return 'Merged';
  if (status === 'CLOSED') return 'Closed';
  if (status === 'OPEN') return 'Open';
  return 'Unknown';
}

function formatReviewStatus(status: PullRequest['reviewStatus']) {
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

function formatWorkflowStatus(status: PullRequest['workflowStatus']) {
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

function getErrorMessage(error: unknown) {
  if (error instanceof ApiError && error.status === 401) {
    return 'Your session has expired. Please sign in again.';
  }

  if (error instanceof ApiError && error.status === 404) {
    return 'This pull request could not be found. It may have been removed from your workspace.';
  }

  if (error instanceof ApiError && error.status === 403) {
    return "You don't have permission to access this pull request.";
  }

  if (error instanceof ApiConnectionError) {
    return "We couldn't connect to your workspace. Check your connection and try again.";
  }

  if (error instanceof ApiError && error.status >= 500) {
    return 'The service is temporarily unavailable. Please try again.';
  }

  return 'Something went wrong while loading this pull request.';
}

function DetailItem({
  label,
  value,
  icon,
}: {
  label: string;
  value: string;
  icon: React.ReactNode;
}) {
  return (
    <div className="flex min-w-0 items-start gap-3">
      <span className="mt-0.5 shrink-0 text-[#80602d]">{icon}</span>

      <div className="min-w-0">
        <p className="font-serif text-xs text-muted">{label}</p>

        <p className="mt-1 break-words font-serif text-sm font-semibold text-[#493321]">
          {value}
        </p>
      </div>
    </div>
  );
}

export default function PullRequestDetailsPage() {
  const params = useParams<{ id: string }>();
  const id = params.id;

  const [pullRequest, setPullRequest] = useState<PullRequest | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [retryCount, setRetryCount] = useState(0);
  const [activityPage, setActivityPage] = useState(1);

  const router = useRouter();

  const [removeDialogOpen, setRemoveDialogOpen] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [removeError, setRemoveError] = useState<string | null>(null);

  const [syncing, setSyncing] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [syncSuccess, setSyncSuccess] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    async function fetchPullRequest() {
      try {
        setLoading(true);
        setError(null);

        const response = await apiGet<PullRequestResponse>(
          `/pull-requests/${encodeURIComponent(id)}`,
        );

        if (active) {
          setPullRequest(response.pullRequest);
          setActivityPage(1);
        }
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

    fetchPullRequest();

    return () => {
      active = false;
    };
  }, [id, retryCount]);

  async function handleSyncPullRequest() {
    if (syncing || removing) return;

    setSyncing(true);
    setSyncError(null);
    setSyncSuccess(null);

    try {
      await syncPullRequest(id);

      // Fetch the complete details, including repository and activities.
      const response = await apiGet<PullRequestResponse>(
        `/pull-requests/${encodeURIComponent(id)}`,
      );

      setPullRequest(response.pullRequest);
      setActivityPage(1);

      setSyncSuccess('Pull request synchronized successfully.');
    } catch (err) {
      if (err instanceof ApiError || err instanceof ApiConnectionError) {
        setSyncError(
          err instanceof ApiError
            ? err.message
            : "Couldn't connect to your workspace. Please try again.",
        );
      } else {
        setSyncError(
          'Unable to synchronize this pull request. Please try again.',
        );
      }
    } finally {
      setSyncing(false);
    }
  }

  async function handleRemovePullRequest() {
    try {
      setRemoving(true);
      setRemoveError(null);

      await apiDelete(`/pull-requests/${encodeURIComponent(id)}`);

      router.push('/pull-requests');
      router.refresh();
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setRemoveError('Your session has expired. Please sign in again.');
      } else if (err instanceof ApiError && err.status === 404) {
        setRemoveError(
          'This pull request has already been removed from your workspace.',
        );
      } else if (err instanceof ApiConnectionError) {
        setRemoveError(
          "Couldn't connect to your workspace. Please check your connection and try again.",
        );
      } else if (err instanceof ApiError && err.status >= 500) {
        setRemoveError(
          'The service is temporarily unavailable. Please try again.',
        );
      } else {
        setRemoveError(
          'Something went wrong while removing this pull request.',
        );
      }
    } finally {
      setRemoving(false);
    }
  }

  if (loading) {
    return (
      <div className="mx-auto max-w-[1200px] px-5 py-12 md:px-10">
        <p className="font-serif text-base italic text-muted">
          Gathering your pull request details...
        </p>
      </div>
    );
  }

  if (error || !pullRequest) {
    return (
      <div className="mx-auto max-w-[1200px] px-5 py-12 md:px-10">
        <section
          className="rounded-xl border border-[#c49b5e] p-7 md:p-9"
          style={{
            backgroundImage: "url('/artwork/parchment-light.png')",
            backgroundSize: 'cover',
          }}
        >
          <h1 className="font-serif text-2xl font-bold text-[#493321]">
            Unable to load pull request
          </h1>

          <p className="mt-3 font-serif text-sm leading-relaxed text-muted">
            {error ?? 'This pull request is not available.'}
          </p>

          <div className="mt-6 flex flex-wrap gap-3">
            <Link
              href="/pull-requests"
              className="inline-flex min-h-10 items-center gap-2 rounded-md border border-[#b99a68] px-4 font-serif text-sm font-semibold text-[#594323] hover:bg-[#ead8b8]/70"
            >
              <ArrowLeft size={15} />
              Back to pull requests
            </Link>

            <button
              type="button"
              onClick={() => setRetryCount((count) => count + 1)}
              className="inline-flex min-h-10 items-center gap-2 rounded-md border border-[#9b7b45] bg-[#52613a] px-4 font-serif text-sm font-semibold text-white hover:bg-[#43502f]"
            >
              <RefreshCw size={15} />
              Try again
            </button>
          </div>
        </section>
      </div>
    );
  }

  const platformName =
    pullRequest.repository.platform === 'GITLAB' ? 'GitLab' : 'GitHub';

  const platformTone =
    pullRequest.platformStatus === 'OPEN'
      ? 'olive'
      : pullRequest.platformStatus === 'MERGED'
        ? 'gold'
        : 'neutral';

  const reviewTone =
    pullRequest.reviewStatus === 'APPROVED'
      ? 'olive'
      : pullRequest.reviewStatus === 'CHANGES_REQUESTED'
        ? 'rose'
        : 'neutral';

  const workflowTone =
    pullRequest.workflowStatus === 'IN_PROGRESS' ||
    pullRequest.workflowStatus === 'IN_REVIEW'
      ? 'olive'
      : pullRequest.workflowStatus === 'CHANGES_REQUESTED'
        ? 'rose'
        : pullRequest.workflowStatus === 'MERGED'
          ? 'gold'
          : 'neutral';

  const activities = pullRequest.activities ?? [];
  const activityPageCount = Math.ceil(activities.length / ACTIVITIES_PER_PAGE);
  const safeActivityPage = Math.min(
    activityPage,
    Math.max(activityPageCount, 1),
  );

  const activityStartIndex = (safeActivityPage - 1) * ACTIVITIES_PER_PAGE;

  const displayedActivities = activities.slice(
    activityStartIndex,
    activityStartIndex + ACTIVITIES_PER_PAGE,
  );

  return (
    <div className="mx-auto max-w-[1200px] space-y-6 px-5 py-7 md:px-8 md:py-9 xl:px-10">
      <Link
        href="/pull-requests"
        className="inline-flex items-center gap-2 font-serif text-sm font-semibold text-[#52613a] hover:underline"
      >
        <ArrowLeft size={16} />
        Back to pull requests
      </Link>

      {/* Pull request heading */}
      <section
        className="overflow-hidden rounded-xl border border-[#c49b5e] px-6 py-6 shadow-sm md:px-8"
        style={{
          backgroundImage: "url('/artwork/parchment-light.png')",
          backgroundSize: 'cover',
          backgroundPosition: 'center',
        }}
      >
        <div className="space-y-5">
          {/* Pull request title and status */}
          <div className="min-w-0">
            <p className="font-serif text-xs font-bold uppercase tracking-[0.16em] text-muted">
              {pullRequest.repository.fullName} · {platformName}
            </p>

            <h1 className="mt-3 w-full break-words font-serif text-3xl font-bold leading-tight text-[#493321] md:text-4xl">
              {pullRequest.title}
            </h1>

            <p className="mt-3 font-serif text-sm italic text-muted">
              Pull request #{pullRequest.externalId}
              {pullRequest.isDraft && ' · Draft'}
            </p>

            <div className="mt-5 flex flex-wrap gap-2">
              <StatusLabel
                tone={platformTone}
                tooltip="Provider status: The actual status on GitHub or GitLab — whether this pull request is open, merged, or closed."
              >
                {formatPlatformStatus(pullRequest.platformStatus)}
              </StatusLabel>

              <StatusLabel
                tone={reviewTone}
                tooltip="Review status: Feedback from reviewers — whether this pull request was approved, received a request for changes, or received comments."
              >
                {formatReviewStatus(pullRequest.reviewStatus)}
              </StatusLabel>

              <StatusLabel
                tone={workflowTone}
                tooltip="Your workflow: Your personal progress tracker. It shows how you are organizing this pull request in your workspace, independently of its GitHub or GitLab status."
              >
                {formatWorkflowStatus(pullRequest.workflowStatus)}
              </StatusLabel>
            </div>
          </div>

          {/* Pull request actions */}
          <div className="flex flex-wrap items-center justify-end gap-3 border-t border-[#c9ad7d]/70 pt-4">
            <button
              type="button"
              onClick={handleSyncPullRequest}
              disabled={syncing || removing}
              className="inline-flex min-h-10 shrink-0 items-center gap-2 rounded-md border border-[#c9ad7d] bg-[#f1dfbd]/70 px-4 font-serif text-xs font-semibold text-[#594323] transition-colors hover:bg-[#ead8b8] disabled:cursor-wait disabled:opacity-50"
            >
              <RefreshCw size={14} className={syncing ? 'animate-spin' : ''} />
              {syncing ? 'Syncing...' : 'Sync'}
            </button>

            <a
              href={pullRequest.url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-10 shrink-0 items-center gap-2 rounded-md border border-[#9b7b45] bg-[#52613a] px-4 font-serif text-xs font-semibold text-white transition-colors hover:bg-[#43502f]"
            >
              Open on {platformName}
              <ExternalLink size={14} />
            </a>

            <button
              type="button"
              onClick={() => {
                setRemoveError(null);
                setRemoveDialogOpen(true);
              }}
              className="inline-flex min-h-10 items-center gap-2 rounded-md border border-[#b96d54] px-4 font-serif text-xs font-semibold text-[#984e38] transition-colors hover:bg-[#f3dfd4]/70"
            >
              <Trash2 size={15} />
              Remove from workspace
            </button>
          </div>
        </div>
      </section>

      {syncError && (
        <p
          role="alert"
          className="rounded-lg border border-[#b77a62]/60 bg-[#f4dfd4]/70 px-5 py-3 font-serif text-sm text-[#8b4937]"
        >
          {syncError}
        </p>
      )}

      {syncSuccess && (
        <div
          role="status"
          className="flex items-center justify-between gap-3 rounded-lg border border-[#9aaa7b]/60 bg-[#e8ecd9]/70 px-5 py-3 font-serif text-sm text-[#52613a]"
        >
          <span>{syncSuccess}</span>

          <button
            type="button"
            onClick={() => setSyncSuccess(null)}
            aria-label="Dismiss success message"
            className="shrink-0 font-semibold hover:underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Pull request information */}
      <section
        className="overflow-hidden rounded-xl border border-[#c49b5e] shadow-sm"
        style={{
          backgroundImage: "url('/artwork/parchment-light.png')",
          backgroundSize: 'cover',
        }}
      >
        <div className="border-b border-[#c9ad7d]/80 px-5 py-4">
          <h2 className="font-serif text-xl font-semibold text-[#493321]">
            Pull request information
          </h2>

          <p className="mt-1 font-serif text-sm italic text-muted">
            Provider details and timestamps
          </p>
        </div>

        <div className="grid grid-cols-1 gap-x-6 gap-y-6 px-5 py-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
          <DetailItem
            label="Author"
            value={pullRequest.authorLogin ?? 'Unknown'}
            icon={<UserRound size={17} />}
          />

          <DetailItem
            label="Source repository"
            value={pullRequest.headRepositoryFullName ?? 'Unknown'}
            icon={<GitBranch size={17} />}
          />

          <DetailItem
            label="Branch comparison"
            value={`${pullRequest.headBranch ?? 'Unknown'} → ${pullRequest.baseBranch ?? 'Unknown'}`}
            icon={<GitMerge size={17} />}
          />

          <DetailItem
            label="Created"
            value={formatDate(pullRequest.providerCreatedAt)}
            icon={<CalendarDays size={17} />}
          />

          <DetailItem
            label="Last provider update"
            value={formatDate(pullRequest.providerUpdatedAt)}
            icon={<Clock3 size={17} />}
          />

          <DetailItem
            label="Last synced"
            value={formatDate(pullRequest.lastSyncedAt)}
            icon={<RefreshCw size={17} />}
          />

          {pullRequest.mergedAt && (
            <DetailItem
              label="Merged"
              value={formatDate(pullRequest.mergedAt)}
              icon={<GitMerge size={17} />}
            />
          )}

          {pullRequest.closedAt && (
            <DetailItem
              label="Closed"
              value={formatDate(pullRequest.closedAt)}
              icon={<Clock3 size={17} />}
            />
          )}
        </div>

        {(pullRequest.labels?.length ?? 0) > 0 && (
          <div className="flex flex-wrap items-center gap-2 px-5 pb-5">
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
          <div className="flex flex-wrap items-center gap-2 px-5 pb-5">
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
      </section>

      {/* Activity history */}
      <section
        className="overflow-hidden rounded-xl border border-[#c49b5e] shadow-sm"
        style={{
          backgroundImage: "url('/artwork/parchment-light.png')",
          backgroundSize: 'cover',
        }}
      >
        <div className="border-b border-[#c9ad7d]/80 px-5 py-4">
          <h2 className="font-serif text-xl font-semibold text-[#493321]">
            Pull request activity
          </h2>

          <p className="mt-1 font-serif text-sm italic text-muted">
            A record of changes in your workspace
          </p>
        </div>

        {displayedActivities.length > 0 ? (
          <>
            <div className="divide-y divide-[#c9ad7d]/70">
              {displayedActivities.map((activity) => (
                <div
                  key={activity.id}
                  className="flex items-start gap-3 px-5 py-4"
                >
                  <MessageSquareText
                    size={18}
                    className="mt-0.5 shrink-0 text-[#80602d]"
                  />

                  <div className="min-w-0 flex-1">
                    <p className="font-serif text-sm font-semibold text-[#493321]">
                      {activity.description}
                    </p>

                    <p className="mt-1 font-serif text-xs text-muted">
                      {formatDate(activity.createdAt)}
                    </p>
                  </div>
                </div>
              ))}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4 border-t border-[#c9ad7d]/80 px-5 py-4">
              <p className="font-serif text-sm text-muted">
                Showing {activityStartIndex + 1}–
                {activityStartIndex + displayedActivities.length} of{' '}
                {activities.length} activities
              </p>

              <div className="flex items-center gap-3">
                <span className="font-serif text-sm text-muted">
                  Page {safeActivityPage} of {activityPageCount}
                </span>

                <button
                  type="button"
                  onClick={() =>
                    setActivityPage((page) => Math.max(1, page - 1))
                  }
                  disabled={safeActivityPage <= 1}
                  aria-label="Previous activity page"
                  className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-[#c9ad7d] text-[#68543a] transition-colors hover:bg-[#ead8b8]/70 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <ChevronLeft size={17} />
                </button>

                <button
                  type="button"
                  onClick={() =>
                    setActivityPage((page) =>
                      Math.min(activityPageCount, page + 1),
                    )
                  }
                  disabled={safeActivityPage >= activityPageCount}
                  aria-label="Next activity page"
                  className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-[#c9ad7d] text-[#68543a] transition-colors hover:bg-[#ead8b8]/70 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <ChevronRight size={17} />
                </button>
              </div>
            </div>
          </>
        ) : (
          <p className="px-5 py-9 text-center font-serif text-sm italic text-muted">
            No activity has been recorded for this pull request yet.
          </p>
        )}
      </section>
      <RemovePullRequestDialog
        open={removeDialogOpen}
        pullRequestTitle={pullRequest.title}
        deleting={removing}
        error={removeError}
        onClose={() => {
          if (!removing) {
            setRemoveDialogOpen(false);
            setRemoveError(null);
          }
        }}
        onConfirm={handleRemovePullRequest}
      />
    </div>
  );
}
