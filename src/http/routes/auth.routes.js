import express from 'express';
import { rateLimit } from '../middleware/rateLimit.js';
import { SESSION_COOKIE, getSessionToken, requireAuth } from '../middleware/auth.js';
import { UnauthorizedError } from '../../core/errors.js';

export function authRouter({ config, auth, logger }) {
  const router = express.Router();
  const log = logger.child({ scope: 'auth' });

  const cookieOptions = {
    httpOnly: true,
    sameSite: 'strict',
    secure: config.auth.cookieSecure,
    path: '/',
  };

  router.post(
    '/login',
    rateLimit({ windowMs: 15 * 60 * 1000, max: 10, message: 'Too many login attempts. Try again in 15 minutes.' }),
    (req, res, next) => {
      if (!auth.verifyPassword(req.body?.password)) {
        log.warn('Failed dashboard login attempt', { ip: req.ip });
        return next(new UnauthorizedError('Invalid password'));
      }
      const { token, expiresAt } = auth.issueToken();
      res.cookie(SESSION_COOKIE, token, { ...cookieOptions, maxAge: expiresAt - Date.now() });
      log.info('Dashboard login', { ip: req.ip });
      return res.json({ data: { authenticated: true, expiresAt: new Date(expiresAt).toISOString() } });
    },
  );

  router.post('/logout', (req, res) => {
    auth.revoke(getSessionToken(req));
    res.clearCookie(SESSION_COOKIE, cookieOptions);
    res.json({ data: { authenticated: false } });
  });

  router.get('/session', requireAuth(auth), (_req, res) => {
    res.json({ data: { authenticated: true } });
  });

  return router;
}
