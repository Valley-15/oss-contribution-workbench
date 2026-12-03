import { Router } from 'express';
import { receiveGitHubWebhook } from '../controllers/webhooks.controller.js';
import { receiveGitLabWebhook } from '../controllers/gitlab-webhooks.controller.js';
import { verifyGitHubWebhookSignature } from '../middleware/github-webhook-signature.js';
import { verifyGitLabWebhookToken } from '../middleware/gitlab-webhook-token.js';

const router = Router();

router.post('/github', verifyGitHubWebhookSignature, receiveGitHubWebhook);

router.post('/gitlab', verifyGitLabWebhookToken, receiveGitLabWebhook);

export default router;
