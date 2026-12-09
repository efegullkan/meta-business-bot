import crypto from 'node:crypto';

const sha256 = (value) => crypto.createHash('sha256').update(String(value)).digest();

/**
 * Stateless signed session tokens for the single admin user.
 * Token format: v1.<expiresAt>.<nonce>.<hmac>
 */
export class AuthService {
  constructor({ adminPassword, sessionSecret, sessionTtlHours = 12 }) {
    this.passwordHash = sha256(adminPassword);
    this.secret = sessionSecret;
    this.ttlMs = sessionTtlHours * 60 * 60 * 1000;
    this.revoked = new Map(); // token signature → expiry (logout support)
  }

  verifyPassword(password) {
    if (typeof password !== 'string' || password.length === 0 || password.length > 1024) return false;
    return crypto.timingSafeEqual(sha256(password), this.passwordHash);
  }

  #sign(payload) {
    return crypto.createHmac('sha256', this.secret).update(payload).digest('base64url');
  }

  issueToken(now = Date.now()) {
    const expiresAt = now + this.ttlMs;
    const payload = `v1.${expiresAt}.${crypto.randomBytes(12).toString('base64url')}`;
    return { token: `${payload}.${this.#sign(payload)}`, expiresAt };
  }

  verifyToken(token, now = Date.now()) {
    if (typeof token !== 'string') return false;
    const parts = token.split('.');
    if (parts.length !== 4 || parts[0] !== 'v1') return false;
    const payload = parts.slice(0, 3).join('.');
    const expected = Buffer.from(this.#sign(payload));
    const actual = Buffer.from(parts[3]);
    if (expected.length !== actual.length || !crypto.timingSafeEqual(expected, actual)) return false;
    if (Number(parts[1]) <= now) return false;
    return !this.revoked.has(parts[3]);
  }

  revoke(token, now = Date.now()) {
    if (typeof token !== 'string') return;
    const parts = token.split('.');
    if (parts.length !== 4) return;
    this.revoked.set(parts[3], Number(parts[1]));
    for (const [sig, exp] of this.revoked) if (exp <= now) this.revoked.delete(sig);
  }
}
