'use client';

import { useState } from 'react';
import {
  Activity,
  ArrowRight,
  Check,
  Code2,
  GitBranch,
  GitPullRequest,
  Layers3,
  ListChecks,
} from 'lucide-react';

const comparisons = [
  {
    id: 'github',
    title: 'GitHub',
    subtitle: 'Code hosting and collaboration',
    icon: Code2,
    description:
      'A platform for hosting code, collaborating on repositories and managing development work.',
    capabilities: [
      'Repositories, issues and pull requests',
      'Code reviews and team collaboration',
      'Projects with boards, tables and roadmaps',
    ],
    workbenchTitle: 'Organize your selected contributions',
    workbenchDescription:
      'Choose the GitHub repositories, issues and pull requests you want to follow, alongside selected work from GitLab.',
    workbenchPoints: [
      'Select the contributions you care about',
      'Manage your personal issue and PR statuses',
      'Review tracked activity across providers',
    ],
    relationship:
      'GitHub is where you collaborate. The Workbench helps you organize the contributions you choose to follow.',
    reference: 'GitHub Projects documentation',
    referenceUrl:
      'https://docs.github.com/en/issues/planning-and-tracking-with-projects/learning-about-projects/about-projects',
  },
  {
    id: 'gitlab',
    title: 'GitLab',
    subtitle: 'Software development platform',
    icon: GitBranch,
    description:
      'A platform bringing source code management, issue tracking and development workflows together.',
    capabilities: [
      'Repositories and issue tracking',
      'Merge requests and code reviews',
      'Issue boards and development workflows',
    ],
    workbenchTitle: 'Follow contributions across providers',
    workbenchDescription:
      'Keep selected GitLab issues and merge requests alongside the GitHub contributions you choose to track.',
    workbenchPoints: [
      'Select repositories and contributions',
      'Manage your personal issue and PR statuses',
      'Review tracked activity in one workspace',
    ],
    relationship:
      'GitLab handles development and collaboration. The Workbench gives you a personal view of the contributions you select.',
    reference: 'GitLab Issue Boards documentation',
    referenceUrl: 'https://docs.gitlab.com/user/project/issue_board/',
  },
  {
    id: 'gitkraken',
    title: 'GitKraken',
    subtitle: 'Git tools and workflow visibility',
    icon: GitPullRequest,
    description:
      'Visual Git tools for working with repositories, with Launchpad providing visibility into connected issues and pull requests.',
    capabilities: [
      'Visual Git repository management',
      'Cross-repository issue and PR visibility',
      'Personal and team development workflows',
    ],
    workbenchTitle: 'Focus on open-source contributions',
    workbenchDescription:
      'The Workbench focuses on the repositories, issues and pull requests you choose to follow across GitHub and GitLab.',
    workbenchPoints: [
      'Select the open-source work you want to track',
      'Manage your personal issue and PR statuses',
      'Review your tracked contribution activity',
    ],
    relationship:
      'GitKraken already offers cross-repository visibility. The Workbench focuses specifically on organizing selected open-source contributions.',
    reference: 'GitKraken Launchpad documentation',
    referenceUrl: 'https://www.gitkraken.com/features/launchpad',
  },
];

