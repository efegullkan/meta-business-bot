import crypto from 'node:crypto';

/** Computes the value Meta sends in the `X-Hub-Signature-256` header. */
export function computeSignature(appSecret, rawBody) {
  return `sha256=${crypto.createHmac('sha256', appSecret).update(rawBody).digest('hex')}`;
}

export function isValidSignature(appSecret, rawBody, header) {
  if (!header || !rawBody) return false;
  const expected = Buffer.from(computeSignature(appSecret, rawBody));
  const actual = Buffer.from(String(header));
  return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
}

/**
 * Rejects webhook calls that were not signed by Meta with our App Secret.
 * Requires `req.rawBody` (set by the JSON body parser's `verify` hook).
 * When no secret is configured (local development) verification is skipped.
 */
export function verifyMetaSignature(appSecret, logger) {
  return (req, res, next) => {
    if (!appSecret) return next();
    if (isValidSignature(appSecret, req.rawBody, req.get('x-hub-signature-256'))) return next();
    logger?.warn('Rejected webhook with an invalid signature', { ip: req.ip });
    return res.status(401).json({ error: { code: 'invalid_signature', message: 'Invalid webhook signature' } });
  };
}
