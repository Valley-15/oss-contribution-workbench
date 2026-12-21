# OSS Contribution Workbench — Product Positioning & Competitive Research

**Status:** Phase 1 deliverable  
**Prepared:** 19 December 2026  
**Purpose:** Establish accurate product positioning, audience, messaging, vocabulary, feature descriptions, and competitive context for the public homepage and launch materials.

---

## 1. Executive positioning

The OSS Contribution Workbench is a focused workspace for individual open-source contributors to organize and manage the repositories, issues, and pull requests they choose to follow across GitHub and GitLab.

It is not intended to replace GitHub, GitLab, GitKraken, or full project-management systems. Its purpose is to give contributors a dedicated place to select relevant work, organize it, manage their personal workflow, and understand their contribution activity.

**Core positioning statement**

> A focused workspace that helps open-source contributors organize the work they choose to follow.

**Primary product promise**

> Keep the open-source repositories, issues, and pull requests that matter to you organized in one place.

**Product philosophy**

> The user determines what matters. The application provides organization.

The product should optimize for relevant information and meaningful user control—not the quantity of activity displayed.

## 2. Target audience

### Primary audience

Individual open-source contributors who participate in multiple repositories, particularly across GitHub and GitLab, and want a dedicated place to organize their contribution activity.

### Representative users

- Students and early-career developers contributing to open-source projects.
- Developers contributing to several repositories.
- Contributors who want to keep selected issues and pull requests organized.
- Contributors who want to manage their own progress across different projects.
- Contributors who prefer a focused personal workspace rather than relying on several separate provider interfaces.

The product should not be positioned exclusively for students, beginners, professional developers, or teams. The central need can arise at different experience levels.

### Not the primary audience

The product is not primarily positioned as:

- A team project-management suite.
- A replacement for GitHub or GitLab.
- A Git client or IDE.
- An enterprise engineering productivity or team-performance analytics platform.

## 3. Core user problem

Open-source contributors can work across multiple repositories and platforms. Their relevant repositories, issues, pull requests, and personal progress can become scattered across different interfaces.

The problem is not simply a lack of information. It can also be too much information.

A contributor needs to distinguish:

- Which repositories they want to follow.
- Which issues and pull requests are relevant to them.
- What they are currently working on.
- What they have completed.
- What they want to revisit later.

Automatically importing every issue or pull request associated with a person's account is not necessarily the right solution. It can introduce unrelated, stale, or low-priority activity and create more noise.

The Workbench's user-controlled tracking model lets contributors decide what belongs in their workspace. The application organizes and synchronizes the selected items; it does not decide which work is important on the user's behalf.

## 4. Differentiation

### Main differentiator

**A focused, user-controlled contribution workspace with personal workflow management across supported GitHub and GitLab repositories.**

The differentiator is the combination of:

1. Explicit tracking of repositories, issues, and pull requests selected by the user.
2. A dedicated personal workspace for those selected items.
3. Personal workflow statuses that are distinct from provider-reported issue or pull-request states.
4. A contribution overview and analytics experience within the application.
5. Background synchronization and webhook processing to keep tracked information updated.

This is a positioning distinction, not a claim that every individual capability is unique.

### What the product does not claim

- It does not claim to be the first or only cross-provider issue/PR dashboard.
- It does not claim that GitHub or GitLab lack issue tracking, PR/MR dashboards, project boards, or analytics.
- It does not claim to replace GitHub Projects, GitLab issue boards, or GitKraken Launchpad.
- It does not claim to import or discover every contribution a user has ever made.
- It does not claim enterprise-grade team productivity analytics.

## 5. Homepage headline and subheading

### Recommended final headline

# Your open-source work, in one focused workspace.

### Recommended subheading

Choose the repositories, issues, and pull requests you want to follow across GitHub and GitLab. Organize your personal workflow and keep track of your contribution activity—all without the noise of everything else.

### Primary call to action

**Get started**

### Secondary call to action

**Explore the project** (link to the public GitHub repository)

### Supporting message

You choose what to track. The Workbench helps you keep it organized.

### Why this messaging

- “Your open-source work” speaks to the contributor's activity rather than competing with code-hosting platforms.
- “Focused workspace” communicates the product's purpose without claiming to be an all-in-one platform.
- “Choose” makes user autonomy explicit.
- “Across GitHub and GitLab” names the supported providers.
- “Without the noise” expresses the problem being solved without criticizing or misrepresenting other products.

