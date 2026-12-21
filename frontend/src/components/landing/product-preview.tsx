'use client';

import { useState, type ReactNode } from 'react';
import {
  Activity,
  CheckCircle2,
  CircleDot,
  Clock3,
  FolderGit2,
  GitBranch,
  GitPullRequest,
  Info,
  LayoutDashboard,
  Search,
} from 'lucide-react';

type PreviewTab = 'overview' | 'repositories' | 'issues' | 'pull-requests';

const tabs: {
  id: PreviewTab;
  label: string;
  icon: typeof LayoutDashboard;
}[] = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'repositories', label: 'Repositories', icon: FolderGit2 },
  { id: 'issues', label: 'Issues', icon: CircleDot },
  { id: 'pull-requests', label: 'Pull requests', icon: GitPullRequest },
];

const repositories = [
  {
    name: 'facebook/react',
    description: 'The library for web and native user interfaces.',
    provider: 'GitHub',
    issues: 8,
    pullRequests: 3,
  },
  {
    name: 'vercel/next.js',
    description: 'The React framework for production.',
    provider: 'GitHub',
    issues: 6,
    pullRequests: 4,
  },
  {
    name: 'microsoft/vscode',
    description: 'Code editing redefined and optimized for building.',
    provider: 'GitHub',
    issues: 10,
    pullRequests: 5,
  },
];

const issues = [
  {
    title: 'Improve keyboard navigation across the interface',
    repository: 'facebook/react',
    label: 'Accessibility',
    status: 'In progress',
    tone: 'olive',
  },
  {
    title: 'Improve error messages for invalid configuration',
    repository: 'vercel/next.js',
    label: 'Enhancement',
    status: 'To do',
    tone: 'neutral',
  },
  {
    title: 'Add support for additional editor settings',
    repository: 'microsoft/vscode',
    label: 'Feature',
    status: 'Completed',
    tone: 'green',
  },
];

const pullRequests = [
  {
    title: 'Improve documentation for component usage',
    repository: 'facebook/react',
    number: '#1842',
    status: 'Awaiting review',
    tone: 'neutral',
  },
  {
    title: 'Fix configuration validation edge case',
    repository: 'vercel/next.js',
    number: '#7281',
    status: 'In review',
    tone: 'olive',
  },
  {
    title: 'Update editor accessibility behaviour',
    repository: 'microsoft/vscode',
    number: '#9324',
    status: 'Merged',
    tone: 'green',
  },
];

function Status({
  children,
  tone = 'neutral',
}: {
  children: ReactNode;
  tone?: 'olive' | 'green' | 'neutral';
}) {
  const styles = {
    olive: 'border-[#a99a67] bg-[#e8e5cd]/90 text-[#53603c]',
    green: 'border-[#a7b28a] bg-[#e4e9d5]/90 text-[#53643d]',
    neutral: 'border-[#c7ad85] bg-[#ead9b9]/90 text-[#765d3d]',
  };

  return (
    <span
      className={`inline-flex items-center rounded-full border px-3 py-1.5 font-serif text-base font-semibold ${styles[tone]}`}
    >
      {children}
    </span>
  );
}

function PreviewHeader({
  title,
  description,
  count,
}: {
  title: string;
  description: string;
  count?: string;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#b99a70]/70 px-5 py-5 sm:px-8 sm:py-6">
      <div>
        <h3 className="font-serif text-xl font-bold text-[#493321] sm:text-2xl">
          {title}
        </h3>

        <p className="mt-1.5 font-serif text-base leading-6 text-[#70583e]">
          {description}
        </p>
      </div>

      {count && (
        <span className="font-serif text-base font-semibold text-[#69523a]">
          {count}
        </span>
      )}
    </div>
  );
}

