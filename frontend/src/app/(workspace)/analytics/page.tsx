'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, GitBranch } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

import { apiGet, ApiError, ApiConnectionError } from '@/lib/api';
import type { AnalyticsResponse, RepositoryBreakdown } from '@/types/analytics';

type ChartDatum = {
  name: string;
  value: number;
  color: string;
};

const chartColors = {
  olive: '#657044',
  gold: '#b58a48',
  brown: '#98704c',
  sage: '#8b9a72',
  muted: '#b5a38a',
  darkOlive: '#465535',
};

function ParchmentPanel({ children }: { children: React.ReactNode }) {
  return (
    <section
      className="min-w-0 overflow-hidden rounded-xl border border-[#c49b5e] shadow-[0_2px_7px_rgba(81,51,21,0.09)]"
      style={{
        backgroundImage: "url('/artwork/parchment-light.png')",
        backgroundSize: 'cover',
        backgroundPosition: 'center',
      }}
    >
      {children}
    </section>
  );
}

function SectionHeading({
  title,
  description,
}: {
  title: string;
  description: string;
}) {
  return (
    <div className="border-b border-[#c9ad7d]/80 px-5 py-5">
      <h2 className="font-serif text-2xl font-semibold text-[#493321]">
        {title}
      </h2>

      <p className="mt-2 font-serif text-base italic leading-relaxed text-muted">
        {description}
      </p>
    </div>
  );
}

function EmptyChartState({ message }: { message: string }) {
  return (
    <div className="flex min-h-[220px] items-center justify-center px-6 text-center">
      <p className="max-w-sm font-serif text-base italic leading-relaxed text-muted">
        {message}
      </p>
    </div>
  );
}

function DonutPanel({
  title,
  description,
  data,
  emptyMessage,
}: {
  title: string;
  description: string;
  data: ChartDatum[];
  emptyMessage: string;
}) {
  const total = data.reduce((sum, item) => sum + item.value, 0);

  return (
    <ParchmentPanel>
      <SectionHeading title={title} description={description} />

      {total > 0 ? (
        <div className="px-3 pb-4 pt-3">
          <div className="h-[250px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={data}
                  dataKey="value"
                  nameKey="name"
                  cx="50%"
                  cy="45%"
                  innerRadius={58}
                  outerRadius={88}
                  paddingAngle={3}
                  stroke="none"
                >
                  {data.map((entry) => (
                    <Cell key={entry.name} fill={entry.color} />
                  ))}
                </Pie>

                <Tooltip
                  formatter={(value) => [value, 'Items']}
                  contentStyle={{
                    backgroundColor: '#f7ebd5',
                    border: '1px solid #c49b5e',
                    borderRadius: '8px',
                    fontFamily: 'Georgia, serif',
                  }}
                />

                <Legend
                  verticalAlign="bottom"
                  height={38}
                  iconType="circle"
                  wrapperStyle={{
                    fontFamily: 'Georgia, serif',
                    fontSize: '14px',
                  }}
                />
              </PieChart>
            </ResponsiveContainer>
          </div>

          <p className="text-center font-serif text-base text-muted">
            {total} {total === 1 ? 'item' : 'items'} in total
          </p>
        </div>
      ) : (
        <EmptyChartState message={emptyMessage} />
      )}
    </ParchmentPanel>
  );
}

