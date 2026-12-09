import express from 'express';
import { asyncHandler } from '../middleware/errorHandler.js';
import { ACTIVITY_STATUSES } from '../../storage/activityRepository.js';
import { CHANNEL_LIST } from '../../domain/channels.js';

export function activityRouter({ activityRepo, logger }) {
  const router = express.Router();

  router.get('/', (req, res) => {
    const limit = Math.min(Math.max(Number.parseInt(req.query.limit, 10) || 100, 1), 500);
    const channel = CHANNEL_LIST.includes(req.query.channel) ? req.query.channel : undefined;
    const status = ACTIVITY_STATUSES.includes(req.query.status) ? req.query.status : undefined;
    const q = typeof req.query.q === 'string' ? req.query.q.slice(0, 100) : undefined;
    res.json({ data: activityRepo.list({ limit, channel, status, q }) });
  });

  router.delete(
    '/',
    asyncHandler(async (_req, res) => {
      await activityRepo.clear();
      logger.info('Activity log cleared');
      res.status(204).end();
    }),
  );

  return router;
}

export function statsRouter({ activityRepo }) {
  const router = express.Router();
  router.get('/', (req, res) => {
    const days = Math.min(Math.max(Number.parseInt(req.query.days, 10) || 7, 1), 90);
    res.json({ data: activityRepo.stats({ days }) });
  });
  return router;
}
