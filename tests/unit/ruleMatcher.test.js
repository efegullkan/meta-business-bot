import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeText, tokenize } from '../../src/services/rules/textNormalizer.js';
import { findBestRule, matchRule, phraseMatches, renderTemplate, tokenMatches } from '../../src/services/rules/ruleMatcher.js';

const rule = (overrides) => ({
  id: overrides.name,
  enabled: true,
  priority: 0,
  matchType: 'any',
  channels: [],
  responses: ['ok'],
  createdAt: '2026-01-01T00:00:00.000Z',
  ...overrides,
});

describe('textNormalizer', () => {
  it('folds Turkish characters, case and punctuation', () => {
    assert.equal(normalizeText('FİYATI ne kadar?!'), 'fiyati ne kadar');
    assert.equal(normalizeText('Teşekkürler, çok güzel'), 'tesekkurler cok guzel');
    assert.equal(normalizeText('Café   déjà-vu'), 'cafe deja vu');
  });

  it('returns no tokens for non-strings', () => {
    assert.deepEqual(tokenize(undefined), []);
    assert.deepEqual(tokenize(''), []);
  });
});

describe('ruleMatcher', () => {
  it('tolerates suffixes only for keywords of 4+ characters', () => {
    assert.ok(tokenMatches('kargom', 'kargo'));
    assert.ok(tokenMatches('prices', 'price'));
    assert.ok(!tokenMatches('his', 'hi'));
    assert.ok(!tokenMatches('kargonuzunuzdanmis', 'kargo'));
  });

  it('matches multi-word phrases only when contiguous and in order', () => {
    const tokens = tokenize('Hello, how much is shipping?');
    assert.ok(phraseMatches(tokens, 'how much'));
    assert.ok(!phraseMatches(tokens, 'much how'));
  });

  it('does not produce the v1 false positive ("ne zaman" ≠ "kargo ne zaman gelir")', () => {
    const r = rule({ name: 'cargo', keywords: ['kargo ne zaman gelir'] });
    assert.equal(matchRule(r, 'ne zaman açıksınız').matched, false);
    assert.equal(matchRule(r, 'Kargom ne zaman gelir?').matched, true);
  });

  it('supports all / exact / regex match types', () => {
    assert.ok(matchRule(rule({ name: 'a', matchType: 'all', keywords: ['refund', 'order'] }), 'refund for my order please').matched);
    assert.ok(!matchRule(rule({ name: 'b', matchType: 'all', keywords: ['refund', 'order'] }), 'refund please').matched);
    assert.ok(matchRule(rule({ name: 'c', matchType: 'exact', keywords: ['Merhaba'] }), 'merhaba!').matched);
    assert.ok(!matchRule(rule({ name: 'd', matchType: 'exact', keywords: ['merhaba'] }), 'merhaba nasılsınız').matched);
    assert.ok(matchRule(rule({ name: 'e', matchType: 'regex', keywords: ['order\\s*#?\\d{4,}'] }), 'where is order #12345').matched);
  });

  it('picks the highest priority, then the most specific rule', () => {
    const rules = [
      rule({ name: 'generic', keywords: ['price'] }),
      rule({ name: 'specific', keywords: ['price list'] }),
      rule({ name: 'vip', priority: 5, keywords: ['vip'] }),
    ];
    assert.equal(findBestRule(rules, 'send me the price list', 'messenger').rule.name, 'specific');
    assert.equal(findBestRule(rules, 'vip price list', 'messenger').rule.name, 'vip');
  });

  it('respects channel restrictions and disabled rules', () => {
    const rules = [
      rule({ name: 'dm-only', keywords: ['price'], channels: ['instagram_dm'] }),
      rule({ name: 'off', keywords: ['price'], enabled: false }),
    ];
    assert.equal(findBestRule(rules, 'price?', 'instagram_comment'), null);
    assert.equal(findBestRule(rules, 'price?', 'instagram_dm').rule.name, 'dm-only');
  });

  it('renders templates and removes empty placeholders cleanly', () => {
    assert.equal(renderTemplate('Hi {name}! 👋', { name: 'Jane' }), 'Hi Jane! 👋');
    assert.equal(renderTemplate('Hi {name}! 👋', {}), 'Hi! 👋');
    assert.equal(renderTemplate('Thanks for your interest, {name}! See DM.', {}), 'Thanks for your interest! See DM.');
  });
});
