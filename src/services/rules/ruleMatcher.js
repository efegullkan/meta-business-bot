import { normalizeText, tokenize } from './textNormalizer.js';

const MIN_PREFIX_LENGTH = 4;
const MAX_SUFFIX_LENGTH = 6;
const MAX_REGEX_INPUT = 1000;

const regexCache = new Map();

/**
 * Word-level comparison with suffix tolerance for agglutinative languages:
 * keyword "kargo" matches "kargom", "kargonuz"; "price" matches "prices".
 * Short keywords (< 4 chars) must match exactly, so "hi" never matches "his".
 */
export function tokenMatches(messageToken, keywordToken) {
  if (messageToken === keywordToken) return true;
  return (
    keywordToken.length >= MIN_PREFIX_LENGTH &&
    messageToken.startsWith(keywordToken) &&
    messageToken.length - keywordToken.length <= MAX_SUFFIX_LENGTH
  );
}

/** True when the keyword's words appear consecutively, in order, in the message. */
export function phraseMatches(messageTokens, phrase) {
  const kw = tokenize(phrase);
  if (kw.length === 0 || kw.length > messageTokens.length) return false;
  outer: for (let start = 0; start <= messageTokens.length - kw.length; start++) {
    for (let j = 0; j < kw.length; j++) {
      if (!tokenMatches(messageTokens[start + j], kw[j])) continue outer;
    }
    return true;
  }
  return false;
}

function compileRegex(pattern) {
  let re = regexCache.get(pattern);
  if (!re) {
    re = new RegExp(pattern, 'iu');
    if (regexCache.size > 500) regexCache.clear();
    regexCache.set(pattern, re);
  }
  return re;
}

/** Returns { matched, score } — a higher score means a more specific match. */
export function matchRule(rule, text, tokens = tokenize(text)) {
  const keywords = rule.keywords ?? [];
  switch (rule.matchType) {
    case 'exact': {
      const normalized = normalizeText(text);
      return keywords.some((k) => normalizeText(k) === normalized) ? { matched: true, score: 1000 } : { matched: false, score: 0 };
    }
    case 'all': {
      const ok = keywords.length > 0 && keywords.every((k) => phraseMatches(tokens, k));
      return ok ? { matched: true, score: keywords.reduce((sum, k) => sum + tokenize(k).length, 0) } : { matched: false, score: 0 };
    }
    case 'regex': {
      const input = String(text).slice(0, MAX_REGEX_INPUT);
      for (const pattern of keywords) {
        try {
          if (compileRegex(pattern).test(input)) return { matched: true, score: 1 };
        } catch {
          /* invalid patterns are rejected on save; ignore defensively */
        }
      }
      return { matched: false, score: 0 };
    }
    case 'any':
    default: {
      let best = 0;
      for (const k of keywords) if (phraseMatches(tokens, k)) best = Math.max(best, tokenize(k).length);
      return { matched: best > 0, score: best };
    }
  }
}

/** Picks the best enabled rule for a message on a channel (priority first, then specificity). */
export function findBestRule(rules, text, channel) {
  const tokens = tokenize(text);
  let best = null;
  for (const rule of rules) {
    if (!rule.enabled) continue;
    if (rule.channels?.length && !rule.channels.includes(channel)) continue;
    const { matched, score } = matchRule(rule, text, tokens);
    if (!matched) continue;
    if (!best || rule.priority > best.rule.priority || (rule.priority === best.rule.priority && score > best.score)) {
      best = { rule, score };
    }
  }
  return best;
}

export function pickResponse(rule, random = Math.random) {
  const list = rule.responses ?? [];
  return list[Math.floor(random() * list.length)] ?? list[0];
}

/** Replaces {name}-style placeholders; unknown/empty values are removed cleanly. */
export function renderTemplate(template, vars = {}) {
  return String(template)
    .replace(/\{(\w+)\}/g, (_, key) => (vars[key] ? String(vars[key]) : ''))
    .replace(/[ \t]+([,.!?])/g, '$1')
    .replace(/,([!?.])/g, '$1') // "Thanks, {name}!" with no name → "Thanks!"
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}
