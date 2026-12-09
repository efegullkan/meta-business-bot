import { JsonFileStore } from './jsonFileStore.js';
import { defaultSettings, settingsSchema } from '../domain/schemas.js';
import { deepMerge } from '../utils/object.js';

export class SettingsRepository {
  constructor(filePath, { logger } = {}) {
    this.store = new JsonFileStore(filePath, { defaults: defaultSettings });
    this.logger = logger;
  }

  async init() {
    const raw = await this.store.load();
    let normalized;
    try {
      // Fills in defaults for fields added in newer versions.
      normalized = settingsSchema.parse(deepMerge(defaultSettings(), raw ?? {}));
    } catch (err) {
      this.logger?.warn('Stored settings were invalid, resetting to defaults', { issues: err.details });
      normalized = defaultSettings();
    }
    await this.store.save(normalized);
  }

  get() {
    return structuredClone(this.store.get());
  }

  /** Partial update: `patch` is deep-merged into the current settings, then validated. */
  update(patch) {
    return this.store.update((current) => settingsSchema.parse(deepMerge(current, patch ?? {})));
  }

  replace(settings) {
    return this.store.save(settingsSchema.parse(deepMerge(defaultSettings(), settings ?? {})));
  }
}
