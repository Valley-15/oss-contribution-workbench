'use client';

import Image from 'next/image';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  Activity,
  ChartNoAxesCombined,
  CircleDot,
  GitBranch,
  GitPullRequest,
  Settings,
  PanelLeftClose,
  PanelLeftOpen,
} from 'lucide-react';

const navigation = [
  { label: 'Overview', href: '/dashboard', icon: Activity },
  { label: 'Repositories', href: '/repositories', icon: GitBranch },
  { label: 'Issues', href: '/issues', icon: CircleDot },
  { label: 'Pull requests', href: '/pull-requests', icon: GitPullRequest },
  { label: 'Analytics', href: '/analytics', icon: ChartNoAxesCombined },
];

function isCurrentPage(pathname: string, href: string) {
  return (
    pathname === href ||
    (href !== '/dashboard' && pathname.startsWith(`${href}/`))
  );
}

type AppSidebarProps = {
  collapsed: boolean;
  onToggle: () => void;
};

export default function AppSidebar({ collapsed, onToggle }: AppSidebarProps) {
  const pathname = usePathname();

  return (
    <aside
      className={`sticky top-0 hidden h-screen shrink-0 flex-col overflow-x-hidden overflow-y-auto border-r border-[#b99a70] md:flex ${
        collapsed ? 'md:w-[88px]' : 'md:w-[290px]'
      }`}
      style={{
        backgroundImage: "url('/artwork/parchment-texture.png')",
        backgroundSize: 'cover',
        backgroundPosition: 'center',
      }}
    >
      <div
        className={`relative z-10 flex min-h-full flex-1 flex-col py-6 ${
          collapsed ? 'px-3' : 'px-5'
        }`}
      >
        <Link
          href="/dashboard"
          title="Contribution Workbench"
          aria-label="Contribution Workbench home"
          className={`flex min-h-[76px] shrink-0 items-center ${
            collapsed ? 'justify-center' : 'gap-3 px-1'
          }`}
        >
          <Image
            src="/brand/oss-workbench-brand-mark.png"
            alt=""
            width={76}
            height={76}
            priority
            className={`shrink-0 rounded-xl border border-[#9b713a]/50 object-cover shadow-sm ${
              collapsed ? 'h-12 w-12' : 'h-[76px] w-[76px]'
            }`}
          />

          {!collapsed && (
            <div className="min-w-0">
              <p className="font-serif text-[21px] font-bold leading-[1.05] tracking-tight text-[#49301c]">
                Contribution
                <br />
                Workbench
              </p>
              <p className="mt-2 font-serif text-sm italic leading-snug text-[#765638]">
                Your open-source
                <br />
                workspace
              </p>
            </div>
          )}
        </Link>

        <button
          type="button"
          onClick={onToggle}
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          aria-expanded={!collapsed}
          title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          className="mt-5 flex h-10 w-full shrink-0 items-center justify-center rounded-lg border border-[#b99a70]/60 text-[#765638] transition-colors hover:bg-[#ead8b8]/80 hover:text-[#493321] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#80602d]"
        >
          {collapsed ? (
            <PanelLeftOpen size={19} strokeWidth={1.8} />
          ) : (
            <PanelLeftClose size={19} strokeWidth={1.8} />
          )}
        </button>

        {!collapsed && (
          <div className="my-5 flex shrink-0 justify-center">
            <Image
              src="/artwork/divider.png"
              alt=""
              width={250}
              height={55}
              className="h-7 w-full object-contain"
            />
          </div>
        )}

        <div className={collapsed ? 'mt-7' : 'shrink-0'}>
          {!collapsed && (
            <p className="mb-4 px-3 font-serif text-xs font-bold uppercase tracking-[0.18em] text-[#765638]">
              Workspace
            </p>
          )}

          <nav aria-label="Workspace navigation" className="space-y-2">
            {navigation.map((item) => {
              const Icon = item.icon;
              const isActive = isCurrentPage(pathname, item.href);

              return (
                <Link
                  key={item.href}
                  href={item.href}
                  title={collapsed ? item.label : undefined}
                  aria-current={isActive ? 'page' : undefined}
                  className={`group flex min-h-[52px] items-center rounded-lg border transition-colors ${
                    collapsed ? 'justify-center px-2' : 'gap-3 px-4'
                  } ${
                    isActive
                      ? 'border-[#8c7139] bg-[#657044] font-semibold text-[#fff4dc] shadow-[inset_0_1px_3px_rgba(255,255,255,0.28),0_2px_4px_rgba(65,45,20,0.18)]'
                      : 'border-transparent text-[#54391f] hover:border-[#c6a879] hover:bg-[#ead8b8]/70'
                  }`}
                >
                  <Icon
                    size={21}
                    strokeWidth={1.8}
                    className={`shrink-0 ${
                      isActive
                        ? 'text-[#f5e6bd]'
                        : 'text-[#80602d] group-hover:text-[#493321]'
                    }`}
                  />
                  {!collapsed && (
                    <span className="font-serif text-[16px]">{item.label}</span>
                  )}
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="mt-auto shrink-0 pt-8 pb-4">
          {!collapsed && (
            <Image
              src="/artwork/divider.png"
              alt=""
              width={250}
              height={55}
              className="mb-5 h-7 w-full object-contain"
            />
          )}

          <Link
            href="/settings"
            title={collapsed ? 'Settings' : undefined}
            aria-current={
              isCurrentPage(pathname, '/settings') ? 'page' : undefined
            }
            className={`flex min-h-[50px] items-center rounded-lg transition-colors ${
              collapsed ? 'justify-center px-2' : 'gap-3 px-4'
            } ${
              isCurrentPage(pathname, '/settings')
                ? 'border border-[#8c7139] bg-[#657044] font-semibold text-[#fff4dc]'
                : 'text-[#54391f] hover:bg-[#ead8b8]/70'
            }`}
          >
            <Settings size={21} strokeWidth={1.8} />
            {!collapsed && (
              <span className="font-serif text-[16px]">Settings</span>
            )}
          </Link>

          <div
            className={`mt-5 flex items-center border-t border-[#b99a70]/70 pt-5 ${
              collapsed ? 'justify-center' : 'gap-3'
            }`}
            title={collapsed ? 'Your workspace · Personal account' : undefined}
          >
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border-2 border-[#a77c3d] bg-[#e4c58c] font-serif text-lg font-bold text-[#593b1e] shadow-sm">
              A
            </div>

            {!collapsed && (
              <div className="min-w-0">
                <p className="font-serif text-sm font-bold text-[#493321]">
                  Your workspace
                </p>
                <p className="mt-0.5 font-serif text-xs italic text-[#806d54]">
                  Personal account
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
    </aside>
  );
}
