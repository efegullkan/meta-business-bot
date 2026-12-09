import fs from 'node:fs/promises';
import path from 'node:path';
import { EventBus } from './core/eventBus.js';
import { Logger } from './core/logger.js';
import { SettingsRepository } from './storage/settingsRepository.js';
import { RulesRepository } from './storage/rulesRepository.js';
import { ActivityRepository } from './storage/activityRepository.js';
import { DedupeStore } from './storage/dedupeStore.js';
import { migrateLegacyData } from './storage/migrateLegacyData.js';
import { createGraphClient } from './services/meta/graphClient.js';
import { MetaService } from './services/meta/metaService.js';
import { createAiProvider } from './services/ai/providers.js';
import { ReplyEngine } from './services/replyEngine.js';
import { EventProcessor } from './services/eventProcessor.js';
import { AuthService } from './services/authService.js';

/**
 * Composition root: builds every service once and wires dependencies explicitly.
 * Tests pass `overrides` (fake Graph client, fake AI, silent logger, …).
 */
export async function createContainer(config, overrides = {}) {
  const bus = overrides.bus ?? new EventBus();
  const logger = overrides.logger ?? new Logger({ level: config.log.level, format: config.log.format, bus });

  await fs.mkdir(config.dataDir, { recursive: true });
  await migrateLegacyData(config.dataDir, logger.child({ scope: 'migration' }));

  const file = (name) => path.join(config.dataDir, name);
  const settingsRepo = new SettingsRepository(file('settings.json'), { logger });
  const rulesRepo = new RulesRepository(file('rules.json'));
  const activityRepo = new ActivityRepository(file('activity.json'), { bus });
  const dedupe = new DedupeStore(file('processed-events.json'));
  await Promise.all([settingsRepo.init(), rulesRepo.init(), activityRepo.init(), dedupe.init()]);

  const graph =
    overrides.graph ??
    createGraphClient({
      version: config.meta.graphVersion,
      accessToken: config.meta.pageAccessToken,
      appSecret: config.meta.appSecret,
      logger: logger.child({ scope: 'graph' }),
    });
  const meta = new MetaService({
    graph,
    pageId: config.meta.pageId,
    igAccountId: config.meta.igAccountId,
    logger: logger.child({ scope: 'meta' }),
  });

  const ai = overrides.ai ?? createAiProvider(config.ai);
  const replyEngine = new ReplyEngine({ rulesRepo, ai, logger: logger.child({ scope: 'ai' }), ...overrides.replyEngineOptions });
  const processor = new EventProcessor({
    settingsRepo,
    rulesRepo,
    activityRepo,
    dedupe,
    replyEngine,
    meta,
    logger: logger.child({ scope: 'bot' }),
    ...overrides.processorOptions,
  });
  const auth = new AuthService(config.auth);

  const runtime = { startedAt: new Date(), publicUrl: config.server.publicUrl || null };

  return {
    config,
    bus,
    logger,
    settingsRepo,
    rulesRepo,
    activityRepo,
    dedupe,
    meta,
    ai,
    replyEngine,
    processor,
    auth,
    runtime,
    async close() {
      await processor.idle();
      await dedupe.flush();
    },
  };
}
