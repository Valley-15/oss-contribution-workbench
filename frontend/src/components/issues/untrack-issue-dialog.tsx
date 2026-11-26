'use client';

import { useState } from 'react';
import { AlertTriangle, X } from 'lucide-react';
import { apiDelete, ApiError, ApiConnectionError } from '@/lib/api';

type UntrackIssueDialogProps = {
  open: boolean;
  issueTitle: string;
  issueId: string;
  onClose: () => void;
  onUntracked: () => void;
};

export default function UntrackIssueDialog({
  open,
  issueTitle,
  issueId,
  onClose,
  onUntracked,
}: UntrackIssueDialogProps) {
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  async function handleUntrack() {
    setSubmitting(true);
    setError(null);

    try {
      await apiDelete(`/issues/${issueId}`);
      onUntracked();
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
        aria-labelledby="untrack-issue-title"
        className="w-full max-w-md overflow-hidden rounded-xl border border-[#c49b5e] shadow-[0_12px_40px_rgba(38,27,18,0.25)]"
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
              id="untrack-issue-title"
              className="mt-2 font-serif text-2xl font-semibold text-[#493321]"
            >
              Untrack this issue?
            </h2>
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

        <div className="px-6 py-6">
          <div className="flex items-start gap-3 rounded-lg border border-[#c9ad7d]/80 bg-[#f1dfbd]/40 p-4">
            <AlertTriangle
              size={19}
              className="mt-0.5 shrink-0 text-[#9b7042]"
            />

            <div className="min-w-0">
              <p className="font-serif text-sm font-semibold text-[#493321]">
                {issueTitle}
              </p>

              <p className="mt-2 font-serif text-xs leading-5 text-muted">
                This issue will be removed from your personal workspace. Its
                original GitHub or GitLab issue will not be affected.
              </p>
            </div>
          </div>

          <p className="mt-4 font-serif text-xs leading-5 text-muted">
            Any notes, linked pull requests and activity history will remain in
            your workspace, but will no longer be associated with this issue.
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
              type="button"
              onClick={handleUntrack}
              disabled={submitting}
              className="min-h-10 cursor-pointer rounded-md border border-[#9d6752] bg-[#8b4937] px-5 font-serif text-xs font-semibold text-white transition-colors hover:bg-[#753b2d] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {submitting ? 'Untracking...' : 'Untrack issue'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
