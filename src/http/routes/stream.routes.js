import express from 'express';

/** Server-Sent Events: pushes new log lines and activity entries to the dashboard in real time. */
export function streamRouter({ bus, logger }) {
  const router = express.Router();

  router.get('/logs', (req, res) => {
    const limit = Math.min(Math.max(Number.parseInt(req.query.limit, 10) || 200, 1), 500);
    res.json({ data: logger.history(limit) });
  });

  router.get('/stream', (req, res) => {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });
    res.write('retry: 5000\n\n');

    const send = (event) => (data) => res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    const onLog = send('log');
    const onActivity = send('activity');
    bus.on('log', onLog);
    bus.on('activity', onActivity);

    const heartbeat = setInterval(() => res.write(': ping\n\n'), 25_000);
    req.on('close', () => {
      clearInterval(heartbeat);
      bus.off('log', onLog);
      bus.off('activity', onActivity);
    });
  });

  return router;
}