## 6. Consistent product vocabulary

Use these terms consistently across the homepage, interface, documentation, demo, and launch posts.

| Term                     | Meaning and usage                                                                                                                                             |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Workspace                | The user's personal OSS Contribution Workbench environment. Avoid using it as a vague synonym for a repository.                                               |
| Track / Tracking         | Explicitly add a repository, issue, or pull request to the user's Workbench so it can be organized there.                                                     |
| Tracked repository       | A repository the user has chosen to add.                                                                                                                      |
| Tracked issue            | An issue the user has chosen to follow in the Workbench.                                                                                                      |
| Tracked pull request     | A pull request the user has chosen to follow in the Workbench.                                                                                                |
| Synchronize / Sync       | Retrieve or update provider information for items already tracked. Do not use “sync” as a synonym for “track.”                                                |
| Personal workflow status | The user's own progress label for a tracked item.                                                                                                             |
| Provider status          | The actual state reported by GitHub or GitLab, such as open, closed, merged, or review state where applicable.                                                |
| Contribution activity    | Activity represented by the application's tracked contribution data and analytics. Avoid implying that it is a complete account-wide history unless verified. |
| Connected account        | A GitHub or GitLab account the user has authorized for the relevant integration.                                                                              |

### Important distinction: tracking versus automatic discovery

Prefer:

- “Choose the repositories you want to track.”
- “Add the issues and pull requests you want to follow.”
- “Your selected work, organized in one place.”

Avoid:

- “We automatically collect all your contributions.”
- “See every issue and PR associated with your account.”
- “Never miss anything happening across GitHub and GitLab.”

Those statements imply a broader automatic discovery and monitoring product than the intended user-controlled tracking experience.

### Important distinction: personal status versus provider status

Explain personal workflow status as the contributor's own way of organizing work. Do not imply that changing a personal Workbench status changes the actual GitHub issue or GitLab issue/MR state.

## 7. Feature descriptions

The following descriptions reflect the application functionality reviewed during Phase 1. Keep public descriptions within these boundaries.

### Dashboard

A central overview of tracked repositories, active issues, pull requests, and recent contribution activity.

### Repository tracking

Add and manage the GitHub and GitLab repositories you want to follow. View repository details and the associated tracked work.

### Issue tracking

Track selected issues from supported repositories, organize their personal progress, and keep their provider information synchronized.

### Pull-request tracking

Track selected pull requests across supported providers, view their details, and manage your personal workflow separately from the provider's pull-request and review state.

### Personal workflow management

Organize tracked issues and pull requests using personal statuses. These statuses help you manage your own progress and do not replace the status maintained by GitHub or GitLab.

### Contribution analytics

View contribution and repository activity represented by the data available in your Workbench. Do not describe this as a complete account-wide contribution history or an enterprise team-performance analytics suite.

### Background synchronization

The application uses background synchronization and webhook processing to update tracked information. Avoid promising instantaneous or real-time updates unless a specific flow has been verified to provide them.

### GitHub and GitLab integrations

Connect supported GitHub and GitLab accounts to work with repositories, issues, and pull requests from those providers in the Workbench.

### Authentication and account settings

Users can register and sign in, use supported OAuth integrations, manage account settings, and change their password. Only advertise individual authentication methods and flows that remain enabled and functional in the deployed product.

## 8. Competitive research

Research was based primarily on official product documentation and feature pages. Competitor features can change; re-check current documentation before publishing detailed plan or availability comparisons.

### GitHub

GitHub provides:

- Issues and pull requests with filters for created, assigned, and mentioned items.
- A pull-request dashboard with personal views such as authored by me, assigned to me, and involves me.
- GitHub Projects with table, board, and roadmap layouts, custom fields, charts, filtering, grouping, and automation.

**Positioning implication:** Do not claim GitHub lacks personal issue/PR tracking, dashboards, project boards, or workflow organization. The Workbench's distinction is its dedicated user-selected tracking workspace across its supported providers, with its own personal workflow and contribution overview.

Official references:

