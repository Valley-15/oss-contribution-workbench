'use client';

import { useEffect, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import {
  Activity,
  ArrowRight,
  CircleDot,
  ExternalLink,
  GitBranch,
  GitPullRequest,
} from 'lucide-react';
import { apiGet, ApiError, ApiConnectionError } from '@/lib/api';

type Repository = {
  id: string;
  name: string;
  fullName: string;
  platform: 'GITHUB' | 'GITLAB';
};

type Issue = {
  id: string;
  repositoryId: string;
  title: string;
  personalStatus: 'TODO' | 'IN_PROGRESS' | 'DONE';
};

type PullRequest = {
  id: string;
  repositoryId: string;
  title: string;
  platformStatus: 'OPEN' | 'CLOSED' | 'MERGED' | null;
  reviewStatus: 'PENDING' | 'APPROVED' | 'CHANGES_REQUESTED' | 'COMMENTED';
};

type ActivityRecord = {
  id: string;
  type:
    | 'REPOSITORY_ADDED'
    | 'ISSUE_TRACKED'
    | 'ISSUE_COMPLETED'
    | 'PULL_REQUEST_TRACKED'
    | 'PULL_REQUEST_UPDATED'
    | 'NOTE_CREATED'
    | 'PULL_REQUEST_MERGED'
    | 'PULL_REQUEST_REVIEWED';
  description: string;
  createdAt: string;
};

type DashboardData = {
  repositories: Repository[];
  issues: Issue[];
  pullRequests: PullRequest[];
  activities: ActivityRecord[];
};

type DashboardResponse = {
  repositories: Repository[];
};

type IssuesResponse = {
  issues: Issue[];
};

type PullRequestsResponse = {
  pullRequests: PullRequest[];
};

type ActivitiesResponse = {
  activities: ActivityRecord[];
};

async function loadDashboard(): Promise<DashboardData> {
  const [repositoryData, issueData, activityData] = await Promise.all([
    apiGet<DashboardResponse>('/repositories'),
    apiGet<IssuesResponse>('/issues'),
    apiGet<ActivitiesResponse>('/activities'),
  ]);

  const pullRequestResponses = await Promise.all(
    repositoryData.repositories.map((repository) =>
      apiGet<PullRequestsResponse>(
        `/repositories/${encodeURIComponent(repository.id)}/pull-requests`,
      ),
    ),
  );

  const pullRequests = pullRequestResponses.flatMap(
    (response) => response.pullRequests,
  );

  return {
    repositories: repositoryData.repositories,
    issues: issueData.issues,
    pullRequests,
    activities: activityData.activities,
  };
}

function formatIssueStatus(status: Issue['personalStatus']) {
  switch (status) {
    case 'TODO':
      return 'To do';
    case 'IN_PROGRESS':
      return 'In progress';
    case 'DONE':
      return 'Done';
  }
}

function getIssueStatusTooltip(status: Issue['personalStatus']) {
  switch (status) {
    case 'IN_PROGRESS':
      return 'This issue is currently in progress. You can update your personal status from the Issues page.';
    default:
      return undefined;
  }
}

function formatPullRequestStatus(pr: PullRequest) {
  if (pr.platformStatus === 'MERGED') return 'Merged';
  if (pr.platformStatus === 'CLOSED') return 'Closed';

  switch (pr.reviewStatus) {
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

function getPullRequestStatusTooltip(status: PullRequest['reviewStatus']) {
  switch (status) {
    case 'PENDING':
      return 'This pull request is waiting for a review from a maintainer or collaborator.';
    case 'APPROVED':
      return 'A reviewer has approved this pull request.';
    case 'CHANGES_REQUESTED':
      return 'A reviewer has requested changes before this pull request can be approved.';
    case 'COMMENTED':
      return 'A reviewer has submitted comments on this pull request.';
  }
}

function formatActivityDate(value: string) {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return 'Date unavailable';
  }

  const now = new Date();
  const isToday = date.toDateString() === now.toDateString();

  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);

  const isYesterday = date.toDateString() === yesterday.toDateString();

  const time = new Intl.DateTimeFormat(undefined, {
    hour: 'numeric',
    minute: '2-digit',
  }).format(date);

  if (isToday) return `Today · ${time}`;
  if (isYesterday) return `Yesterday · ${time}`;

  const dateLabel = new Intl.DateTimeFormat(undefined, {
    day: 'numeric',
    month: 'short',
    year: date.getFullYear() === now.getFullYear() ? undefined : 'numeric',
  }).format(date);

  return `${dateLabel} · ${time}`;
}

function getActivityTitle(type: ActivityRecord['type']) {
  const titles: Record<ActivityRecord['type'], string> = {
    REPOSITORY_ADDED: 'Repository added',
    ISSUE_TRACKED: 'Issue tracking started',
    ISSUE_COMPLETED: 'Issue completed',
    PULL_REQUEST_TRACKED: 'Pull request tracking started',
    PULL_REQUEST_UPDATED: 'Pull request updated',
    NOTE_CREATED: 'Contribution note created',
    PULL_REQUEST_MERGED: 'Pull request merged',
    PULL_REQUEST_REVIEWED: 'Pull request reviewed',
  };

  return titles[type];
}

function SectionHeading({
  title,
  description,
  href,
  linkLabel = 'View all',
}: {
  title: string;
  description: string;
  href?: string;
  linkLabel?: string;
}) {
  return (
    <div className="flex items-center justify-between gap-3 border-b border-[#c9ad7d]/80 px-5 py-4">
      <div className="min-w-0">
        <h2 className="font-serif text-xl font-semibold text-[#493321]">
          {title}
        </h2>

        <p className="mt-1 font-serif text-sm italic text-muted">
          {description}
        </p>
      </div>

      {href && (
        <Link
          href={href}
          className="inline-flex min-h-10 shrink-0 items-center gap-1 rounded-md px-2 font-serif text-sm font-semibold text-[#52613a] transition-colors hover:bg-[#ead8b8]/70 hover:underline"
        >
          {linkLabel}
          <ArrowRight size={15} />
        </Link>
      )}
    </div>
  );
}

function StatusLabel({
  children,
  tooltip,
}: {
  children: React.ReactNode;
  tooltip?: string;
}) {
  return (
    <span
      title={tooltip}
      className={`shrink-0 rounded-full border border-[#c6a66f] bg-[#f1dfb9] px-3 py-1 font-serif text-xs font-semibold text-muted ${
        tooltip ? 'cursor-help' : ''
      }`}
    >
      {children}
    </span>
  );
}

function SummaryCard({
  title,
  value,
  description,
}: {
  title: string;
  value: number;
  description: string;
}) {
  return (
    <article
      className="relative isolate min-h-[150px] overflow-hidden rounded-xl border border-[#c49b5e] shadow-[0_3px_8px_rgba(81,51,21,0.12)]"
      style={{
        backgroundImage: "url('/artwork/parchment-light.png')",
        backgroundSize: 'cover',
        backgroundPosition: 'center',
      }}
    >
      <div className="relative z-10 flex min-h-[150px] flex-col justify-between p-4 sm:p-5">
        <div>
          <h2 className="font-serif text-lg font-semibold text-[#493321]">
            {title}
          </h2>

          <p className="mt-2 font-serif text-4xl font-bold leading-none tracking-tight text-[#563519] sm:text-5xl">
            {value}
          </p>
        </div>

        <p className="mt-3 max-w-full font-serif text-sm italic leading-snug text-muted">
          {description}
        </p>
      </div>
    </article>
  );
}

function EmptyState({ children }: { children: React.ReactNode }) {
  return (
    <p className="px-5 py-9 text-center font-serif text-sm italic text-muted">
      {children}
    </p>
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

export default function DashboardPage() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [retryCount, setRetryCount] = useState(0);

  useEffect(() => {
    let active = true;

    async function fetchDashboard() {
      try {
        const dashboardData = await loadDashboard();

        if (active) {
          setData(dashboardData);
          setError(null);
        }
      } catch (err) {
        if (active) {
          if (err instanceof ApiError && err.status === 401) {
            setError('Your session has expired. Please sign in again.');
          } else if (err instanceof ApiError && err.status === 403) {
            setError("You don't have permission to access this information.");
          } else if (err instanceof ApiConnectionError) {
            setError(
              "We couldn't reach your workspace. Check your connection and try again.",
            );
          } else if (err instanceof ApiError && err.status >= 500) {
            setError(
              'Your workspace is temporarily unavailable. Please try again.',
            );
          } else {
            setError(
              'Something went wrong while loading your workspace. Please try again.',
            );
          }
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    fetchDashboard();

    return () => {
      active = false;
    };
  }, [retryCount]);

  if (loading) {
    return (
      <div className="mx-auto max-w-[1400px] px-5 py-12 md:px-10">
        <p className="font-serif text-base italic text-muted">
          Preparing your workspace...
        </p>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="mx-auto max-w-[1400px] px-5 py-12 md:px-10">
        <div
          className="rounded-xl border border-[#c49b5e] p-7 md:p-9"
          style={{
            backgroundImage: "url('/artwork/parchment-light.png')",
            backgroundSize: 'cover',
          }}
        >
          <h1 className="font-serif text-3xl font-bold text-[#493321]">
            {error?.includes('session')
              ? 'Your session has expired'
              : 'Your workspace is temporarily unavailable'}
          </h1>

          <p className="mt-3 max-w-xl text-sm leading-relaxed text-muted">
            {error ?? 'We could not load your workspace. Please try again.'}
          </p>

          {error?.includes('session') ? (
            <div className="mt-6 flex flex-wrap items-center gap-5">
              <Link
                href="/login"
                className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-[#9b7b45] bg-[#f0dfbd]/90 px-5 font-serif text-sm font-semibold text-[#594323] shadow-sm transition-colors hover:bg-[#e7d1a7] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#657044]"
              >
                Sign in
                <ArrowRight size={16} />
              </Link>

              <Link
                href="/register"
                className="font-serif text-sm font-semibold text-[#52613a] underline underline-offset-4 hover:text-[#39472b]"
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
              className="mt-6 inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border border-[#9b7b45] bg-[#f0dfbd]/90 px-5 font-serif text-sm font-semibold text-[#594323] shadow-sm transition-colors hover:bg-[#e7d1a7] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#657044]"
            >
              Try again
              <ArrowRight size={16} />
            </button>
          )}
        </div>
      </div>
    );
  }

  const activeIssues = data.issues.filter(
    (issue) =>
      issue.personalStatus === 'TODO' || issue.personalStatus === 'IN_PROGRESS',
  );

  const activePullRequests = data.pullRequests.filter(
    (pr) => pr.platformStatus === 'OPEN',
  );

  const summaryItems = [
    {
      label: 'Repositories',
      description: "Open-source projects you're tracking",
      value: data.repositories.length,
    },
    {
      label: 'Active issues',
      description: "Issues you're currently tracking",
      value: activeIssues.length,
    },
    {
      label: 'Active pull requests',
      description: "PRs you've opened and are managing",
      value: activePullRequests.length,
    },
  ];

  const repositoryNames = new Map(
    data.repositories.map((repository) => [repository.id, repository.name]),
  );

  const displayedIssues = activeIssues.slice(0, 4);
  const displayedPullRequests = activePullRequests.slice(0, 4);
  const displayedRepositories = data.repositories.slice(0, 4);

  // Personal contribution notes are intentionally excluded from this dashboard.
  const displayedActivities = data.activities
    .filter((activity) => activity.type !== 'NOTE_CREATED')
    .slice(0, 4);

  return (
    <div className="mx-auto max-w-[1400px] space-y-7 px-5 py-7 md:px-8 md:py-9 xl:px-10">
      {/* Dashboard introduction */}
      <section
        className="relative isolate flex min-h-[185px] items-center overflow-hidden rounded-xl border border-[#c49b5e] px-6 py-7 shadow-sm md:px-9"
        style={{
          backgroundImage: "url('/artwork/parchment-texture.png')",
          backgroundSize: 'cover',
        }}
      >
        <Image
          src="/artwork/dashboard-landscape.png"
          alt=""
          width={850}
          height={350}
          priority
          unoptimized
          className="pointer-events-none absolute inset-y-0 right-0 z-0 h-full w-[68%] object-cover object-right opacity-90"
        />

        <div className="absolute inset-0 z-0 bg-gradient-to-r from-[#f4e5c9] via-[#f4e5c9]/90 to-transparent" />

        <div className="relative z-10 max-w-[600px]">
          <p className="font-serif text-xs font-bold uppercase tracking-[0.2em] text-muted">
            Your workspace
          </p>

          <h1 className="mt-2 font-serif text-4xl font-bold tracking-tight text-[#49301c] md:text-5xl">
            Overview
          </h1>

          <p className="mt-2 font-serif text-base italic text-muted md:text-lg">
            A clear picture of your open-source journey.
          </p>
        </div>
      </section>

      {/* Summary cards */}
      <section
        aria-label="Contribution summary"
        className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3"
      >
        {summaryItems.map((item) => (
          <SummaryCard
            key={item.label}
            title={item.label}
            value={item.value}
            description={item.description}
          />
        ))}
      </section>

      {/* Active issues and pull requests */}
      <section className="grid gap-5 xl:grid-cols-2">
        <ParchmentPanel>
          <SectionHeading
            title="Active issues"
            description="Issues currently on your radar"
            href="/issues"
          />

          {displayedIssues.length > 0 ? (
            <div className="divide-y divide-[#c9ad7d]/70">
              {displayedIssues.map((issue) => (
                <div
                  key={issue.id}
                  className="flex items-center gap-3 px-5 py-4"
                >
                  <CircleDot
                    size={19}
                    strokeWidth={1.8}
                    className="shrink-0 text-[#876027]"
                  />

                  <div className="min-w-0 flex-1">
                    <p className="font-serif text-[15px] font-semibold text-[#493321]">
                      {issue.title}
                    </p>

                    <p className="mt-1 font-serif text-sm italic text-muted">
                      {repositoryNames.get(issue.repositoryId) ??
                        'Unknown repository'}
                    </p>
                  </div>

                  <StatusLabel
                    tooltip={getIssueStatusTooltip(issue.personalStatus)}
                  >
                    My status: {formatIssueStatus(issue.personalStatus)}
                  </StatusLabel>
                </div>
              ))}
            </div>
          ) : (
            <EmptyState>
              No active issues. You&apos;re all caught up.
            </EmptyState>
          )}
        </ParchmentPanel>

        <ParchmentPanel>
          <SectionHeading
            title="Active pull requests"
            description="Contributions currently in progress"
            href="/pull-requests"
          />

          {displayedPullRequests.length > 0 ? (
            <div className="divide-y divide-[#c9ad7d]/70">
              {displayedPullRequests.map((pr) => (
                <div key={pr.id} className="flex items-center gap-3 px-5 py-4">
                  <GitPullRequest
                    size={20}
                    strokeWidth={1.8}
                    className="shrink-0 text-[#876027]"
                  />

                  <div className="min-w-0 flex-1">
                    <p className="font-serif text-[15px] font-semibold text-[#493321]">
                      {pr.title}
                    </p>

                    <p className="mt-1 font-serif text-sm italic text-muted">
                      {repositoryNames.get(pr.repositoryId) ??
                        'Unknown repository'}
                    </p>
                  </div>

                  <StatusLabel
                    tooltip={getPullRequestStatusTooltip(pr.reviewStatus)}
                  >
                    {formatPullRequestStatus(pr)}
                  </StatusLabel>
                </div>
              ))}
            </div>
          ) : (
            <EmptyState>No active pull requests.</EmptyState>
          )}
        </ParchmentPanel>
      </section>

      {/* Repositories and recent activity */}
      <section className="grid gap-5 xl:grid-cols-2">
        <ParchmentPanel>
          <SectionHeading
            title="Tracked repositories"
            description="Open-source projects you follow"
            href="/repositories"
          />

          {displayedRepositories.length > 0 ? (
            <div className="divide-y divide-[#c9ad7d]/70">
              {displayedRepositories.map((repository) => (
                <div
                  key={repository.id}
                  className="flex items-center justify-between gap-3 px-5 py-4"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <GitBranch
                      size={20}
                      strokeWidth={1.8}
                      className="shrink-0 text-[#68734d]"
                    />

                    <div className="min-w-0">
                      <p className="truncate font-serif text-[15px] font-semibold text-[#493321]">
                        {repository.fullName}
                      </p>

                      <p className="mt-1 font-serif text-sm italic text-muted">
                        {repository.platform === 'GITHUB' ? 'GitHub' : 'GitLab'}
                      </p>
                    </div>
                  </div>

                  <span className="shrink-0 text-[#80602d]">
                    <Link
                      href={`/repositories/${encodeURIComponent(repository.id)}`}
                      aria-label={`Open ${repository.fullName}`}
                      title={`Open ${repository.fullName}`}
                      className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md text-[#80602d] transition-colors hover:bg-[#ead8b8]/70 hover:text-[#52613a] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#657044]"
                    >
                      <ExternalLink size={17} />
                    </Link>
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <div className="px-5 py-9 text-center">
              <EmptyState>
                You haven&apos;t added any repositories yet.
              </EmptyState>

              <Link
                href="/repositories"
                className="inline-flex min-h-10 items-center gap-1 rounded-md px-3 font-serif text-sm font-semibold text-[#52613a] hover:bg-[#ead8b8]/70 hover:underline"
              >
                Add a repository
                <ArrowRight size={15} />
              </Link>
            </div>
          )}
        </ParchmentPanel>

        <ParchmentPanel>
          <SectionHeading
            title="Recent activity"
            description="Your latest contribution activity"
          />

          {displayedActivities.length > 0 ? (
            <div className="divide-y divide-[#c9ad7d]/70">
              {displayedActivities.map((activity) => (
                <div
                  key={activity.id}
                  className="flex items-start gap-3 px-5 py-4"
                >
                  <Activity
                    size={19}
                    strokeWidth={1.8}
                    className="mt-0.5 shrink-0 text-[#68734d]"
                  />

                  <div className="min-w-0 flex-1">
                    <p className="font-serif text-[15px] font-semibold text-[#493321]">
                      {getActivityTitle(activity.type)}
                    </p>

                    <p className="mt-1 font-serif text-sm italic leading-snug text-muted">
                      {activity.description}
                    </p>
                  </div>

                  <time
                    dateTime={activity.createdAt}
                    className="shrink-0 text-right font-serif text-xs text-muted"
                  >
                    {formatActivityDate(activity.createdAt)}
                  </time>
                </div>
              ))}
            </div>
          ) : (
            <EmptyState>
              Your activity will appear here as you use your workspace.
            </EmptyState>
          )}
        </ParchmentPanel>
      </section>

      {/* Footer */}
      <footer className="flex items-center justify-center gap-3 pt-2">
        <Image
          src="/artwork/divider.png"
          alt=""
          width={120}
          height={30}
          unoptimized
          className="h-5 w-20 object-contain"
        />

        <p className="font-serif text-xs italic text-muted">
          Built for thoughtful open-source work.
        </p>

        <Image
          src="/artwork/divider.png"
          alt=""
          width={120}
          height={30}
          unoptimized
          className="h-5 w-20 object-contain"
        />
      </footer>
    </div>
  );
}
