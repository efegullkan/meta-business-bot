import fs from 'node:fs/promises';
import path from 'node:path';

const RETRYABLE_FS_ERRORS = new Set(['EPERM', 'EBUSY', 'EACCES']);

/** Writes to a temp file then renames it over the target, so a crash never leaves a half-written file. */
async function writeAtomic(filePath, content) {
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  const tmp = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  await fs.writeFile(tmp, content, 'utf8');
  for (let attempt = 0; ; attempt++) {
    try {
      await fs.rename(tmp, filePath);
      return;
    } catch (err) {
      // Windows: antivirus / indexers can briefly lock the target file.
      if (attempt < 4 && RETRYABLE_FS_ERRORS.has(err.code)) {
        await new Promise((r) => setTimeout(r, 50 * (attempt + 1)));
        continue;
      }
      await fs.rm(tmp, { force: true });
      throw err;
    }
  }
}

/**
 * JSON document persisted to disk.
 * - Atomic writes (tmp file + rename)
 * - All mutations are serialized through a lock, so concurrent updates never lose data
 * - A corrupt file is backed up and replaced with defaults instead of crashing the app
 */
export class JsonFileStore {
  constructor(filePath, { defaults = () => null } = {}) {
    this.filePath = filePath;
    this.defaults = defaults;
    this.data = undefined;
    this.lock = Promise.resolve();
    this.recoveredFrom = null;
  }

  async load() {
    try {
      this.data = JSON.parse(await fs.readFile(this.filePath, 'utf8'));
    } catch (err) {
      if (err.code === 'ENOENT') {
        this.data = this.defaults();
        await writeAtomic(this.filePath, JSON.stringify(this.data, null, 2));
      } else if (err instanceof SyntaxError) {
        this.recoveredFrom = `${this.filePath}.corrupt-${Date.now()}`;
        await fs.rename(this.filePath, this.recoveredFrom);
        this.data = this.defaults();
        await writeAtomic(this.filePath, JSON.stringify(this.data, null, 2));
      } else {
        throw err;
      }
    }
    return this.data;
  }

  get() {
    return this.data;
  }

  #withLock(task) {
    const run = this.lock.then(task, task);
    this.lock = run.catch(() => {});
    return run;
  }

  save(data) {
    return this.#withLock(async () => {
      this.data = data;
      await writeAtomic(this.filePath, JSON.stringify(data, null, 2));
      return data;
    });
  }

  /** Applies `mutator(copy)` and persists its return value. */
  update(mutator) {
    return this.#withLock(async () => {
      const next = await mutator(structuredClone(this.data));
      await writeAtomic(this.filePath, JSON.stringify(next, null, 2));
      this.data = next;
      return next;
    });
  }
}
