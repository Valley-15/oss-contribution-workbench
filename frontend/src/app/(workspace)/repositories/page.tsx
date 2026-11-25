'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  ExternalLink,
  GitBranch,
  Plus,
  Search,
  X,
  ArrowRight,
} from 'lucide-react';
import { apiGet, ApiError, ApiConnectionError } from '@/lib/api';
import AddRepositoryDialog from '@/components/repositories/add-repository-dialog';

type Repository = {
  id: string;
  platform: 'GITHUB' | 'GITLAB';
  externalId: string;
  name: string;
  fullName: string;
  url: string;
  description: string | null;
  defaultBranch: string | null;
  createdAt: string;
  updatedAt: string;
};

type RepositoriesResponse = {
  repositories: Repository[];
};

function formatDate(value: string) {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return 'Date unavailable';
  }

  return new Intl.DateTimeFormat(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(date);
}

function getErrorMessage(error: unknown) {
  if (error instanceof ApiError && error.status === 401) {
    return 'Your session has expired. Please sign in again.';
  }

  if (error instanceof ApiError && error.status === 403) {
    return "You don't have permission to access your repositories.";
  }

  if (error instanceof ApiConnectionError) {
    return "We couldn't connect to your workspace. Check your connection and try again.";
  }

  if (error instanceof ApiError && error.status >= 500) {
    return 'Your workspace is temporarily unavailable. Please try again.';
  }

  return 'Something went wrong while loading your repositories. Please try again.';
}

