'use client';

import { useMemo, useState } from 'react';
import { ExternalLink, GitBranch, Plus, Search, X } from 'lucide-react';
import AddRepositoryDialog from '@/components/repositories/add-repository-dialog';

const sampleRepositories = [
  {
    id: '1',
    name: 'next.js',
    owner: 'vercel',
    description: 'The React framework for the web.',
    platform: 'GitHub',
    url: 'https://github.com/vercel/next.js',
    dateAdded: 'Nov 12, 2026',
  },
  {
    id: '2',
    name: 'prisma',
    owner: 'prisma',
    description: 'Next-generation Node.js and TypeScript ORM.',
    platform: 'GitHub',
    url: 'https://github.com/prisma/prisma',
    dateAdded: 'Nov 10, 2026',
  },
  {
    id: '3',
    name: 'react',
    owner: 'facebook',
    description: 'The library for web and native user interfaces.',
    platform: 'GitHub',
    url: 'https://github.com/facebook/react',
    dateAdded: 'Nov 08, 2026',
  },
];

export default function RepositoriesPage() {
  const [search, setSearch] = useState('');
  const [isAddDialogOpen, setIsAddDialogOpen] = useState(false);

  const filteredRepositories = useMemo(() => {
    const query = search.trim().toLowerCase();

    if (!query) return sampleRepositories;

    return sampleRepositories.filter((repository) =>
      [
        repository.name,
        repository.owner,
        `${repository.owner}/${repository.name}`,
        repository.description,
        repository.platform,
      ].some((field) => field.toLowerCase().includes(query)),
    );
  }, [search]);

  const hasSearch = search.trim().length > 0;

  return (
    <div className="mx-auto max-w-[1200px] px-6 py-9 md:px-10 md:py-11">
      {/* Page heading and primary action */}
      <section className="flex flex-wrap items-end justify-between gap-5">
        <div>
          <p className="text-[11px] font-medium uppercase tracking-[0.13em] text-[#777b73]">
            Workspace
          </p>

          <h1 className="mt-3 text-[30px] font-semibold tracking-[-0.04em]">
            Repositories
          </h1>

          <p className="mt-2 max-w-lg text-sm leading-6 text-[#777b73]">
            Keep the open-source projects you follow organised in one place.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setIsAddDialogOpen(true)}
          className="inline-flex min-h-11 items-center gap-2 rounded-md bg-[#526b56] px-4 text-xs font-medium text-white hover:bg-[#435a47] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#526b56]"
        >
          <Plus size={16} />
          Add repository
        </button>
      </section>

      {/* Repository collection */}
      <section className="mt-10">
        <div className="border border-[#e5e6df] bg-white">
          {/* Collection heading */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#e5e6df] px-5 py-4">
            <div>
              <h2 className="text-sm font-semibold">Your repositories</h2>
              <p className="mt-1 text-xs text-[#777b73]">
                Projects you&apos;re keeping track of
              </p>
            </div>

            <p className="text-xs tabular-nums text-[#777b73]">
              {sampleRepositories.length}{' '}
              {sampleRepositories.length === 1 ? 'repository' : 'repositories'}
            </p>
          </div>

          {/* Search and result context */}
          <div className="border-b border-[#e5e6df] px-5 py-4">
            <div className="relative max-w-[520px]">
              <Search
                size={17}
                strokeWidth={1.7}
                aria-hidden="true"
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#92968d]"
              />

              <input
                type="text"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search by repository, owner or description"
                aria-label="Search your repositories"
                className="h-11 w-full rounded-md border border-[#e5e6df] bg-white pl-10 pr-10 text-sm text-[#242722] placeholder:text-[#92968d] outline-none focus:border-[#8b9b8d]"
              />

              {hasSearch && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  aria-label="Clear repository search"
                  className="absolute right-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-md text-[#777b73] hover:bg-[#f1f1ec] hover:text-[#242722] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#526b56]"
                >
                  <X size={16} />
                </button>
              )}
            </div>

            <div className="mt-3 min-h-4" aria-live="polite">
              <p className="text-[11px] text-[#777b73]">
                {hasSearch
                  ? filteredRepositories.length === 0
                    ? `No repositories found for "${search.trim()}"`
                    : `Showing ${filteredRepositories.length} of ${sampleRepositories.length} repositories`
                  : `Showing all ${sampleRepositories.length} repositories`}
              </p>
            </div>
          </div>

          {/* Results */}
          {filteredRepositories.length > 0 ? (
            <ul>
              {filteredRepositories.map((repository, index) => (
                <li
                  key={repository.id}
                  className={`px-5 py-5 ${
                    index !== filteredRepositories.length - 1
                      ? 'border-b border-[#e5e6df]'
                      : ''
                  }`}
                >
                  <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex min-w-0 items-start gap-3">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md border border-[#e5e6df] bg-[#f8f8f5]">
                        <GitBranch
                          size={18}
                          strokeWidth={1.7}
                          className="text-[#526b56]"
                        />
                      </div>

                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="break-all font-mono text-[13px] font-medium tracking-[-0.03em]">
                            {repository.owner}/{repository.name}
                          </h3>

                          <span className="rounded-sm border border-[#e5e6df] px-2 py-0.5 text-[10px] text-[#777b73]">
                            {repository.platform}
                          </span>
                        </div>

                        <p className="mt-1 text-xs leading-5 text-[#777b73]">
                          {repository.description}
                        </p>

                        <p className="mt-2 text-[11px] text-[#92968d]">
                          Added {repository.dateAdded}
                        </p>
                      </div>
                    </div>

                    <a
                      href={repository.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-10 shrink-0 items-center gap-2 self-start text-xs font-medium text-[#526b56] hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#526b56] sm:self-center"
                    >
                      Open repository
                      <ExternalLink size={14} />
                    </a>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <div className="flex min-h-[240px] flex-col items-center justify-center px-6 text-center">
              <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[#f1f1ec]">
                <Search size={18} className="text-[#777b73]" />
              </div>

              <h3 className="mt-4 text-sm font-medium">
                No matching repositories
              </h3>

              <p className="mt-2 max-w-sm text-xs leading-5 text-[#777b73]">
                Try a different repository name, owner or description.
              </p>

              <button
                type="button"
                onClick={() => setSearch('')}
                className="mt-4 min-h-10 px-3 text-xs font-medium text-[#526b56] hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#526b56]"
              >
                Clear search
              </button>
            </div>
          )}
        </div>

        <p className="mt-4 text-[11px] leading-5 text-[#92968d]">
          Demonstration data for now. Your saved repositories will appear here
          after we connect the backend.
        </p>
      </section>

      <AddRepositoryDialog
        open={isAddDialogOpen}
        onClose={() => setIsAddDialogOpen(false)}
      />
    </div>
  );
}