- GitHub Projects: https://docs.github.com/en/issues/planning-and-tracking-with-projects/learning-about-projects/about-projects
- GitHub issue and PR filtering: https://docs.github.com/en/issues/tracking-your-work-with-issues/using-issues/filtering-and-searching-issues-and-pull-requests
- GitHub pull-request dashboard announcement: https://blog.github.com/changelog/2026-03-26-new-pull-requests-dashboard-is-in-public-preview/

### GitLab

GitLab provides:

- Issues and merge requests as part of its development workflow.
- Issue boards with customizable lists and workflow stages.
- A merge-request homepage with active, merged, and search views.
- Contributor, contribution, merge-request, and other analytics, with feature availability varying by analytics type and subscription tier.

**Positioning implication:** Do not claim GitLab lacks issue tracking, merge-request dashboards, workflow boards, or contribution analytics. The Workbench brings selected information from supported GitHub and GitLab repositories into a separate personal workspace. Avoid broad statements about all GitLab analytics being paid: availability differs by feature.

Official references:

- GitLab issues: https://docs.gitlab.com/user/project/issues/
- GitLab issue boards: https://docs.gitlab.com/user/project/issue_board/
- GitLab merge-request homepage: https://docs.gitlab.com/user/project/merge_requests/homepage/
- GitLab contribution analytics: https://docs.gitlab.com/user/group/contribution_analytics/
- GitLab merge-request analytics: https://docs.gitlab.com/user/analytics/merge_request_analytics/
- GitLab analytics overview: https://docs.gitlab.com/user/analytics/

### GitKraken

GitKraken Launchpad is the closest overlap identified in this research. Its documented capabilities include:

- A unified view of issues and pull requests across connected repositories and providers.
- Workspace-based repository grouping.
- Filtering, pinning, snoozing, and saved views.
- Integrations extending beyond GitHub and GitLab.

**Positioning implication:** Acknowledge the overlap. Do not claim the Workbench is the only cross-provider dashboard or that GitKraken cannot organize selected work. Position the Workbench around its focused open-source contributor use case, explicit tracking model, personal workflow, and contribution overview—not as a superior replacement for GitKraken.

Official references:

- GitKraken Launchpad: https://www.gitkraken.com/features/launchpad
- GitKraken Launchpad documentation: https://help.gitkraken.com/gitkraken-desktop/gitkraken-launchpad/
- GitKraken.dev support and feature overview: https://help.gitkraken.com/gk-dev/gk-dev-home/

### Competitive comparison

| Capability                                | GitHub                                        | GitLab                             | GitKraken Launchpad                              | OSS Contribution Workbench                                |
| ----------------------------------------- | --------------------------------------------- | ---------------------------------- | ------------------------------------------------ | --------------------------------------------------------- |
| Native issue and PR/MR workflows          | Yes                                           | Yes                                | Integrates with providers and issue trackers     | Tracks selected provider issues and PRs                   |
| Project/board management                  | GitHub Projects                               | GitLab issue boards and work items | Workspaces, filters and views                    | Personal organization of tracked contribution work        |
| Cross-provider issue/PR overview          | Primarily GitHub ecosystem                    | Primarily GitLab ecosystem         | Yes, multiple integrations                       | GitHub and GitLab                                         |
| User-selected work organization           | Yes                                           | Yes                                | Yes                                              | Yes                                                       |
| Personal workflow status in the Workbench | Not applicable                                | Not applicable                     | Has its own triage and organization capabilities | Dedicated personal workflow statuses                      |
| Contribution overview/analytics           | GitHub profile and project-level capabilities | Multiple analytics features        | Product and integration dependent                | Application-level contribution analytics for tracked data |

This is a high-level positioning comparison, not a complete feature-by-feature audit or plan comparison. It does not imply that any competitor lacks a capability simply because the table describes a different product emphasis.

## 9. Claims that require qualification