export default function RepositoriesPage() {
  const [repositories, setRepositories] = useState<Repository[]>([]);
  const [search, setSearch] = useState('');
  const [isAddDialogOpen, setIsAddDialogOpen] = useState(false);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [retryCount, setRetryCount] = useState(0);

  useEffect(() => {
    let active = true;

    async function fetchRepositories() {
      try {
        const response = await apiGet<RepositoriesResponse>('/repositories');

        if (active) {
          setRepositories(response.repositories);
          setError(null);
        }
      } catch (err) {
        if (active) {
          setError(getErrorMessage(err));
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    fetchRepositories();

    return () => {
      active = false;
    };
  }, [retryCount]);

  const filteredRepositories = useMemo(() => {
    const query = search.trim().toLowerCase();

    if (!query) return repositories;

    return repositories.filter((repository) => {
      const searchableFields = [
        repository.name,
        repository.fullName,
        repository.fullName.split('/')[0],
        repository.description ?? '',
        repository.platform,
        repository.defaultBranch ?? '',
      ];

      return searchableFields.some((field) =>
        field.toLowerCase().includes(query),
      );
    });
  }, [repositories, search]);

  const hasSearch = search.trim().length > 0;

  if (loading) {
    return (
      <div className="mx-auto max-w-[1200px] px-6 py-12 md:px-10">
        <p className="font-serif text-base italic text-[#806d54]">
          Gathering your repositories...
        </p>
      </div>
    );
  }

  if (error) {
    const sessionExpired = error.includes('session');

    return (
      <div className="mx-auto max-w-[1200px] px-6 py-12 md:px-10">
        <div
          className="rounded-xl border border-[#c49b5e] p-7 md:p-9"
          style={{
            backgroundImage: "url('/artwork/parchment-texture.png')",
            backgroundSize: 'cover',
          }}
        >
          <h1 className="font-serif text-3xl font-bold text-[#493321]">
            {sessionExpired
              ? 'Your session has expired'
              : 'Repositories unavailable'}
          </h1>

          <p className="mt-3 max-w-xl text-sm leading-relaxed text-[#745c42]">
            {error}
          </p>

          {sessionExpired ? (
            <div className="mt-6 flex flex-wrap items-center gap-5">
              <Link
                href="/login"
                className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-[#9b7b45] bg-[#f0dfbd]/90 px-5 font-serif text-sm font-semibold text-[#594323] shadow-sm hover:bg-[#e7d1a7]"
              >
                Sign in
                <ArrowRight size={16} />
              </Link>

              <Link
                href="/register"
                className="font-serif text-sm font-semibold text-[#52613a] underline underline-offset-4"
              >
                Create an account
              </Link>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => {
                setError(null);
                setLoading(true);
                setRetryCount((count) => count + 1);
              }}
              className="mt-6 inline-flex min-h-11 items-center gap-2 rounded-lg border border-[#9b7b45] bg-[#f0dfbd]/90 px-5 font-serif text-sm font-semibold text-[#594323] shadow-sm hover:bg-[#e7d1a7]"
            >
              Try again
              <ArrowRight size={16} />
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-[1200px] px-6 py-9 md:px-10 md:py-11">
      {/* Page heading and primary action */}
      <section className="flex flex-wrap items-end justify-between gap-5">
        <div>
          <p className="font-serif text-[11px] font-medium uppercase tracking-[0.13em] text-[#806d54]">
            Workspace
          </p>

          <h1 className="mt-3 font-serif text-4xl font-semibold tracking-tight text-[#493321]">
            Repositories
          </h1>

          <p className="mt-2 max-w-lg font-serif text-sm leading-6 text-[#806d54]">
            Keep the open-source projects you follow organised in one place.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setIsAddDialogOpen(true)}
          className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-md border border-[#9b7b45] bg-[#52613a] px-4 font-serif text-xs font-semibold text-white transition-colors hover:bg-[#43502f] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#526b56]"
        >
          <Plus size={16} />
          Add repository
        </button>
      </section>

      {/* Repository collection */}
      <section className="mt-10">
        <div
          className="overflow-hidden rounded-xl border border-[#c49b5e] shadow-[0_2px_7px_rgba(81,51,21,0.09)]"
          style={{
            backgroundImage: "url('/artwork/parchment-texture.png')",
            backgroundSize: 'cover',
            backgroundPosition: 'center',
          }}
        >
          {/* Collection heading */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#c9ad7d]/80 px-5 py-4">
            <div>
              <h2 className="font-serif text-xl font-semibold text-[#493321]">
                Your repositories
              </h2>

              <p className="mt-1 font-serif text-sm italic text-[#806d54]">
                Projects you&apos;re keeping track of
              </p>
            </div>

            <p className="font-serif text-xs tabular-nums text-[#806d54]">
              {repositories.length}{' '}
              {repositories.length === 1 ? 'repository' : 'repositories'}
            </p>
          </div>

          {/* Search */}
          <div className="border-b border-[#c9ad7d]/80 px-5 py-4">
            <div className="relative max-w-[520px]">
              <Search
                size={17}
                strokeWidth={1.7}
                aria-hidden="true"
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#806d54]"
              />

              <input
                type="text"
                role="searchbox"
                inputMode="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search by repository, owner or description"
                aria-label="Search your repositories"
                className="h-11 w-full rounded-md border border-[#c9ad7d] bg-[#fffaf0]/90 pl-10 pr-10 font-serif text-sm text-[#493321] outline-none placeholder:text-[#9a886e] focus:border-[#657044] focus:ring-2 focus:ring-[#657044]/15"
              />

              {hasSearch && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  aria-label="Clear repository search"
                  className="absolute right-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-md text-[#806d54] transition-colors hover:bg-[#ead8b8]/70 hover:text-[#493321] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#526b56]"
                >
                  <X size={16} />
                </button>
              )}
            </div>

            <div
              className="mt-3 flex min-h-5 items-center justify-between gap-3"
              aria-live="polite"
              aria-atomic="true"
            >
              <p className="font-serif text-[11px] text-[#806d54]">
                {hasSearch
                  ? filteredRepositories.length === 0
                    ? `No repositories found for "${search.trim()}"`
                    : `Showing ${filteredRepositories.length} of ${repositories.length} repositories`
                  : `Showing all ${repositories.length} repositories`}
              </p>

              {hasSearch && filteredRepositories.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  className="shrink-0 font-serif text-[11px] font-semibold text-[#52613a] underline underline-offset-4 hover:text-[#39472b]"
                >
                  Clear search
                </button>
              )}
            </div>
          </div>

          {/* Results */}
          <div className="min-h-[240px]">
            {filteredRepositories.length > 0 ? (
              <ul className="divide-y divide-[#c9ad7d]/70">
                {filteredRepositories.map((repository) => (
                  <li
                    key={repository.id}
                    className="px-5 py-5 transition-colors duration-150 hover:bg-[#f1dfbd]/30"
                  >
                    <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                      <div className="flex min-w-0 items-start gap-3">
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md border border-[#c9ad7d] bg-[#f8edda]/80">
                          <GitBranch
                            size={18}
                            strokeWidth={1.7}
                            className="text-[#657044]"
                          />
                        </div>

                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <Link
                              href={`/repositories/${repository.id}`}
                              className="break-all font-mono text-[13px] font-semibold tracking-tight text-[#493321] underline decoration-[#b99866]/60 underline-offset-4 transition-colors hover:text-[#52613a] hover:decoration-[#52613a] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#526b56]"
                            >
                              <span className="break-all font-mono text-[13px] font-semibold tracking-tight text-[#493321]">
                                {repository.fullName}
                              </span>
                            </Link>

                            <span className="rounded-sm border border-[#c9ad7d] bg-[#f1dfbd]/70 px-2 py-0.5 font-serif text-[10px] text-[#745c42]">
                              {repository.platform === 'GITHUB'
                                ? 'GitHub'
                                : 'GitLab'}
                            </span>
                          </div>

                          <p className="mt-1 font-serif text-xs leading-5 text-[#806d54]">
                            {repository.description ||
                              'No description available.'}
                          </p>

                          <p className="mt-2 font-serif text-[11px] text-[#927b5d]">
                            Added {formatDate(repository.createdAt)}
                          </p>
                        </div>
                      </div>

                      <div className="flex shrink-0 flex-wrap items-center gap-4 self-start sm:self-center">
                        <Link
                          href={`/repositories/${repository.id}`}
                          className="inline-flex min-h-10 items-center gap-2 rounded-md border border-[#9b7b45] bg-[#52613a] px-4 font-serif text-xs font-semibold text-white transition-colors hover:bg-[#43502f] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#526b56]"
                        >
                          View details
                          <ArrowRight size={14} />
                        </Link>

                        <a
                          href={repository.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex min-h-10 items-center gap-2 font-serif text-xs font-semibold text-[#806d54] transition-colors hover:text-[#52613a] hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#526b56]"
                        >
                          Open on{' '}
                          {repository.platform === 'GITHUB'
                            ? 'GitHub'
                            : 'GitLab'}
                          <ExternalLink size={14} />
                        </a>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            ) : repositories.length === 0 ? (
              <div className="flex min-h-[240px] flex-col items-center justify-center px-6 text-center">
                <div className="flex h-11 w-11 items-center justify-center rounded-full border border-[#c9ad7d] bg-[#f1dfbd]/70">
                  <GitBranch size={19} className="text-[#806d54]" />
                </div>

                <h3 className="mt-4 font-serif text-base font-semibold text-[#493321]">
                  No repositories yet
                </h3>

                <p className="mt-2 max-w-sm font-serif text-xs leading-5 text-[#806d54]">
                  Start building your collection by adding an open-source
                  project you want to follow.
                </p>

                <button
                  type="button"
                  onClick={() => setIsAddDialogOpen(true)}
                  className="mt-4 inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-md px-3 font-serif text-xs font-semibold text-[#52613a] hover:bg-[#ead8b8]/70 hover:underline"
                >
                  Add your first repository
                  <Plus size={15} />
                </button>
              </div>
            ) : (
              <div className="flex min-h-[240px] flex-col items-center justify-center px-6 text-center">
                <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[#ead8b8]/70">
                  <Search size={18} className="text-[#806d54]" />
                </div>

                <h3 className="mt-4 font-serif text-base font-semibold text-[#493321]">
                  No matching repositories
                </h3>

                <p className="mt-2 max-w-sm font-serif text-xs leading-5 text-[#806d54]">
                  Try another repository name, owner or description.
                </p>

                <button
                  type="button"
                  onClick={() => setSearch('')}
                  className="mt-4 min-h-10 px-3 font-serif text-xs font-semibold text-[#52613a] hover:underline"
                >
                  Clear search
                </button>
              </div>
            )}
          </div>
        </div>
      </section>

      <AddRepositoryDialog
        open={isAddDialogOpen}
        onClose={() => setIsAddDialogOpen(false)}
        onRepositoryAdded={() => {
          setRetryCount((count) => count + 1);
        }}
      />
    </div>
  );
}
