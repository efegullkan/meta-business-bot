/** Logs every request at debug level (errors/slow requests at warn). */
export function requestLogger(logger) {
  return (req, res, next) => {
    const start = process.hrtime.bigint();
    res.on('finish', () => {
      if (req.path.startsWith('/assets/')) return;
      const ms = Number(process.hrtime.bigint() - start) / 1e6;
      const level = res.statusCode >= 500 || ms > 3000 ? 'warn' : 'debug';
      logger[level](`${req.method} ${req.originalUrl} ${res.statusCode}`, { ms: Math.round(ms) });
    });
    next();
  };
}
