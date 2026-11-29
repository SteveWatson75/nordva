import { openSync, closeSync, unlinkSync, writeFileSync } from 'node:fs';
export function acquireExecutionLock(path: string) {
  const fd = openSync(path, 'wx', 0o600);
  writeFileSync(
    fd,
    JSON.stringify({ pid: process.pid, startedAt: new Date().toISOString() }),
  );
  let released = false;
  return () => {
    if (released) return;
    released = true;
    closeSync(fd);
    unlinkSync(path);
  };
}
