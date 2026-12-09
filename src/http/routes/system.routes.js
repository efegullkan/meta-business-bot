import express from 'express';
import { asyncHandler } from '../middleware/errorHandler.js';
import { APP_VERSION } from '../../core/version.js';
import { CHANNEL_LIST } from '../../domain/channels.js';
import { v } from '../../core/validation.js';

const playgroundSchema = v.object({
  text: v.string({ min: 1, max: 2000 }),
  channel: v.enum(CHANNEL_LIST).default('instagram_dm'),
  senderName: v.string({ max: 80 }).default(''),
});

export function systemRouter(container) {
  const { config, meta, ai, settingsRepo, rulesRepo, replyEngine, runtime, logger } = container;
  const router = express.Router();

  // Static configuration summary (no secrets).
  router.get('/status', (_req, res) => {
    const settings = settingsRepo.get();
    res.json({
      data: {
        version: APP_VERSION,
        environment: config.env,
        startedAt: runtime.startedAt.toISOString(),
        uptimeSeconds: Math.round(process.uptime()),
        dryRun: settings.bot.dryRun || !meta.isConfigured,
        botEnabled: settings.bot.enabled,
        webhookUrl: runtime.publicUrl ? `${runtime.publicUrl}/webhook` : null,
        meta: {
          configured: meta.isConfigured,
          pageId: config.meta.pageId || null,
          instagramAccountId: config.meta.igAccountId || null,
          graphVersion: config.meta.graphVersion,
          signatureVerification: Boolean(config.meta.appSecret),
        },
        ai: { provider: ai.name, model: ai.model, available: ai.isAvailable, enabled: settings.ai.enabled },
        rules: { total: rulesRepo.list().length, enabled: rulesRepo.list().filter((r) => r.enabled).length },
      },
    });
  });

  // Live Graph API check (calls Meta).
  router.get(
    '/status/meta',
    asyncHandler(async (_req, res) => {
      res.json({ data: await meta.getStatus() });
    }),
  );

  // Dry-run the reply pipeline for a test message — nothing is sent.
  router.post(
    '/playground',
    asyncHandler(async (req, res) => {
      const input = playgroundSchema.parse(req.body);
      const started = Date.now();
      const decision = await replyEngine.decide(
        {
          id: `playground-${started}`,
          channel: input.channel,
          text: input.text,
          sender: { id: 'playground', name: input.senderName || null },
          isReply: false,
        },
        settingsRepo.get(),
      );
      res.json({ data: { reply: decision?.text ?? null, ...(decision ?? { source: 'none' }), ms: Date.now() - started } });
    }),
  );

  // Backup / restore of settings + rules.
  router.get('/backup', (_req, res) => {
    const date = new Date().toISOString().slice(0, 10);
    res.setHeader('Content-Disposition', `attachment; filename="meta-business-bot-backup-${date}.json"`);
    res.json({ app: 'meta-business-bot', version: APP_VERSION, exportedAt: new Date().toISOString(), settings: settingsRepo.get(), rules: rulesRepo.list() });
  });

  router.post(
    '/backup/restore',
    asyncHandler(async (req, res) => {
      const { settings, rules } = req.body ?? {};
      if (rules !== undefined) await rulesRepo.replaceAll(rules);
      if (settings !== undefined) await settingsRepo.replace(settings);
      logger.info('Backup restored', { rules: Array.isArray(rules) ? rules.length : 0, settings: settings !== undefined });
      res.json({ data: { settings: settingsRepo.get(), rules: rulesRepo.list() } });
    }),
  );

  return router;
}
