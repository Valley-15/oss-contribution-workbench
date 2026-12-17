import express from 'express';
import cors from 'cors';

import apiRouter from './routes/api.js';
import webhookRouter from './routes/webhook.routes.js';

import { logger } from './middleware/logger.js';
import { sessionMiddleware } from './middleware/session.js';
import { errorHandler } from './middleware/error-handler.js';
import { csrfProtection } from './middleware/csrf-protection.js';
import { getFrontendOrigin } from './config/frontend-origin.js';

const app = express();

app.set('trust proxy', 1);

app.use(logger);

app.use(
  cors({
    origin: getFrontendOrigin(),
    credentials: true,
  }),
);

// Provider webhooks are public endpoints authenticated by their signatures/tokens.
app.use(
  '/api/webhooks',
  express.raw({
    type: 'application/json',
    limit: '1mb',
  }),
  webhookRouter,
);

app.use('/api/v1', csrfProtection);

app.use(express.json());
app.use(sessionMiddleware);

app.use('/api/v1', apiRouter);

app.use(errorHandler);

export default app;
