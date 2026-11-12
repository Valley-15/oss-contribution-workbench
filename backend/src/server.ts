import express from 'express';
import cors from 'cors';
import apiRouter from './routes/api.js';
import { logger } from './middleware/logger.js';
import { sessionMiddleware } from './middleware/session.js';
import { errorHandler } from './middleware/error-handler.js';
import { csrfProtection } from './middleware/csrf-protection.js';

const app = express();

app.use(logger);

app.use(
  cors({
    origin: 'http://localhost:3000',
    credentials: true,
  }),
);

app.use('/api/v1', csrfProtection);

app.use(express.json());
app.use(sessionMiddleware);

app.use('/api/v1', apiRouter);

app.use(errorHandler);

app.listen(3001, () => {
  console.log('API running on http://localhost:3001');
});
