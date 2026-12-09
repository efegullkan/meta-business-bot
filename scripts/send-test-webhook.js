#!/usr/bin/env node
/**
 * Sends a sample webhook to a running bot, signed exactly like Meta signs it.
 *
 *   npm run webhook:test                          # default: instagram-comment
 *   npm run webhook:test -- messenger-message
 *   npm run webhook:test -- instagram-dm --text "Do you ship to Berlin?"
 *   npm run webhook:test -- facebook-comment --url https://my-bot.example.com
 *
 * Fixtures live in tests/fixtures. Each run gets a unique message/comment id,
 * so the bot's de-duplication does not swallow repeated tests.
 */
import 'dotenv/config';
import crypto from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';

const args = process.argv.slice(2);
const flag = (name) => {
  const i = args.indexOf(`--${name}`);
  return i === -1 ? undefined : args[i + 1];
};
const name = args.find((a, i) => !a.startsWith('--') && !args[i - 1]?.startsWith('--')) ?? 'instagram-comment';
const baseUrl = (flag('url') ?? `http://localhost:${process.env.PORT || 3000}`).replace(/\/+$/, '');
const text = flag('text');

const fixturesDir = new URL('../tests/fixtures/', import.meta.url);
let payload;
try {
  payload = JSON.parse(await readFile(new URL(`${name}.json`, fixturesDir), 'utf8'));
} catch {
  const available = (await readdir(fixturesDir)).map((f) => f.replace('.json', ''));
  console.error(`Unknown fixture "${name}". Available: ${available.join(', ')}`);
  process.exit(1);
}

const suffix = Date.now().toString(36);
for (const entry of payload.entry) {
  for (const m of entry.messaging ?? []) {
    if (m.message) {
      m.message.mid = `${m.message.mid}-${suffix}`;
      if (text) m.message.text = text;
      m.sender.id = `${m.sender.id.slice(0, -4)}${Math.floor(Math.random() * 9000 + 1000)}`;
    }
  }
  for (const c of entry.changes ?? []) {
    if (c.value.id) c.value.id = `${c.value.id}-${suffix}`;
    if (c.value.comment_id) c.value.comment_id = `${c.value.comment_id}-${suffix}`;
    if (text) {
      if ('text' in c.value) c.value.text = text;
      if ('message' in c.value) c.value.message = text;
    }
  }
}

const body = JSON.stringify(payload);
const headers = { 'Content-Type': 'application/json' };
if (process.env.META_APP_SECRET) {
  headers['X-Hub-Signature-256'] = `sha256=${crypto.createHmac('sha256', process.env.META_APP_SECRET).update(body).digest('hex')}`;
}

try {
  const res = await fetch(`${baseUrl}/webhook`, { method: 'POST', headers, body });
  console.log(`${res.status} ${res.statusText} — ${await res.text()}`);
  console.log(`Sent "${name}" to ${baseUrl}/webhook. Check the dashboard's Activity page.`);
  process.exit(res.ok ? 0 : 1);
} catch (err) {
  console.error(`Could not reach ${baseUrl}: ${err.message}. Is the bot running?`);
  process.exit(1);
}
