import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { loadConfig } from '../../src/config/env.js';
import { createContainer } from '../../src/container.js';
import { createSilentLogger } from '../../src/core/logger.js';
import { TEST_ENV, fakeGraph, tempDir } from '../helpers.js';

const dm = (overrides = {}) => ({
  id: `mid-${Math.random()}`,
  channel: 'messenger',
  text: 'hello there',
  sender: { id: 'user-1', name: null },
  isReply: false,
  hasAttachments: false,
  ...overrides,
});

describe('EventProcessor', () => {
  let dir;
  let c;
  let graph;
  let clock;

  const build = async ({ ai, graphOptions } = {}) => {
    dir = await tempDir();
    graph = fakeGraph(graphOptions);
    clock = 1_000_000;
    c = await createContainer(loadConfig({ ...TEST_ENV, DATA_DIR: dir }), {
      logger: createSilentLogger(),
      graph,
      ...(ai && { ai }),
      processorOptions: { sleep: async () => {}, now: () => clock },
    });
  };

  beforeEach(() => build());
  afterEach(async () => {
    await c.close();
    await fs.rm(dir, { recursive: true, force: true });
  });

  it('replies to a matching DM via the Send API', async () => {
    const result = await c.processor.process(dm());
    assert.equal(result.status, 'sent');
    assert.equal(result.source, 'rule');
    assert.equal(graph.calls[0].endpoint, `${TEST_ENV.META_PAGE_ID}/messages`);
    assert.equal(graph.calls[0].body.recipient.id, 'user-1');
  });

  it('replies to Instagram and Facebook comments on the right endpoints', async () => {
    await c.processor.process(dm({ id: 'ig-c-1', channel: 'instagram_comment', text: 'price?', sender: { id: 'u2', name: 'jane' } }));
    await c.processor.process(dm({ id: 'fb-c-1', channel: 'facebook_comment', text: 'price?', sender: { id: 'u3', name: 'John' } }));
    assert.equal(graph.calls[0].endpoint, 'ig-c-1/replies');
    assert.match(graph.calls[0].body.message, /jane/);
    assert.equal(graph.calls[1].endpoint, 'fb-c-1/comments');
  });

  it('never handles the same event twice', async () => {
    const event = dm({ id: 'same-id' });
    await c.processor.process(event);
    const second = await c.processor.process(event);
    assert.equal(second.status, 'duplicate');
    assert.equal(graph.calls.length, 1);
  });

  it('applies per-user cooldown and hourly limits', async () => {
    await c.settingsRepo.update({ behavior: { userCooldownSeconds: 60, maxRepliesPerUserPerHour: 2 } });
    assert.equal((await c.processor.process(dm())).status, 'sent');
    assert.equal((await c.processor.process(dm())).reason, 'user_cooldown');
    clock += 61_000;
    assert.equal((await c.processor.process(dm())).status, 'sent');
    clock += 61_000;
    assert.equal((await c.processor.process(dm())).reason, 'hourly_limit');
    clock += 3_600_000;
    assert.equal((await c.processor.process(dm())).status, 'sent');
  });

  it('respects bot, channel, dry-run and thread settings', async () => {
    await c.settingsRepo.update({ bot: { dryRun: true } });
    assert.equal((await c.processor.process(dm())).status, 'dry_run');
    assert.equal(graph.calls.length, 0);

    await c.settingsRepo.update({ channels: { messenger: false } });
    assert.equal((await c.processor.process(dm({ sender: { id: 'u9' } }))).reason, 'channel_disabled');

    assert.equal((await c.processor.process(dm({ channel: 'instagram_comment', isReply: true }))).reason, 'comment_thread_reply');

    await c.settingsRepo.update({ bot: { enabled: false } });
    assert.equal((await c.processor.process(dm())).reason, 'bot_disabled');
  });

  it('ships sensible default rules', async () => {
    const decide = (text, channel = 'instagram_dm') =>
      c.replyEngine.decide({ text, channel, sender: { id: 'x', name: null } }, c.settingsRepo.get());
    assert.equal((await decide('Hi! Do you ship to Germany?')).ruleName, 'Shipping');
    assert.equal((await decide('Kargo Almanya’ya ne kadar sürüyor?')).ruleName, 'Shipping');
    assert.equal((await decide('Fiyatı ne kadar?')).ruleName, 'Pricing (DM)');
    assert.equal((await decide('Fiyatı ne kadar?', 'instagram_comment')).ruleName, 'Pricing');
    assert.equal((await decide('Merhaba!')).ruleName, 'Greeting');
    assert.equal((await decide('çok teşekkürler')).ruleName, 'Thanks');
  });

  it('skips attachment-only messages', async () => {
    const result = await c.processor.process(dm({ text: '', hasAttachments: true }));
    assert.equal(result.reason, 'attachment_only');
  });

  it('falls back for DMs but stays silent on unmatched comments by default', async () => {
    const dmResult = await c.processor.process(dm({ text: 'random question about stuff' }));
    assert.equal(dmResult.source, 'fallback');
    const comment = await c.processor.process(dm({ channel: 'instagram_comment', text: 'random question about stuff', sender: { id: 'u5' } }));
    assert.equal(comment.reason, 'no_reply_configured');
  });

  it('records failures without throwing', async () => {
    await c.close();
    await build({ graphOptions: { fail: true } });
    const result = await c.processor.process(dm());
    assert.equal(result.status, 'failed');
    assert.match(result.error, /Graph API down/);
  });

  it('uses the AI provider when no rule matches and falls back if it errors', async () => {
    await c.close();
    let shouldFail = false;
    const ai = {
      name: 'fake',
      model: 'fake-1',
      isAvailable: true,
      async generate({ system }) {
        if (shouldFail) throw new Error('boom');
        assert.match(system, /Acme/);
        return 'We are open 9-18 on weekdays.';
      },
    };
    await build({ ai });
    await c.settingsRepo.update({ ai: { enabled: true, businessName: 'Acme' } });

    const ok = await c.processor.process(dm({ text: 'what are your opening times' }));
    assert.equal(ok.source, 'ai');
    assert.equal(ok.reply, 'We are open 9-18 on weekdays.');

    shouldFail = true;
    clock += 120_000;
    const fallback = await c.processor.process(dm({ text: 'what are your opening times' }));
    assert.equal(fallback.source, 'fallback');
  });

  it('records rule hits and statistics', async () => {
    await c.processor.process(dm());
    const greeting = c.rulesRepo.list().find((r) => r.name === 'Greeting');
    assert.equal(greeting.hits, 1);
    const stats = c.activityRepo.stats();
    assert.equal(stats.totals.sent, 1);
    assert.equal(stats.bySource.rule, 1);
    assert.equal(stats.daily.length, 7);
  });
});
