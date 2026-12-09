import { JsonFileStore } from './jsonFileStore.js';

/**
 * Remembers which webhook events were already handled, so Meta's retries
 * (and duplicate deliveries) never produce duplicate replies — even across restarts.
 */
export class DedupeStore {
  constructor(filePath, { ttlMs = 7 * 24 * 60 * 60 * 1000, max = 20_000, flushDelayMs = 1000 } = {}) {
    this.store = new JsonFileStore(filePath, { defaults: () => ({}) });
    this.ttlMs = ttlMs;
    this.max = max;
    this.flushDelayMs = flushDelayMs;
    this.seen = new Map();
    this.timer = null;
  }

  async init() {
    const data = (await this.store.load()) ?? {};
    const cutoff = Date.now() - this.ttlMs;
    for (const [id, at] of Object.entries(data)) if (at >= cutoff) this.seen.set(id, at);
  }

  has(id) {
    return this.seen.has(id);
  }

  /** Returns true the first time an id is seen, false afterwards. */
  claim(id, now = Date.now()) {
    if (!id) return true;
    if (this.seen.has(id)) return false;
    this.seen.set(id, now);
    this.#prune(now);
    this.#scheduleFlush();
    return true;
  }

  #prune(now) {
    const cutoff = now - this.ttlMs;
    for (const [id, at] of this.seen) {
      if (at >= cutoff && this.seen.size <= this.max) break; // Map keeps insertion order: oldest first
      this.seen.delete(id);
    }
  }

  #scheduleFlush() {
    if (this.timer) return;
    this.timer = setTimeout(() => {
      this.timer = null;
      this.flush().catch(() => {});
    }, this.flushDelayMs);
    this.timer.unref?.();
  }

  async flush() {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    await this.store.save(Object.fromEntries(this.seen));
  }
}
