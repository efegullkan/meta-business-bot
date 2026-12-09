import { isCommentChannel } from '../domain/channels.js';
import { sleep as defaultSleep } from '../utils/object.js';

const HOUR_MS = 60 * 60 * 1000;
const MAX_TRACKED_USERS = 10_000;

/**
 * Orchestrates one incoming event end-to-end:
 * de-duplication → guards (enabled, channel, empty, replies) → per-user rate limit
 * → ReplyEngine decision → human-like delay → send (or dry-run) → activity log.
 */
export class EventProcessor {
  constructor({ settingsRepo, rulesRepo, activityRepo, dedupe, replyEngine, meta, logger, sleep = defaultSleep, now = Date.now }) {
    this.settingsRepo = settingsRepo;
    this.rulesRepo = rulesRepo;
    this.activityRepo = activityRepo;
    this.dedupe = dedupe;
    this.replyEngine = replyEngine;
    this.meta = meta;
    this.logger = logger;
    this.sleep = sleep;
    this.now = now;
    this.replyHistory = new Map(); // "<channel>:<senderId>" → [timestamps]
    this.pending = new Set();
  }

  /** Processes a batch concurrently. Never throws. */
  handle(events) {
    const task = Promise.allSettled(events.map((event) => this.process(event))).then((results) => {
      for (const r of results) if (r.status === 'rejected') this.logger.error('Event processing crashed', { error: r.reason });
      return results;
    });
    this.pending.add(task);
    task.finally(() => this.pending.delete(task));
    return task;
  }

  /** Resolves when all in-flight events are done (tests, graceful shutdown). */
  async idle() {
    while (this.pending.size > 0) await Promise.allSettled([...this.pending]);
  }

  async process(event) {
    if (!this.dedupe.claim(event.id)) {
      this.logger.debug('Duplicate event ignored', { id: event.id });
      return { status: 'duplicate' };
    }

    const settings = this.settingsRepo.get();
    const base = {
      eventId: event.id,
      channel: event.channel,
      sender: event.sender ?? null,
      text: event.text ?? '',
      postId: event.postId ?? null,
    };
    const skip = (reason) => {
      this.logger.debug('Event skipped', { id: event.id, channel: event.channel, reason });
      return this.activityRepo.add({ ...base, status: 'skipped', reason });
    };

    if (!settings.bot.enabled) return skip('bot_disabled');
    if (!settings.channels[event.channel]) return skip('channel_disabled');
    if (!event.text?.trim()) return skip(event.hasAttachments ? 'attachment_only' : 'empty_message');
    if (event.isReply && isCommentChannel(event.channel) && !settings.behavior.replyToCommentReplies) {
      return skip('comment_thread_reply');
    }
    const limited = this.#checkRateLimit(event, settings.behavior);
    if (limited) return skip(limited);

    const decision = await this.replyEngine.decide(event, settings);
    if (!decision) return skip('no_reply_configured');

    // Reserve the slot before the delay so bursts from one user don't all get through.
    this.#registerReply(event);
    if (settings.behavior.replyDelayMs > 0) await this.sleep(settings.behavior.replyDelayMs);

    const dryRun = settings.bot.dryRun || !this.meta.isConfigured;
    let status = dryRun ? 'dry_run' : 'sent';
    let error;
    if (!dryRun) {
      try {
        await this.meta.reply(event, decision.text);
      } catch (err) {
        status = 'failed';
        error = err.message;
        this.logger.error('Failed to send reply', { id: event.id, channel: event.channel, error: err });
      }
    }

    if (decision.ruleId) await this.rulesRepo.recordHit(decision.ruleId).catch(() => {});

    this.logger.info(`${status === 'sent' ? 'Replied' : status === 'dry_run' ? 'Would reply (dry-run)' : 'Reply failed'} on ${event.channel}`, {
      id: event.id,
      source: decision.source,
      ...(decision.ruleName && { rule: decision.ruleName }),
    });

    return this.activityRepo.add({
      ...base,
      status,
      reply: decision.text,
      source: decision.source,
      ...(decision.ruleId && { ruleId: decision.ruleId, ruleName: decision.ruleName }),
      ...(decision.model && { model: decision.model }),
      ...(error && { error }),
    });
  }

  #key(event) {
    return event.sender?.id ? `${event.channel}:${event.sender.id}` : null;
  }

  #checkRateLimit(event, behavior) {
    const key = this.#key(event);
    if (!key) return null;
    const now = this.now();
    const recent = (this.replyHistory.get(key) ?? []).filter((t) => now - t < HOUR_MS);
    this.replyHistory.set(key, recent);
    if (recent.length > 0 && now - recent.at(-1) < behavior.userCooldownSeconds * 1000) return 'user_cooldown';
    if (recent.length >= behavior.maxRepliesPerUserPerHour) return 'hourly_limit';
    return null;
  }

  #registerReply(event) {
    const key = this.#key(event);
    if (!key) return;
    const list = this.replyHistory.get(key) ?? [];
    list.push(this.now());
    this.replyHistory.delete(key); // re-insert to keep Map ordered by recency
    this.replyHistory.set(key, list);
    if (this.replyHistory.size > MAX_TRACKED_USERS) {
      this.replyHistory.delete(this.replyHistory.keys().next().value);
    }
  }
}
