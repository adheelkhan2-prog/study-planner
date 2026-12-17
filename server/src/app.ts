// The Express app: security headers, CORS, JSON body limit, routes and one error format.
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import type { DB } from './db';
import { errorHandler, HttpError } from './errors';
import { llmEnabled } from './llm';
import { adminRoutes } from './routes/admin';
import { aiRoutes } from './routes/ai';
import { authRoutes } from './routes/auth';
import { dataRoutes } from './routes/data';

export function createApp(db: DB) {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(helmet());
  // Mobile apps send no Origin; browsers (the web build) are limited to CORS_ORIGINS when set.
  const origins = (process.env.CORS_ORIGINS ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  app.use(cors({ origin: origins.length ? origins : true }));
  app.use(express.json({ limit: '2mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, name: 'study-planner-api', version: '1.0.0', ai: llmEnabled() ? 'llm' : 'local', time: new Date().toISOString() });
  });
  app.use('/api/auth', authRoutes(db));
  app.use('/api/ai', aiRoutes(db));
  app.use('/api/admin', adminRoutes(db));
  app.use('/api', dataRoutes(db));
  app.use((_req, _res, next) => next(new HttpError(404, 'not_found', 'No such endpoint')));
  app.use(errorHandler);
  return app;
}
