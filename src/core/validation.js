import { ValidationError } from './errors.js';

/**
 * Minimal, dependency-free schema validation.
 *
 *   const schema = v.object({ name: v.string({ min: 1 }), age: v.number().optional() });
 *   const value = schema.parse(input); // throws ValidationError with per-field issues
 */

const fail = (issues, path, message) => {
  issues.push({ path: path || '(root)', message });
  return undefined;
};

const clone = (value) => (typeof value === 'function' ? value() : structuredClone(value));

export class Schema {
  constructor(check) {
    this._check = check;
    this._optional = false;
    this._default = undefined;
    this._refinements = [];
  }

  _copy() {
    const s = new Schema(this._check);
    s._optional = this._optional;
    s._default = this._default;
    s._refinements = [...this._refinements];
    return s;
  }

  optional() {
    const s = this._copy();
    s._optional = true;
    return s;
  }

  default(value) {
    const s = this._copy();
    s._default = value;
    return s;
  }

  /** `fn` returns true when valid, or a string / false describing the problem. */
  refine(fn, message = 'is invalid') {
    const s = this._copy();
    s._refinements.push({ fn, message });
    return s;
  }

  run(value, path, issues) {
    let input = value;
    if (input === undefined || input === null) {
      if (this._default !== undefined) input = clone(this._default);
      else if (this._optional) return undefined;
      else return fail(issues, path, 'is required');
    }
    const before = issues.length;
    const result = this._check(input, path, issues);
    if (issues.length > before) return undefined;
    for (const { fn, message } of this._refinements) {
      const outcome = fn(result);
      if (outcome !== true) return fail(issues, path, typeof outcome === 'string' ? outcome : message);
    }
    return result;
  }

  parse(value) {
    const issues = [];
    const result = this.run(value, '', issues);
    if (issues.length > 0) throw new ValidationError(issues);
    return result;
  }
}

export const v = {
  string: ({ min = 0, max = 10_000, trim = true, pattern, patternMessage } = {}) =>
    new Schema((value, path, issues) => {
      if (typeof value !== 'string') return fail(issues, path, 'must be a string');
      const s = trim ? value.trim() : value;
      if (s.length < min) return fail(issues, path, min === 1 ? 'must not be empty' : `must be at least ${min} characters`);
      if (s.length > max) return fail(issues, path, `must be at most ${max} characters`);
      if (pattern && !pattern.test(s)) return fail(issues, path, patternMessage ?? 'has an invalid format');
      return s;
    }),

  number: ({ min = -Infinity, max = Infinity, integer = false } = {}) =>
    new Schema((value, path, issues) => {
      const n = typeof value === 'string' && value.trim() !== '' ? Number(value) : value;
      if (typeof n !== 'number' || !Number.isFinite(n)) return fail(issues, path, 'must be a number');
      if (integer && !Number.isInteger(n)) return fail(issues, path, 'must be an integer');
      if (n < min) return fail(issues, path, `must be >= ${min}`);
      if (n > max) return fail(issues, path, `must be <= ${max}`);
      return n;
    }),

  boolean: () =>
    new Schema((value, path, issues) =>
      typeof value === 'boolean' ? value : fail(issues, path, 'must be true or false'),
    ),

  enum: (values) =>
    new Schema((value, path, issues) =>
      values.includes(value) ? value : fail(issues, path, `must be one of: ${values.join(', ')}`),
    ),

  array: (item, { min = 0, max = 1000, unique = false } = {}) =>
    new Schema((value, path, issues) => {
      if (!Array.isArray(value)) return fail(issues, path, 'must be an array');
      if (value.length < min) return fail(issues, path, `must contain at least ${min} item(s)`);
      if (value.length > max) return fail(issues, path, `must contain at most ${max} items`);
      const out = value.map((entry, i) => item.run(entry, `${path}[${i}]`, issues));
      return unique ? [...new Set(out)] : out;
    }),

  /** Unknown keys are stripped. */
  object: (shape) =>
    new Schema((value, path, issues) => {
      if (typeof value !== 'object' || Array.isArray(value)) return fail(issues, path, 'must be an object');
      const out = {};
      for (const [key, schema] of Object.entries(shape)) {
        const result = schema.run(value[key], path ? `${path}.${key}` : key, issues);
        if (result !== undefined) out[key] = result;
      }
      return out;
    }),
};
