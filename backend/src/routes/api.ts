import { Router } from 'express';
import { getHealth } from '../controllers/health.controller.js';
import { authenticate } from '../middleware/authenticate.js';

import {
  createRepository,
  deleteRepository,
  getRepositories,
  getRepositoryById,
  syncRepository,
  updateRepository,
} from '../controllers/repositories.controller.js';

import {
  getIssues,
  createIssue,
  getIssueById,
  updateIssue,
  deleteIssue,
  syncIssue,
} from '../controllers/issues.controller.js';

import {
  createPullRequest,
  getPullRequests,
  getPullRequestById,
  syncPullRequest,
  updatePullRequestWorkflow,
  deletePullRequest,
} from '../controllers/pull-requests.controller.js';

import {
  createContribution,
  getContributions,
  getContributionById,
  updateContribution,
  deleteContribution,
} from '../controllers/contributions.controller.js';

import { getAnalytics } from '../controllers/analytics.controller.js';

import {
  validateBody,
  validateParams,
  validateQuery,
} from '../middleware/validate.js';

import {
  createIssueSchema,
  issueIdSchema,
  issuePaginationSchema,
  updateIssueSchema,
} from '../validation/issues.js';

import {
  createRepositorySchema,
  repositoryIdSchema as repositoryRouteIdSchema,
  updateRepositorySchema,
  repositoryPaginationSchema,
} from '../validation/repositories.js';

import {
  createPullRequestSchema,
  pullRequestIdSchema,
  repositoryIdSchema as pullRequestRepositoryIdSchema,
  pullRequestPaginationSchema,
  updatePullRequestWorkflowSchema,
} from '../validation/pull-request.js';

import {
  createContributionSchema,
  updateContributionSchema,
  contributionIdSchema,
} from '../validation/contributions.js';

import {
  getActivities,
  getActivityById,
} from '../controllers/activities.controller.js';

import { activityIdSchema } from '../validation/activities.js';
import authRouter from './auth.routes.js';

const router = Router();

router.use('/auth', authRouter);

router.get('/health', getHealth);

// All resource routes below require authentication.
router.use(authenticate);

// Analytics
router.get('/analytics', getAnalytics);

// Repositories
router.post(
  '/repositories',
  validateBody(createRepositorySchema),
  createRepository,
);

router.get(
  '/repositories/:id',
  validateParams(repositoryRouteIdSchema),
  getRepositoryById,
);

router.post(
  '/repositories/:id/sync',
  validateParams(repositoryRouteIdSchema),
  syncRepository,
);

router.patch(
  '/repositories/:id',
  validateParams(repositoryRouteIdSchema),
  validateBody(updateRepositorySchema),
  updateRepository,
);

router.delete(
  '/repositories/:id',
  validateParams(repositoryRouteIdSchema),
  deleteRepository,
);

router.get(
  '/repositories',
  validateQuery(repositoryPaginationSchema),
  getRepositories,
);

// Issues
router.get('/issues', validateQuery(issuePaginationSchema), getIssues);

router.get('/issues/:id', validateParams(issueIdSchema), getIssueById);

router.post('/issues/:id/sync', validateParams(issueIdSchema), syncIssue);

router.patch(
  '/issues/:id',
  validateParams(issueIdSchema),
  validateBody(updateIssueSchema),
  updateIssue,
);

router.delete('/issues/:id', validateParams(issueIdSchema), deleteIssue);

router.post('/issues', validateBody(createIssueSchema), createIssue);

// Pull requests
router.post(
  '/pull-requests',
  validateBody(createPullRequestSchema),
  createPullRequest,
);

router.get(
  '/pull-requests',
  validateQuery(pullRequestPaginationSchema),
  getPullRequests,
);

router.get(
  '/pull-requests/:id',
  validateParams(pullRequestIdSchema),
  getPullRequestById,
);

router.post(
  '/pull-requests/:id/sync',
  validateParams(pullRequestIdSchema),
  syncPullRequest,
);

router.patch(
  '/pull-requests/:id/workflow',
  validateParams(pullRequestIdSchema),
  validateBody(updatePullRequestWorkflowSchema),
  updatePullRequestWorkflow,
);

router.delete(
  '/pull-requests/:id',
  validateParams(pullRequestIdSchema),
  deletePullRequest,
);

// Repository-specific pull-request list endpoint.
router.get(
  '/repositories/:repositoryId/pull-requests',
  validateParams(pullRequestRepositoryIdSchema),
  validateQuery(pullRequestPaginationSchema),
  getPullRequests,
);

// Contributions
router.post(
  '/contributions',
  validateBody(createContributionSchema),
  createContribution,
);

router.get('/contributions', getContributions);

router.get(
  '/contributions/:id',
  validateParams(contributionIdSchema),
  getContributionById,
);

router.patch(
  '/contributions/:id',
  validateParams(contributionIdSchema),
  validateBody(updateContributionSchema),
  updateContribution,
);

router.delete(
  '/contributions/:id',
  validateParams(contributionIdSchema),
  deleteContribution,
);

// Activities
router.get('/activities', getActivities);

router.get(
  '/activities/:id',
  validateParams(activityIdSchema),
  getActivityById,
);

export default router;
