'use client';

import { useEffect, useRef, useState } from 'react';
import { CheckCircle2, Link2, X } from 'lucide-react';
import { apiPost, ApiError, ApiConnectionError } from '@/lib/api';
import { trackEvent } from '@/lib/analytics/client';

type RepositoryPlatform = 'GITHUB' | 'GITLAB';

type ParsedRepositoryUrl = {
  platform: RepositoryPlatform;
  fullName: string;
};

type RepositoryPreview = {
  platform: RepositoryPlatform;
  externalId: string;
  name: string;
  fullName: string;
  url: string;
  description: string | null;
  defaultBranch: string | null;
};

type AddRepositoryDialogProps = {
  open: boolean;
  onClose: () => void;
  onRepositoryAdded?: () => void;
};

type GitHubRepositoryResponse = {
  id: number;
  name: string;
  full_name: string;
  html_url: string;
  description: string | null;
  default_branch: string | null;
};

type GitLabRepositoryResponse = {
  id: number;
  name: string;
  path_with_namespace: string;
  web_url: string;
  description: string | null;
  default_branch: string | null;
};

function parseRepositoryUrl(value: string): ParsedRepositoryUrl | null {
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

    if (hostname === 'github.com' && segments.length !== 2) {
      return null;
    }

    if (segments.length < 2) return null;

    let repositorySegments = segments;

    if (hostname === 'gitlab.com') {
      const separatorIndex = segments.indexOf('-');

      if (separatorIndex !== -1) {
        repositorySegments = segments.slice(0, separatorIndex);
      }
    }

    if (repositorySegments.length < 2) return null;

    const lastSegment = repositorySegments.length - 1;

    repositorySegments[lastSegment] = repositorySegments[lastSegment].replace(
      /\.git$/i,
      '',
    );

    if (
      repositorySegments.some(
        (segment) =>
          !segment ||
          segment === '.' ||
          segment === '..' ||
          segment.includes('/'),
      )
    ) {
      return null;
    }

    const fullName = repositorySegments.join('/');

    return {
      platform: hostname === 'github.com' ? 'GITHUB' : 'GITLAB',
      fullName,
    };
  } catch {
    return null;
  }
}

async function fetchRepositoryMetadata(
  repository: ParsedRepositoryUrl,
): Promise<RepositoryPreview> {
  const apiUrl =
    repository.platform === 'GITHUB'
      ? `https://api.github.com/repos/${repository.fullName
          .split('/')
          .map(encodeURIComponent)
          .join('/')}`
      : `https://gitlab.com/api/v4/projects/${encodeURIComponent(
          repository.fullName,
        )}`;

  let response: Response;

  try {
    response = await fetch(apiUrl, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
      },
      cache: 'no-store',
    });
  } catch {
    throw new Error(
      'Unable to contact the repository provider. Check your internet connection and try again.',
    );
  }

  if (!response.ok) {
    if (response.status === 404) {
      throw new Error(
        'Repository not found. Check the URL and make sure the repository is public.',
      );
    }

    if (response.status === 403 || response.status === 429) {
      throw new Error(
        'The repository provider is temporarily limiting requests. Please try again later.',
      );
    }

    throw new Error(
      'Unable to retrieve repository details. Please try again later.',
    );
  }

  if (repository.platform === 'GITHUB') {
    const data = (await response.json()) as GitHubRepositoryResponse;

    if (
      typeof data.id !== 'number' ||
      !data.name ||
      !data.full_name ||
      !data.html_url
    ) {
      throw new Error(
        'The repository provider returned incomplete information.',
      );
    }

    return {
      platform: 'GITHUB',
      externalId: String(data.id),
      name: data.name,
      fullName: data.full_name,
      url: data.html_url,
      description: data.description,
      defaultBranch: data.default_branch,
    };
  }

  const data = (await response.json()) as GitLabRepositoryResponse;

  if (
    typeof data.id !== 'number' ||
    !data.name ||
    !data.path_with_namespace ||
    !data.web_url
  ) {
    throw new Error('The repository provider returned incomplete information.');
  }

  return {
    platform: 'GITLAB',
    externalId: String(data.id),
    name: data.name,
    fullName: data.path_with_namespace,
    url: data.web_url,
    description: data.description,
    defaultBranch: data.default_branch,
  };
}

