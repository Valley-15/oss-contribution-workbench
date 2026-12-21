'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import {
  ArrowLeft,
  ExternalLink,
  GitBranch,
  CircleDot,
  GitPullRequest,
  NotebookPen,
  Activity as ActivityIcon,
  Trash2,
  RefreshCw,
} from 'lucide-react';
import {
  apiGet,
  apiPost,
  apiDelete,
  ApiError,
  ApiConnectionError,
} from '@/lib/api';
import { trackEvent } from '@/lib/analytics/client';
import RemoveRepositoryDialog from '@/components/repositories/remove-repository-dialog';

type Repository = {
  id: string;
  platform: 'GITHUB' | 'GITLAB';
  externalId: string;
  name: string;
  fullName: string;
  url: string;
  description: string | null;
  defaultBranch: string | null;
  lastSyncedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

type Issue = {
  id: string;
  repositoryId: string;
  title: string;
  description: string | null;
  url: string | null;
  platformStatus: string | null;
  personalStatus: 'TODO' | 'IN_PROGRESS' | 'DONE';
  createdAt: string;
  updatedAt: string;
};

type PullRequest = {
  id: string;
  repositoryId: string;
  issueId: string | null;
  title: string;
  description: string | null;
  url: string | null;
  platformStatus: 'OPEN' | 'CLOSED' | 'MERGED' | null;
  reviewStatus: 'PENDING' | 'APPROVED' | 'CHANGES_REQUESTED' | 'COMMENTED';
  createdAt: string;
  updatedAt: string;
};

type ContributionNote = {
  id: string;
  repositoryId: string | null;
  issueId: string | null;
  pullRequestId: string | null;
  title: string;
  content: string;
  createdAt: string;
  updatedAt: string;
};

type Activity = {
  id: string;
  repositoryId: string | null;
  issueId: string | null;
  pullRequestId: string | null;
  type: string;
  description: string;
  createdAt: string;
};

type RepositoryResponse = {
  repository: Repository;
};

type IssuesResponse = {
  issues: Issue[];
};

type PullRequestsResponse = {
  pullRequests: PullRequest[];
};

type ContributionsResponse = {
  notes: ContributionNote[];
};

type ActivitiesResponse = {
  activities: Activity[];
};

type RepositoryDetails = {
  repository: Repository;
  issues: Issue[];
  pullRequests: PullRequest[];
  notes: ContributionNote[];
  activities: Activity[];
};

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

function getErrorMessage(error: unknown) {
  if (error instanceof ApiError && error.status === 401) {
    return 'Your session has expired. Please sign in again.';
  }

  if (error instanceof ApiError && error.status === 404) {
    return 'This repository could not be found in your workspace.';
  }

  if (error instanceof ApiError && error.status === 403) {
    return "You don't have permission to view this repository.";
  }

  if (error instanceof ApiConnectionError) {
    return "We couldn't connect to your workspace. Check your connection and try again.";
  }

  if (error instanceof ApiError && error.status >= 500) {
    return 'Your workspace is temporarily unavailable. Please try again.';
  }

  return 'Something went wrong while loading this repository. Please try again.';
}

function SectionHeading({
  title,
  description,
  count,
}: {
  title: string;
  description: string;
  count: number;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#c9ad7d]/80 px-4 py-3">
      <div>
        <h2 className="font-serif text-xl font-semibold text-[#493321]">
          {title}
        </h2>
        <p className="mt-1 font-serif text-sm italic text-muted">
          {description}
        </p>
      </div>

      <span className="font-serif text-sm tabular-nums text-muted">
        {count} {count === 1 ? 'item' : 'items'}
      </span>
    </div>
  );
}

function EmptySection({ message }: { message: string }) {
  return (
    <p className="px-5 py-8 text-center font-serif text-sm italic text-muted">
      {message}
    </p>
  );
}

const ITEMS_PER_PAGE = 3;

function SectionPagination({
  page,
  totalItems,
  onPageChange,
}: {
  page: number;
  totalItems: number;
  onPageChange: (page: number) => void;
}) {
  const totalPages = Math.ceil(totalItems / ITEMS_PER_PAGE);

  if (totalPages <= 1) return null;

  return (
    <div className="flex items-center justify-between gap-3 border-t border-[#c9ad7d]/70 px-5 py-3">
      <p className="font-serif text-sm tabular-nums text-muted">
        Page {page} of {totalPages}
      </p>

      <div className="flex items-center gap-2">
        <button
          type="button"
          disabled={page <= 1}
          onClick={() => onPageChange(page - 1)}
          className="min-h-9 rounded-md border border-[#c9ad7d] px-3 font-serif text-sm text-[#493321] transition-colors hover:bg-[#ead8b8]/70 disabled:cursor-not-allowed disabled:opacity-40"
        >
          Previous
        </button>

        <button
          type="button"
          disabled={page >= totalPages}
          onClick={() => onPageChange(page + 1)}
          className="min-h-9 rounded-md border border-[#c9ad7d] px-3 font-serif text-sm text-[#493321] transition-colors hover:bg-[#ead8b8]/70 disabled:cursor-not-allowed disabled:opacity-40"
        >
          Next
        </button>
      </div>
    </div>
  );
}

function StatusLabel({ value }: { value: string }) {
  const labels: Record<string, string> = {
    TODO: 'To do',
    IN_PROGRESS: 'In progress',
    DONE: 'Done',
    OPEN: 'Open',
    CLOSED: 'Closed',
    MERGED: 'Merged',
    PENDING: 'Pending review',
    APPROVED: 'Approved',
    CHANGES_REQUESTED: 'Changes requested',
    COMMENTED: 'Commented',
  };

  return (
    <span className="inline-flex rounded-full border border-[#c9ad7d] bg-[#f1dfbd]/70 px-2.5 py-1 font-serif text-xs text-muted">
      {labels[value] ?? value.replaceAll('_', ' ')}
    </span>
  );
}

export default function RepositoryDetailsPage() {
  const params = useParams<{ id: string }>();
  const repositoryId = params.id;

  const [details, setDetails] = useState<RepositoryDetails | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [retryCount, setRetryCount] = useState(0);

  const router = useRouter();

  const [removeDialogOpen, setRemoveDialogOpen] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [removeError, setRemoveError] = useState<string | null>(null);

  const [syncing, setSyncing] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);

  const [issuePage, setIssuePage] = useState(1);
  const [pullRequestPage, setPullRequestPage] = useState(1);
  const [notePage, setNotePage] = useState(1);
  const [activityPage, setActivityPage] = useState(1);

  useEffect(() => {
    let active = true;

    async function fetchRepositoryDetails() {
      try {
        const [
          repositoryResponse,
          issuesResponse,
          pullRequestsResponse,
          contributionsResponse,
          activitiesResponse,
        ] = await Promise.all([
          apiGet<RepositoryResponse>(`/repositories/${repositoryId}`),
          apiGet<IssuesResponse>('/issues'),
          apiGet<PullRequestsResponse>(
            `/repositories/${repositoryId}/pull-requests`,
          ),
          apiGet<ContributionsResponse>('/contributions'),
          apiGet<ActivitiesResponse>('/activities'),
        ]);

        if (!active) return;

        setDetails({
          repository: repositoryResponse.repository,
          issues: issuesResponse.issues.filter(
            (issue) => issue.repositoryId === repositoryId,
          ),
          pullRequests: pullRequestsResponse.pullRequests,
          notes: contributionsResponse.notes.filter(
            (note) => note.repositoryId === repositoryId,
          ),
          activities: activitiesResponse.activities.filter(
            (activity) => activity.repositoryId === repositoryId,
          ),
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

    fetchRepositoryDetails();

    return () => {
      active = false;
    };
  }, [repositoryId, retryCount]);

  async function handleSyncRepository() {
    setSyncing(true);
    setSyncError(null);

    try {
      const response = await apiPost<{ repository: Repository }>(
        `/repositories/${repositoryId}/sync`,
        {},
      );

      setDetails((current) =>
        current
          ? {
              ...current,
              repository: response.repository,
            }
          : current,
      );
    } catch (error) {
      if (error instanceof ApiConnectionError) {
        setSyncError(
          "Couldn't connect to your workspace. Please check your connection and try again.",
        );
      } else if (error instanceof ApiError && error.status === 401) {
        setSyncError('Your session has expired. Please sign in again.');
      } else if (error instanceof ApiError && error.status === 403) {
        setSyncError('Access to this repository was denied by the provider.');
      } else if (error instanceof ApiError && error.status === 404) {
        setSyncError('The repository could not be found on the provider.');
      } else if (error instanceof ApiError && error.status === 429) {
        setSyncError(
          'The provider rate limit was reached. Please try again later.',
        );
      } else if (error instanceof ApiError) {
        setSyncError(error.message);
      } else {
        setSyncError(
          'Something went wrong while synchronizing. Please try again.',
        );
      }
    } finally {
      setSyncing(false);
    }
  }

  async function handleRemoveRepository() {
    setRemoving(true);
    setRemoveError(null);

    try {
      await apiDelete(`/repositories/${repositoryId}`);

      trackEvent('repository_removed', {
        provider: repository.platform.toLowerCase(),
      });

      router.push('/repositories');
      router.refresh();
    } catch (error) {
      if (error instanceof ApiConnectionError) {
        setRemoveError(
          "Couldn't connect to your workspace. Please check your connection and try again.",
        );
      } else if (error instanceof ApiError && error.status === 401) {
        setRemoveError('Your session has expired. Please sign in again.');
      } else if (error instanceof ApiError && error.status === 404) {
        setRemoveError('This repository has already been removed.');
      } else if (error instanceof ApiError && error.status === 403) {
        setRemoveError("You don't have permission to remove this repository.");
      } else {
        setRemoveError('Something went wrong. Please try again.');
      }
    } finally {
      setRemoving(false);
    }
  }

  if (loading) {
    return (
      <div className="mx-auto max-w-[1200px] px-6 py-12 md:px-10">
        <p className="font-serif text-base italic text-muted">
          Gathering your repository details...
        </p>
      </div>
    );
  }

  if (error || !details) {
    const sessionExpired = error?.includes('session') ?? false;

    return (
      <div className="mx-auto max-w-[1200px] px-6 py-12 md:px-10">
        <div
          className="rounded-xl border border-[#c49b5e] p-7 md:p-9"
          style={{
            backgroundImage: "url('/artwork/parchment-texture.png')",
            backgroundSize: 'cover',
          }}
        >
          <h1 className="font-serif text-3xl font-bold text-[#493321]">
            {sessionExpired
              ? 'Your session has expired'
              : 'Repository unavailable'}
          </h1>

          <p className="mt-3 max-w-xl text-sm leading-relaxed text-muted">
            {error ?? 'We could not load this repository.'}
          </p>

          {sessionExpired ? (
            <Link
              href="/login"
              className="mt-6 inline-flex min-h-11 cursor-pointer items-center rounded-lg border border-[#9b7b45] bg-[#52613a] px-5 font-serif text-sm font-semibold text-white hover:bg-[#43502f]"
            >
              Sign in
            </Link>
          ) : (
            <button
              type="button"
              onClick={() => {
                setError(null);
                setLoading(true);
                setRetryCount((count) => count + 1);
              }}
              className="mt-6 inline-flex min-h-11 cursor-pointer items-center rounded-lg border border-[#9b7b45] bg-[#52613a] px-5 font-serif text-sm font-semibold text-white hover:bg-[#43502f]"
            >
              Try again
            </button>
          )}

          <div>
            <Link
              href="/repositories"
              className="mt-5 inline-flex cursor-pointer items-center gap-2 font-serif text-sm font-semibold text-[#52613a] hover:underline"
            >
              <ArrowLeft size={15} />
              Back to repositories
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const { repository, issues, pullRequests, notes, activities } = details;

  const completedIssues = issues.filter(
    (issue) => issue.personalStatus === 'DONE',
  ).length;

  const activeIssues = issues.filter(
    (issue) => issue.personalStatus !== 'DONE',
  ).length;

  const openPullRequests = pullRequests.filter(
    (pullRequest) => pullRequest.platformStatus === 'OPEN',
  ).length;

  const paginatedIssues = issues.slice(
    (issuePage - 1) * ITEMS_PER_PAGE,
    issuePage * ITEMS_PER_PAGE,
  );

  const paginatedPullRequests = pullRequests.slice(
    (pullRequestPage - 1) * ITEMS_PER_PAGE,
    pullRequestPage * ITEMS_PER_PAGE,
  );

  const paginatedNotes = notes.slice(
    (notePage - 1) * ITEMS_PER_PAGE,
    notePage * ITEMS_PER_PAGE,
  );

  const paginatedActivities = activities.slice(
    (activityPage - 1) * ITEMS_PER_PAGE,
    activityPage * ITEMS_PER_PAGE,
  );

  return (
    <div className="mx-auto max-w-[1200px] px-6 py-9 md:px-10 md:py-11">
      <Link
        href="/repositories"
        className="inline-flex cursor-pointer items-center gap-2 font-serif text-xs font-semibold text-muted transition-colors hover:text-[#52613a] hover:underline"
      >
        <ArrowLeft size={15} />
        All repositories
      </Link>

      <section className="mt-7 flex flex-wrap items-start justify-between gap-5">
        <div className="min-w-0">
          <p className="font-serif text-xs font-medium uppercase tracking-[0.13em] text-muted">
            Your tracking workspace
          </p>

          <div className="mt-3 flex flex-wrap items-center gap-3">
            <GitBranch size={25} className="text-[#657044]" />

            <h1 className="break-all font-serif text-3xl font-semibold tracking-tight text-[#493321] md:text-4xl">
              {repository.fullName}
            </h1>
          </div>

          <p className="mt-3 max-w-2xl font-serif text-sm leading-6 text-muted">
            {repository.description || 'No description available.'}
          </p>

          <div className="mt-3 flex flex-wrap items-center gap-3">
            <span className="rounded-sm border border-[#c9ad7d] bg-[#f1dfbd]/70 px-2 py-1 font-serif text-xs text-muted">
              {repository.platform === 'GITHUB' ? 'GitHub' : 'GitLab'}
            </span>

            {repository.defaultBranch && (
              <span className="font-serif text-sm text-muted">
                Default branch: {repository.defaultBranch}
              </span>
            )}

            <span className="font-serif text-sm text-muted">
              Last synced:{' '}
              {repository.lastSyncedAt
                ? new Intl.DateTimeFormat(undefined, {
                    day: 'numeric',
                    month: 'short',
                    year: 'numeric',
                    hour: 'numeric',
                    minute: '2-digit',
                  }).format(new Date(repository.lastSyncedAt))
                : 'Not synced yet'}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <a
            href={repository.url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-md border border-[#9b7b45] bg-[#52613a] px-4 font-serif text-xs font-semibold text-white transition-colors hover:bg-[#43502f] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#526b56]"
          >
            Open on {repository.platform === 'GITHUB' ? 'GitHub' : 'GitLab'}
            <ExternalLink size={14} />
          </a>

          <button
            type="button"
            onClick={handleSyncRepository}
            disabled={syncing}
            className="inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-md border border-[#9b7b45] bg-[#ead8b8]/70 px-4 font-serif text-xs font-semibold text-[#493321] transition-colors hover:bg-[#ddc49b] disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#526b56]"
          >
            <RefreshCw size={14} className={syncing ? 'animate-spin' : ''} />
            {syncing ? 'Syncing...' : 'Sync repository'}
          </button>

          <button
            type="button"
            onClick={() => {
              setRemoveError(null);
              setRemoveDialogOpen(true);
            }}
            className="inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-md border border-[#a76c50] bg-[#f3dfc4]/70 px-4 font-serif text-xs font-semibold text-[#8b4937] transition-colors hover:bg-[#ead0ad] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#984e38]"
          >
            <Trash2 size={14} />
            Remove from workspace
          </button>
        </div>
      </section>

      {syncError && (
        <p
          role="alert"
          className="mt-4 rounded-md border border-[#a76c50] bg-[#f3dfc4]/70 px-4 py-3 font-serif text-sm text-[#8b4937]"
        >
          {syncError}
        </p>
      )}

      <section className="mt-8">
        <div
          className="rounded-xl border border-[#c49b5e] p-5 shadow-[0_2px_7px_rgba(81,51,21,0.09)] md:p-6"
          style={{
            backgroundImage: "url('/artwork/parchment-light.png')",
            backgroundSize: 'cover',
            backgroundPosition: 'center',
          }}
        >
          <h2 className="font-serif text-xl font-semibold text-[#493321]">
            Your contribution overview
          </h2>

          <p className="mt-1 font-serif text-sm italic text-muted">
            A personal view of the work you&apos;re tracking here
          </p>

          <div className="mt-5 grid grid-cols-2 gap-3 md:grid-cols-4">
            {[
              { label: 'Tracked issues', value: issues.length },
              { label: 'Issues in progress', value: activeIssues },
              { label: 'Pull requests', value: pullRequests.length },
              { label: 'Open pull requests', value: openPullRequests },
            ].map((item) => (
              <div
                key={item.label}
                className="rounded-lg border border-[#c9ad7d] p-4 shadow-sm"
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

          <p className="mt-4 font-serif text-sm text-muted">
            {completedIssues} {completedIssues === 1 ? 'issue' : 'issues'}{' '}
            completed
          </p>
        </div>
      </section>

      <div className="mt-8 grid grid-cols-1 gap-5">
        <section
          className="overflow-hidden rounded-xl border border-[#c49b5e] shadow-[0_2px_5px_rgba(81,51,21,0.06)]"
          style={{
            backgroundImage: "url('/artwork/parchment-light.png')",
            backgroundSize: 'cover',
            backgroundPosition: 'center',
          }}
        >
          <SectionHeading
            title="Tracked issues"
            description="Issues you're personally managing"
            count={issues.length}
          />

          {issues.length === 0 ? (
            <EmptySection message="No issues are being tracked for this repository yet." />
          ) : (
            <>
              <ul className="divide-y divide-[#c9ad7d]/70">
                {paginatedIssues.map((issue) => (
                  <li key={issue.id} className="px-4 py-2.5">
                    <div className="flex items-start gap-2.5">
                      <CircleDot
                        size={16}
                        className="mt-0.5 shrink-0 text-muted"
                      />

                      <div className="min-w-0 flex-1">
                        <p className="line-clamp-2 font-serif text-sm font-semibold leading-5 text-[#493321]">
                          {issue.title}
                        </p>

                        <div className="mt-2 flex flex-wrap items-center gap-2">
                          <StatusLabel value={issue.personalStatus} />

                          <span className="mt-2 font-serif text-xs text-muted-soft">
                            Added {formatDate(issue.createdAt)}
                          </span>
                        </div>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
              <SectionPagination
                page={issuePage}
                totalItems={issues.length}
                onPageChange={setIssuePage}
              />
            </>
          )}
        </section>

        <section
          className="overflow-hidden rounded-xl border border-[#c49b5e] shadow-[0_2px_5px_rgba(81,51,21,0.06)]"
          style={{
            backgroundImage: "url('/artwork/parchment-light.png')",
            backgroundSize: 'cover',
            backgroundPosition: 'center',
          }}
        >
          <SectionHeading
            title="Pull requests"
            description="Contributions you're managing"
            count={pullRequests.length}
          />

          {pullRequests.length === 0 ? (
            <EmptySection message="No pull requests are being tracked for this repository yet." />
          ) : (
            <>
              <ul className="divide-y divide-[#c9ad7d]/70">
                {paginatedPullRequests.map((pullRequest) => (
                  <li key={pullRequest.id} className="px-4 py-2.5">
                    <div className="flex items-start gap-2.5">
                      <GitPullRequest
                        size={16}
                        className="mt-0.5 shrink-0 text-muted"
                      />

                      <div className="min-w-0 flex-1">
                        <p className="line-clamp-2 font-serif text-sm font-semibold leading-5 text-[#493321]">
                          {pullRequest.title}
                        </p>

                        <div className="mt-2 flex flex-wrap items-center gap-2">
                          {pullRequest.platformStatus && (
                            <StatusLabel value={pullRequest.platformStatus} />
                          )}

                          <StatusLabel value={pullRequest.reviewStatus} />
                        </div>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
              <SectionPagination
                page={pullRequestPage}
                totalItems={pullRequests.length}
                onPageChange={setPullRequestPage}
              />
            </>
          )}
        </section>

        {false && (
          <section
            className="overflow-hidden rounded-xl border border-[#c49b5e] shadow-[0_2px_5px_rgba(81,51,21,0.06)]"
            style={{
              backgroundImage: "url('/artwork/parchment-light.png')",
              backgroundSize: 'cover',
              backgroundPosition: 'center',
            }}
          >
            <SectionHeading
              title="Contribution notes"
              description="Your personal records and learning"
              count={notes.length}
            />

            {notes.length === 0 ? (
              <EmptySection message="No contribution notes have been added for this repository yet." />
            ) : (
              <>
                <ul className="divide-y divide-[#c9ad7d]/70">
                  {paginatedNotes.map((note) => (
                    <li key={note.id} className="flex gap-2.5 px-4 py-2.5">
                      <NotebookPen
                        size={16}
                        className="mt-0.5 shrink-0 text-muted"
                      />

                      <div className="min-w-0 flex-1">
                        <p className="line-clamp-1 font-serif text-sm font-semibold leading-5 text-[#493321]">
                          {note.title}
                        </p>

                        <p className="mt-1 line-clamp-2 whitespace-pre-wrap font-serif text-sm leading-5 text-muted">
                          {note.content}
                        </p>

                        <p className="mt-1.5 font-serif text-[10px] text-muted-soft">
                          {formatDate(note.createdAt)}
                        </p>
                      </div>
                    </li>
                  ))}
                </ul>
                <SectionPagination
                  page={notePage}
                  totalItems={notes.length}
                  onPageChange={setNotePage}
                />
              </>
            )}
          </section>
        )}

        <section
          className="overflow-hidden rounded-xl border border-[#c49b5e] shadow-[0_2px_5px_rgba(81,51,21,0.06)]"
          style={{
            backgroundImage: "url('/artwork/parchment-light.png')",
            backgroundSize: 'cover',
            backgroundPosition: 'center',
          }}
        >
          <SectionHeading
            title="Recent activity"
            description="A record of your work in this repository"
            count={activities.length}
          />

          {activities.length === 0 ? (
            <EmptySection message="No activity has been recorded for this repository yet." />
          ) : (
            <>
              <ul className="divide-y divide-[#c9ad7d]/70">
                {paginatedActivities.map((activity) => (
                  <li key={activity.id} className="flex gap-2.5 px-4 py-2.5">
                    <ActivityIcon
                      size={16}
                      className="mt-0.5 shrink-0 text-muted"
                    />

                    <div className="min-w-0 flex-1">
                      <p className="line-clamp-2 font-serif text-sm leading-5 text-[#493321]">
                        {activity.description}
                      </p>

                      <p className="mt-1.5 font-serif text-xs text-muted-soft">
                        {formatDate(activity.createdAt)}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
              <SectionPagination
                page={activityPage}
                totalItems={activities.length}
                onPageChange={setActivityPage}
              />
            </>
          )}
        </section>
      </div>
      <RemoveRepositoryDialog
        open={removeDialogOpen}
        repositoryName={repository.fullName}
        deleting={removing}
        error={removeError}
        onClose={() => {
          if (!removing) {
            setRemoveDialogOpen(false);
            setRemoveError(null);
          }
        }}
        onConfirm={handleRemoveRepository}
      />
    </div>
  );
}
