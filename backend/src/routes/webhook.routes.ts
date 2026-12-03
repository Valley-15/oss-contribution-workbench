import { Router } from 'express';
import { receiveGitHubWebhook } from '../controllers/webhooks.controller.js';
import { verifyGitHubWebhookSignature } from '../middleware/github-webhook-signature.js';

const router = Router();

router.post('/github', verifyGitHubWebhookSignature, receiveGitHubWebhook);

export default router;
