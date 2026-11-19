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
    <header
      className="relative z-10 flex h-[68px] shrink-0 items-center border-b border-[#b99a70] px-5 md:px-10"
      style={{
        backgroundImage: "url('/artwork/parchment-texture.png')",
        backgroundSize: 'cover',
        backgroundPosition: 'center 35%',
      }}
    >
      <div className="flex min-w-0 items-center gap-2 font-serif text-sm">
        <span className="italic text-[#806d54]">Workspace</span>
        <span className="text-[#a17a42]">/</span>
        <span className="truncate font-semibold text-[#493321]">
          {pageTitle}
        </span>
      </div>
    </header>
  );
}
