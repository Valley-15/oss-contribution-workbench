'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ChevronDown, LogOut, UserRound, LoaderCircle, X } from 'lucide-react';
import { apiGet, apiPost } from '@/lib/api';
import {
  identifyAnalyticsUser,
  resetAnalyticsIdentity,
} from '@/lib/analytics/client';

const pageNames: Record<string, string> = {
  '/dashboard': 'Overview',
  '/repositories': 'Repositories',
  '/issues': 'Issues',
  '/pull-requests': 'Pull requests',
  '/analytics': 'Analytics',
  '/settings': 'Settings',
};

type CurrentUserResponse = {
  user: {
    id: string;
    name: string;
    email: string;
  };
};

function getInitials(name: string): string {
  return (
    name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0])
      .join('')
      .toUpperCase() || 'U'
  );
}

const lightParchmentStyle = {
  backgroundImage: "url('/artwork/parchment-light.png')",
  backgroundSize: 'cover',
  backgroundPosition: 'center',
};

export default function AppHeader() {
  const pathname = usePathname();
  const pageTitle = pageNames[pathname] ?? 'Workspace';

  const [user, setUser] = useState<CurrentUserResponse['user'] | null>(null);
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [isSigningOut, setIsSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState('');

  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let active = true;

    async function loadUser() {
      try {
        const response = await apiGet<CurrentUserResponse>('/auth/me');

        if (active) {
          setUser(response.user);
          identifyAnalyticsUser(response.user.id);
        }
      } catch {
        // Keep the header usable if account details cannot be loaded.
      }
    }

    void loadUser();

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    function handleOutsideClick(event: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setIsMenuOpen(false);
      }
    }

    function handleEscape(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setIsMenuOpen(false);
      }
    }

    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleEscape);

    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleEscape);
    };
  }, []);

  async function handleSignOut() {
    setIsSigningOut(true);
    setSignOutError('');

    try {
      await apiPost('/auth/logout', {});
      resetAnalyticsIdentity();
      window.location.replace('/login');
    } catch {
      setSignOutError('Unable to sign out. Please try again.');
      setIsSigningOut(false);
    }
  }

  return (
    <header
      className="relative z-20 flex h-[68px] shrink-0 items-center justify-between border-b border-[#b99a70] px-5 md:px-10"
      style={{
        backgroundImage: "url('/artwork/parchment-texture.png')",
        backgroundSize: 'cover',
        backgroundPosition: 'center 35%',
      }}
    >
      <div className="flex min-w-0 items-center gap-2 font-serif text-sm">
        <span className="italic text-muted">Workspace</span>
        <span className="text-[#a17a42]">/</span>
        <span className="truncate font-semibold text-[#493321]">
          {pageTitle}
        </span>
      </div>

      <div ref={menuRef} className="relative ml-4 shrink-0">
        <button
          type="button"
          onClick={() => {
            setIsMenuOpen((open) => !open);
            setSignOutError('');
          }}
          aria-expanded={isMenuOpen}
          aria-haspopup="menu"
          aria-label="Open profile menu"
          className="flex min-h-10 items-center gap-2 rounded-lg px-2 py-1.5 transition-colors hover:bg-[#ead8b8]/70 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#80602d]"
        >
          <div className="flex h-9 w-9 items-center justify-center rounded-full bg-[#657044] font-serif text-sm font-bold text-[#fff5e3] shadow-[0_2px_5px_rgba(65,45,20,0.18)]">
            {user ? getInitials(user.name) : 'U'}
          </div>

          <ChevronDown
            size={16}
            className={`text-[#80602d] transition-transform ${
              isMenuOpen ? 'rotate-180' : ''
            }`}
          />
        </button>

        {isMenuOpen && (
          <div
            role="menu"
            className="absolute right-0 top-full mt-2 w-64 overflow-hidden rounded-xl border border-[#c49b5e] p-2 shadow-[0_8px_24px_rgba(65,45,20,0.2)]"
            style={lightParchmentStyle}
          >
            <div className="border-b border-[#c9ad7d]/80 px-3 py-3">
              <p className="truncate font-serif text-sm font-bold text-[#493321]">
                {user?.name ?? 'Your account'}
              </p>
              <p className="mt-1 truncate font-serif text-xs text-muted">
                {user?.email ?? 'Account details unavailable'}
              </p>
            </div>

            <Link
              href="/settings#profile"
              role="menuitem"
              onClick={() => setIsMenuOpen(false)}
              className="mt-2 flex min-h-10 items-center gap-3 rounded-lg px-3 font-serif text-sm text-[#493321] transition-colors hover:bg-[#ead8b8]/75"
            >
              <UserRound size={17} className="text-[#80602d]" />
              Profile
            </Link>

            <button
              type="button"
              role="menuitem"
              onClick={() => void handleSignOut()}
              disabled={isSigningOut}
              className="flex min-h-10 w-full items-center gap-3 rounded-lg px-3 font-serif text-sm text-[#8b4937] transition-colors hover:bg-[#f0d9c9]/75 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isSigningOut ? (
                <LoaderCircle size={17} className="animate-spin" />
              ) : (
                <LogOut size={17} />
              )}
              {isSigningOut ? 'Signing out...' : 'Sign out'}
            </button>

            {signOutError && (
              <div
                role="alert"
                className="mt-2 flex items-start gap-2 rounded-lg border border-[#b77b60] bg-[#f4dfd3]/85 p-2 font-serif text-xs text-[#8b4937]"
              >
                <p className="min-w-0 flex-1">{signOutError}</p>
                <button
                  type="button"
                  onClick={() => setSignOutError('')}
                  aria-label="Dismiss sign-out error"
                >
                  <X size={14} />
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </header>
  );
}
