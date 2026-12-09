import { isCommentChannel } from '../domain/channels.js';
import { findBestRule, pickResponse, renderTemplate } from './rules/ruleMatcher.js';
import { isWithinBusinessHours } from './schedule/businessHours.js';
import { buildPrompt, sanitizeAiReply } from './ai/prompt.js';

/**
 * Decides WHAT to answer (never sends anything). Pipeline:
 *   1. Matching rule        → curated answer
 *   2. Outside open hours   → away message (DMs only)
 *   3. AI provider          → generated answer
 *   4. Fallback message     → generic answer (configurable per surface)
 *   5. Otherwise            → no reply
 *
 * Returns { text, source: 'rule'|'away'|'ai'|'fallback', ruleId?, ruleName?, model? } or null.
 */
export class ReplyEngine {
  constructor({ rulesRepo, ai, logger, clock = () => new Date(), random = Math.random }) {
    this.rulesRepo = rulesRepo;
    this.ai = ai;
    this.logger = logger;
    this.clock = clock;
    this.random = random;
  }

  async decide(event, settings) {
    const text = event.text ?? '';
    const vars = { name: event.sender?.name ?? '' };
    const isComment = isCommentChannel(event.channel);

    const match = findBestRule(this.rulesRepo.list(), text, event.channel);
    if (match) {
      return {
        text: renderTemplate(pickResponse(match.rule, this.random), vars),
        source: 'rule',
        ruleId: match.rule.id,
        ruleName: match.rule.name,
      };
    }

    if (!isComment && !isWithinBusinessHours(settings.businessHours, this.clock())) {
      return { text: renderTemplate(settings.businessHours.awayMessage, vars), source: 'away' };
    }

    if (settings.ai.enabled && this.ai.isAvailable) {
      try {
        const prompt = buildPrompt({ aiSettings: settings.ai, event });
        const reply = sanitizeAiReply(await this.ai.generate(prompt), settings.ai.maxReplyChars);
        if (reply) return { text: reply, source: 'ai', model: this.ai.model };
      } catch (err) {
        this.logger?.warn('AI provider failed, falling back', { error: err.message, status: err.status });
      }
    }

    const { messages } = settings;
    if (isComment && messages.commentFallbackEnabled) {
      return { text: renderTemplate(messages.commentFallback, vars), source: 'fallback' };
    }
    if (!isComment && messages.dmFallbackEnabled) {
      return { text: renderTemplate(messages.dmFallback, vars), source: 'fallback' };
    }
    return null;
  }
}
