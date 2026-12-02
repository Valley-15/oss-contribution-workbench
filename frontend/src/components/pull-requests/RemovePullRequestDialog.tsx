'use client';

import { useEffect, useRef } from 'react';
import { AlertTriangle, LoaderCircle, X } from 'lucide-react';

type RemovePullRequestDialogProps = {
  open: boolean;
  pullRequestTitle: string;
  deleting: boolean;
  error: string | null;
  onClose: () => void;
  onConfirm: () => void;
};

export default function RemovePullRequestDialog({
  open,
  pullRequestTitle,
  deleting,
  error,
  onClose,
  onConfirm,
}: RemovePullRequestDialogProps) {
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;

    const previouslyFocusedElement =
      document.activeElement as HTMLElement | null;

    const dialogElement = dialogRef.current;

    if (!dialogElement) return;

    const getFocusableElements = () =>
      Array.from(
        dialogElement.querySelectorAll<HTMLElement>(
          'button:not(:disabled), [href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])',
        ),
      );

    getFocusableElements()[0]?.focus();

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault();

        if (!deleting) {
          onClose();
        }

        return;
      }

      if (event.key !== 'Tab') return;

      const focusableElements = getFocusableElements();

      if (focusableElements.length === 0) {
        event.preventDefault();
        return;
      }

      const firstElement = focusableElements[0];
      const lastElement = focusableElements[focusableElements.length - 1];

      if (
        event.shiftKey &&
        (document.activeElement === firstElement ||
          !dialogRef.current?.contains(document.activeElement))
      ) {
        event.preventDefault();
        lastElement.focus();
      } else if (
        !event.shiftKey &&
        (document.activeElement === lastElement ||
          !dialogRef.current?.contains(document.activeElement))
      ) {
        event.preventDefault();
        firstElement.focus();
      }
    }

    document.addEventListener('keydown', handleKeyDown);

    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      previouslyFocusedElement?.focus();
    };
  }, [open, deleting, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#24180f]/55 px-4 py-6 backdrop-blur-sm"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !deleting) {
          onClose();
        }
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="remove-pull-request-title"
        aria-describedby="remove-pull-request-description"
        className="w-full max-w-[480px] overflow-hidden rounded-xl border border-[#c49b5e] text-[#493321] shadow-[0_12px_40px_rgba(45,28,12,0.3)]"
        style={{
          backgroundImage: "url('/artwork/parchment-texture.png')",
          backgroundSize: 'cover',
          backgroundPosition: 'center',
        }}
      >
        <div className="flex items-start justify-between border-b border-[#c9ad7d]/80 px-6 py-5">
          <div>
            <div className="flex items-center gap-2">
              <AlertTriangle size={19} className="text-[#9b5939]" />
              <h2
                id="remove-pull-request-title"
                className="font-serif text-xl font-semibold"
              >
                Remove pull request?
              </h2>
            </div>

            <p
              id="remove-pull-request-description"
              className="mt-2 text-sm leading-6 text-muted"
            >
              You are about to stop tracking this pull request in your
              workspace.
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={deleting}
            aria-label="Close dialog"
            className="flex h-9 w-9 items-center justify-center rounded-md text-muted transition-colors hover:bg-[#ead5ad]/70 hover:text-[#493321] disabled:cursor-not-allowed disabled:opacity-50"
          >
            <X size={18} />
          </button>
        </div>

        <div className="px-6 py-5">
          <p className="font-serif text-sm font-semibold text-[#493321]">
            {pullRequestTitle}
          </p>

          <div className="mt-4 rounded-lg border border-[#c49b5e]/80 bg-[#fff4df]/50 p-4">
            <p className="font-serif text-xs font-semibold text-[#493321]">
              Please note:
            </p>

            <ul className="mt-3 space-y-2 font-serif text-xs leading-5 text-muted">
              <li>
                This pull request will no longer appear in your workspace.
              </li>
              <li>
                Its local tracking record and associated data will be handled
                according to your workspace&apos;s deletion rules.
              </li>
              <li>
                Your original pull request on GitHub or GitLab will not be
                deleted or modified.
              </li>
            </ul>
          </div>

          {error && (
            <p
              role="alert"
              className="mt-4 rounded-md border border-[#b96d54]/50 bg-[#f7dfd0]/80 px-3 py-2 text-xs leading-5 text-[#963f32]"
            >
              {error}
            </p>
          )}
        </div>

        <div className="flex flex-wrap justify-end gap-3 border-t border-[#c9ad7d]/80 px-6 py-4">
          <button
            type="button"
            onClick={onClose}
            disabled={deleting}
            className="min-h-10 rounded-md px-4 font-serif text-xs font-semibold text-muted transition-colors hover:bg-[#ead5ad]/70 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Cancel
          </button>

          <button
            type="button"
            onClick={onConfirm}
            disabled={deleting}
            className="inline-flex min-h-10 items-center justify-center gap-2 rounded-md border border-[#914b36] bg-[#984e38] px-4 font-serif text-xs font-semibold text-white transition-colors hover:bg-[#803d2d] disabled:cursor-not-allowed disabled:opacity-60"
          >
            {deleting ? (
              <>
                <LoaderCircle size={15} className="animate-spin" />
                Removing...
              </>
            ) : (
              'Remove from workspace'
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