function RepositoryBarPanel({
  title,
  description,
  repositories,
  emptyMessage,
}: {
  title: string;
  description: string;
  repositories: RepositoryBreakdown[];
  emptyMessage: string;
}) {
  const chartHeight = Math.max(220, repositories.length * 48);

  return (
    <ParchmentPanel>
      <SectionHeading title={title} description={description} />

      {repositories.length > 0 ? (
        <div className="px-3 pb-5 pt-4">
          <div
            style={{
              width: '100%',
              height: chartHeight,
            }}
          >
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={repositories}
                layout="vertical"
                margin={{
                  top: 5,
                  right: 18,
                  bottom: 5,
                  left: 8,
                }}
              >
                <CartesianGrid
                  stroke="#c9ad7d"
                  strokeDasharray="3 3"
                  horizontal={false}
                />

                <XAxis
                  type="number"
                  allowDecimals={false}
                  tick={{ fill: '#77634b', fontSize: 13 }}
                  axisLine={{ stroke: '#b99a6c' }}
                  tickLine={false}
                />

                <YAxis
                  type="category"
                  dataKey="fullName"
                  width={155}
                  tick={{ fill: '#493321', fontSize: 13 }}
                  axisLine={false}
                  tickLine={false}
                />

                <Tooltip
                  formatter={(value) => [value, 'Items']}
                  contentStyle={{
                    backgroundColor: '#f7ebd5',
                    border: '1px solid #c49b5e',
                    borderRadius: '8px',
                    fontFamily: 'Georgia, serif',
                  }}
                />

                <Bar
                  dataKey="count"
                  fill={chartColors.olive}
                  radius={[0, 5, 5, 0]}
                  barSize={19}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      ) : (
        <EmptyChartState message={emptyMessage} />
      )}
    </ParchmentPanel>
  );
}

