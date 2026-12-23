 import express from 'express';
import cookieParser from 'cookie-parser';
import { pool } from './db/pool.js';
import { errorHandler } from './middleware/errorHandler.js';
import authRoutes from './features/auth/auth.routes.js';
import groupsRoutes from './features/groups/groups.routes.js';
import expensesRoutes from './features/expenses/expenses.routes.js';
import settlementsRoutes from './features/settlements/settlements.routes.js';

export function createApp(db = pool, { verifyGoogleIdToken } = {}) {
  const app = express();
  app.locals.db = db;
  app.locals.verifyGoogleIdToken = verifyGoogleIdToken;

  app.use(express.json());
  app.use(cookieParser());

  app.get('/', (_req, res) => {
    res.json({ ok: true, service: 'SplitLedger API', health: '/api/health' });
  });

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.use('/api/auth', authRoutes);
  app.use('/api/groups', groupsRoutes);
  app.use('/api/groups/:groupId/expenses', expensesRoutes);
  app.use('/api/groups/:groupId', settlementsRoutes);

  app.use(errorHandler);
  return app;
}
