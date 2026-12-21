'use client';

import { useState } from 'react';
import { X, GitPullRequest, LoaderCircle } from 'lucide-react';
import { ApiConnectionError, ApiError } from '@/lib/api';
import { trackPullRequest } from '@/lib/pull-request-api';
import { trackEvent } from '@/lib/analytics/client';

type TrackPullRequestDialogProps = {
  onClose: () => void;
  onTracked: () => void;
};

export default function TrackPullRequestDialog({
  onClose,
  onTracked,
}: TrackPullRequestDialogProps) {
  const [url, setUrl] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    setError(null);
    setSubmitting(true);

    try {
      await trackPullRequest({ url: url.trim() });

      trackEvent('pull_request_tracking_started');

      onTracked();
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else if (err instanceof ApiConnectionError) {
        setError("We couldn't connect to your workspace. Please try again.");
      } else {
        setError('Something went wrong. Please try again.');
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#241b12]/55 p-4 backdrop-blur-[2px]"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !submitting) {
          onClose();
        }
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="track-pr-title"
        className="w-full max-w-lg overflow-hidden rounded-xl border border-[#c49b5e] bg-[#f3e6ce] shadow-[0_12px_40px_rgba(36,27,18,0.28)]"
        style={{
          backgroundImage: "url('/artwork/parchment-texture.png')",
          backgroundSize: 'cover',
        }}
      >
        <div className="flex items-start justify-between border-b border-[#c9ad7d]/80 px-6 py-5">
          <div>
            <div className="flex items-center gap-2 text-[#80602d]">
              <GitPullRequest size={19} />
              <span className="font-serif text-xs font-bold uppercase tracking-[0.16em]">
                Contributions
              </span>
            </div>

            <h2
              id="track-pr-title"
              className="mt-2 font-serif text-2xl font-bold text-[#493321]"
            >
              Track a pull request
            </h2>

            <p className="mt-1 font-serif text-base italic text-muted">
              Add a pull request created by your connected GitHub or GitLab
              account.
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            aria-label="Close dialog"
            className="rounded-md p-2 text-[#80602d] transition-colors hover:bg-[#ead8b8]/80 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#657044] disabled:opacity-50"
          >
            <X size={19} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-5 px-6 py-6">
          <div>
            <label
              htmlFor="pull-request-url"
              className="mb-2 block font-serif text-sm font-semibold text-[#493321]"
            >
              Pull request URL
            </label>

            <input
              id="pull-request-url"
              type="url"
              required
              autoComplete="off"
              autoFocus
              value={url}
              onChange={(event) => setUrl(event.target.value)}
              placeholder="https://github.com/owner/repo/pull/123"
              className="min-h-11 w-full rounded-lg border border-[#b99a68] bg-[#fffaf0]/85 px-3 font-sans text-sm text-[#493321] outline-none transition-shadow placeholder:text-[#9b8a70] focus:border-[#80602d] focus:ring-2 focus:ring-[#c49b5e]/35"
            />

            <p className="mt-2 font-serif text-sm italic text-muted">
              The target repository must already be tracked, and the pull
              request must have been created by your connected account.
            </p>
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-lg border border-[#b66c52]/60 bg-[#f5ded2]/80 px-4 py-3 font-serif text-base text-[#843f30]"
            >
              {error}
            </div>
          )}

          <div className="flex flex-wrap justify-end gap-3 border-t border-[#c9ad7d]/70 pt-5">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="min-h-10 rounded-lg border border-[#b99a68] px-4 font-serif text-sm font-semibold text-[#594323] transition-colors hover:bg-[#ead8b8]/70 disabled:opacity-50"
            >
              Cancel
            </button>

            <button
              type="submit"
              disabled={submitting || !url.trim()}
              className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-[#80602d] bg-[#657044] px-5 font-serif text-sm font-semibold text-[#fff9ec] shadow-sm transition-colors hover:bg-[#53603a] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#657044] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {submitting ? (
                <>
                  <LoaderCircle size={16} className="animate-spin" />
                  Tracking...
                </>
              ) : (
                'Track pull request'
              )}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
