import Link from 'next/link';
import Image from 'next/image';
import { ArrowRight, Gift } from 'lucide-react';

import PublicHeader from '@/components/layout/public-header';
import PublicFooter from '@/components/layout/public-footer';
import CompetitivePositioning from '@/components/landing/competitive-positioning';
import ProductPreview from '@/components/landing/product-preview';

export default function Home() {
  return (
    <div id="top" className="flex min-h-screen flex-col">
      <PublicHeader />

      <main className="flex-1">
        {/* Hero */}
        <section className="public-hero relative flex min-h-[calc(100svh-76px)] items-center overflow-hidden">
          <div className="relative z-10 mx-auto flex w-full max-w-7xl items-center px-5 py-10 sm:px-8 sm:py-12 lg:px-10 lg:py-14">
            <div className="w-full max-w-[760px]">
              {/* Introductory label */}
              <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-[#b99a70] bg-[#fff5e3]/90 px-4 py-2 shadow-[0_3px_8px_rgba(73,51,33,0.10)]">
                <span className="h-2.5 w-2.5 rounded-full bg-[#68734d]" />
                <span className="font-serif text-sm font-semibold text-[#493321]">
                  Your open-source workspace
                </span>
              </div>

              {/* Main heading */}
              <h1 className="max-w-[760px] font-serif text-[2.45rem] font-bold leading-[1.13] tracking-[-0.025em] text-[#493321] sm:text-[2.75rem] lg:text-[2.9rem]">
                A focused workspace for organizing the open-source contributions
                that matter to you.
              </h1>

              {/* Supporting description */}
              <p className="mt-5 max-w-[650px] text-base leading-7 text-[#493321] sm:text-lg sm:leading-8">
                Choose the repositories, issues, and pull requests you want to
                follow across GitHub and GitLab. Organize your personal workflow
                and keep track of your contribution activity, all in one place.
              </p>

              {/* Calls to action */}
              <div className="mt-7 flex flex-col gap-4 sm:flex-row sm:items-center">
                <Link
                  href="/register"
                  className="group inline-flex min-h-[54px] items-center justify-center gap-3 rounded-xl border border-[#53613d] bg-gradient-to-b from-[#788653] to-[#53613d] px-7 py-3 font-serif text-base font-bold text-[#fff8e9] shadow-[0_5px_0_#414d30,0_9px_18px_rgba(73,51,33,0.20)] transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[0_6px_0_#414d30,0_12px_22px_rgba(73,51,33,0.24)] active:translate-y-1 active:shadow-[0_1px_0_#414d30] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#68734d]"
                >
                  Create your workspace
                  <ArrowRight
                    size={19}
                    className="transition-transform duration-200 group-hover:translate-x-1"
                  />
                </Link>

                <Link
                  href="#positioning"
                  className="inline-flex min-h-[54px] items-center justify-center rounded-xl border border-[#a88755] bg-[#fff5e3]/95 px-7 py-3 font-serif text-base font-bold text-[#493321] shadow-[0_4px_12px_rgba(73,51,33,0.12)] transition-all duration-200 hover:-translate-y-0.5 hover:border-[#80643e] hover:bg-[#f5e5c7] hover:shadow-[0_7px_16px_rgba(73,51,33,0.17)] active:translate-y-0 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#68734d]"
                >
                  Explore the application
                </Link>
              </div>

              {/* Supported providers and free access */}
              <div className="mt-8 max-w-[480px] border-t border-[#b99a70]/70 pt-5">
                <p className="font-serif text-xs font-bold uppercase tracking-[0.16em] text-[#69523a]">
                  Connect your open-source workflow
                </p>

                <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-4">
                  <div className="flex items-center gap-2">
                    <Image
                      src="/icons/github.png"
                      alt="GitHub"
                      width={30}
                      height={30}
                      className="h-[30px] w-[30px] object-contain"
                    />
                    <span className="font-serif text-base font-bold text-[#493321]">
                      GitHub
                    </span>
                  </div>

                  <span className="h-8 w-px bg-[#b99a70]/80" />

                  <div className="flex items-center gap-2">
                    <Image
                      src="/icons/gitlab.png"
                      alt="GitLab"
                      width={30}
                      height={30}
                      className="h-[30px] w-[30px] object-contain"
                    />
                    <span className="font-serif text-base font-bold text-[#493321]">
                      GitLab
                    </span>
                  </div>

                  <span className="inline-flex min-h-10 items-center gap-2 rounded-full border border-[#b99a70] bg-[#fff5e3]/90 px-4 py-2 font-serif text-sm font-bold text-[#493321] shadow-[0_3px_8px_rgba(73,51,33,0.10)]">
                    <Gift size={17} className="text-[#68734d]" />
                    Free to use
                  </span>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Product preview */}
        <ProductPreview />

        {/* Competitive positioning */}
        <CompetitivePositioning />
      </main>

      <PublicFooter />
    </div>
  );
}
