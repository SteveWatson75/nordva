import { readFileSync, writeFileSync, renameSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { validateState } from '../src/state/schema.js';
import { selectTask } from '../src/state/policy.js';
import { acquireExecutionLock } from '../src/state/lock.js';
const load = () =>
  validateState(
    JSON.parse(readFileSync('state/project.json', 'utf8')),
    JSON.parse(readFileSync('state/roadmap.json', 'utf8')),
  );
const git = (...args: string[]) =>
  execFileSync('git', args, { encoding: 'utf8' }).trim();
console.log('Branch:', git('branch', '--show-current'));
console.log('HEAD:', git('rev-parse', '--verify', 'HEAD'));
console.log('Recent commits:', git('log', '-3', '--oneline'));
console.log('Working tree:', git('status', '--porcelain') || 'clean');
console.log(
  'Remote:',
  git('remote', '-v') || 'none; GitHub reconciliation unavailable',
);
console.log(readFileSync('state/decisions-required.md', 'utf8'));
const { project, roadmap } = load();
const task = selectTask(project, roadmap);
console.log(
  task
    ? `Next: ${task.id} — ${task.title}\n${task.acceptanceCriteria.join('\n')}\nVerify: ${task.verificationCommands.join(' ; ')}`
    : 'No eligible task; resolve the recorded gate/blocker.',
);
if (process.argv.includes('--claim')) {
  const unlock = acquireExecutionLock('.state-lock');
  try {
    // Re-read under the lock. A pre-lock snapshot may already be stale.
    const fresh = load();
    if (git('status', '--porcelain'))
      throw new Error('Refusing claim with unexplained working-tree changes');
    const selected = selectTask(fresh.project, fresh.roadmap);
    if (!selected) throw new Error('No eligible task');
    if (!['pending', 'ready'].includes(selected.status))
      throw new Error(
        'Existing execution requires reconciliation before claim',
      );
    selected.status = 'in_progress';
    writeFileSync(
      'state/roadmap.json.tmp',
      JSON.stringify(fresh.roadmap, null, 2) + '\n',
    );
    renameSync('state/roadmap.json.tmp', 'state/roadmap.json');
    console.log(
      `Claim held for ${selected.id}. Follow AGENTS.md; Ctrl-C releases the lock. Task status persists for crash recovery.`,
    );
    const timer = setInterval(() => {}, 1000);
    const release = () => {
      clearInterval(timer);
      unlock();
      process.exit(0);
    };
    process.on('SIGINT', release);
    process.on('SIGTERM', release);
  } catch (error) {
    unlock();
    throw error;
  }
}
