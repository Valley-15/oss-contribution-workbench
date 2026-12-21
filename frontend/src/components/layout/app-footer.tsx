'use client';

import Link from 'next/link';
import { CircleAlert, HeartHandshake } from 'lucide-react';

import { trackEvent } from '@/lib/analytics/client';

const links = [
  {
    label: 'Support the project',
    href: 'https://buymeacoffee.com/valley15',
    icon: HeartHandshake,
    event: 'support_clicked',
  },
  {
    label: 'Report an issue',
    href: 'https://github.com/Valley-15/oss-contribution-workbench/issues',
    icon: CircleAlert,
    event: 'issue_report_clicked',
  },
];

export default function AppFooter() {
  return (
    <footer
      className="shrink-0 border-t border-[#b99a70]/80"
      style={{
        backgroundImage: "url('/artwork/parchment-texture.png')",
        backgroundSize: 'cover',
        backgroundPosition: 'center 35%',
      }}
    >
      <div className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between md:px-10">
        <p className="font-serif text-xs text-muted">
          © {new Date().getFullYear()} Contribution Workbench. All rights
          reserved.
        </p>

        <nav
          aria-label="Project support links"
          className="flex flex-wrap items-center gap-x-6 gap-y-3"
        >
          {links.map(({ label, href, icon: Icon, event }) => (
            <Link
              key={label}
              href={href}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => trackEvent(event)}
              className="inline-flex items-center gap-2 font-serif text-sm text-[#654b2e] transition-colors hover:text-[#8a682f] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#80602d]"
            >
              <Icon size={16} strokeWidth={1.8} />
              <span>{label}</span>
            </Link>
          ))}
        </nav>
      </div>
    </footer>
  );
}
