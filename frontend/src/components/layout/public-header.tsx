'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useState } from 'react';
import { Menu, X, ArrowRight } from 'lucide-react';
import { trackEvent } from '@/lib/analytics/client';
const navigation = [
  { label: 'Product preview', target: 'features' },
  { label: 'How it fits', target: 'positioning' },
];

export default function PublicHeader() {
  const [isMenuOpen, setIsMenuOpen] = useState(false);

  function closeMenu() {
    setIsMenuOpen(false);
  }

  function scrollToSection(target: string) {
    closeMenu();

    const section = document.getElementById(target);

    if (section) {
      section.scrollIntoView({
        behavior: 'smooth',
        block: 'start',
      });
    }
  }

  return (
    <header
      className="sticky top-0 z-40 shrink-0 border-b border-[#b99a70]/90 shadow-[0_3px_12px_rgba(73,51,33,0.10)]"
      style={{
        backgroundImage: "url('/artwork/parchment-texture.png')",
        backgroundSize: 'cover',
        backgroundPosition: 'center 35%',
      }}
    >
      <div className="mx-auto flex h-[76px] max-w-7xl items-center justify-between px-5 sm:px-8 lg:px-10">
        {/* Brand */}
        <Link
          href="/"
          aria-label="Contribution Workbench home"
          className="flex min-w-0 items-center gap-2.5"
          onClick={closeMenu}
        >
          <Image
            src="/brand/oss-workbench-brand-mark.png"
            alt=""
            width={48}
            height={48}
            priority
            className="h-11 w-11 shrink-0 object-contain"
          />

          <span className="min-w-0">
            <span className="block font-serif text-base font-bold leading-tight tracking-tight text-[#493321] sm:text-lg">
              Contribution Workbench
            </span>

            <span className="mt-1 block font-serif text-[11px] italic leading-tight text-[#69523a] sm:text-xs">
              Your open-source workspace
            </span>
          </span>
        </Link>

        {/* Desktop navigation */}
        <nav
          aria-label="Main navigation"
          className="hidden items-center gap-7 lg:flex"
        >
          {navigation.map((item) => (
            <button
              key={item.target}
              type="button"
              onClick={() => scrollToSection(item.target)}
              className="group relative py-2 font-serif text-[15px] font-semibold text-[#493321] transition-colors duration-200 hover:text-[#68734d] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#68734d]"
            >
              {item.label}

              <span className="absolute inset-x-0 -bottom-0.5 h-[2px] origin-left scale-x-0 rounded-full bg-[#68734d] transition-transform duration-200 group-hover:scale-x-100" />
            </button>
          ))}
        </nav>

        {/* Desktop authentication actions */}
        <div className="hidden items-center gap-3 lg:flex">
          <Link
            href="/login"
            className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-[#b99a70] bg-gradient-to-b from-[#fffaf0] to-[#f2e2c4] px-6 font-serif text-sm font-bold text-[#493321] shadow-[0_3px_0_#d0b78e,0_5px_10px_rgba(73,51,33,0.10)] transition-all duration-200 hover:-translate-y-0.5 hover:border-[#987747] hover:shadow-[0_4px_0_#d0b78e,0_8px_14px_rgba(73,51,33,0.14)] active:translate-y-0 active:shadow-sm focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#68734d]"
          >
            Sign in
          </Link>

          <Link
            href="/register"
            onClick={() => trackEvent('signup_cta_clicked')}
            className="group inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-[#53613d] bg-gradient-to-b from-[#788653] to-[#53613d] px-6 font-serif text-sm font-bold text-[#fff8e9] shadow-[0_4px_0_#414d30,0_7px_14px_rgba(73,51,33,0.16)] transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[0_5px_0_#414d30,0_10px_18px_rgba(73,51,33,0.20)] active:translate-y-1 active:shadow-[0_1px_0_#414d30] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#68734d]"
          >
            Create account
            <ArrowRight
              size={16}
              className="transition-transform duration-200 group-hover:translate-x-1"
            />
          </Link>
        </div>

        {/* Mobile menu toggle */}
        <button
          type="button"
          onClick={() => setIsMenuOpen((open) => !open)}
          aria-label={
            isMenuOpen ? 'Close navigation menu' : 'Open navigation menu'
          }
          aria-expanded={isMenuOpen}
          aria-controls="public-mobile-menu"
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[#b99a70] bg-[#fff5e3]/90 text-[#493321] shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:bg-[#f2e2c4] hover:shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#68734d] md:hidden"
        >
          {isMenuOpen ? <X size={21} /> : <Menu size={21} />}
        </button>
      </div>

      {/* Mobile navigation */}
      {isMenuOpen && (
        <div
          id="public-mobile-menu"
          className="absolute inset-x-0 top-full border-b border-[#b99a70] px-5 py-5 shadow-[0_10px_22px_rgba(65,45,20,0.16)] md:hidden"
          style={{
            backgroundImage: "url('/artwork/parchment-light.png')",
            backgroundSize: 'cover',
          }}
        >
          <nav aria-label="Mobile navigation" className="space-y-1">
            {navigation.map((item) => (
              <button
                key={item.target}
                type="button"
                onClick={() => scrollToSection(item.target)}
                className="flex min-h-12 w-full items-center rounded-xl px-3 text-left font-serif text-[15px] font-semibold text-[#493321] transition-colors hover:bg-[#ead8b8]/80 hover:text-[#68734d] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#68734d]"
              >
                {item.label}
              </button>
            ))}
          </nav>

          <div className="mt-4 grid grid-cols-2 gap-3 border-t border-[#c9ad7d]/80 pt-4">
            <Link
              href="/login"
              onClick={closeMenu}
              className="flex min-h-11 items-center justify-center rounded-xl border border-[#b99a70] bg-gradient-to-b from-[#fffaf0] to-[#f2e2c4] px-3 font-serif text-sm font-bold text-[#493321] shadow-[0_3px_0_#d0b78e] transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md active:translate-y-0"
            >
              Sign in
            </Link>

            <Link
              href="/register"
              onClick={() => {
                trackEvent('signup_cta_clicked');
                closeMenu();
              }}
              className="flex min-h-11 items-center justify-center gap-1 rounded-xl border border-[#53613d] bg-gradient-to-b from-[#788653] to-[#53613d] px-2 font-serif text-sm font-bold text-[#fff8e9] shadow-[0_3px_0_#414d30] transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md active:translate-y-0"
            >
              Create account
              <ArrowRight size={14} />
            </Link>
          </div>
        </div>
      )}
    </header>
  );
}
