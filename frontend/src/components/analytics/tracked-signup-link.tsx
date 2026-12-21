'use client';

import Link from 'next/link';
import { ArrowRight } from 'lucide-react';

import { trackEvent } from '@/lib/analytics/client';

export default function TrackedSignupLink() {
  return (
    <Link
      href="/register"
      onClick={() => trackEvent('signup_cta_clicked')}
      className="group inline-flex min-h-[54px] items-center justify-center gap-3 rounded-xl border border-[#53613d] bg-gradient-to-b from-[#788653] to-[#53613d] px-7 py-3 font-serif text-base font-bold text-[#fff8e9] shadow-[0_5px_0_#414d30,0_9px_18px_rgba(73,51,33,0.20)] transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[0_6px_0_#414d30,0_12px_22px_rgba(73,51,33,0.24)] active:translate-y-1 active:shadow-[0_1px_0_#414d30] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#68734d]"
    >
      Create your workspace
      <ArrowRight
        size={19}
        className="transition-transform duration-200 group-hover:translate-x-1"
      />
    </Link>
  );
}
