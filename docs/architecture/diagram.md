# OSS Contribution Workbench — Architecture Diagram

## High-Level Application Architecture

This diagram illustrates the main application components, infrastructure dependencies, external integrations, and communication paths.

```mermaid
flowchart TD
    User([User])

    subgraph Application["OSS Contribution Workbench"]
        Frontend["Next.js Frontend"]

        subgraph Backend["Express Backend"]
            API["REST API"]
            Auth["Authentication and Authorization"]
            Sync["Background Synchronization"]
            Webhooks["Webhook Processing"]
        end

        PostgreSQL[("PostgreSQL")]
        Redis[("Redis")]
    end

    subgraph External["External Services"]
        GitHub["GitHub"]
        GitLab["GitLab"]
        Google["Google Identity"]
        SMTP["SMTP Email Service"]
    end

    User --> Frontend

    Frontend <-->|"API requests"| API
    API --> Auth

    Auth <-->|"Application data and sessions"| PostgreSQL
    API <-->|"Rate-limit counters"| Redis

    API <-->|"Provider API and OAuth"| GitHub
    API <-->|"Provider API and OAuth"| GitLab

    Frontend <-->|"Google Sign-In"| Google
    Auth -->|"Identity token validation"| Google

    API -->|"Password-reset email"| SMTP

    Sync <-->|"Job records"| PostgreSQL
    Sync <-->|"Provider synchronization"| GitHub
    Sync <-->|"Provider synchronization"| GitLab

    GitHub -->|"Webhook events"| Webhooks
    GitLab -->|"Webhook events"| Webhooks
    Webhooks -->|"Verified event processing"| PostgreSQL
```

## Component Responsibilities

| Component                        | Responsibility                                                  |
| -------------------------------- | --------------------------------------------------------------- |
| Next.js Frontend                 | User interface and communication with the backend               |
| Express Backend                  | Application logic and API endpoints                             |
| Authentication and Authorization | User identity, session validation and resource access control   |
| PostgreSQL                       | Application data, sessions and synchronization job records      |
| Redis                            | Shared API rate-limit storage                                   |
| GitHub                           | Repository, issue and pull request integration                  |
| GitLab                           | Repository and contribution integration                         |
| Google Identity                  | Google Sign-In                                                  |
| SMTP                             | Password-reset email delivery                                   |
| Background Synchronization       | Scheduled provider synchronization and job processing           |
| Webhook Processing               | Verification and processing of GitHub and GitLab webhook events |

## Notes

- PostgreSQL is the primary persistent application database.
- Redis is used for shared rate-limit storage, not as the primary application database or synchronization job queue.
- Authentication and authorization are enforced by the backend.
- Background synchronization uses persisted job records in PostgreSQL.
- GitHub and GitLab webhook requests are verified before event processing.
- The diagram represents the overall architecture. Not every request passes through every component.
