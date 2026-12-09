import { AppError } from '../../core/errors.js';

/** Wraps async route handlers so rejected promises reach the error handler (Express 4). */
export const asyncHandler = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

export function apiNotFound(req, res) {
  res.status(404).json({ error: { code: 'not_found', message: `Route ${req.method} ${req.originalUrl} not found` } });
}

export function errorHandler(logger) {
  // eslint-disable-next-line no-unused-vars
  return (err, req, res, _next) => {
    if (err instanceof AppError) {
      return res.status(err.status).json({
        error: { code: err.code, message: err.message, ...(err.details && { details: err.details }) },
      });
    }
    if (err?.type === 'entity.parse.failed') {
      return res.status(400).json({ error: { code: 'invalid_json', message: 'Request body is not valid JSON' } });
    }
    if (err?.type === 'entity.too.large') {
      return res.status(413).json({ error: { code: 'payload_too_large', message: 'Request body is too large' } });
    }
    logger.error('Unhandled request error', { method: req.method, path: req.originalUrl, error: err, stack: err?.stack });
    return res.status(500).json({ error: { code: 'internal_error', message: 'Something went wrong' } });
  };
}
