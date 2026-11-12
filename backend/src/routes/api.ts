import { Router } from 'express';
import { getHealth } from '../controllers/health.controller.js';
import { authenticate } from '../middleware/authenticate.js';
import { getRepositories } from '../controllers/repositories.controller.js';
import { getIssues, createIssue } from '../controllers/issues.controller.js';
import { getContributions } from '../controllers/contributions.controller.js';
import { validateBody } from '../middleware/validate.js';
import { createIssueSchema } from '../validation/issues.js';
import authRouter from './auth.routes.js';

const router = Router();

router.use('/auth', authRouter);

router.get('/health', getHealth);

// All resource routes below require authentication.
router.use(authenticate);

router.get('/repositories', getRepositories);
router.get('/issues', getIssues);
router.post('/issues', validateBody(createIssueSchema), createIssue);
router.get('/contributions', getContributions);

export default router;
