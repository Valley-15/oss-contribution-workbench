'use client';

import { useEffect, useRef, useState } from 'react';
import { CheckCircle2, Link2, X } from 'lucide-react';

type RepositoryPreview = {
  platform: 'GitHub' | 'GitLab';
  fullName: string;
  url: string;
};

type AddRepositoryDialogProps = {
  open: boolean;
  onClose: () => void;
};

function parseRepositoryUrl(value: string): RepositoryPreview | null {
  try {
    const parsedUrl = new URL(value.trim());
    const hostname = parsedUrl.hostname.toLowerCase();

    if (parsedUrl.protocol !== 'https:') return null;

    if (hostname !== 'github.com' && hostname !== 'gitlab.com') {
      return null;
    }

    const segments = parsedUrl.pathname
      .split('/')
      .filter(Boolean)
      .map((segment) => decodeURIComponent(segment));

    if (segments.length < 2) return null;

    if (hostname === 'github.com' && segments.length !== 2) {
      return null;
    }

    const [owner, repository] = segments;

    if (
      !owner ||
      !repository ||
      owner === '.' ||
      owner === '..' ||
      repository === '.' ||
      repository === '..'
    ) {
      return null;
    }

    const cleanRepository = repository.replace(/\.git$/i, '');

    if (!cleanRepository) return null;

    return {
      platform: hostname === 'github.com' ? 'GitHub' : 'GitLab',
      fullName: `${owner}/${cleanRepository}`,
      url: `https://${hostname}/${owner}/${cleanRepository}`,
    };
  } catch {
    return null;
  }
}

export default function AddRepositoryDialog({
  open,
  onClose,
}: AddRepositoryDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const [url, setUrl] = useState('');
  const [preview, setPreview] = useState<RepositoryPreview | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    const dialog = dialogRef.current;

    if (!dialog) return;

    if (open && !dialog.open) {
      dialog.showModal();
      requestAnimationFrame(() => inputRef.current?.focus());
    }

    if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  function resetForm() {
    setUrl('');
    setPreview(null);
    setError('');
  }

  function closeDialog() {
    resetForm();
    onClose();
  }

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const result = parseRepositoryUrl(url);

    if (!result) {
      setPreview(null);
      setError('Enter a valid GitHub or GitLab repository URL.');
      return;
    }

    setError('');
    setPreview(result);
  }

  return (
    <dialog
      ref={dialogRef}
      onClose={closeDialog}
      onClick={(event) => {
        if (event.target === dialogRef.current) {
          dialogRef.current?.close();
        }
      }}
      className="m-auto w-[calc(100%-32px)] max-w-[460px] rounded-lg border border-[#e5e6df] bg-[#f8f8f5] p-0 text-[#242722] shadow-none backdrop:bg-[#242722]/35"
      aria-labelledby="add-repository-title"
      aria-describedby="add-repository-description"
    >
      <div className="flex items-start justify-between border-b border-[#e5e6df] bg-white px-6 py-5">
        <div>
          <h2 id="add-repository-title" className="text-base font-semibold">
            Add repository
          </h2>
          <p
            id="add-repository-description"
            className="mt-1 text-xs leading-5 text-[#777b73]"
          >
            Enter the URL of the project you want to track.
          </p>
        </div>

        <button
          type="button"
          onClick={() => dialogRef.current?.close()}
          aria-label="Close dialog"
          className="flex h-9 w-9 items-center justify-center rounded-md text-[#777b73] hover:bg-[#f1f1ec] hover:text-[#242722] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#526b56]"
        >
          <X size={18} />
        </button>
      </div>

      <form onSubmit={handleSubmit} className="p-6">
        <label
          htmlFor="repository-url"
          className="mb-2 block text-xs font-medium"
        >
          Repository URL
        </label>

        <div className="flex items-center gap-3 rounded-md border border-[#d2d5cb] bg-white px-3 focus-within:border-[#526b56]">
          <Link2 size={17} className="shrink-0 text-[#777b73]" />

          <input
            ref={inputRef}
            id="repository-url"
            type="url"
            value={url}
            onChange={(event) => {
              setUrl(event.target.value);
              setPreview(null);
              setError('');
            }}
            placeholder="https://github.com/owner/repository"
            autoComplete="url"
            required
            className="h-12 min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-[#92968d]"
          />
        </div>

        <p className="mt-2 text-[11px] leading-5 text-[#777b73]">
          Public GitHub and GitLab repositories are supported.
        </p>

        {error && (
          <p role="alert" className="mt-3 text-xs text-[#a34f49]">
            {error}
          </p>
        )}

        {preview && (
          <div
            aria-live="polite"
            className="mt-5 rounded-md border border-[#d2d5cb] bg-white p-4"
          >
            <div className="flex items-center gap-2 text-[#526b56]">
              <CheckCircle2 size={17} />
              <p className="text-xs font-medium">URL format recognised</p>
            </div>

            <p className="mt-3 text-sm font-semibold">{preview.fullName}</p>

            <p className="mt-1 text-xs text-[#777b73]">{preview.platform}</p>

            <p className="mt-3 text-[11px] leading-5 text-[#777b73]">
              This confirms the URL format only. We&apos;ll check that the
              repository exists and retrieve its details in the next step.
            </p>
          </div>
        )}

        <div className="mt-6 flex flex-wrap items-center justify-end gap-3 border-t border-[#e5e6df] pt-5">
          <button
            type="button"
            onClick={() => dialogRef.current?.close()}
            className="min-h-10 rounded-md px-4 text-xs font-medium text-[#686d64] hover:bg-[#eeeee8] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#526b56]"
          >
            Cancel
          </button>

          <button
            type="submit"
            className="min-h-10 rounded-md bg-[#526b56] px-4 text-xs font-medium text-white hover:bg-[#435a47] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#526b56]"
          >
            Validate URL
          </button>
        </div>
      </form>
    </dialog>
  );
}
