import express from 'express';
import apiRouter from './routes/api.js';

const app = express();

app.use(express.json());
app.use('/api/v1', apiRouter);

app.listen(3001, () => {
  console.log('API running on http://localhost:3001');
});
