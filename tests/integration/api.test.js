import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { computeSignature } from '../../src/http/middleware/verifySignature.js';
import { TEST_ENV, fixture, startTestServer } from '../helpers.js';

describe('HTTP API (integration)', () => {
  let srv;
  let cookie;

  const request = (path, { method = 'GET', body, headers = {}, auth = true } = {}) =>
    fetch(`${srv.baseUrl}${path}`, {
      method,
      headers: {
        ...(body !== undefined && { 'Content-Type': 'application/json' }),
        ...(auth && cookie && { Cookie: cookie }),
        ...headers,
      },
      body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
    });

  const postWebhook = (payload, secret = TEST_ENV.META_APP_SECRET) => {
    const raw = JSON.stringify(payload);
    return request('/webhook', {
      method: 'POST',
      body: raw,
      auth: false,
      headers: { 'X-Hub-Signature-256': computeSignature(secret, Buffer.from(raw)) },
    });
  };

  before(async () => {
    srv = await startTestServer();
  });
  after(() => srv.close());

  it('serves health and the dashboard with security headers', async () => {
    const health = await request('/health', { auth: false });
    assert.equal(health.status, 200);
    assert.equal((await health.json()).status, 'ok');

    const page = await request('/', { auth: false });
    assert.equal(page.status, 200);
    assert.match(page.headers.get('content-security-policy'), /default-src 'self'/);
    assert.equal(page.headers.get('x-frame-options'), 'DENY');
  });

  describe('webhook', () => {
    it('completes the verification handshake only with the right token', async () => {
      const ok = await request('/webhook?hub.mode=subscribe&hub.verify_token=verify-me&hub.challenge=12345', { auth: false });
      assert.equal(ok.status, 200);
      assert.equal(await ok.text(), '12345');
      const bad = await request('/webhook?hub.mode=subscribe&hub.verify_token=nope&hub.challenge=1', { auth: false });
      assert.equal(bad.status, 403);
    });

    it('rejects unsigned or wrongly signed events', async () => {
      const payload = await fixture('messenger-message');
      const unsigned = await request('/webhook', { method: 'POST', body: payload, auth: false });
      assert.equal(unsigned.status, 401);
      const wrong = await postWebhook(payload, 'not-the-secret');
      assert.equal(wrong.status, 401);
    });

    it('processes signed events end-to-end and ignores Meta retries', async () => {
      const payload = await fixture('messenger-message');
      const res = await postWebhook(payload);
      assert.equal(res.status, 200);
      await postWebhook(payload); // Meta retry with the same mid
      await srv.container.processor.idle();

      assert.equal(srv.graph.calls.length, 1);
      const [entry] = srv.container.activityRepo.list({ limit: 1 });
      assert.equal(entry.status, 'sent');
      assert.equal(entry.channel, 'messenger');
    });

    it('does not reply to echoes of its own messages', async () => {
      const before = srv.graph.calls.length;
      await postWebhook(await fixture('echo-message'));
      await srv.container.processor.idle();
      assert.equal(srv.graph.calls.length, before);
    });
  });

  describe('dashboard API', () => {
    it('requires authentication', async () => {
      const res = await request('/api/rules', { auth: false });
      assert.equal(res.status, 401);
      assert.equal((await res.json()).error.code, 'unauthorized');
    });

    it('rejects a wrong password and accepts the right one', async () => {
      const bad = await request('/api/auth/login', { method: 'POST', body: { password: 'wrong' }, auth: false });
      assert.equal(bad.status, 401);

      const ok = await request('/api/auth/login', { method: 'POST', body: { password: TEST_ENV.ADMIN_PASSWORD }, auth: false });
      assert.equal(ok.status, 200);
      const setCookie = ok.headers.get('set-cookie');
      assert.match(setCookie, /HttpOnly/i);
      assert.match(setCookie, /SameSite=Strict/i);
      cookie = setCookie.split(';')[0];
    });

    it('supports full CRUD on rules with validation', async () => {
      const invalid = await request('/api/rules', { method: 'POST', body: { name: '', keywords: [], responses: [] } });
      assert.equal(invalid.status, 400);
      const { error } = await invalid.json();
      assert.equal(error.code, 'validation_error');
      assert.ok(error.details.length >= 3);

      const created = await request('/api/rules', {
        method: 'POST',
        body: { name: 'Returns', keywords: ['return', 'iade'], responses: ['You can return items within 30 days.'] },
      });
      assert.equal(created.status, 201);
      const rule = (await created.json()).data;
      assert.equal(rule.matchType, 'any');

      const updated = await request(`/api/rules/${rule.id}`, { method: 'PUT', body: { ...rule, priority: 50 } });
      assert.equal((await updated.json()).data.priority, 50);

      const list = await (await request('/api/rules')).json();
      assert.equal(list.data[0].id, rule.id, 'highest priority first');

      assert.equal((await request(`/api/rules/${rule.id}`, { method: 'DELETE' })).status, 204);
      assert.equal((await request(`/api/rules/${rule.id}`)).status, 404);
    });

    it('updates settings partially and validates them', async () => {
      const ok = await request('/api/settings', { method: 'PATCH', body: { behavior: { replyDelayMs: 0 } } });
      const settings = (await ok.json()).data;
      assert.equal(settings.behavior.replyDelayMs, 0);
      assert.equal(settings.bot.enabled, true, 'untouched sections are kept');

      const bad = await request('/api/settings', { method: 'PATCH', body: { businessHours: { start: '9am' } } });
      assert.equal(bad.status, 400);
    });

    it('runs the playground without sending anything', async () => {
      const before = srv.graph.calls.length;
      const res = await request('/api/playground', { method: 'POST', body: { text: 'Fiyatı ne kadar?', channel: 'instagram_comment', senderName: 'efe' } });
      const { data } = await res.json();
      assert.equal(data.source, 'rule');
      assert.equal(data.ruleName, 'Pricing');
      assert.match(data.reply, /efe/);
      assert.equal(srv.graph.calls.length, before);
    });

    it('exposes status, stats, activity and logs', async () => {
      const status = (await (await request('/api/status')).json()).data;
      assert.equal(status.meta.signatureVerification, true);
      assert.equal(status.dryRun, false);

      const stats = (await (await request('/api/stats')).json()).data;
      assert.ok(stats.totals.received >= 1);

      const activity = (await (await request('/api/activity?channel=messenger&status=sent')).json()).data;
      assert.ok(activity.every((a) => a.channel === 'messenger' && a.status === 'sent'));

      assert.equal((await request('/api/logs')).status, 200);
    });

    it('exports and restores backups', async () => {
      const backup = await (await request('/api/backup')).json();
      assert.ok(Array.isArray(backup.rules) && backup.rules.length > 0);
      backup.rules = backup.rules.slice(0, 1);
      const restored = await request('/api/backup/restore', { method: 'POST', body: backup });
      assert.equal(restored.status, 200);
      assert.equal((await restored.json()).data.rules.length, 1);
    });

    it('returns JSON errors for bad JSON and unknown routes', async () => {
      const badJson = await request('/api/settings', { method: 'PATCH', body: '{nope', headers: { 'Content-Type': 'application/json' } });
      assert.equal(badJson.status, 400);
      assert.equal((await badJson.json()).error.code, 'invalid_json');
      assert.equal((await request('/api/does-not-exist')).status, 404);
    });

    it('logs out and invalidates the session', async () => {
      assert.equal((await request('/api/auth/logout', { method: 'POST' })).status, 200);
      assert.equal((await request('/api/rules')).status, 401);
    });
  });
});
