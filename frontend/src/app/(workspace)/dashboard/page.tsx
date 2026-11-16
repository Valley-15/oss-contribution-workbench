'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Activity,
  ArrowRight,
  CircleDot,
  GitBranch,
  GitPullRequest,
} from 'lucide-react';
import { apiGet } from '@/lib/api';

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
    | 'ISSUE_CREATED'
    | 'ISSUE_COMPLETED'
    | 'PULL_REQUEST_CREATED'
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

function SectionHeading({
  title,
  description,
  href,
  linkLabel,
}: {
  title: string;
  description: string;
  href?: string;
  linkLabel?: string;
}) {
  return (
    <div className="flex items-center justify-between border-b border-[#e5e6df] px-5 py-4">
      <div>
        <h2 className="text-sm font-semibold">{title}</h2>
        <p className="mt-1 text-xs text-[#92968d]">{description}</p>
      </div>

      {href && linkLabel && (
        <Link
          href={href}
          className="inline-flex items-center gap-1 text-xs font-medium text-[#526b56] hover:underline"
        >
          {linkLabel}
          <ArrowRight size={13} />
        </Link>
      )}
    </div>
  );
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
    ISSUE_CREATED: 'Issue added',
    ISSUE_COMPLETED: 'Issue completed',
    PULL_REQUEST_CREATED: 'Pull request added',
    PULL_REQUEST_UPDATED: 'Pull request updated',
    NOTE_CREATED: 'Contribution note added',
    PULL_REQUEST_MERGED: 'Pull request merged',
    PULL_REQUEST_REVIEWED: 'Pull request reviewed',
  };

  return titles[type];
}

function getActivityDescription(activity: ActivityRecord) {
  // Keep the contents and title of personal notes out of the dashboard.
  if (activity.type === 'NOTE_CREATED') {
    return 'Added a personal contribution note';
  }

  return activity.description;
}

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