export default function AddRepositoryDialog({
  open,
  onClose,
  onRepositoryAdded,
}: AddRepositoryDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const [url, setUrl] = useState('');
  const [preview, setPreview] = useState<RepositoryPreview | null>(null);
  const [error, setError] = useState('');

  const [isChecking, setIsChecking] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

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
    setIsChecking(false);
    setIsSaving(false);
  }

  function closeDialog() {
    resetForm();
    onClose();
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    setError('');
    setPreview(null);

    const result = parseRepositoryUrl(url);

    if (!result) {
      setError('Enter a valid GitHub or GitLab repository URL.');
      return;
    }

    setIsChecking(true);

    try {
      const repository = await fetchRepositoryMetadata(result);
      setPreview(repository);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to retrieve repository details.',
      );
    } finally {
      setIsChecking(false);
    }
  }

  async function handleAddRepository() {
    if (!preview || isSaving) return;

    setError('');
    setIsSaving(true);

    try {
      await apiPost('/repositories', {
        platform: preview.platform,
        externalId: preview.externalId,
        name: preview.name,
        fullName: preview.fullName,
        url: preview.url,
        description: preview.description,
        defaultBranch: preview.defaultBranch,
      });

      trackEvent('repository_added', {
        provider: preview.platform.toLowerCase(),
      });

      onRepositoryAdded?.();
      dialogRef.current?.close();
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        setError('You have already added this repository.');
      } else if (err instanceof ApiConnectionError) {
        setError(
          'Unable to connect to your workspace. Check that the backend is running and try again.',
        );
      } else if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError('Something went wrong while adding the repository.');
      }
    } finally {
      setIsSaving(false);
    }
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
      style={{
        backgroundImage: "url('/artwork/parchment-texture.png')",
        backgroundSize: 'cover',
        backgroundPosition: 'center',
      }}
      className="m-auto w-[calc(100%-32px)] max-w-[460px] rounded-xl border border-[#b98d50] bg-[#f3dfb9] p-0 text-[#493321] shadow-[0_12px_40px_rgba(65,40,18,0.22)] backdrop:bg-[#302315]/55"
      aria-labelledby="add-repository-title"
      aria-describedby="add-repository-description"
    >
      {/* Dialog header */}
      <div className="flex items-start justify-between border-b border-[#b98d50]/50 bg-[#ead3a9]/35 px-6 py-5">
        <div>
          <h2
            id="add-repository-title"
            className="font-serif text-lg font-semibold text-[#493321]"
          >
            Add repository
          </h2>

          <p
            id="add-repository-description"
            className="mt-1 text-xs leading-5 text-muted"
          >
            Enter the URL of the project you want to track.
          </p>
        </div>

        <button
          type="button"
          onClick={() => dialogRef.current?.close()}
          aria-label="Close dialog"
          className="flex h-9 w-9 items-center justify-center rounded-md text-muted transition-colors hover:bg-[#d9bd8d]/50 hover:text-[#493321] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#52613a]"
        >
          <X size={18} />
        </button>
      </div>

      {/* Form */}
      <form onSubmit={handleSubmit} className="p-6">
        <label
          htmlFor="repository-url"
          className="mb-2 block font-serif text-xs font-semibold text-muted"
        >
          Repository URL
        </label>

        <div className="flex items-center gap-3 rounded-md border border-[#b99866] bg-[#fff7e8]/85 px-3 transition-colors focus-within:border-[#657044] focus-within:ring-2 focus-within:ring-[#657044]/15">
          <Link2 size={17} className="shrink-0 text-muted" />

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
            autoComplete="off"
            required
            disabled={isChecking || isSaving}
            className="h-12 min-w-0 flex-1 bg-transparent text-sm text-[#493321] outline-none placeholder:text-muted-soft disabled:opacity-60"
          />
        </div>

        <div className="mt-3 rounded-md border border-[#b99866]/60 bg-[#ead5ad]/45 px-3 py-3">
          <p className="font-serif text-[13px] leading-6 text-muted">
            Public GitHub and GitLab repositories are supported.
          </p>
          <p className="mt-1 font-serif text-[13px] leading-6 text-[#52613a]">
            <span className="font-semibold">Recommendation:</span> For the best
            tracking experience, enter the original repository rather than a
            personal fork. This helps you follow the project&apos;s main
            development and contribution activity.
          </p>
        </div>

        {/* Error message */}
        {error && (
          <p
            role="alert"
            className="mt-3 rounded-md border border-[#b87562]/40 bg-[#f3dfd1]/70 px-3 py-2 text-xs leading-5 text-[#8e4538]"
          >
            {error}
          </p>
        )}

        {/* Repository preview */}
        {preview && (
          <div
            aria-live="polite"
            className="mt-5 rounded-lg border border-[#b99866]/80 bg-[#ead5ad]/55 p-4"
          >
            <div className="flex items-center gap-2 text-[#52613a]">
              <CheckCircle2 size={17} />

              <p className="font-serif text-xs font-semibold">
                Repository found
              </p>
            </div>

            <p className="mt-3 break-all font-mono text-sm font-semibold text-[#493321]">
              {preview.fullName}
            </p>

            <p className="mt-1 font-serif text-xs text-muted">
              {preview.platform === 'GITHUB' ? 'GitHub' : 'GitLab'}
            </p>

            <p className="mt-3 font-serif text-xs leading-5 text-muted">
              {preview.description || 'No description available.'}
            </p>

            <div className="mt-3 border-t border-[#b99866]/50 pt-3">
              <p className="font-serif text-[11px] text-muted">
                Default branch:{' '}
                <span className="font-semibold text-[#493321]">
                  {preview.defaultBranch || 'Not specified'}
                </span>
              </p>
            </div>
          </div>
        )}

        {/* Actions */}
        <div className="mt-6 flex flex-wrap items-center justify-end gap-3 border-t border-[#b99866]/50 pt-5">
          <button
            type="button"
            onClick={() => dialogRef.current?.close()}
            disabled={isChecking || isSaving}
            className="min-h-10 rounded-md px-4 font-serif text-xs font-semibold text-muted transition-colors hover:bg-[#ead5ad]/65 hover:text-[#493321] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#52613a] disabled:cursor-not-allowed disabled:opacity-50"
          >
            Cancel
          </button>

          {preview ? (
            <button
              type="button"
              onClick={handleAddRepository}
              disabled={isSaving}
              className="min-h-10 cursor-pointer rounded-md border border-[#52613a] bg-[#52613a] px-5 font-serif text-xs font-semibold text-white transition-colors hover:bg-[#43502f] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#52613a] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isSaving ? 'Adding repository...' : 'Add repository'}
            </button>
          ) : (
            <button
              type="submit"
              disabled={isChecking || isSaving}
              className="min-h-10 cursor-pointer rounded-md border border-[#52613a] bg-[#52613a] px-5 font-serif text-xs font-semibold text-white transition-colors hover:bg-[#43502f] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#52613a] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isChecking ? 'Checking repository...' : 'Check repository'}
            </button>
          )}
        </div>
      </form>
    </dialog>
  );
}
