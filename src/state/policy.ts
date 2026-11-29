import type { Project, Roadmap } from './schema.js';
export function selectTask(project: Project, roadmap: Roadmap) {
  if (project.pendingOwnerDecisions.length || project.status !== 'active')
    return null;
  const active = roadmap.tasks.find((t) =>
    ['in_progress', 'verifying'].includes(t.status),
  );
  const complete = new Set(
    roadmap.tasks.filter((t) => t.status === 'completed').map((t) => t.id),
  );
  if (active)
    return (active.phase === 'P01' || project.foundationApproved) &&
      active.dependencies.every((d) => complete.has(d))
      ? active
      : null;
  return (
    roadmap.tasks
      .filter(
        (t) =>
          ['pending', 'ready'].includes(t.status) &&
          t.attemptCount < project.execution.maxRepairAttempts &&
          !t.blocker &&
          t.dependencies.every((d) => complete.has(d)) &&
          (t.phase === 'P01' || project.foundationApproved),
      )
      .sort((a, b) => a.priority - b.priority || a.id.localeCompare(b.id))[0] ??
    null
  );
}
