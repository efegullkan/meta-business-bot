import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { loadConfig } from '../src/config/env.js';
import { createContainer } from '../src/container.js';
import { createApp } from '../src/app.js';
import { createSilentLogger } from '../src/core/logger.js';

export const fixture = async (name) =>
  JSON.parse(await fs.readFile(new URL(`./fixtures/${name}.json`, import.meta.url), 'utf8'));

export const tempDir = () => fs.mkdtemp(path.join(os.tmpdir(), 'mbb-test-'));

/** Records Graph API calls instead of hitting Meta. */
export function fakeGraph({ fail = false } = {}) {
  const calls = [];
  return {
    calls,
    isConfigured: true,
    async get(endpoint) {
      return { id: endpoint, name: 'Test Page' };
    },
    async post(endpoint, body) {
      calls.push({ endpoint, body });
      if (fail) throw new Error('Graph API down');
      return { id: 'ok' };
    },
  };
}

export const TEST_ENV = {
  NODE_ENV: 'test',
  ADMIN_PASSWORD: 'correct horse battery staple',
  SESSION_SECRET: 'test-session-secret',
  META_VERIFY_TOKEN: 'verify-me',
  META_APP_SECRET: 'app-secret',
  META_PAGE_ACCESS_TOKEN: 'page-token',
  META_PAGE_ID: '100000000000001',
  META_IG_ACCOUNT_ID: '17841400000000000',
};

/** Spins up the full app on a random port with isolated storage. */
export async function startTestServer({ env = {}, graph = fakeGraph(), ai } = {}) {
  const dataDir = await tempDir();
  const config = loadConfig({ ...TEST_ENV, DATA_DIR: dataDir, ...env });
  const container = await createContainer(config, {
    logger: createSilentLogger(),
    graph,
    ...(ai && { ai }),
    processorOptions: { sleep: async () => {} },
  });
  const app = createApp(container);
  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  return {
    baseUrl,
    container,
    graph,
    config,
    async close() {
      await container.close();
      await new Promise((r) => server.close(r));
      await fs.rm(dataDir, { recursive: true, force: true });
    },
  };
}
