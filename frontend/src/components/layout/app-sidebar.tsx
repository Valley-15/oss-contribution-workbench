import Link from 'next/link';
import {
  Activity,
  ChartNoAxesCombined,
  CircleDot,
  GitBranch,
  GitPullRequest,
  Settings,
} from 'lucide-react';

const navigation = [
  { label: 'Overview', href: '/dashboard', icon: Activity },
  { label: 'Repositories', href: '/repositories', icon: GitBranch },
  { label: 'Issues', href: '/issues', icon: CircleDot },
  { label: 'Pull requests', href: '/pull-requests', icon: GitPullRequest },
  { label: 'Analytics', href: '/analytics', icon: ChartNoAxesCombined },
];

export default function AppSidebar() {
  return (
    <aside className="hidden w-62 shrink-0 flex-col border-r border-[#e5e6df] bg-white px-5 py-7 md:flex">
      <Link href="/dashboard" className="flex items-center gap-3 px-2">
        <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#526b56] text-sm font-semibold text-white">
          O
        </div>
        <div>
          <p className="text-sm font-semibold tracking-tight">
            Contribution Workbench
          </p>
          <p className="mt-0.5 text-xs text-[#777b73]">
            Your open-source workspace
          </p>
        </div>
      </Link>

      <div className="mt-12">
        <p className="mb-3 px-3 text-[10px] font-semibold uppercase tracking-[0.14em] text-[#92968d]">
          Workspace
        </p>

        <nav className="space-y-1">
          {navigation.map((item) => {
            const Icon = item.icon;

            return (
              <Link
                key={item.label}
                href={item.href}
                className="flex min-h-11 items-center gap-3 rounded-md px-3 text-[13px] text-[#686d64] hover:bg-[#f5f5f1] hover:text-[#242722]"
              >
                <Icon size={17} strokeWidth={1.7} />
                {item.label}
              </Link>
            );
          })}
        </nav>
      </div>

      <div className="mt-auto border-t border-[#e5e6df] pt-5">
        <Link
          href="/settings"
          className="flex min-h-11 items-center gap-3 rounded-md px-3 text-[13px] text-[#686d64] hover:bg-[#f5f5f1] hover:text-[#242722]"
        >
          <Settings size={17} strokeWidth={1.7} />
          Settings
        </Link>

        <div className="mt-5 flex items-center gap-3 px-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-full border border-[#d2d5cb] bg-[#f1f1ec] text-xs font-medium">
            A
          </div>
          <div>
            <p className="text-xs font-medium">Your workspace</p>
            <p className="mt-0.5 text-[11px] text-[#777b73]">
              Personal account
            </p>
          </div>
        </div>
      </div>
    </aside>
  );
}
