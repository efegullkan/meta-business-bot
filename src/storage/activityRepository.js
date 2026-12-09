import crypto from 'node:crypto';
import { JsonFileStore } from './jsonFileStore.js';
import { CHANNEL_LIST } from '../domain/channels.js';

export const ACTIVITY_STATUSES = Object.freeze(['sent', 'dry_run', 'failed', 'skipped']);

const dayKey = (date) => date.toISOString().slice(0, 10);

/**
 * Capped log of everything the bot received and what it did about it.
 * Powers the dashboard's activity feed and statistics.
 */
export class ActivityRepository {
  constructor(filePath, { limit = 1000, bus } = {}) {
    this.store = new JsonFileStore(filePath, { defaults: () => [] });
    this.limit = limit;
    this.bus = bus;
  }

  async init() {
    const data = await this.store.load();
    if (!Array.isArray(data)) await this.store.save([]);
  }

  async add(entry) {
    const record = { id: crypto.randomUUID(), at: new Date().toISOString(), ...entry };
    await this.store.update((list) => {
      list.push(record);
      if (list.length > this.limit) list.splice(0, list.length - this.limit);
      return list;
    });
    this.bus?.emit('activity', record);
    return record;
  }

  /** Newest first, with optional filters. */
  list({ limit = 100, channel, status, q } = {}) {
    const needle = q?.trim().toLowerCase();
    const out = [];
    const items = this.store.get();
    for (let i = items.length - 1; i >= 0 && out.length < limit; i--) {
      const item = items[i];
      if (channel && item.channel !== channel) continue;
      if (status && item.status !== status) continue;
      if (needle && !`${item.text ?? ''} ${item.reply ?? ''} ${item.sender?.name ?? ''}`.toLowerCase().includes(needle)) continue;
      out.push(item);
    }
    return out;
  }

  clear() {
    return this.store.save([]);
  }

  stats({ days = 7, now = new Date() } = {}) {
    const items = this.store.get();
    const totals = { received: items.length, sent: 0, dry_run: 0, failed: 0, skipped: 0 };
    const byChannel = Object.fromEntries(CHANNEL_LIST.map((ch) => [ch, 0]));
    const bySource = { rule: 0, ai: 0, away: 0, fallback: 0 };

    const daily = [];
    const index = new Map();
    for (let i = days - 1; i >= 0; i--) {
      const d = new Date(now);
      d.setUTCDate(d.getUTCDate() - i);
      const row = { date: dayKey(d), received: 0, replied: 0 };
      daily.push(row);
      index.set(row.date, row);
    }

    for (const item of items) {
      totals[item.status] = (totals[item.status] ?? 0) + 1;
      if (item.channel in byChannel) byChannel[item.channel] += 1;
      const replied = item.status === 'sent' || item.status === 'dry_run';
      if (replied && item.source in bySource) bySource[item.source] += 1;
      const row = index.get(item.at.slice(0, 10));
      if (row) {
        row.received += 1;
        if (replied) row.replied += 1;
      }
    }

    const replied = totals.sent + totals.dry_run;
    return {
      totals,
      replyRate: totals.received ? Math.round((replied / totals.received) * 100) : 0,
      automationRate: replied ? Math.round(((bySource.rule + bySource.ai) / replied) * 100) : 0,
      byChannel,
      bySource,
      daily,
    };
  }
}
