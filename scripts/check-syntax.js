#!/usr/bin/env node
/**
 * Lightweight static check used in CI: parses every JS file with `node --check`.
 * (A full ESLint setup can be added later; this keeps the project dependency-free.)
 */
import { spawnSync } from 'node:child_process';
import { readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dirs = ['src', 'public/assets/js', 'scripts', 'tests'];

function* walk(dir) {
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) yield* walk(full);
    else if (full.endsWith('.js')) yield full;
  }
}

let failed = 0;
let count = 0;
for (const dir of dirs) {
  for (const file of walk(path.join(root, dir))) {
    count++;
    const result = spawnSync(process.execPath, ['--check', file], { encoding: 'utf8' });
    if (result.status !== 0) {
      failed++;
      console.error(`✗ ${path.relative(root, file)}\n${result.stderr}`);
    }
  }
}

console.log(failed ? `\n${failed} of ${count} files have syntax errors.` : `✓ ${count} files OK`);
process.exit(failed ? 1 : 0);
