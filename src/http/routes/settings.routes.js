import express from 'express';
import { asyncHandler } from '../middleware/errorHandler.js';

export function settingsRouter({ settingsRepo, logger }) {
  const router = express.Router();

  router.get('/', (_req, res) => {
    res.json({ data: settingsRepo.get() });
  });

  // Partial update — send only the sections/fields you want to change.
  router.patch(
    '/',
    asyncHandler(async (req, res) => {
      const settings = await settingsRepo.update(req.body);
      logger.info('Settings updated', { sections: Object.keys(req.body ?? {}) });
      res.json({ data: settings });
    }),
  );

  return router;
}
