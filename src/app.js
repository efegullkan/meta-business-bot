import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { securityHeaders } from './http/middleware/security.js';
import { requestLogger } from './http/middleware/requestLogger.js';
import { rateLimit } from './http/middleware/rateLimit.js';
import { errorHandler } from './http/middleware/errorHandler.js';
import { webhookRouter } from './http/routes/webhook.routes.js';
import { apiRouter } from './http/routes/index.js';
import { APP_VERSION } from './core/version.js';

const PUBLIC_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');

/** Builds the Express application from a service container (no side effects — easy to test). */
export function createApp(container) {
  const { config, logger } = container;
  const app = express();

  app.disable('x-powered-by');
  if (config.server.trustProxy) app.set('trust proxy', 1);

  app.use(securityHeaders({ hsts: config.isProduction && config.auth.cookieSecure }));
  app.use(requestLogger(logger.child({ scope: 'http' })));
  app.use(
    express.json({
      limit: '1mb',
      // Keep the exact bytes: needed to verify Meta's HMAC signature.
      verify: (req, _res, buf) => {
        req.rawBody = buf;
      },
    }),
  );

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok', version: APP_VERSION, uptimeSeconds: Math.round(process.uptime()) });
  });

  app.use('/webhook', rateLimit({ windowMs: 60_000, max: 1200 }), webhookRouter(container));
  app.use('/api', apiRouter(container));
  app.use(express.static(PUBLIC_DIR, { maxAge: config.isProduction ? '1h' : 0 }));

  app.use((req, res) => res.status(404).type('text/plain').send('Not found'));
  app.use(errorHandler(logger.child({ scope: 'http' })));

  return app;
}
