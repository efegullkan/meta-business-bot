import express from 'express';
import { asyncHandler } from '../middleware/errorHandler.js';

export function rulesRouter({ rulesRepo, logger }) {
  const router = express.Router();

  router.get('/', (_req, res) => {
    res.json({ data: rulesRepo.list() });
  });

  router.get('/:id', (req, res) => {
    res.json({ data: rulesRepo.get(req.params.id) });
  });

  router.post(
    '/',
    asyncHandler(async (req, res) => {
      const rule = await rulesRepo.create(req.body);
      logger.info('Rule created', { id: rule.id, name: rule.name });
      res.status(201).json({ data: rule });
    }),
  );

  router.put(
    '/:id',
    asyncHandler(async (req, res) => {
      const rule = await rulesRepo.update(req.params.id, req.body);
      logger.info('Rule updated', { id: rule.id, name: rule.name });
      res.json({ data: rule });
    }),
  );

  router.delete(
    '/:id',
    asyncHandler(async (req, res) => {
      await rulesRepo.remove(req.params.id);
      logger.info('Rule deleted', { id: req.params.id });
      res.status(204).end();
    }),
  );

  return router;
}
