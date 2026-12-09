import 'dotenv/config';
import fs from 'node:fs/promises';
import path from 'node:path';
import { ConfigError, loadConfig } from './config/env.js';
import { EventBus } from './core/eventBus.js';
import { Logger } from './core/logger.js';
import { APP_VERSION } from './core/version.js';
import { createContainer } from './container.js';
import { createApp } from './app.js';
import { startTunnel, stopTunnel } from './integrations/tunnel.js';

async function main() {
  let config;
  try {
    config = loadConfig();
  } catch (err) {
    if (err instanceof ConfigError) {
      console.error(`\n${err.message}\n\nCopy .env.example to .env and fill in the values.\n`);
      process.exit(1);
    }
    throw err;
  }

  const bus = new EventBus();
  const logger = new Logger({ level: config.log.level, format: config.log.format, bus });
  const log = logger.child({ scope: 'server' });
  log.info(`Meta Business Bot v${APP_VERSION} starting (${config.env})`);
  for (const warning of config.warnings) log.warn(warning);

  const container = await createContainer(config, { bus, logger });
  const app = createApp(container);
  const pidFile = path.join(config.dataDir, 'bot.pid');

  const server = app.listen(config.server.port, config.server.host, async () => {
    const local = `http://localhost:${config.server.port}`;
    log.info(`Dashboard:   ${local}`);
    log.info(`Webhook:     ${local}/webhook`);
    if (config.auth.generatedPassword) {
      log.warn(`ADMIN_PASSWORD is not set. Temporary dashboard password for this run: ${config.auth.adminPassword}`);
    }
    if (config.meta.generatedVerifyToken) {
      log.warn(`META_VERIFY_TOKEN is not set. Temporary verify token for this run: ${config.meta.verifyToken}`);
    }

    const tunnelUrl = await startTunnel(config, logger.child({ scope: 'tunnel' }));
    if (tunnelUrl) {
      container.runtime.publicUrl = tunnelUrl;
      log.info(`Public URL:  ${tunnelUrl}  →  set ${tunnelUrl}/webhook as the callback URL in Meta`);
    }
  });

  server.on('error', (err) => {
    log.error(err.code === 'EADDRINUSE' ? `Port ${config.server.port} is already in use` : 'Server error', { error: err });
    process.exit(1);
  });

  await fs.writeFile(pidFile, String(process.pid), 'utf8');

  let shuttingDown = false;
  const shutdown = async (signal) => {
    if (shuttingDown) return;
    shuttingDown = true;
    log.info(`${signal} received, shutting down gracefully…`);
    const force = setTimeout(() => process.exit(1), 10_000);
    force.unref();
    server.close();
    try {
      await container.close();
      await stopTunnel();
      await fs.rm(pidFile, { force: true });
    } catch (err) {
      log.error('Error during shutdown', { error: err });
    }
    process.exit(0);
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('unhandledRejection', (reason) => log.error('Unhandled promise rejection', { error: reason }));
}

main().catch((err) => {
  console.error('Fatal error during startup:', err);
  process.exit(1);
});
