import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { it, expect } from 'vitest';
import { acquireExecutionLock } from '../../src/state/lock.js';
it('excludes concurrent claimants and releases idempotently', () => {
  const dir = mkdtempSync(join(tmpdir(), 'retail-lock-'));
  const path = join(dir, 'execution.lock');
  try {
    const release = acquireExecutionLock(path);
    expect(() => acquireExecutionLock(path)).toThrow(/EEXIST/);
    release();
    release();
    const second = acquireExecutionLock(path);
    second();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