export default function CompetitivePositioning() {
  const [selectedId, setSelectedId] = useState('github');

  const selected =
    comparisons.find((platform) => platform.id === selectedId) ??
    comparisons[0];

  const SelectedIcon = selected.icon;

  return (
    <section
      id="positioning"
      aria-labelledby="positioning-heading"
      className="border-b border-[#b99a70]/70 px-5 py-14 sm:px-8 lg:px-10 lg:py-20"
      style={{
        backgroundImage: "url('/artwork/parchment-texture.png')",
        backgroundSize: 'cover',
        backgroundPosition: 'center',
      }}
    >
      <div className="mx-auto max-w-7xl">
        {/* Introduction */}
        <div className="mb-8 max-w-3xl">
          <p className="font-sans text-xs font-bold uppercase tracking-[0.18em] text-[#665337]">
            Different tools, different roles
          </p>

          <h2
            id="positioning-heading"
            className="mt-3 font-serif text-3xl font-bold leading-tight text-[#382719] sm:text-4xl"
          >
            Your tools. Your contributions.
            <span className="block text-[#596340]">One focused workspace.</span>
          </h2>

          <p className="mt-3 max-w-2xl font-sans text-sm leading-6 text-[#59432d] sm:text-base">
            See how the Workbench fits alongside the tools you already use.
          </p>
        </div>

        {/* Platform selector */}
        <div
          className="rounded-xl border border-[#b99a7d] p-4 shadow-[0_4px_12px_rgba(73,51,33,0.07)] sm:p-5"
          style={{
            backgroundImage: "url('/artwork/parchment-light.png')",
            backgroundSize: 'cover',
            backgroundPosition: 'center',
          }}
        >
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-serif text-lg font-bold text-[#382719]">
              Explore a platform
            </h3>

            <p className="font-sans text-xs text-[#66513a]">
              Select to compare
            </p>
          </div>

          <div
            className="grid grid-cols-1 gap-3 sm:grid-cols-3"
            role="group"
            aria-label="Select a platform to compare"
          >
            {comparisons.map((platform) => {
              const Icon = platform.icon;
              const isSelected = selectedId === platform.id;

              return (
                <button
                  key={platform.id}
                  type="button"
                  onClick={() => setSelectedId(platform.id)}
                  aria-pressed={isSelected}
                  className={`group flex min-h-[64px] w-full items-center gap-3 rounded-xl border px-4 py-3 text-left font-sans transition-all duration-200 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#596340] ${
                    isSelected
                      ? 'translate-y-[-2px] border-[#53613d] bg-gradient-to-b from-[#788653] to-[#53613d] text-[#fff8e9] shadow-[0_4px_0_#414d30,0_7px_13px_rgba(73,51,33,0.17)] hover:shadow-[0_5px_0_#414d30,0_10px_17px_rgba(73,51,33,0.20)] active:translate-y-[2px] active:shadow-[0_1px_0_#414d30]'
                      : 'border-[#b99a70] bg-gradient-to-b from-[#fff8e9] to-[#ead9b8] text-[#493321] shadow-[0_3px_0_#c4a77c,0_5px_10px_rgba(73,51,33,0.08)] hover:-translate-y-0.5 hover:border-[#96764d] hover:shadow-[0_4px_0_#b99a70,0_8px_14px_rgba(73,51,33,0.12)] active:translate-y-[2px] active:shadow-[0_1px_0_#b99a70]'
                  }`}
                >
                  <span
                    className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border ${
                      isSelected
                        ? 'border-[#a8b18a]/60 bg-[#fff8e9]/15'
                        : 'border-[#c9ad7d] bg-[#f8eedb]'
                    }`}
                  >
                    <Icon
                      size={21}
                      strokeWidth={1.8}
                      className={
                        isSelected ? 'text-[#fff8e9]' : 'text-[#596340]'
                      }
                    />
                  </span>

                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-bold">
                      {platform.title}
                    </span>
                    <span
                      className={`mt-0.5 block text-xs leading-5 ${
                        isSelected ? 'text-[#f5ecd8]' : 'text-[#66513a]'
                      }`}
                    >
                      {platform.subtitle}
                    </span>
                  </span>

                  {isSelected && (
                    <Check
                      size={19}
                      strokeWidth={2.5}
                      className="shrink-0 text-[#fff8e9]"
                    />
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Dynamic comparison */}
        <div
          aria-live="polite"
          className="mt-5 overflow-hidden rounded-xl border border-[#b99a7d] shadow-[0_5px_16px_rgba(73,51,33,0.08)]"
          style={{
            backgroundImage: "url('/artwork/parchment-light.png')",
            backgroundSize: 'cover',
            backgroundPosition: 'center',
          }}
        >
          {/* Comparison heading */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#c9ad7d]/70 bg-[#eadcc0]/60 px-5 py-4 sm:px-7">
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-lg border border-[#c9ad7d] bg-[#f8eedb]">
                <SelectedIcon
                  size={21}
                  strokeWidth={1.8}
                  className="text-[#596340]"
                />
              </span>

              <div>
                <p className="font-sans text-xs font-semibold uppercase tracking-[0.12em] text-[#796044]">
                  Platform comparison
                </p>
                <h3 className="font-serif text-xl font-bold text-[#382719]">
                  {selected.title}
                </h3>
              </div>
            </div>

            <span className="rounded-full border border-[#c9ad7d] bg-[#f8eedb] px-3 py-1.5 font-sans text-xs font-semibold text-[#665337]">
              Selected platform
            </span>
          </div>

          {/* Two comparison columns */}
          <div className="grid md:grid-cols-2">
            {/* Platform side */}
            <div className="border-b border-[#c9ad7d]/70 p-5 sm:p-7 md:border-b-0 md:border-r">
              <div className="flex items-center gap-2">
                <span className="h-2 w-2 rounded-full bg-[#98774d]" />
                <p className="font-sans text-xs font-bold uppercase tracking-[0.14em] text-[#796044]">
                  {selected.title}
                </p>
              </div>

              <h4 className="mt-3 font-serif text-xl font-bold text-[#382719]">
                What it does
              </h4>

              <p className="mt-2 font-sans text-sm leading-6 text-[#59432d]">
                {selected.description}
              </p>

              <ul className="mt-5 space-y-3">
                {selected.capabilities.map((capability) => (
                  <li
                    key={capability}
                    className="flex items-start gap-2.5 font-sans text-sm leading-5 text-[#493d2c]"
                  >
                    <Check
                      size={16}
                      strokeWidth={2.5}
                      className="mt-0.5 shrink-0 text-[#796044]"
                    />
                    {capability}
                  </li>
                ))}
              </ul>

              <a
                href={selected.referenceUrl}
                target="_blank"
                rel="noreferrer"
                className="mt-6 inline-flex min-h-10 items-center gap-2 font-sans text-xs font-semibold text-[#596340] underline decoration-[#9b956d] underline-offset-4 transition-colors hover:text-[#382719] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#596340]"
              >
                {selected.reference}
                <ArrowRight size={14} />
              </a>
            </div>

            {/* Workbench side */}
            <div className="bg-[#e8e8d4]/55 p-5 sm:p-7">
              <div className="flex items-center gap-2">
                <span className="h-2 w-2 rounded-full bg-[#68734d]" />
                <p className="font-sans text-xs font-bold uppercase tracking-[0.14em] text-[#596340]">
                  OSS Contribution Workbench
                </p>
              </div>

              <div className="mt-3 flex items-center gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[#a5a17a] bg-[#f5f1df]">
                  <Layers3
                    size={21}
                    strokeWidth={1.8}
                    className="text-[#596340]"
                  />
                </span>

                <h4 className="font-serif text-xl font-bold text-[#382719]">
                  {selected.workbenchTitle}
                </h4>
              </div>

              <p className="mt-3 font-sans text-sm leading-6 text-[#493d2c]">
                {selected.workbenchDescription}
              </p>

              <ul className="mt-5 space-y-3">
                {selected.workbenchPoints.map((point, index) => {
                  const icons = [Check, ListChecks, Activity];
                  const Icon = icons[index];

                  return (
                    <li
                      key={point}
                      className="flex items-start gap-2.5 font-sans text-sm leading-5 text-[#493d2c]"
                    >
                      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-[#b9b58e] bg-[#f5f1df]">
                        <Icon
                          size={14}
                          strokeWidth={2}
                          className="text-[#596340]"
                        />
                      </span>
                      {point}
                    </li>
                  );
                })}
              </ul>
            </div>
          </div>

          {/* Relationship statement */}
          <div className="border-t border-[#c9ad7d]/70 px-5 py-4 sm:px-7">
            <p className="font-sans text-sm leading-6 text-[#59432d]">
              <span className="font-semibold text-[#493321]">
                How they work together:
              </span>{' '}
              {selected.relationship}
            </p>
          </div>
        </div>

        {/* Closing statement */}
        <div className="mt-7 text-center">
          <p className="font-serif text-xl font-bold text-[#382719] sm:text-2xl">
            Contribute on your platforms.
            <span className="text-[#596340]">
              {' '}
              Stay organized with the Workbench.
            </span>
          </p>
        </div>
      </div>
    </section>
  );
}
