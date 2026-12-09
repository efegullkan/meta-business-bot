import fs from 'node:fs/promises';
import path from 'node:path';
import { buildRule } from './rulesRepository.js';
import { DEFAULT_RULES } from '../domain/defaultRules.js';
import { defaultSettings, settingsSchema } from '../domain/schemas.js';
import { deepMerge } from '../utils/object.js';

const exists = (p) => fs.access(p).then(() => true, () => false);

async function readJson(file) {
  try {
    return JSON.parse(await fs.readFile(file, 'utf8'));
  } catch {
    return null;
  }
}

/**
 * Upgrades data written by v1 (data/settings.txt + data/responses.txt) to the v2 format.
 * Legacy files are moved to data/legacy/ — nothing is deleted.
 */
export async function migrateLegacyData(dataDir, logger) {
  const legacy = {
    settings: path.join(dataDir, 'settings.txt'),
    responses: path.join(dataDir, 'responses.txt'),
  };
  const [hasSettings, hasResponses] = await Promise.all([exists(legacy.settings), exists(legacy.responses)]);
  if (!hasSettings && !hasResponses) return null;

  const report = { rules: 0, settings: false };
  const rulesFile = path.join(dataDir, 'rules.json');
  const settingsFile = path.join(dataDir, 'settings.json');

  if (hasResponses && !(await exists(rulesFile))) {
    const old = (await readJson(legacy.responses)) ?? [];
    const imported = [];
    for (const [i, item] of (Array.isArray(old) ? old : []).entries()) {
      try {
        imported.push(
          buildRule({
            name: `Imported rule ${i + 1}`,
            keywords: Array.isArray(item.keywords) ? item.keywords : [String(item.keywords ?? '')],
            responses: [String(item.response ?? '')],
          }),
        );
      } catch (err) {
        logger?.warn('Skipped an invalid legacy rule', { index: i, issues: err.details });
      }
    }
    const rules = [...imported, ...DEFAULT_RULES.map((r) => buildRule(r))];
    await fs.writeFile(rulesFile, JSON.stringify({ version: 1, rules }, null, 2), 'utf8');
    report.rules = imported.length;
  }

  if (hasSettings && !(await exists(settingsFile))) {
    const old = (await readJson(legacy.settings)) ?? {};
    const patch = {
      bot: { enabled: old.enabled ?? true },
      channels: {
        instagram_comment: old.autoReplyComments ?? true,
        facebook_comment: old.autoReplyComments ?? true,
        instagram_dm: old.autoReplyMessages ?? true,
        messenger: old.autoReplyMessages ?? true,
      },
      behavior: Number.isInteger(old.responseDelay) ? { replyDelayMs: Math.min(old.responseDelay, 60_000) } : {},
      messages: old.defaultMessages?.default ? { dmFallback: String(old.defaultMessages.default).slice(0, 1000) } : {},
    };
    let settings;
    try {
      settings = settingsSchema.parse(deepMerge(defaultSettings(), patch));
    } catch {
      settings = defaultSettings();
    }
    await fs.writeFile(settingsFile, JSON.stringify(settings, null, 2), 'utf8');
    report.settings = true;
  }

  // Move v1 artifacts out of the way.
  const legacyDir = path.join(dataDir, 'legacy');
  await fs.mkdir(legacyDir, { recursive: true });
  for (const name of ['settings.txt', 'responses.txt', 'ngrok.url']) {
    const src = path.join(dataDir, name);
    if (await exists(src)) await fs.rename(src, path.join(legacyDir, name)).catch(() => {});
  }
  for (const dir of ['responses', 'settings']) {
    await fs.rmdir(path.join(dataDir, dir)).catch(() => {}); // only removes if empty
  }

  logger?.info('Migrated v1 data to the v2 format (originals kept in data/legacy/)', report);
  return report;
}
