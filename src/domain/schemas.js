import { v } from '../core/validation.js';
import { CHANNEL_LIST } from './channels.js';

export const MATCH_TYPES = Object.freeze(['any', 'all', 'exact', 'regex']);
export const AI_TONES = Object.freeze(['friendly', 'professional', 'casual', 'enthusiastic']);

const MAX_REGEX_LENGTH = 200;

/** Throws if the pattern is not a safe, valid regular expression. */
export function assertValidRegex(pattern) {
  if (pattern.length > MAX_REGEX_LENGTH) throw new Error(`Regex must be at most ${MAX_REGEX_LENGTH} characters`);
  // eslint-disable-next-line no-new
  new RegExp(pattern, 'iu');
}

const isValidTimeZone = (tz) => {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return true;
  } catch {
    return 'must be a valid IANA time zone (e.g. "Europe/Istanbul")';
  }
};

const time = v.string({ pattern: /^([01]\d|2[0-3]):[0-5]\d$/, patternMessage: 'must be in HH:MM format' });

// ---------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------

export const settingsSchema = v.object({
  bot: v
    .object({
      enabled: v.boolean().default(true),
      dryRun: v.boolean().default(false),
    })
    .default({}),

  channels: v
    .object(Object.fromEntries(CHANNEL_LIST.map((ch) => [ch, v.boolean().default(true)])))
    .default({}),

  behavior: v
    .object({
      replyDelayMs: v.number({ min: 0, max: 60_000, integer: true }).default(1500),
      userCooldownSeconds: v.number({ min: 0, max: 86_400, integer: true }).default(30),
      maxRepliesPerUserPerHour: v.number({ min: 1, max: 1000, integer: true }).default(20),
      replyToCommentReplies: v.boolean().default(false),
    })
    .default({}),

  messages: v
    .object({
      dmFallbackEnabled: v.boolean().default(true),
      dmFallback: v.string({ min: 1, max: 1000 }).default('Thanks for reaching out! A member of our team will get back to you shortly.'),
      commentFallbackEnabled: v.boolean().default(false),
      commentFallback: v.string({ min: 1, max: 1000 }).default('Thanks for your comment! Send us a DM and we will be happy to help.'),
    })
    .default({}),

  businessHours: v
    .object({
      enabled: v.boolean().default(false),
      timezone: v.string({ min: 1, max: 64 }).refine(isValidTimeZone).default('UTC'),
      days: v.array(v.number({ min: 0, max: 6, integer: true }), { max: 7, unique: true }).default([1, 2, 3, 4, 5]),
      start: time.default('09:00'),
      end: time.default('18:00'),
      awayMessage: v
        .string({ min: 1, max: 1000 })
        .default("Thanks for your message! We're currently offline and will reply during business hours."),
    })
    .default({}),

  ai: v
    .object({
      enabled: v.boolean().default(false),
      businessName: v.string({ max: 120 }).default(''),
      businessContext: v.string({ max: 8000 }).default(''),
      tone: v.enum(AI_TONES).default('friendly'),
      language: v.string({ min: 1, max: 40 }).default('auto'),
      maxReplyChars: v.number({ min: 50, max: 2000, integer: true }).default(400),
    })
    .default({}),
});

export const defaultSettings = () => settingsSchema.parse({});

// ---------------------------------------------------------------------------
// Rules
// ---------------------------------------------------------------------------

export const ruleInputSchema = v
  .object({
    name: v.string({ min: 1, max: 80 }),
    enabled: v.boolean().default(true),
    priority: v.number({ min: -100, max: 100, integer: true }).default(0),
    matchType: v.enum(MATCH_TYPES).default('any'),
    keywords: v.array(v.string({ min: 1, max: 200 }), { min: 1, max: 50, unique: true }),
    responses: v.array(v.string({ min: 1, max: 1000 }), { min: 1, max: 10 }),
    channels: v.array(v.enum(CHANNEL_LIST), { max: CHANNEL_LIST.length, unique: true }).default([]),
  })
  .refine((rule) => {
    if (rule.matchType !== 'regex') return true;
    for (const pattern of rule.keywords) {
      try {
        assertValidRegex(pattern);
      } catch (err) {
        return `keywords contain an invalid regular expression "${pattern}": ${err.message}`;
      }
    }
    return true;
  });