| Potential claim                                       | Guidance                                                                                                                             |
| ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| “Track GitHub and GitLab contributions in one place.” | Acceptable if the surrounding copy makes clear that users choose what to track.                                                      |
| “All your contributions in one place.”                | Avoid. It implies complete automatic discovery of account-wide activity.                                                             |
| “Real-time synchronization.”                          | Avoid unless the exact behavior and latency are verified. Prefer “background synchronization” or “keep tracked information updated.” |
| “Never miss a PR or issue.”                           | Avoid. The product is based on user-selected tracking, not guaranteed account-wide monitoring.                                       |
| “The only cross-platform contribution dashboard.”     | Avoid. GitKraken Launchpad has overlapping cross-provider capabilities.                                                              |
| “A replacement for GitHub/GitLab.”                    | Avoid. The Workbench complements provider platforms.                                                                                 |
| “Advanced analytics.”                                 | Qualify the exact metrics and data included. Do not imply enterprise team analytics.                                                 |
| “Supports every Git provider.”                        | Avoid. The supported providers in the reviewed application are GitHub and GitLab.                                                    |
| “Secure by design” or “100% secure.”                  | Avoid absolute guarantees. Describe concrete security practices only when verified in the deployed product.                          |
| “Free forever.”                                       | Do not promise this unless the product's long-term pricing and hosting economics are established.                                    |
| “Works instantly.”                                    | Avoid unless performance and availability support the claim.                                                                         |
| “Your data is always up to date.”                     | Avoid absolute guarantees. Explain synchronization behavior accurately.                                                              |

## 10. UX and product principles for messaging

The product's public messaging should reflect these principles:

1. **Autonomy:** Users decide which repositories, issues, and pull requests matter to them.
2. **Relevance:** Optimize for selected, useful information rather than importing everything.
3. **Clarity:** Use familiar language and explain functionality in manageable sections.
4. **Recognition:** Show repository context, item titles, and personal statuses rather than making users remember them.
5. **Progressive disclosure:** Introduce advanced details when they become relevant.
6. **Feedback:** Communicate synchronization and user-action outcomes clearly.
7. **Transparency:** Explain integrations and data access honestly.
8. **Ethical retention:** Earn repeat use through genuine usefulness, not artificial urgency, streaks, or notification pressure.

## 11. Messaging examples

### Short description

A personal workspace for tracking and organizing the open-source repositories, issues, and pull requests you choose to follow across GitHub and GitLab.

### One-sentence pitch

The OSS Contribution Workbench helps open-source contributors organize selected repositories, issues, and pull requests and manage their personal contribution workflow in one focused workspace.

### Short promotional description

Choose what matters to you, keep your open-source work organized, and follow your contribution progress across GitHub and GitLab.

### Suggested feature-section introduction

Everything you choose to follow, organized in one workspace.

Track selected repositories, keep relevant issues and pull requests close, manage your personal workflow, and understand your contribution activity without switching between disconnected lists.

## 12. Homepage messaging structure

Recommended order for the public homepage:

1. **Hero:** Final headline, subheading, primary CTA, secondary repository link, and genuine application screenshot.
2. **Problem:** Explain the scattered-work and information-overload problem.
3. **Product approach:** Emphasize that contributors choose what to track.
4. **Core features:** Repository tracking, issue tracking, pull-request tracking, personal workflow, dashboard, analytics, and provider integrations.
5. **How it works:** Connect a provider, choose a repository, track relevant issues/PRs, manage progress.
6. **Product screenshots:** Show real application screens, not invented interface concepts.
7. **Trust and transparency:** Explain supported providers and synchronization behavior accurately.
8. **Final CTA:** Invite users to try the application or inspect the public repository.
9. **Footer:** Include project/repository links, documentation, “Report an issue,” and “Support this project” where appropriate.

## 13. Decisions to preserve

- The product is a focused personal open-source contributor workspace.
- User-controlled tracking is central to the product identity.
- The application organizes selected work; it does not decide what matters to the user.
- GitHub and GitLab are the currently supported providers.
- The product complements existing provider platforms.
- Do not market the product as an all-in-one project-management platform or GitHub/GitLab replacement.
- Do not claim unique cross-provider dashboard functionality.
- Preserve the existing Renaissance/parchment visual identity in the application.
- Public claims must reflect implemented, deployed functionality.
- Do not introduce features or future roadmap items into current feature descriptions.

---

## Sources and research notes

All competitor descriptions above are based on the official documentation and product pages linked in Section 8. The comparison is intentionally conservative: product features overlap, product plans change, and the Workbench should not make exclusivity claims.

**Internal product basis:** Phase 1 review of the OSS Contribution Workbench repository and implemented frontend/backend functionality, completed before this document was prepared. This document describes the reviewed application and should be checked against the deployed version before public release.