function OverviewPreview() {
  const summary = [
    { label: 'Repositories', value: '08', icon: FolderGit2 },
    { label: 'Active issues', value: '24', icon: CircleDot },
    { label: 'Pull requests', value: '12', icon: GitPullRequest },
  ];

  const activities = [
    'Repository added to your workspace',
    'Issue moved to In progress',
    'Pull request review updated',
  ];

  return (
    <>
      <PreviewHeader
        title="Your workspace"
        description="A clear picture of your open-source activity."
      />

      <div className="grid grid-cols-1 gap-4 p-5 sm:grid-cols-3 sm:gap-5 sm:p-7">
        {summary.map((item) => {
          const Icon = item.icon;

          return (
            <div
              key={item.label}
              className="rounded-xl border border-[#c9ad7d] p-5 sm:p-6"
              style={{
                backgroundImage: "url('/artwork/parchment-light.png')",
                backgroundSize: 'cover',
                backgroundPosition: 'center',
              }}
            >
              <Icon
                size={23}
                strokeWidth={1.7}
                className="mb-4 text-[#657044]"
              />

              <p className="font-serif text-3xl font-bold text-[#493321] sm:text-4xl">
                {item.value}
              </p>

              <p className="mt-2 font-serif text-base text-[#69523a]">
                {item.label}
              </p>
            </div>
          );
        })}
      </div>

      <div className="grid gap-5 px-5 pb-5 sm:grid-cols-2 sm:px-7 sm:pb-7">
        <div
          className="rounded-xl border border-[#c9ad7d] p-5 sm:p-6"
          style={{
            backgroundImage: "url('/artwork/parchment-light.png')",
            backgroundSize: 'cover',
            backgroundPosition: 'center',
          }}
        >
          <div className="mb-4 flex items-center justify-between">
            <h4 className="font-serif text-xl font-bold text-[#493321]">
              Tracked repositories
            </h4>

            <FolderGit2
              size={21}
              strokeWidth={1.7}
              className="text-[#657044]"
            />
          </div>

          {repositories.map((repo) => (
            <div
              key={repo.name}
              className="border-t border-[#c9ad7d]/70 py-3 first:border-0"
            >
              <p className="font-serif text-lg font-semibold text-[#493321]">
                {repo.name}
              </p>

              <p className="mt-1 font-serif text-base text-[#70583e]">
                {repo.provider}
              </p>
            </div>
          ))}
        </div>

        <div
          className="rounded-xl border border-[#c9ad7d] p-5 sm:p-6"
          style={{
            backgroundImage: "url('/artwork/parchment-light.png')",
            backgroundSize: 'cover',
            backgroundPosition: 'center',
          }}
        >
          <div className="mb-4 flex items-center justify-between">
            <h4 className="font-serif text-xl font-bold text-[#493321]">
              Recent activity
            </h4>

            <Activity size={21} strokeWidth={1.7} className="text-[#657044]" />
          </div>

          {activities.map((activity) => (
            <div
              key={activity}
              className="flex gap-3 border-t border-[#c9ad7d]/70 py-3 first:border-0"
            >
              <CheckCircle2
                size={18}
                strokeWidth={1.7}
                className="mt-1 shrink-0 text-[#657044]"
              />

              <p className="font-serif text-base leading-6 text-[#69523a]">
                {activity}
              </p>
            </div>
          ))}
        </div>
      </div>
    </>
  );
}

