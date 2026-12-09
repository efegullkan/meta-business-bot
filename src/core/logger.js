/**
 * Small structured logger with levels, pretty/JSON output, an in-memory
 * history (served to the dashboard) and an optional event bus for live streaming.
 */

const LEVELS = { debug: 10, info: 20, warn: 30, error: 40, silent: 100 };
const COLORS = { debug: '\x1b[90m', info: '\x1b[36m', warn: '\x1b[33m', error: '\x1b[31m' };
const RESET = '\x1b[0m';

function serializeError(err) {
  return {
    name: err.name,
    message: err.message,
    ...(err.status !== undefined && { status: err.status }),
    ...(err.code !== undefined && { code: err.code }),
  };
}

function serializeMeta(meta) {
  if (meta === undefined || meta === null) return {};
  if (meta instanceof Error) return { error: serializeError(meta) };
  if (typeof meta !== 'object') return { meta };
  const out = {};
  for (const [key, value] of Object.entries(meta)) {
    out[key] = value instanceof Error ? serializeError(value) : value;
  }
  return out;
}

export class Logger {
  constructor(
    { level = 'info', format = 'pretty', bus = null, historySize = 500, write, color } = {},
    shared = null,
    bindings = {},
  ) {
    this.threshold = LEVELS[level] ?? LEVELS.info;
    this.format = format;
    this.bus = bus;
    this.bindings = bindings;
    this.color = color ?? Boolean(process.stdout.isTTY);
    this.shared = shared ?? { history: [], historySize };
    this.write =
      write ??
      ((lvl, line) => {
        const stream = lvl === 'error' || lvl === 'warn' ? process.stderr : process.stdout;
        stream.write(`${line}\n`);
      });
  }

  /** Returns a logger that adds `bindings` (e.g. { scope: 'webhook' }) to every entry. */
  child(bindings) {
    const child = Object.create(Logger.prototype);
    Object.assign(child, this, { bindings: { ...this.bindings, ...bindings } });
    return child;
  }

  log(level, message, meta) {
    if ((LEVELS[level] ?? 0) < this.threshold) return;
    const entry = {
      time: new Date().toISOString(),
      level,
      msg: message,
      ...this.bindings,
      ...serializeMeta(meta),
    };

    const { history, historySize } = this.shared;
    history.push(entry);
    if (history.length > historySize) history.splice(0, history.length - historySize);

    this.bus?.emit('log', entry);
    this.write(level, this.format === 'json' ? JSON.stringify(entry) : this.pretty(entry));
  }

  pretty(entry) {
    const { time, level, msg, scope, ...rest } = entry;
    const label = level.toUpperCase().padEnd(5);
    const colored = this.color ? `${COLORS[level] ?? ''}${label}${RESET}` : label;
    const extra = Object.keys(rest).length > 0 ? ` ${JSON.stringify(rest)}` : '';
    return `${time.slice(11, 19)} ${colored} ${scope ? `[${scope}] ` : ''}${msg}${extra}`;
  }

  debug(msg, meta) { this.log('debug', msg, meta); }
  info(msg, meta) { this.log('info', msg, meta); }
  warn(msg, meta) { this.log('warn', msg, meta); }
  error(msg, meta) { this.log('error', msg, meta); }

  history(limit = 200) {
    return this.shared.history.slice(-limit);
  }
}

/** Logger that swallows everything — handy for tests. */
export const createSilentLogger = () => new Logger({ level: 'silent', write: () => {} });
