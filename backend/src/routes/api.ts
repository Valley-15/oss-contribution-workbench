import { Router } from 'express';
import { getHealth } from '../controllers/health.controller.js';
import { authenticate } from '../middleware/authenticate.js';
import {
  createRepository,
  deleteRepository,
  getRepositories,
  getRepositoryById,
  updateRepository,
} from '../controllers/repositories.controller.js';
import {
  getIssues,
  createIssue,
  getIssueById,
  updateIssue,
  deleteIssue,
} from '../controllers/issues.controller.js';
import {
  createPullRequest,
  getPullRequests,
  getPullRequestById,
  updatePullRequest,
  deletePullRequest,
} from '../controllers/pull-requests.controller.js';
import {
  createContribution,
  getContributions,
  getContributionById,
  updateContribution,
  deleteContribution,
} from '../controllers/contributions.controller.js';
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
  updatePullRequestSchema,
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
router.get('/issues', validateQuery(issuePaginationSchema), getIssues);

router.get('/issues/:id', validateParams(issueIdSchema), getIssueById);

router.patch(
  '/issues/:id',
  validateParams(issueIdSchema),
  validateBody(updateIssueSchema),
  updateIssue,
);

router.delete('/issues/:id', validateParams(issueIdSchema), deleteIssue);

router.post('/issues', validateBody(createIssueSchema), createIssue);

router.post(
  '/repositories/:repositoryId/pull-requests',
  validateParams(pullRequestRepositoryIdSchema),
  validateBody(createPullRequestSchema),
  createPullRequest,
);

router.get(
  '/repositories/:repositoryId/pull-requests',
  validateParams(pullRequestRepositoryIdSchema),
  getPullRequests,
);

router.get(
  '/repositories/:repositoryId/pull-requests/:id',
  validateParams(pullRequestRepositoryIdSchema.merge(pullRequestIdSchema)),
  getPullRequestById,
);

router.patch(
  '/repositories/:repositoryId/pull-requests/:id',
  validateParams(pullRequestRepositoryIdSchema.merge(pullRequestIdSchema)),
  validateBody(updatePullRequestSchema),
  updatePullRequest,
);

router.delete(
  '/repositories/:repositoryId/pull-requests/:id',
  validateParams(pullRequestRepositoryIdSchema.merge(pullRequestIdSchema)),
  deletePullRequest,
);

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

router.get('/activities', getActivities);

router.get(
  '/activities/:id',
  validateParams(activityIdSchema),
  getActivityById,
);

export default router;
