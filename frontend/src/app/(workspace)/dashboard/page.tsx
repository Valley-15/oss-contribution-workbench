import Link from 'next/link';
import {
  Activity,
  ArrowRight,
  BookOpen,
  CircleDot,
  GitBranch,
  GitPullRequest,
} from 'lucide-react';

const overviewItems = [
  {
    label: 'Repositories',
    description: 'Projects you are following',
    icon: GitBranch,
  },
  {
    label: 'Tracked issues',
    description: 'Issues on your radar',
    icon: CircleDot,
  },
  {
    label: 'Pull requests',
    description: 'Contributions in progress',
    icon: GitPullRequest,
  },
];

export default function DashboardPage() {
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

      <section className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {overviewItems.map((item) => {
          const Icon = item.icon;

          return (
            <div
              key={item.label}
              className="border border-[#e5e6df] bg-white p-5"
            >
              <div className="flex items-center justify-between">
                <p className="text-[13px] font-medium text-[#686d64]">
                  {item.label}
                </p>
                <Icon size={18} strokeWidth={1.6} className="text-[#777b73]" />
              </div>

              <p className="mt-6 text-[30px] font-semibold tracking-tight">—</p>
              <p className="mt-1 text-xs text-[#92968d]">{item.description}</p>
            </div>
          );
        })}
      </section>

      <section className="mt-8 grid gap-5 lg:grid-cols-[1.5fr_1fr]">
        <div className="border border-[#e5e6df] bg-white">
          <div className="flex items-center justify-between border-b border-[#e5e6df] px-5 py-4">
            <div>
              <h2 className="text-sm font-semibold">Recent activity</h2>
              <p className="mt-1 text-xs text-[#92968d]">
                Your contribution history
              </p>
            </div>
            <Activity size={18} strokeWidth={1.6} className="text-[#777b73]" />
          </div>

          <div className="flex min-h-57.5 flex-col items-center justify-center px-6 text-center">
            <div className="flex h-11 w-11 items-center justify-center rounded-full bg-[#f1f1ec]">
              <BookOpen
                size={19}
                strokeWidth={1.6}
                className="text-[#686d64]"
              />
            </div>
            <h3 className="mt-4 text-sm font-medium">
              Your activity will appear here
            </h3>
            <p className="mt-2 max-w-72.5 text-xs leading-5 text-[#777b73]">
              Tracked issues, pull requests, reviews and notes will come
              together in one timeline.
            </p>
          </div>
        </div>

        <div className="border border-[#e5e6df] bg-white">
          <div className="border-b border-[#e5e6df] px-5 py-4">
            <h2 className="text-sm font-semibold">Getting started</h2>
            <p className="mt-1 text-xs text-[#92968d]">
              Set up your contribution workspace
            </p>
          </div>

          <div className="p-5">
            <div className="flex gap-3">
              <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-[#edf2eb] text-[#526b56]">
                <GitBranch size={16} />
              </div>

              <div>
                <p className="text-[13px] font-medium">
                  Add your first repository
                </p>
                <p className="mt-1 text-xs leading-5 text-[#777b73]">
                  Start by tracking an open-source project you care about.
                </p>
                <Link
                  href="/repositories"
                  className="mt-3 inline-flex items-center gap-2 text-xs font-medium text-[#526b56] hover:underline"
                >
                  Go to repositories
                  <ArrowRight size={14} />
                </Link>
              </div>
            </div>

            <div className="mt-6 border-t border-[#e5e6df] pt-5">
              <p className="text-xs leading-5 text-[#777b73]">
                Your activity and progress will build up naturally as you track
                issues and pull requests.
              </p>
            </div>
          </div>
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
