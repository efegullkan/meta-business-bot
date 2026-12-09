import { UnauthorizedError } from '../../core/errors.js';

export const SESSION_COOKIE = 'mbb_session';

export function parseCookies(header = '') {
  const out = {};
  for (const part of header.split(';')) {
    const index = part.indexOf('=');
    if (index === -1) continue;
    const key = part.slice(0, index).trim();
    if (!key) continue;
    try {
      out[key] = decodeURIComponent(part.slice(index + 1).trim());
    } catch {
      out[key] = part.slice(index + 1).trim();
    }
  }
  return out;
}

/** Reads the session from the HttpOnly cookie, or from `Authorization: Bearer <token>` (API clients). */
export function getSessionToken(req) {
  const header = req.get('authorization');
  if (header?.startsWith('Bearer ')) return header.slice(7).trim();
  return parseCookies(req.headers.cookie)[SESSION_COOKIE];
}

export function requireAuth(auth) {
  return (req, _res, next) => {
    if (auth.verifyToken(getSessionToken(req))) return next();
    return next(new UnauthorizedError());
  };
}
