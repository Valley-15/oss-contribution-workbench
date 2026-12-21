# API Reference

This document describes the HTTP API used by OSS Contribution Workbench.

It covers authentication, account management, repository tracking, issue tracking, pull-request tracking, analytics, activities, and provider webhooks.

## Table of Contents

- [Overview](#overview)
- [Base URLs](#base-urls)
- [Authentication and Sessions](#authentication-and-sessions)
- [CSRF Protection](#csrf-protection)
- [Common Error Responses](#common-error-responses)
- [Health](#health)
- [Authentication and Account Management](#authentication-and-account-management)
- [Repository Endpoints](#repository-endpoints)
- [Issue Endpoints](#issue-endpoints)
- [Pull Request Endpoints](#pull-request-endpoints)
- [Analytics](#analytics)
- [Activities](#activities)
- [Provider Webhooks](#provider-webhooks)
- [Pagination and Filtering](#pagination-and-filtering)
- [Rate Limits](#rate-limits)

## Overview

The backend provides a versioned REST API for the OSS Contribution Workbench frontend.

The API uses:

- HTTP methods and JSON request/response bodies.
- Session-based authentication.
- PostgreSQL-backed session storage.
- Request validation using Zod.
- CSRF protection for state-changing application API requests.
- GitHub and GitLab integrations.

The application API is intended for use by the Workbench frontend. It is not currently documented as a separate, stable third-party developer API.

## Base URLs

### Application API

```text
/api/v1
```

### Provider Webhooks

```text
/api/webhooks
```

### Production backend

```text
https://oss-contribution-workbench.onrender.com
```

For local development, the backend normally runs at:

```text
http://localhost:3001
```

The production frontend is:

```text
https://oss-contribution-workbench.vercel.app
```

## Authentication and Sessions

The application uses server-side session authentication rather than bearer tokens.

After successful login or Google authentication, the backend creates an authenticated session and returns an HTTP-only session cookie.

### Session cookie

| Property    | Configuration         |
| ----------- | --------------------- |
| Cookie name | `oss.sid`             |
| HTTP-only   | Enabled               |
| SameSite    | `Lax`                 |
| Secure      | Enabled in production |
| Maximum age | 7 days                |
| Storage     | PostgreSQL            |

### Authenticated requests

Requests to protected endpoints must include the session cookie.

For browser-based requests, credentials must be included so that the browser sends the session cookie.

Example:

```javascript
fetch('/api/v1/auth/me', {
  method: 'GET',
  credentials: 'include',
});
```

Unauthenticated requests to protected endpoints return `401 Unauthorized`.

The API does not use a bearer-token authentication scheme.

## CSRF Protection

State-changing requests to `/api/v1` require an `Origin` header matching the configured frontend origin.

Protected HTTP methods:

- `POST`
- `PUT`
- `PATCH`
- `DELETE`

Requests with a missing or unapproved origin are rejected with:

```json
{
  "error": {
    "code": "CSRF_VALIDATION_FAILED",
    "message": "Request origin is not allowed"
  }
}
```

This protection applies to the application API. Provider webhook endpoints use their own authentication mechanisms.

## Common Error Responses

The API uses JSON error responses.

General error structure:

```json
{
  "error": {
    "code": "ERROR_CODE",
    "message": "Description of the error"
  }
}
```

Validation errors include additional details:

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Request validation failed",
    "details": [
      {
        "path": ["email"],
        "message": "Invalid email"
      }
    ]
  }
}
```

Common HTTP status codes:

| Status | Meaning                                                                           |
| ------ | --------------------------------------------------------------------------------- |
| `200`  | Request completed successfully                                                    |
| `201`  | Resource created successfully                                                     |
| `202`  | Request accepted for processing                                                   |
| `204`  | Request completed with no response body                                           |
| `400`  | Invalid request or validation failure                                             |
| `401`  | Authentication required or invalid credentials                                    |
| `403`  | Request not permitted                                                             |
| `404`  | Requested resource not found                                                      |
| `409`  | Resource conflict or incompatible state                                           |
| `422`  | Request could not be processed because required information could not be verified |
| `429`  | Rate limit exceeded                                                               |
| `500`  | Internal server error                                                             |
| `502`  | Upstream provider or response error                                               |

Malformed JSON request bodies return `400 Bad Request` with the error code `INVALID_JSON`.

Unexpected server errors return `500 Internal Server Error`.

## Health

### Check backend health

```http
GET /api/v1/health
```

Authentication: Not required.

Successful response:

```json
{
  "status": "ok"
}
```

## Authentication and Account Management

All paths in this section are relative to:

```text
/api/v1/auth
```

### Register

```http
POST /register
```

Authentication: Not required.

Request body:

```json
{
  "name": "Example User",
  "email": "user@example.com",
  "password": "your-secure-password"
}
```

Validation:

- `name`: 2–100 characters.
- `email`: Valid email address.
- `password`: 12–128 characters.

Successful response: `201 Created`

```json
{
  "message": "Registration successful",
  "user": {
    "id": "user-uuid",
    "name": "Example User",
    "email": "user@example.com",
    "createdAt": "2026-12-21T10:00:00.000Z"
  }
}
```

Possible errors:

- `409 EMAIL_ALREADY_EXISTS`

### Login

```http
POST /login
```

Authentication: Not required.

Request body:

```json
{
  "email": "user@example.com",
  "password": "your-password"
}
```

Successful response: `200 OK`

```json
{
  "message": "Login successful",
  "user": {
    "id": "user-uuid",
    "name": "Example User",
    "email": "user@example.com"
  }
}
```

A successful login establishes a session and sets the session cookie.

Possible errors:

- `401 INVALID_CREDENTIALS`

### Create Google sign-in nonce

```http
GET /google/nonce
```

Authentication: Not required.

Creates a short-lived nonce for Google authentication.

Successful response: `200 OK`

```json
{
  "nonce": "generated-nonce"
}
```

The nonce expires after five minutes and is single-use.

### Google sign-in

```http
POST /google
```

Authentication: Not required.

Request body:

```json
{
  "idToken": "google-id-token"
}
```

Successful response: `200 OK`

```json
{
  "message": "Google login successful",
  "user": {
    "id": "user-uuid",
    "name": "Example User",
    "email": "user@example.com"
  }
}
```

Google sign-in requires a valid nonce obtained from `/google/nonce`.

Possible errors:

- `400 GOOGLE_NONCE_MISSING`
- `401 INVALID_GOOGLE_TOKEN`
- `409 GOOGLE_ACCOUNT_LINK_REQUIRED`
- `409 GOOGLE_ACCOUNT_LINK_CONFLICT`

### Get current user

```http
GET /me
```

Authentication: Required.

Successful response: `200 OK`

```json
{
  "user": {
    "id": "user-uuid",
    "name": "Example User",
    "email": "user@example.com",
    "createdAt": "2026-12-21T10:00:00.000Z"
  }
}
```

### Update profile

```http
PATCH /me
```

Authentication: Required.

Request body:

```json
{
  "name": "Updated Name"
}
```

Validation:

- `name`: 2–100 characters.

Successful response: `200 OK`

```json
{
  "message": "Profile updated successfully",
  "user": {
    "id": "user-uuid",
    "name": "Updated Name",
    "email": "user@example.com",
    "createdAt": "2026-12-21T10:00:00.000Z"
  }
}
```

### Logout

```http
POST /logout
```

Authentication: Required.

Destroys the current session and clears the session cookie.

Successful response: `200 OK`

```json
{
  "message": "Logout successful"
}
```

### Change password

```http
POST /change-password
```

Authentication: Required.

Request body:

```json
{
  "currentPassword": "current-password",
  "newPassword": "new-secure-password",
  "confirmPassword": "new-secure-password"
}
```

Validation:

- Current password must be provided.
- New password: 12–128 characters.
- Confirmation must match the new password.
- New password must differ from the current password.

Successful response: `200 OK`

```json
{
  "message": "Password changed successfully. Please log in again."
}
```

Changing the password invalidates existing sessions and requires the user to log in again.

### Request password reset

```http
POST /forgot-password
```

Authentication: Not required.

Request body:

```json
{
  "email": "user@example.com"
}
```

Successful response: `200 OK`

```json
{
  "message": "If an account exists with this email, a verification code will be sent."
}
```

The response does not disclose whether an account exists.

### Verify password-reset code

```http
POST /verify-reset-code
```

Authentication: Not required.

Request body:

```json
{
  "email": "user@example.com",
  "code": "123456"
}
```

Validation:

- Valid email address.
- Six-digit verification code.

Successful response: `200 OK`

```json
{
  "message": "Verification successful."
}
```

Possible error:

- `400 INVALID_OR_EXPIRED_CODE`

### Reset password

```http
POST /reset-password
```

Authentication: Not required.

Request body:

```json
{
  "email": "user@example.com",
  "code": "123456",
  "password": "new-secure-password",
  "confirmPassword": "new-secure-password"
}
```

Validation:

- Valid email address.
- Six-digit verification code.
- Password: 12–128 characters.
- Confirmation must match the password.

Successful response: `200 OK`

```json
{
  "message": "Your password has been reset successfully. Please log in again."
}
```

Possible error:

- `400 INVALID_OR_EXPIRED_CODE`

### Create Google account-linking nonce

```http
GET /google/link/nonce
```

Authentication: Required.

Successful response: `200 OK`

```json
{
  "nonce": "generated-nonce"
}
```

The nonce expires after five minutes and is single-use.

### Link Google account

```http
POST /google/link
```

Authentication: Required.

Request body:

```json
{
  "idToken": "google-id-token"
}
```

The Google account email must match the Workbench account email.

Successful response: `200 OK`

```json
{
  "message": "Google account connected successfully.",
  "connected": true
}
```

Possible errors:

- `400 GOOGLE_LINK_NONCE_MISSING`
- `401 INVALID_GOOGLE_TOKEN`
- `403 GOOGLE_EMAIL_MISMATCH`
- `409 GOOGLE_ALREADY_CONNECTED`
- `409 GOOGLE_ACCOUNT_IN_USE`

### Get Google connection

```http
GET /google/connection
```

Authentication: Required.

Successful response: `200 OK`

```json
{
  "connected": true,
  "hasPassword": true
}
```

### Disconnect Google account

```http
DELETE /google
```

Authentication: Required.

Successful response: `200 OK`

```json
{
  "message": "Google account disconnected successfully.",
  "connected": false
}
```

A password must be set before disconnecting Google.

Possible errors:

- `400 GOOGLE_NOT_CONNECTED`
- `400 GOOGLE_DISCONNECT_REQUIRES_PASSWORD`

### Connect GitHub

```http
GET /github/connect
```

Authentication: Required.

Starts the GitHub OAuth authorization flow and redirects the browser to GitHub.

### GitHub OAuth callback

```http
GET /github/callback
```

Authentication: The OAuth callback requires the existing authenticated session and valid OAuth state.

GitHub redirects to this endpoint after authorization.

The backend validates the OAuth state, exchanges the authorization code and stores the connected account.

The user is redirected to the frontend Settings page with a GitHub connection status.

### Get GitHub connection

```http
GET /github
```

Authentication: Required.

Successful response: `200 OK`

```json
{
  "connected": true,
  "connection": {
    "githubUserId": "provider-user-id",
    "username": "github-username",
    "scopes": [],
    "tokenExpiresAt": null,
    "createdAt": "2026-12-21T10:00:00.000Z",
    "updatedAt": "2026-12-21T10:00:00.000Z"
  }
}
```

The `connection` value is `null` when no GitHub account is connected.

### Disconnect GitHub

```http
DELETE /github
```

Authentication: Required.

Successful response: `200 OK`

```json
{
  "message": "GitHub account disconnected successfully."
}
```

### Connect GitLab

```http
GET /gitlab/connect
```

Authentication: Required.

Starts the GitLab OAuth authorization flow and redirects the browser to GitLab.

### GitLab OAuth callback

```http
GET /gitlab/callback
```

Authentication: The OAuth callback requires the existing authenticated session and valid OAuth state.

GitLab redirects to this endpoint after authorization.

The backend validates the OAuth state, exchanges the authorization code and stores the connected account.

The user is redirected to the frontend Settings page with a GitLab connection status.

### Get GitLab connection

```http
GET /gitlab
```

Authentication: Required.

Successful response: `200 OK`

```json
{
  "connected": true,
  "connection": {
    "gitlabUserId": "provider-user-id",
    "username": "gitlab-username",
    "scopes": [],
    "createdAt": "2026-12-21T10:00:00.000Z",
    "updatedAt": "2026-12-21T10:00:00.000Z"
  }
}
```

The `connection` value is `null` when no GitLab account is connected.

### Disconnect GitLab

```http
DELETE /gitlab
```

Authentication: Required.

Successful response: `200 OK`

```json
{
  "message": "GitLab account disconnected successfully."
}
```

## Repository Endpoints

All repository endpoints require authentication.

### List repositories

```http
GET /api/v1/repositories
```

Optional query parameters:

| Parameter | Description                                      |
| --------- | ------------------------------------------------ |
| `page`    | Page number, minimum 1                           |
| `limit`   | Number of records: 5, 10, 20 or 50               |
| `search`  | Search repository name, full name or description |

Without pagination parameters, the API returns all matching repositories.

Successful unpaginated response: `200 OK`

```json
{
  "repositories": []
}
```

When pagination is requested, the default page is 1 and the default limit is 5.

Paginated response:

```json
{
  "repositories": [],
  "pagination": {
    "page": 1,
    "limit": 5,
    "totalItems": 20,
    "totalPages": 4
  }
}
```

### Get repository

```http
GET /api/v1/repositories/:id
```

Authentication: Required.

The `id` parameter must be a UUID.

Successful response: `200 OK`

```json
{
  "repository": {}
}
```

Possible error:

- `404 REPOSITORY_NOT_FOUND`

### Create repository

```http
POST /api/v1/repositories
```

Authentication: Required.

Request body:

```json
{
  "platform": "GITHUB",
  "externalId": "123456",
  "name": "example-project",
  "fullName": "owner/example-project",
  "url": "https://github.com/owner/example-project",
  "description": "Example repository",
  "defaultBranch": "main"
}
```

Validation:

| Field           | Requirement                                 |
| --------------- | ------------------------------------------- |
| `platform`      | Required: `GITHUB` or `GITLAB`              |
| `externalId`    | Required, 1–100 characters                  |
| `name`          | Required, 1–100 characters                  |
| `fullName`      | Required, 1–200 characters                  |
| `url`           | Required valid URL, maximum 2048 characters |
| `description`   | Optional, nullable, maximum 2000 characters |
| `defaultBranch` | Optional, nullable, maximum 255 characters  |

Successful response: `201 Created`

```json
{
  "message": "Repository created successfully",
  "repository": {},
  "activity": {}
}
```

Possible error:

- `409 REPOSITORY_ALREADY_EXISTS`

### Update repository

```http
PATCH /api/v1/repositories/:id
```

Authentication: Required.

At least one field must be provided.

Request body:

```json
{
  "name": "updated-project-name",
  "description": "Updated description"
}
```

Supported fields are `name`, `fullName`, `url`, `description` and `defaultBranch`, using the same validation limits as repository creation.

Successful response: `200 OK`

```json
{
  "message": "Repository updated successfully",
  "repository": {}
}
```

Possible error:

- `404 REPOSITORY_NOT_FOUND`

### Delete repository

```http
DELETE /api/v1/repositories/:id
```

Authentication: Required.

Successful response: `204 No Content`.

Possible error:

- `404 REPOSITORY_NOT_FOUND`

### Synchronize repository

```http
POST /api/v1/repositories/:id/sync
```

Authentication: Required.

Synchronizes repository information with its provider.

Successful response: `200 OK`

```json
{
  "message": "Repository synchronized successfully",
  "repository": {}
}
```

## Issue Endpoints

All issue endpoints require authentication.

### List issues

```http
GET /api/v1/issues
```

Optional query parameters:

| Parameter        | Description                                |
| ---------------- | ------------------------------------------ |
| `page`           | Page number, minimum 1                     |
| `limit`          | Number of records: 5, 10, 20 or 50         |
| `search`         | Search issue title or repository full name |
| `platformStatus` | `OPEN` or `CLOSED`                         |
| `personalStatus` | `TODO`, `IN_PROGRESS` or `DONE`            |

Without pagination, search or filter parameters, the API returns all matching issues.

When pagination or filtering is requested, the default page is 1 and the default limit is 5.

Paginated response:

```json
{
  "issues": [],
  "pagination": {
    "page": 1,
    "limit": 5,
    "totalItems": 20,
    "totalPages": 4
  },
  "summary": {
    "tracked": 20,
    "active": 12,
    "completed": 8
  }
}
```

The summary counts cover all issues belonging to the authenticated user, not only the currently filtered results.

### Get issue

```http
GET /api/v1/issues/:id
```

Authentication: Required.

Successful response: `200 OK`

```json
{
  "issue": {}
}
```

Possible error:

- `404 ISSUE_NOT_FOUND`

### Track issue

```http
POST /api/v1/issues
```

Authentication: Required.

Request body:

```json
{
  "url": "https://github.com/owner/repository/issues/123"
}
```

Validation:

- `url` must be a valid URL.
- Maximum length: 2048 characters.

The repository must already be tracked in the user's workspace.

The connected GitHub or GitLab account is used to retrieve provider information.

Successful response: `201 Created`

```json
{
  "message": "Issue tracking started",
  "issue": {},
  "activity": {}
}
```

Possible errors:

- `400 INVALID_ISSUE_URL`
- `400 PULL_REQUEST_NOT_SUPPORTED`
- `404 REPOSITORY_NOT_FOUND`
- `404 PROVIDER_ISSUE_NOT_FOUND`
- `409 ISSUE_ALREADY_TRACKED`
- `409 GITHUB_NOT_CONNECTED`
- `409 GITLAB_NOT_CONNECTED`
- `409 GITHUB_REAUTH_REQUIRED`
- `409 GITLAB_REAUTH_REQUIRED`
- `403 GITHUB_ACCESS_DENIED`
- `403 GITLAB_ACCESS_DENIED`
- `429 PROVIDER_RATE_LIMITED`
- `502 PROVIDER_API_ERROR`

### Update issue

```http
PATCH /api/v1/issues/:id
```

Authentication: Required.

Request body:

```json
{
  "personalStatus": "IN_PROGRESS"
}
```

Allowed values:

- `TODO`
- `IN_PROGRESS`
- `DONE`

Successful response: `200 OK`

```json
{
  "message": "Issue updated",
  "issue": {},
  "activity": null
}
```

An activity record is included when the issue is marked as completed.

Possible error:

- `404 ISSUE_NOT_FOUND`

### Delete issue

```http
DELETE /api/v1/issues/:id
```

Authentication: Required.

Successful response: `204 No Content`.

Possible error:

- `404 ISSUE_NOT_FOUND`

### Synchronize issue

```http
POST /api/v1/issues/:id/sync
```

Authentication: Required.

Synchronizes the tracked issue with its provider.

Successful response: `200 OK`

```json
{
  "message": "Issue synchronized successfully.",
  "issue": {}
}
```

## Pull Request Endpoints

All pull-request endpoints require authentication.

### List pull requests

```http
GET /api/v1/pull-requests
```

Optional query parameters:

| Parameter        | Description                                                                   |
| ---------------- | ----------------------------------------------------------------------------- |
| `page`           | Page number, minimum 1                                                        |
| `limit`          | Number of records: 5, 10, 20 or 50                                            |
| `search`         | Search pull-request title or repository full name                             |
| `repositoryId`   | Filter by repository UUID                                                     |
| `platformStatus` | `OPEN`, `CLOSED` or `MERGED`                                                  |
| `reviewStatus`   | `PENDING`, `APPROVED`, `CHANGES_REQUESTED` or `COMMENTED`                     |
| `workflowStatus` | `TODO`, `IN_PROGRESS`, `IN_REVIEW`, `CHANGES_REQUESTED`, `MERGED` or `CLOSED` |

Default pagination:

- Page: `1`
- Limit: `10`

Successful response: `200 OK`

```json
{
  "pullRequests": [],
  "pagination": {
    "page": 1,
    "limit": 10,
    "total": 20,
    "totalPages": 2
  }
}
```

### List pull requests for a repository

```http
GET /api/v1/repositories/:repositoryId/pull-requests
```

Authentication: Required.

The `repositoryId` parameter must be a UUID.

Supports the same query filters and pagination as the general pull-request listing endpoint.

### Get pull request

```http
GET /api/v1/pull-requests/:id
```

Authentication: Required.

Successful response: `200 OK`

```json
{
  "pullRequest": {}
}
```

Possible error:

- `404 PULL_REQUEST_NOT_FOUND`

### Track pull request

```http
POST /api/v1/pull-requests
```

Authentication: Required.

Request body:

```json
{
  "url": "https://github.com/owner/repository/pull/123"
}
```

Validation:

- `url` must be a valid URL.
- Maximum length: 2048 characters.

The target repository must already be tracked.

The connected provider account must match the pull-request author. Users can only track pull requests created by their connected account.

Successful response: `201 Created`

```json
{
  "message": "Pull request tracked successfully.",
  "pullRequest": {},
  "activity": {}
}
```

Possible errors:

- `400 INVALID_PULL_REQUEST_URL`
- `400 UNSUPPORTED_PULL_REQUEST_PROVIDER`
- `404 REPOSITORY_NOT_TRACKED`
- `404 PROVIDER_PR_NOT_FOUND`
- `409 PULL_REQUEST_ALREADY_TRACKED`
- `409 GITHUB_NOT_CONNECTED`
- `409 GITLAB_NOT_CONNECTED`
- `403 PULL_REQUEST_NOT_OWNED`
- `401 GITHUB_AUTHENTICATION_FAILED`
- `401 GITLAB_AUTHENTICATION_FAILED`
- `422 PULL_REQUEST_AUTHOR_UNVERIFIED`
- `429 PROVIDER_RATE_LIMITED`
- `502 PROVIDER_API_ERROR`

### Update pull-request workflow

```http
PATCH /api/v1/pull-requests/:id/workflow
```

Authentication: Required.

Request body:

```json
{
  "workflowStatus": "IN_PROGRESS"
}
```

Allowed values:

- `TODO`
- `IN_PROGRESS`
- `IN_REVIEW`
- `CHANGES_REQUESTED`

Successful response: `200 OK`

```json
{
  "message": "Pull request workflow updated.",
  "pullRequest": {},
  "activity": {}
}
```

If the requested workflow status is already set, the API returns:

```json
{
  "message": "Workflow status is already up to date."
}
```

Merged or closed pull requests cannot have their workflow status changed.

Possible errors:

- `404 PULL_REQUEST_NOT_FOUND`
- `409 PULL_REQUEST_TERMINAL`

### Delete pull request

```http
DELETE /api/v1/pull-requests/:id
```

Authentication: Required.

Stops tracking the pull request in the Workbench. It does not delete the pull request from GitHub or GitLab.

Successful response: `204 No Content`.

Possible error:

- `404 PULL_REQUEST_NOT_FOUND`

### Synchronize pull request

```http
POST /api/v1/pull-requests/:id/sync
```

Authentication: Required.

Synchronizes pull-request information with its provider.

Successful response: `200 OK`

```json
{
  "message": "Pull request synchronized successfully.",
  "pullRequest": {}
}
```

## Analytics

### Get analytics

```http
GET /api/v1/analytics
```

Authentication: Required.

Returns repository, issue and pull-request statistics for the authenticated user.

Successful response: `200 OK`

```json
{
  "repositories": {
    "total": 10,
    "platformDistribution": [
      {
        "platform": "GITHUB",
        "count": 7
      },
      {
        "platform": "GITLAB",
        "count": 3
      }
    ]
  },
  "issues": {
    "total": 20,
    "statusDistribution": {
      "TODO": 8,
      "IN_PROGRESS": 7,
      "DONE": 5
    },
    "byRepository": []
  },
  "pullRequests": {
    "total": 12,
    "platformStatusDistribution": {
      "OPEN": 5,
      "MERGED": 5,
      "CLOSED": 2,
      "UNKNOWN": 0
    },
    "reviewStatusDistribution": {
      "PENDING": 4,
      "APPROVED": 5,
      "CHANGES_REQUESTED": 2,
      "COMMENTED": 1
    },
    "workflowStatusDistribution": {
      "TODO": 3,
      "IN_PROGRESS": 2,
      "IN_REVIEW": 2,
      "CHANGES_REQUESTED": 1,
      "MERGED": 3,
      "CLOSED": 1
    },
    "byRepository": []
  }
}
```

`platformDistribution` is `null` when the user has tracked repositories on only one platform or has no repositories.

The example values above are illustrative.

## Activities

All activity endpoints require authentication.

### List activities

```http
GET /api/v1/activities
```

Successful response: `200 OK`

```json
{
  "activities": []
}
```

Activities are returned in descending creation-date order.

This endpoint does not currently expose pagination or filtering query parameters.

### Get activity

```http
GET /api/v1/activities/:id
```

Authentication: Required.

The `id` parameter must be a UUID.

Successful response: `200 OK`

```json
{
  "activity": {}
}
```

Possible error:

- `404 ACTIVITY_NOT_FOUND`

## Provider Webhooks

Provider webhooks are separate from the authenticated application API.

They are public HTTP endpoints protected by provider-specific signature or token verification.

### GitHub webhook

```http
POST /api/webhooks/github
```

Authentication: GitHub webhook signature required.

Required headers:

| Header                | Description                |
| --------------------- | -------------------------- |
| `X-Hub-Signature-256` | HMAC SHA-256 signature     |
| `X-GitHub-Delivery`   | Unique delivery identifier |
| `X-GitHub-Event`      | GitHub event type          |

The signature is verified using `GITHUB_WEBHOOK_SECRET`.

Supported event types:

- `push`
- `repository`
- `issues`
- `pull_request`
- `pull_request_review`

The request body must be valid JSON and is received as the original raw request body.

Successful response: `202 Accepted`

```json
{
  "received": true,
  "duplicate": false
}
```

Duplicate delivery:

```json
{
  "received": true,
  "duplicate": true
}
```

Unsupported event types are acknowledged but ignored:

```json
{
  "received": true,
  "ignored": true,
  "reason": "Unsupported event type"
}
```

### GitLab webhook

```http
POST /api/webhooks/gitlab
```

Authentication: GitLab webhook token required.

Required headers:

| Header           | Description               |
| ---------------- | ------------------------- |
| `X-Gitlab-Token` | Configured webhook secret |
| `X-Gitlab-Event` | GitLab event type         |

The token is verified against `GITLAB_WEBHOOK_SECRET`.

Supported event types:

- `Push Hook`
- `Tag Push Hook`
- `Issue Hook`
- `Merge Request Hook`
- `Note Hook`

The delivery identifier is taken from `webhook-id`, `idempotency-key` or `x-gitlab-event-uuid` when supplied. Otherwise, the backend derives an identifier from the event type and raw request body.

Successful response: `202 Accepted`

```json
{
  "received": true,
  "duplicate": false
}
```

Unsupported event types are acknowledged but ignored:

```json
{
  "received": true,
  "ignored": true,
  "reason": "Unsupported event type"
}
```

### Webhook request requirements

- Request body must contain valid JSON.
- The body must be a JSON object.
- Maximum request body size: 1 MB.
- Invalid signatures or tokens are rejected.
- Unsupported event types are acknowledged without processing.
- Duplicate deliveries are handled to avoid duplicate delivery records.

## Pagination and Filtering

Pagination is supported by repository, issue and pull-request listing endpoints.

Allowed page sizes:

```text
5, 10, 20, 50
```

The `page` parameter must be an integer greater than or equal to 1.

| Resource      | Default behaviour                                                                           |
| ------------- | ------------------------------------------------------------------------------------------- |
| Repositories  | Unpaginated unless `page` or `limit` is supplied; default paginated limit is 5              |
| Issues        | Unpaginated unless pagination, search or filters are supplied; default paginated limit is 5 |
| Pull requests | Always paginated; default limit is 10                                                       |
| Activities    | Unpaginated                                                                                 |

Unsupported query parameters are rejected by the strict repository, issue and pull-request query schemas.

## Rate Limits

Password recovery endpoints have dedicated rate limits.

| Endpoint                              | Maximum requests | Time window |
| ------------------------------------- | ---------------: | ----------- |
| `POST /api/v1/auth/forgot-password`   |                3 | 15 minutes  |
| `POST /api/v1/auth/verify-reset-code` |               10 | 15 minutes  |
| `POST /api/v1/auth/reset-password`    |                5 | 15 minutes  |

Rate-limit responses include standard rate-limit headers.

When a rate limit is exceeded, the API returns `429 Too Many Requests`.

The response contains an endpoint-specific error code:

- `TOO_MANY_RESET_REQUESTS`
- `TOO_MANY_VERIFICATION_ATTEMPTS`
- `TOO_MANY_PASSWORD_RESET_ATTEMPTS`

Clients should respect the rate-limit headers when deciding when to retry.

---

**End of API Reference**