function RepositoriesPreview() {
  return (
    <>
      <PreviewHeader
        title="Your repositories"
        description="Projects you're keeping track of."
        count="3 repositories"
      />

      <div className="border-b border-[#b99a70]/70 px-5 py-4 sm:px-8">
        <div className="flex items-center gap-3 rounded-lg border border-[#c9ad7d] bg-[#f5e7ca]/90 px-4 py-3">
          <Search
            size={19}
            strokeWidth={1.7}
            className="shrink-0 text-[#806b4c]"
          />

          <span className="font-serif text-base text-[#806b4c]">
            Search by repository, owner or description
          </span>
        </div>
      </div>

      <div className="divide-y divide-[#c9ad7d]/70">
        {repositories.map((repo) => (
          <div
            key={repo.name}
            className="flex flex-wrap items-start justify-between gap-4 px-5 py-5 sm:px-8 sm:py-6"
          >
            <div className="flex min-w-0 gap-4">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-[#c9ad7d] bg-[#ead8b5]/80">
                <GitBranch
                  size={21}
                  strokeWidth={1.7}
                  className="text-[#657044]"
                />
              </div>

              <div className="min-w-0">
                <p className="break-words font-serif text-lg font-bold text-[#493321]">
                  {repo.name}
                </p>

                <p className="mt-1 font-serif text-base leading-6 text-[#70583e]">
                  {repo.description}
                </p>

                <span className="mt-3 inline-block rounded-md border border-[#c9ad7d] bg-[#ead8b5]/80 px-3 py-1.5 font-serif text-base font-semibold text-[#59432d]">
                  {repo.provider}
                </span>
              </div>
            </div>

            <div className="flex shrink-0 flex-wrap gap-4 font-serif text-base text-[#70583e]">
              <span>{repo.issues} issues</span>
              <span>{repo.pullRequests} pull requests</span>
            </div>
          </div>
        ))}
      </div>
    </>
  );
}

function IssuesPreview() {
  return (
    <>
      <PreviewHeader
        title="Your tracked issues"
        description="Issues you're personally keeping track of."
        count="3 issues"
      />

      <div className="flex flex-wrap gap-2 border-b border-[#b99a70]/70 px-5 py-4 sm:px-8">
        <Status tone="olive">All issues</Status>
        <Status>To do</Status>
        <Status>In progress</Status>
        <Status tone="green">Completed</Status>
      </div>

      <div className="divide-y divide-[#c9ad7d]/70">
        {issues.map((issue) => (
          <div key={issue.title} className="px-5 py-5 sm:px-8 sm:py-6">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex min-w-0 gap-3">
                <CircleDot
                  size={21}
                  strokeWidth={1.7}
                  className="mt-1 shrink-0 text-[#8a774d]"
                />

                <div className="min-w-0">
                  <p className="font-serif text-lg font-bold leading-7 text-[#493321]">
                    {issue.title}
                  </p>

                  <p className="mt-2 font-serif text-base text-[#70583e]">
                    {issue.repository}
                  </p>
                </div>
              </div>

              <Status tone={issue.tone as 'olive' | 'green' | 'neutral'}>
                {issue.status}
              </Status>
            </div>

            <div className="mt-3 pl-9">
              <span className="inline-block rounded-md border border-[#c9ad7d] bg-[#ead8b5]/80 px-3 py-1.5 font-serif text-base text-[#69523a]">
                {issue.label}
              </span>
            </div>
          </div>
        ))}
      </div>
    </>
  );
}

function PullRequestsPreview() {
  return (
    <>
      <PreviewHeader
        title="Your pull requests"
        description="Follow your contributions and keep track of every review."
        count="3 pull requests"
      />

      <div className="grid grid-cols-1 gap-3 border-b border-[#b99a70]/70 px-5 py-4 sm:grid-cols-3 sm:px-8">
        <div
          className="rounded-lg border border-[#c9ad7d] p-4"
          style={{
            backgroundImage: "url('/artwork/parchment-light.png')",
            backgroundSize: 'cover',
            backgroundPosition: 'center',
          }}
        >
          <Clock3 size={21} strokeWidth={1.7} className="mb-3 text-[#8a774d]" />

          <p className="font-serif text-base font-semibold text-[#69523a]">
            Awaiting review
          </p>
        </div>

        <div
          className="rounded-lg border border-[#c9ad7d] p-4"
          style={{
            backgroundImage: "url('/artwork/parchment-light.png')",
            backgroundSize: 'cover',
            backgroundPosition: 'center',
          }}
        >
          <GitPullRequest
            size={21}
            strokeWidth={1.7}
            className="mb-3 text-[#657044]"
          />

          <p className="font-serif text-base font-semibold text-[#69523a]">
            In review
          </p>
        </div>

        <div
          className="rounded-lg border border-[#c9ad7d] p-4"
          style={{
            backgroundImage: "url('/artwork/parchment-light.png')",
            backgroundSize: 'cover',
            backgroundPosition: 'center',
          }}
        >
          <CheckCircle2
            size={21}
            strokeWidth={1.7}
            className="mb-3 text-[#657044]"
          />

          <p className="font-serif text-base font-semibold text-[#69523a]">
            Merged
          </p>
        </div>
      </div>

      <div className="divide-y divide-[#c9ad7d]/70">
        {pullRequests.map((pr) => (
          <div
            key={pr.number}
            className="flex flex-wrap items-start justify-between gap-3 px-5 py-5 sm:px-8 sm:py-6"
          >
            <div className="flex min-w-0 gap-3">
              <GitPullRequest
                size={21}
                strokeWidth={1.7}
                className="mt-1 shrink-0 text-[#657044]"
              />

              <div className="min-w-0">
                <p className="font-serif text-lg font-bold leading-7 text-[#493321]">
                  {pr.title}
                </p>

                <p className="mt-2 font-serif text-base text-[#70583e]">
                  {pr.repository} · {pr.number}
                </p>
              </div>
            </div>

            <Status tone={pr.tone as 'olive' | 'green' | 'neutral'}>
              {pr.status}
            </Status>
          </div>
        ))}
      </div>
    </>
  );
}

export default function ProductPreview() {
  const [activeTab, setActiveTab] = useState<PreviewTab>('overview');

  const previewContent: Record<PreviewTab, ReactNode> = {
    overview: <OverviewPreview />,
    repositories: <RepositoriesPreview />,
    issues: <IssuesPreview />,
    'pull-requests': <PullRequestsPreview />,
  };

  return (
    <section
      id="features"
      className="scroll-mt-24 border-y border-[#b99a70]/70 px-5 py-16 sm:px-8 lg:px-10 lg:py-20"
      style={{
        backgroundImage: "url('/artwork/parchment-texture.png')",
        backgroundSize: 'cover',
        backgroundPosition: 'center center',
      }}
    >
      <div className="mx-auto max-w-7xl">
        <div className="mx-auto mb-10 max-w-3xl text-center">
          <span className="font-serif text-sm font-bold uppercase tracking-[0.2em] text-[#796044]">
            A closer look
          </span>

          <h2 className="mt-3 font-serif text-3xl font-bold leading-tight text-[#493321] sm:text-4xl">
            Your open-source work, brought together.
          </h2>

          <p className="mt-4 font-serif text-lg leading-8 text-[#70583e] sm:text-xl">
            Explore your repositories, issues and pull requests in one organized
            workspace.
          </p>

          <div className="mx-auto mt-5 inline-flex max-w-full items-center gap-2.5 rounded-full border border-[#b99a70]/80 bg-[#f5e7ca]/95 px-4 py-2.5 shadow-[0_2px_7px_rgba(73,51,33,0.09)]">
            <Info
              size={17}
              strokeWidth={1.8}
              className="shrink-0 text-[#68734d]"
            />
            <p className="font-serif text-sm font-semibold leading-5 text-[#69523a] sm:text-base">
              Illustrative preview — your workspace reflects what you choose to
              track.
            </p>
          </div>
        </div>

        <div className="mx-auto max-w-6xl">
          <div
            role="tablist"
            aria-label="Product preview sections"
            className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-4"
          >
            {tabs.map((tab) => {
              const Icon = tab.icon;
              const selected = activeTab === tab.id;

              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  aria-controls="product-preview-panel"
                  onClick={() => setActiveTab(tab.id)}
                  className={`inline-flex min-h-[50px] items-center justify-center gap-2 rounded-xl border px-4 py-3 font-serif text-lg font-bold transition-all duration-200 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#68734d] ${
                    selected
                      ? 'border-[#53613d] bg-gradient-to-b from-[#788653] to-[#53613d] text-[#fff8e9] shadow-[0_4px_0_#414d30,0_7px_12px_rgba(73,51,33,0.16)] hover:-translate-y-0.5 hover:shadow-[0_5px_0_#414d30,0_10px_16px_rgba(73,51,33,0.20)] active:translate-y-1 active:shadow-[0_1px_0_#414d30]'
                      : 'border-[#a88755] bg-gradient-to-b from-[#fff8e9] to-[#f0dfbd] text-[#493321] shadow-[0_4px_0_#c5a779,0_7px_12px_rgba(73,51,33,0.10)] hover:-translate-y-0.5 hover:shadow-[0_5px_0_#c5a779,0_10px_16px_rgba(73,51,33,0.15)] active:translate-y-0'
                  }`}
                >
                  <Icon size={19} strokeWidth={1.7} />
                  {tab.label}
                </button>
              );
            })}
          </div>

          <div
            id="product-preview-panel"
            role="tabpanel"
            className="overflow-hidden rounded-xl border border-[#b99a70] shadow-[0_8px_24px_rgba(73,51,33,0.12)]"
            style={{
              backgroundImage: "url('/artwork/parchment-light.png')",
              backgroundSize: 'cover',
              backgroundPosition: 'center center',
            }}
          >
            {previewContent[activeTab]}
          </div>
        </div>
      </div>
    </section>
  );
}
