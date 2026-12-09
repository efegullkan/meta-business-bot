import crypto from 'node:crypto';
import express from 'express';
import { verifyMetaSignature } from '../middleware/verifySignature.js';
import { parseWebhook } from '../../services/meta/webhookParser.js';

const safeEqual = (a, b) => {
  const x = Buffer.from(String(a));
  const y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
};

export function webhookRouter({ config, processor, logger }) {
  const log = logger.child({ scope: 'webhook' });
  const router = express.Router();

  // Subscription handshake: Meta calls this once when you save the webhook URL.
  router.get('/', (req, res) => {
    const mode = req.query['hub.mode'];
    const token = req.query['hub.verify_token'];
    const challenge = req.query['hub.challenge'];
    if (mode === 'subscribe' && typeof token === 'string' && safeEqual(token, config.meta.verifyToken)) {
      log.info('Webhook subscription verified by Meta');
      return res.status(200).type('text/plain').send(String(challenge ?? ''));
    }
    log.warn('Webhook verification failed (verify token mismatch)');
    return res.sendStatus(403);
  });

  // Event delivery: acknowledge immediately (Meta retries slow endpoints), then process in the background.
  router.post('/', verifyMetaSignature(config.meta.appSecret, log), (req, res) => {
    const { events, ignored } = parseWebhook(req.body, {
      pageId: config.meta.pageId,
      igAccountId: config.meta.igAccountId,
    });
    res.status(200).send('EVENT_RECEIVED');

    if (ignored.length > 0) log.debug('Ignored webhook items', { ignored });
    if (events.length > 0) {
      log.debug(`Received ${events.length} event(s)`, { channels: events.map((e) => e.channel) });
      processor.handle(events);
    }
  });

  return router;
}
