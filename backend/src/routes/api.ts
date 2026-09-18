import { Router } from 'express';
import { getHealth } from '../controllers/health.controller.js';
import { getRepositories } from '../controllers/repositories.controller.js';
import { getIssues, createIssue } from '../controllers/issues.controller.js';
import { getContributions } from '../controllers/contributions.controller.js';

const router = Router();

router.get('/health', getHealth);
router.get('/repositories', getRepositories);
router.get('/issues', getIssues);
router.post('/issues', createIssue);
router.get('/contributions', getContributions);
export default router;
