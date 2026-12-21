'use client';

import { useState } from 'react';
import { ExternalLink, Link2, X } from 'lucide-react';
import { apiPost, ApiError, ApiConnectionError } from '@/lib/api';
import { trackEvent } from '@/lib/analytics/client';

type TrackIssueDialogProps = {
  open: boolean;
  onClose: () => void;
  onTracked: () => void;
};

export default function TrackIssueDialog({
  open,
  onClose,
  onTracked,
}: TrackIssueDialogProps) {
  const [url, setUrl] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (!open) return null;

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const issueUrl = url.trim();

    if (!issueUrl) {
      setError('Please enter an issue URL.');
      return;
    }

    setSubmitting(true);
    setError(null);

    try {
      await apiPost('/issues', { url: issueUrl });

      trackEvent('issue_tracking_started');

      setUrl('');
      onTracked();
      onClose();
    } catch (err) {
      if (err instanceof ApiConnectionError) {
        setError(
          "Couldn't connect to your workspace. Please check your connection and try again.",
        );
      } else if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError('Something went wrong. Please try again.');
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#261b12]/55 p-4 backdrop-blur-[2px]"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !submitting) {
          onClose();
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="track-issue-title"
        className="w-full max-w-lg overflow-hidden rounded-xl border border-[#c49b5e] shadow-[0_12px_40px_rgba(38,27,18,0.25)]"
        style={{
          backgroundImage: "url('/artwork/parchment-texture.png')",
          backgroundSize: 'cover',
          backgroundPosition: 'center',
        }}
      >
        <div className="flex items-start justify-between border-b border-[#c9ad7d]/80 px-6 py-5">
          <div>
            <p className="font-serif text-[10px] font-medium uppercase tracking-[0.14em] text-muted">
              Issue management
            </p>

            <h2
              id="track-issue-title"
              className="mt-2 font-serif text-2xl font-semibold text-[#493321]"
            >
              Track an issue
            </h2>

            <p className="mt-1 font-serif text-xs text-muted">
              Add an existing public issue to your workspace.
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            aria-label="Close dialog"
            className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-md text-muted transition-colors hover:bg-[#ead8b8]/70 hover:text-[#493321] disabled:cursor-not-allowed disabled:opacity-50"
          >
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="px-6 py-6">
          <label
            htmlFor="issue-url"
            className="font-serif text-sm font-semibold text-[#493321]"
          >
            Issue URL
          </label>

          <div className="relative mt-2">
            <Link2
              size={17}
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted"
            />

            <input
              id="issue-url"
              type="url"
              required
              autoComplete="off"
              value={url}
              onChange={(event) => {
                setUrl(event.target.value);
                setError(null);
              }}
              placeholder="https://github.com/owner/repo/issues/123"
              disabled={submitting}
              className="h-12 w-full rounded-lg border border-[#c9ad7d] bg-[#fffaf0]/90 pl-10 pr-3 font-mono text-xs text-[#493321] outline-none placeholder:font-sans placeholder:text-muted-soft focus:border-[#657044] focus:ring-2 focus:ring-[#657044]/15 disabled:opacity-60"
            />
          </div>

          <p className="mt-2 font-serif text-xs leading-5 text-muted">
            Paste a public GitHub or GitLab issue URL. The issue must belong to
            a repository already added to your workspace.
          </p>

          {error && (
            <div
              role="alert"
              className="mt-4 rounded-lg border border-[#b77a62] bg-[#f4dfd3]/70 px-4 py-3"
            >
              <p className="font-serif text-xs leading-5 text-[#8b4937]">
                {error}
              </p>
            </div>
          )}

          <div className="mt-6 rounded-lg border border-[#c9ad7d]/80 bg-[#f1dfbd]/40 p-4">
            <p className="font-serif text-xs font-semibold text-[#493321]">
              What happens next?
            </p>

            <ul className="mt-2 space-y-2 font-serif text-xs leading-5 text-muted">
              <li>
                • We&apos;ll retrieve the issue details from GitHub or GitLab.
              </li>
              <li>• Its platform status will remain read-only.</li>
              <li>• Your personal tracking status will start at To do.</li>
              <li>• The original issue will not be modified.</li>
            </ul>
          </div>

          <div className="mt-6 flex flex-wrap items-center justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="min-h-10 cursor-pointer rounded-md px-4 font-serif text-xs font-semibold text-muted transition-colors hover:bg-[#ead8b8]/70 disabled:cursor-not-allowed disabled:opacity-50"
            >
              Cancel
            </button>

            <button
              type="submit"
              disabled={submitting || !url.trim()}
              className="inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-md border border-[#9b7b45] bg-[#52613a] px-5 font-serif text-xs font-semibold text-white transition-colors hover:bg-[#43502f] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {submitting ? 'Tracking...' : 'Track issue'}
              {!submitting && <ExternalLink size={13} />}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
