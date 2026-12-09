import express from 'express';
import { requireAuth } from '../middleware/auth.js';
import { rateLimit } from '../middleware/rateLimit.js';
import { apiNotFound } from '../middleware/errorHandler.js';
import { authRouter } from './auth.routes.js';
import { settingsRouter } from './settings.routes.js';
import { rulesRouter } from './rules.routes.js';
import { activityRouter, statsRouter } from './activity.routes.js';
import { systemRouter } from './system.routes.js';
import { streamRouter } from './stream.routes.js';

/** /api — everything except /api/auth/login requires an authenticated session. */
export function apiRouter(container) {
  const logger = container.logger.child({ scope: 'api' });
  const deps = { ...container, logger };
  const router = express.Router();

  router.use((_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });
  router.use(rateLimit({ windowMs: 60_000, max: 300 }));

  router.use('/auth', authRouter(deps));

  router.use(requireAuth(container.auth));
  router.use('/settings', settingsRouter(deps));
  router.use('/rules', rulesRouter(deps));
  router.use('/activity', activityRouter(deps));
  router.use('/stats', statsRouter(deps));
  router.use('/', streamRouter({ bus: container.bus, logger: container.logger }));
  router.use('/', systemRouter(deps));

  router.use(apiNotFound);
  return router;
}