export default function DashboardPage() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;

    async function fetchDashboard() {
      try {
        const dashboardData = await loadDashboard();

        if (active) {
          setData(dashboardData);
        }
      } catch (err) {
        if (active) {
          setError(
            err instanceof Error
              ? err.message
              : 'Unable to load your dashboard.',
          );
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
  }, []);

  if (loading) {
    return (
      <div className="mx-auto max-w-300 px-6 py-10 md:px-10 md:py-12">
        <p className="text-sm text-[#777b73]">Loading your dashboard...</p>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="mx-auto max-w-300 px-6 py-10 md:px-10 md:py-12">
        <h1 className="text-[30px] font-semibold tracking-[-0.04em]">
          Unable to load dashboard
        </h1>
        <p className="mt-3 text-sm text-[#777b73]">
          {error ?? 'Something went wrong while loading your data.'}
        </p>
        <p className="mt-2 text-xs text-[#92968d]">
          Check that the backend is running and that you&apos;re logged in.
        </p>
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
  const displayedActivities = data.activities.slice(0, 4);

  return (
    <div className="mx-auto max-w-300 px-6 py-10 md:px-10 md:py-12">
      <section>
        <p className="text-xs font-medium uppercase tracking-[0.13em] text-[#777b73]">
          Your workspace
        </p>

        <div className="mt-3">
          <h1 className="text-[30px] font-semibold tracking-[-0.04em]">
            Overview
          </h1>
          <p className="mt-2 text-sm text-[#777b73]">
            A clear picture of your open-source journey.
          </p>
        </div>
      </section>

      {/* Summary */}
      <section className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {summaryItems.map((item) => (
          <div
            key={item.label}
            className="border border-[#e5e6df] bg-white p-5"
          >
            <p className="text-[13px] font-medium text-[#686d64]">
              {item.label}
            </p>

            <p className="mt-6 text-[30px] font-semibold tracking-tight">
              {item.value}
            </p>

            <p className="mt-1 text-xs text-[#92968d]">{item.description}</p>
          </div>
        ))}
      </section>

      {/* Issues and pull requests */}
      <section className="mt-8 grid gap-5 lg:grid-cols-2">
        <div className="border border-[#e5e6df] bg-white">
          <SectionHeading
            title="Active issues"
            description="Issues currently on your radar"
            href="/issues"
            linkLabel="View all"
          />

          {displayedIssues.length > 0 ? (
            <div className="divide-y divide-[#e5e6df]">
              {displayedIssues.map((issue) => (
                <div key={issue.id} className="flex gap-3 px-5 py-4">
                  <CircleDot
                    size={17}
                    strokeWidth={1.6}
                    className="mt-0.5 shrink-0 text-[#777b73]"
                  />

                  <div className="min-w-0 flex-1">
                    <p className="text-[13px] font-medium">{issue.title}</p>
                    <p className="mt-1 text-xs text-[#92968d]">
                      {repositoryNames.get(issue.repositoryId) ??
                        'Unknown repository'}
                    </p>
                  </div>

                  <span className="shrink-0 text-xs text-[#686d64]">
                    {formatIssueStatus(issue.personalStatus)}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <p className="px-5 py-8 text-center text-xs text-[#92968d]">
              No active issues. You&apos;re all caught up.
            </p>
          )}
        </div>

        <div className="border border-[#e5e6df] bg-white">
          <SectionHeading
            title="Active pull requests"
            description="PRs you've opened and are managing"
            href="/pull-requests"
            linkLabel="View all"
          />

          {displayedPullRequests.length > 0 ? (
            <div className="divide-y divide-[#e5e6df]">
              {displayedPullRequests.map((pr) => (
                <div key={pr.id} className="flex gap-3 px-5 py-4">
                  <GitPullRequest
                    size={17}
                    strokeWidth={1.6}
                    className="mt-0.5 shrink-0 text-[#777b73]"
                  />

                  <div className="min-w-0 flex-1">
                    <p className="text-[13px] font-medium">{pr.title}</p>
                    <p className="mt-1 text-xs text-[#92968d]">
                      {repositoryNames.get(pr.repositoryId) ??
                        'Unknown repository'}
                    </p>
                  </div>

                  <span className="shrink-0 text-xs text-[#686d64]">
                    {formatPullRequestStatus(pr)}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <p className="px-5 py-8 text-center text-xs text-[#92968d]">
              No active pull requests.
            </p>
          )}
        </div>
      </section>

      {/* Repositories and recent activity */}
      <section className="mt-5 grid gap-5 lg:grid-cols-2">
        <div className="border border-[#e5e6df] bg-white">
          <SectionHeading
            title="Your repositories"
            description="Open-source projects you follow"
            href="/repositories"
            linkLabel="View all"
          />

          {displayedRepositories.length > 0 ? (
            <div className="divide-y divide-[#e5e6df]">
              {displayedRepositories.map((repository) => (
                <div
                  key={repository.id}
                  className="flex items-center justify-between px-5 py-4"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <GitBranch
                      size={17}
                      strokeWidth={1.6}
                      className="shrink-0 text-[#777b73]"
                    />
                    <p className="truncate text-[13px] font-medium">
                      {repository.fullName}
                    </p>
                  </div>

                  <span className="ml-3 shrink-0 text-xs text-[#92968d]">
                    {repository.platform === 'GITHUB' ? 'GitHub' : 'GitLab'}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <div className="px-5 py-8 text-center">
              <p className="text-xs text-[#92968d]">
                You haven&apos;t added any repositories yet.
              </p>
              <Link
                href="/repositories"
                className="mt-3 inline-flex items-center gap-1 text-xs font-medium text-[#526b56] hover:underline"
              >
                Add a repository
                <ArrowRight size={13} />
              </Link>
            </div>
          )}
        </div>

        <div className="border border-[#e5e6df] bg-white">
          <SectionHeading
            title="Recent activity"
            description="Your contribution history"
          />

          {displayedActivities.length > 0 ? (
            <div className="divide-y divide-[#e5e6df]">
              {displayedActivities.map((activity) => (
                <div key={activity.id} className="flex gap-3 px-5 py-4">
                  <Activity
                    size={17}
                    strokeWidth={1.6}
                    className="mt-0.5 shrink-0 text-[#777b73]"
                  />

                  <div className="min-w-0 flex-1">
                    <p className="text-[13px] font-medium">
                      {getActivityTitle(activity.type)}
                    </p>
                    <p className="mt-1 text-xs text-[#777b73]">
                      {getActivityDescription(activity)}
                    </p>
                  </div>

                  <span className="shrink-0 text-right text-xs text-[#92968d]">
                    {formatActivityDate(activity.createdAt)}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <p className="px-5 py-8 text-center text-xs text-[#92968d]">
              Your activity will appear here as you use your workspace.
            </p>
          )}
        </div>
      </section>

      <footer className="mt-10 border-t border-[#e5e6df] pt-5">
        <p className="text-[11px] text-[#92968d]">
          OSS Contribution Workbench · Built for thoughtful open-source work.
        </p>
      </footer>
    </div>
  );
}
