'use client';

import { usePathname } from 'next/navigation';

const pageNames: Record<string, string> = {
  '/dashboard': 'Overview',
  '/repositories': 'Repositories',
  '/issues': 'Issues',
  '/pull-requests': 'Pull requests',
  '/analytics': 'Analytics',
  '/settings': 'Settings',
};

export default function AppHeader() {
  const pathname = usePathname();
  const pageTitle = pageNames[pathname] ?? 'Workspace';

  return (
    <header className="flex h-[68px] items-center border-b border-[#e5e6df] bg-white px-6 md:px-10">
      <p className="text-xs text-[#777b73]">
        Workspace <span className="mx-2">/</span>
        <span className="text-[#242722]">{pageTitle}</span>
      </p>
    </header>
  );
}
