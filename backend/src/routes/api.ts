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
import { getContributions } from '../controllers/contributions.controller.js';
import { validateBody, validateParams } from '../middleware/validate.js';
import {
  createIssueSchema,
  issueIdSchema,
  updateIssueSchema,
} from '../validation/issues.js';
import {
  createRepositorySchema,
  repositoryIdSchema,
  updateRepositorySchema,
} from '../validation/repositories.js';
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
  validateParams(repositoryIdSchema),
  getRepositoryById,
);

router.patch(
  '/repositories/:id',
  validateParams(repositoryIdSchema),
  validateBody(updateRepositorySchema),
  updateRepository,
);

router.delete(
  '/repositories/:id',
  validateParams(repositoryIdSchema),
  deleteRepository,
);

router.get('/repositories', getRepositories);
router.get('/issues', getIssues);

router.get('/issues/:id', validateParams(issueIdSchema), getIssueById);

router.patch(
  '/issues/:id',
  validateParams(issueIdSchema),
  validateBody(updateIssueSchema),
  updateIssue,
);

router.delete('/issues/:id', validateParams(issueIdSchema), deleteIssue);

router.post('/issues', validateBody(createIssueSchema), createIssue);
router.get('/contributions', getContributions);

export default router;
