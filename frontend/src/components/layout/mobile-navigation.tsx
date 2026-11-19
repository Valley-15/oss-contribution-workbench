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
      className="fixed inset-x-0 bottom-0 z-40 border-t border-[#b99a70] bg-[#f4e6cb] pb-[env(safe-area-inset-bottom)] shadow-[0_-3px_12px_rgba(75,48,20,0.12)] md:hidden"
      style={{
        backgroundImage: "url('/artwork/parchment-texture.png')",
        backgroundSize: 'cover',
        backgroundPosition: 'center 60%',
      }}
    >
      {isMoreOpen && (
        <div className="absolute bottom-full right-3 mb-2 w-56 rounded-lg border border-[#b99a70] bg-[#f5e8cf] p-2 shadow-lg">
          {additionalNavigation.map((item) => {
            const Icon = item.icon;
            const isActive = pathname === item.href;

            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setIsMoreOpen(false)}
                aria-current={isActive ? 'page' : undefined}
                className={`flex min-h-12 items-center gap-3 rounded-md px-3 font-serif text-sm ${
                  isActive
                    ? 'bg-[#657044] font-semibold text-[#fff4dc]'
                    : 'text-[#54391f] hover:bg-[#ead8b8]'
                }`}
              >
                <Icon size={19} strokeWidth={1.8} />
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
              className={`flex min-h-16 flex-col items-center justify-center gap-1 px-1 font-serif text-[10px] ${
                isActive ? 'font-bold text-[#52613a]' : 'text-[#806d54]'
              }`}
            >
              <Icon size={20} strokeWidth={1.8} />
              <span className="max-w-full truncate">{item.label}</span>
              {isActive && (
                <span className="h-1 w-5 rounded-full bg-[#657044]" />
              )}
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
          className={`flex min-h-16 flex-col items-center justify-center gap-1 font-serif text-[10px] ${
            isMoreOpen || isAdditionalPage
              ? 'font-bold text-[#52613a]'
              : 'text-[#806d54]'
          }`}
        >
          {isMoreOpen ? (
            <X size={20} strokeWidth={1.8} />
          ) : (
            <MoreHorizontal size={20} strokeWidth={1.8} />
          )}
          <span>More</span>
          {(isMoreOpen || isAdditionalPage) && (
            <span className="h-1 w-5 rounded-full bg-[#657044]" />
          )}
        </button>
      </div>
    </nav>
  );
}
