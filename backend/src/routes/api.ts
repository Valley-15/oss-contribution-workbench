import { Router } from 'express';
import { getHealth } from '../controllers/health.controller.js';
import { getRepositories } from '../controllers/repositories.controller.js';
import { getIssues, createIssue } from '../controllers/issues.controller.js';
import { getContributions } from '../controllers/contributions.controller.js';
import { validateBody } from '../middleware/validate.js';
import { createIssueSchema } from '../validation/issues.js';

const router = Router();

router.get('/health', getHealth);
router.get('/repositories', getRepositories);
router.get('/issues', getIssues);
router.post('/issues', validateBody(createIssueSchema), createIssue);
router.get('/contributions', getContributions);

export default router;
