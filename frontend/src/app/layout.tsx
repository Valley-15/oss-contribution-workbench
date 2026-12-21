import type { Metadata } from 'next';
import { Geist, Geist_Mono } from 'next/font/google';
import './globals.css';
import AnalyticsConsent from '@/components/analytics/analytics-consent';
const geistSans = Geist({
  variable: '--font-geist-sans',
  subsets: ['latin'],
});

const geistMono = Geist_Mono({
  variable: '--font-geist-mono',
  subsets: ['latin'],
});

export const metadata: Metadata = {
  title: 'OSS Contribution Workbench',
  description:
    'A calm, organised workspace for your open-source contributions.',
  icons: {
    icon: '/brand/oss-workbench-favicon.png',
    shortcut: '/brand/oss-workbench-favicon.png',
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col font-sans">
        {children}
        <AnalyticsConsent />
      </body>
    </html>
  );
}