export default function AnalyticsPage() {
  const [data, setData] = useState<AnalyticsResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [retryCount, setRetryCount] = useState(0);

  useEffect(() => {
    let active = true;

    async function fetchAnalytics() {
      try {
        const analyticsData = await apiGet<AnalyticsResponse>('/analytics');

        if (active) {
          setData(analyticsData);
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
            setError('Analytics is temporarily unavailable. Please try again.');
          } else {
            setError(
              'Something went wrong while loading analytics. Please try again.',
            );
          }
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    fetchAnalytics();

    return () => {
      active = false;
    };
  }, [retryCount]);

  if (loading) {
    return (
      <div className="mx-auto max-w-[1400px] px-5 py-12 md:px-10">
        <p className="font-serif text-base italic text-muted">
          Preparing your analytics...
        </p>
      </div>
    );
  }

  if (error || !data) {
    const sessionExpired = error?.includes('session');

    return (
      <div className="mx-auto max-w-[1400px] px-5 py-12 md:px-10">
        <div
          className="rounded-xl border border-[#c49b5e] p-7 shadow-sm md:p-9"
          style={{
            backgroundImage: "url('/artwork/parchment-light.png')",
            backgroundSize: 'cover',
          }}
        >
          <h1 className="font-serif text-3xl font-bold text-[#493321]">
            {sessionExpired
              ? 'Your session has expired'
              : 'Analytics is temporarily unavailable'}
          </h1>

          <p className="mt-3 max-w-xl text-base leading-relaxed text-muted">
            {error ?? 'We could not load your analytics. Please try again.'}
          </p>

          {sessionExpired ? (
            <Link
              href="/login"
              className="mt-6 inline-flex min-h-11 items-center gap-2 rounded-lg border border-[#9b7b45] bg-[#f0dfbd]/90 px-5 font-serif text-sm font-semibold text-[#594323] shadow-sm transition-colors hover:bg-[#e7d1a7] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#657044]"
            >
              Sign in
              <ArrowRight size={16} />
            </Link>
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

  if (data.repositories.total === 0) {
    return (
      <div className="mx-auto max-w-[1400px] px-5 py-7 md:px-8 md:py-9 xl:px-10">
        <p className="font-serif text-xs font-bold uppercase tracking-[0.2em] text-muted">
          Workspace
        </p>

        <h1 className="mt-2 font-serif text-4xl font-bold text-[#49301c] md:text-5xl">
          Analytics
        </h1>

        <div className="mt-6">
          <ParchmentPanel>
            <div className="px-6 py-14 text-center">
              <GitBranch
                size={34}
                strokeWidth={1.5}
                className="mx-auto text-[#80602d]"
              />

              <h2 className="mt-4 font-serif text-2xl font-semibold text-[#493321]">
                Your portfolio starts here
              </h2>

              <p className="mx-auto mt-2 max-w-md font-serif text-base italic leading-relaxed text-muted">
                Add repositories to your workspace to start exploring your
                tracked issues and pull request contributions.
              </p>

              <Link
                href="/repositories"
                className="mt-6 inline-flex min-h-11 items-center gap-2 rounded-lg border border-[#9b7b45] bg-[#f0dfbd]/90 px-5 font-serif text-sm font-semibold text-[#594323] shadow-sm transition-colors hover:bg-[#e7d1a7]"
              >
                Explore repositories
                <ArrowRight size={16} />
              </Link>
            </div>
          </ParchmentPanel>
        </div>
      </div>
    );
  }

  const issueStatusData: ChartDatum[] = [
    {
      name: 'To do',
      value: data.issues.statusDistribution.TODO,
      color: chartColors.gold,
    },
    {
      name: 'In progress',
      value: data.issues.statusDistribution.IN_PROGRESS,
      color: chartColors.olive,
    },
    {
      name: 'Done',
      value: data.issues.statusDistribution.DONE,
      color: chartColors.sage,
    },
  ].filter((item) => item.value > 0);

  const pullRequestStatusData: ChartDatum[] = [
    {
      name: 'Open',
      value: data.pullRequests.platformStatusDistribution.OPEN,
      color: chartColors.olive,
    },
    {
      name: 'Merged',
      value: data.pullRequests.platformStatusDistribution.MERGED,
      color: chartColors.gold,
    },
    {
      name: 'Closed',
      value: data.pullRequests.platformStatusDistribution.CLOSED,
      color: chartColors.brown,
    },
    {
      name: 'Unknown',
      value: data.pullRequests.platformStatusDistribution.UNKNOWN,
      color: chartColors.muted,
    },
  ].filter((item) => item.value > 0);

  const reviewStatusData: ChartDatum[] = [
    {
      name: 'Pending',
      value: data.pullRequests.reviewStatusDistribution.PENDING,
      color: chartColors.gold,
    },
    {
      name: 'Approved',
      value: data.pullRequests.reviewStatusDistribution.APPROVED,
      color: chartColors.olive,
    },
    {
      name: 'Changes requested',
      value: data.pullRequests.reviewStatusDistribution.CHANGES_REQUESTED,
      color: chartColors.brown,
    },
    {
      name: 'Commented',
      value: data.pullRequests.reviewStatusDistribution.COMMENTED,
      color: chartColors.sage,
    },
  ].filter((item) => item.value > 0);

  const workflowStatusData: ChartDatum[] = [
    {
      name: 'To do',
      value: data.pullRequests.workflowStatusDistribution.TODO,
      color: chartColors.gold,
    },
    {
      name: 'In progress',
      value: data.pullRequests.workflowStatusDistribution.IN_PROGRESS,
      color: chartColors.olive,
    },
    {
      name: 'In review',
      value: data.pullRequests.workflowStatusDistribution.IN_REVIEW,
      color: chartColors.sage,
    },
    {
      name: 'Changes requested',
      value: data.pullRequests.workflowStatusDistribution.CHANGES_REQUESTED,
      color: chartColors.brown,
    },
    {
      name: 'Merged',
      value: data.pullRequests.workflowStatusDistribution.MERGED,
      color: chartColors.darkOlive,
    },
    {
      name: 'Closed',
      value: data.pullRequests.workflowStatusDistribution.CLOSED,
      color: chartColors.muted,
    },
  ].filter((item) => item.value > 0);

  const platformData: ChartDatum[] = (
    data.repositories.platformDistribution ?? []
  ).map((item) => ({
    name: item.platform === 'GITHUB' ? 'GitHub' : 'GitLab',
    value: item.count,
    color: item.platform === 'GITHUB' ? chartColors.olive : chartColors.gold,
  }));

  return (
    <div className="mx-auto max-w-[1400px] space-y-8 px-5 py-7 md:px-8 md:py-9 xl:px-10">
      <section>
        <p className="font-serif text-xs font-bold uppercase tracking-[0.2em] text-muted">
          Workspace
        </p>

        <h1 className="mt-2 font-serif text-4xl font-bold tracking-tight text-[#49301c] md:text-5xl">
          Analytics
        </h1>

        <p className="mt-2 font-serif text-lg italic leading-relaxed text-muted md:text-xl">
          Understand the work you&apos;re tracking and the contributions
          you&apos;re making.
        </p>
      </section>

      {/* Repository portfolio */}
      <section className="space-y-4">
        <div>
          <h2 className="font-serif text-3xl font-semibold text-[#493321]">
            Repository portfolio
          </h2>

          <p className="mt-2 font-serif text-base italic leading-relaxed text-muted">
            An overview of the open-source projects in your workspace.
          </p>
        </div>

        <div className="grid gap-5 md:grid-cols-2">
          <ParchmentPanel>
            <div className="flex min-h-[220px] flex-col justify-center p-6">
              <p className="font-serif text-base text-muted">
                Total tracked repositories
              </p>

              <p className="mt-2 font-serif text-6xl font-bold tracking-tight text-[#563519]">
                {data.repositories.total}
              </p>

              <p className="mt-3 font-serif text-base italic text-muted">
                Open-source projects you&apos;re following.
              </p>

              <Link
                href="/repositories"
                className="mt-5 inline-flex items-center gap-1 font-serif text-base font-semibold text-[#52613a] hover:underline"
              >
                View repositories
                <ArrowRight size={17} />
              </Link>
            </div>
          </ParchmentPanel>

          {data.repositories.platformDistribution && (
            <DonutPanel
              title="Platform distribution"
              description="Tracked repositories across GitHub and GitLab."
              data={platformData}
              emptyMessage="No platform distribution is available yet."
            />
          )}
        </div>
      </section>

      {/* Issue analytics */}
      <section className="space-y-4">
        <div>
          <h2 className="font-serif text-3xl font-semibold text-[#493321]">
            Issue analytics
          </h2>

          <p className="mt-2 font-serif text-base italic leading-relaxed text-muted">
            The issues you&apos;ve chosen to track, regardless of who created
            them.
          </p>
        </div>

        <div className="grid gap-5 md:grid-cols-2">
          <DonutPanel
            title="Issue status distribution"
            description="Your personal progress across tracked issues."
            data={issueStatusData}
            emptyMessage="No issues are being tracked yet. Track an issue to see your progress here."
          />

          <RepositoryBarPanel
            title="Issues by repository"
            description="How your tracked issues are distributed across projects."
            repositories={data.issues.byRepository}
            emptyMessage="No tracked issues are available for repository comparison."
          />
        </div>
      </section>

      {/* Pull request analytics */}
      <section className="space-y-4">
        <div>
          <h2 className="font-serif text-3xl font-semibold text-[#493321]">
            Pull request analytics
          </h2>

          <p className="mt-2 font-serif text-base italic leading-relaxed text-muted">
            The status, review progress, and workflow of your tracked
            contributions.
          </p>
        </div>

        <div className="grid gap-5 md:grid-cols-2">
          <DonutPanel
            title="Pull request status"
            description="Current status reported by GitHub or GitLab."
            data={pullRequestStatusData}
            emptyMessage="No pull requests are being tracked yet."
          />

          <DonutPanel
            title="Review status"
            description="The review feedback received on your pull requests."
            data={reviewStatusData}
            emptyMessage="No review information is available yet."
          />

          <DonutPanel
            title="Personal workflow status"
            description="How you organise your own pull request work."
            data={workflowStatusData}
            emptyMessage="No workflow information is available yet."
          />

          <RepositoryBarPanel
            title="Pull requests by repository"
            description="Your tracked contributions across projects."
            repositories={data.pullRequests.byRepository}
            emptyMessage="No pull requests are available for repository comparison."
          />
        </div>
      </section>

      <footer className="pb-3 pt-2 text-center">
        <p className="font-serif text-base italic text-muted">
          A clearer picture of your open-source contributions.
        </p>
      </footer>
    </div>
  );
}
