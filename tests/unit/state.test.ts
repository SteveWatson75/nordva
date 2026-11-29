import { readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';
import {
  validateState,
  roadmapSchema,
  projectSchema,
} from '../../src/state/schema.js';
import { selectTask } from '../../src/state/policy.js';
const load = () =>
  validateState(
    JSON.parse(readFileSync('state/project.json', 'utf8')),
    JSON.parse(readFileSync('state/roadmap.json', 'utf8')),
  );
describe('state integrity and deterministic selection', () => {
  it('validates the complete roadmap', () => {
    expect(load().roadmap.phases).toHaveLength(12);
  });
  it('selects by dependency and priority; closes foundation gate', () => {
    const { project, roadmap } = load();
    project.status = 'active';
    project.pendingOwnerDecisions = [];
    project.foundationApproved = false;
    for (const t of roadmap.tasks) {
      t.status = t.phase === 'P01' ? 'completed' : 'pending';
      t.blocker = null;
    }
    expect(selectTask(project, roadmap)).toBeNull();
    project.foundationApproved = true;
    expect(selectTask(project, roadmap)?.id).toBe('P02-01');
    roadmap.tasks.find((t) => t.id === 'P02-01')!.status = 'blocked';
    expect(selectTask(project, roadmap)).toBeNull();
  });
  it('rejects escalation and malformed flags', () => {
    expect(
      projectSchema.safeParse({
        ...load().project,
        execution: { ...load().project.execution, paidModelExecution: true },
      }).success,
    ).toBe(false);
  });
  it('rejects duplicate, unknown and cyclic dependencies', () => {
    for (const mode of ['duplicate', 'unknown', 'cycle']) {
      const { roadmap } = load();
      if (mode === 'duplicate') roadmap.tasks.push(roadmap.tasks[0]!);
      if (mode === 'unknown') roadmap.tasks[0]!.dependencies = ['P12-99'];
      if (mode === 'cycle') roadmap.tasks[0]!.dependencies = ['P12-03'];
      expect(roadmapSchema.safeParse(roadmap).success).toBe(false);
    }
  });
  it('rejects unsupported completion claims', () => {
    const { roadmap } = load();
    roadmap.tasks[0]!.status = 'completed';
    roadmap.tasks[0]!.completionEvidence = [];
    expect(roadmapSchema.safeParse(roadmap).success).toBe(false);
  });
  it('stops at repair limit and owner gate', () => {
    const { project, roadmap } = load();
    project.status = 'active';
    project.pendingOwnerDecisions = [];
    for (const t of roadmap.tasks) {
      t.status = 'pending';
      t.blocker = null;
    }
    roadmap.tasks[0]!.attemptCount = 2;
    expect(selectTask(project, roadmap)).toBeNull();
    project.pendingOwnerDecisions = ['D01'];
    expect(selectTask(project, roadmap)).toBeNull();
  });
});

it('does not resume a feature claim before foundation approval', () => {
  const { project, roadmap } = load();
  project.status = 'active';
  project.pendingOwnerDecisions = [];
  project.foundationApproved = false;
  for (const task of roadmap.tasks) {
    task.status = task.phase === 'P01' ? 'completed' : 'pending';
    task.blocker = null;
  }
  roadmap.tasks.find((t) => t.id === 'P02-01')!.status = 'in_progress';
  expect(selectTask(project, roadmap)).toBeNull();
});
