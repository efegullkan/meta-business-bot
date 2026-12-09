import crypto from 'node:crypto';
import { JsonFileStore } from './jsonFileStore.js';
import { ruleInputSchema } from '../domain/schemas.js';
import { DEFAULT_RULES } from '../domain/defaultRules.js';
import { NotFoundError, ValidationError } from '../core/errors.js';

const now = () => new Date().toISOString();

export function buildRule(input, { id = crypto.randomUUID(), createdAt = now() } = {}) {
  const data = ruleInputSchema.parse(input);
  return { id, ...data, hits: 0, lastMatchedAt: null, createdAt, updatedAt: createdAt };
}

const sortRules = (rules) =>
  [...rules].sort((a, b) => b.priority - a.priority || a.createdAt.localeCompare(b.createdAt));

export class RulesRepository {
  constructor(filePath) {
    this.store = new JsonFileStore(filePath, {
      defaults: () => ({ version: 1, rules: DEFAULT_RULES.map((rule) => buildRule(rule)) }),
    });
  }

  async init() {
    const data = await this.store.load();
    if (!data || !Array.isArray(data.rules)) await this.store.save({ version: 1, rules: [] });
  }

  /** Rules ordered by priority (highest first). */
  list() {
    return structuredClone(sortRules(this.store.get().rules));
  }

  get(id) {
    const rule = this.store.get().rules.find((r) => r.id === id);
    if (!rule) throw new NotFoundError('Rule');
    return structuredClone(rule);
  }

  async create(input) {
    const rule = buildRule(input);
    await this.store.update((data) => {
      data.rules.push(rule);
      return data;
    });
    return rule;
  }

  async update(id, input) {
    const parsed = ruleInputSchema.parse(input);
    let updated;
    await this.store.update((data) => {
      const index = data.rules.findIndex((r) => r.id === id);
      if (index === -1) throw new NotFoundError('Rule');
      updated = { ...data.rules[index], ...parsed, updatedAt: now() };
      data.rules[index] = updated;
      return data;
    });
    return updated;
  }

  async remove(id) {
    await this.store.update((data) => {
      const before = data.rules.length;
      data.rules = data.rules.filter((r) => r.id !== id);
      if (data.rules.length === before) throw new NotFoundError('Rule');
      return data;
    });
  }

  async recordHit(id) {
    await this.store.update((data) => {
      const rule = data.rules.find((r) => r.id === id);
      if (rule) {
        rule.hits = (rule.hits ?? 0) + 1;
        rule.lastMatchedAt = now();
      }
      return data;
    });
  }

  /** Replaces every rule (used by backup restore). All-or-nothing validation. */
  async replaceAll(rules) {
    if (!Array.isArray(rules)) throw new ValidationError([{ path: 'rules', message: 'must be an array' }]);
    const issues = [];
    const built = rules.map((rule, i) => {
      try {
        return buildRule(rule, { id: typeof rule.id === 'string' && rule.id ? rule.id : undefined });
      } catch (err) {
        issues.push(...(err.details ?? []).map((d) => ({ ...d, path: `rules[${i}].${d.path}` })));
        return null;
      }
    });
    if (issues.length > 0) throw new ValidationError(issues);
    await this.store.save({ version: 1, rules: built });
    return built;
  }
}
