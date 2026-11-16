'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState } from 'react';
import {
  Activity,
  ChartNoAxesCombined,
  CircleDot,
  GitBranch,
  GitPullRequest,
  MoreHorizontal,
  Settings,
  X,
} from 'lucide-react';

const mainNavigation = [
  { label: 'Overview', href: '/dashboard', icon: Activity },
  { label: 'Repositories', href: '/repositories', icon: GitBranch },
  { label: 'Issues', href: '/issues', icon: CircleDot },
  { label: 'Pull requests', href: '/pull-requests', icon: GitPullRequest },
];

const additionalNavigation = [
  { label: 'Analytics', href: '/analytics', icon: ChartNoAxesCombined },
  { label: 'Settings', href: '/settings', icon: Settings },
];

export default function MobileNavigation() {
  const pathname = usePathname();
  const [isMoreOpen, setIsMoreOpen] = useState(false);

  const isAdditionalPage = additionalNavigation.some(
    (item) => item.href === pathname,
  );

  return (
    <nav
      aria-label="Mobile navigation"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-[#e5e6df] bg-white pb-[env(safe-area-inset-bottom)] md:hidden"
    >
      {isMoreOpen && (
        <div className="absolute bottom-full right-3 mb-2 w-52 border border-[#e5e6df] bg-white p-2">
          {additionalNavigation.map((item) => {
            const Icon = item.icon;
            const isActive = pathname === item.href;

            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setIsMoreOpen(false)}
                aria-current={isActive ? 'page' : undefined}
                className={`flex min-h-12 items-center gap-3 px-3 text-sm ${
                  isActive
                    ? 'bg-[#edf2eb] font-medium text-[#435a47]'
                    : 'text-[#686d64] hover:bg-[#f5f5f1]'
                }`}
              >
                <Icon size={18} strokeWidth={1.7} />
                {item.label}
              </Link>
            );
          })}
        </div>
      )}

      <div className="grid grid-cols-5">
        {mainNavigation.map((item) => {
          const Icon = item.icon;
          const isActive = pathname === item.href;

          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={isActive ? 'page' : undefined}
              className={`flex min-h-16 flex-col items-center justify-center gap-1 px-1 text-[10px] ${
                isActive ? 'font-semibold text-[#435a47]' : 'text-[#777b73]'
              }`}
            >
              <Icon size={19} strokeWidth={1.8} />
              <span>{item.label}</span>
            </Link>
          );
        })}

        <button
          type="button"
          onClick={() => setIsMoreOpen((open) => !open)}
          aria-expanded={isMoreOpen}
          aria-label={
            isMoreOpen ? 'Close additional navigation' : 'More navigation'
          }
          className={`flex min-h-16 flex-col items-center justify-center gap-1 text-[10px] ${
            isMoreOpen || isAdditionalPage
              ? 'font-semibold text-[#435a47]'
              : 'text-[#777b73]'
          }`}
        >
          {isMoreOpen ? (
            <X size={19} strokeWidth={1.8} />
          ) : (
            <MoreHorizontal size={19} strokeWidth={1.8} />
          )}
          <span>More</span>
        </button>
      </div>
    </nav>
  );
}
