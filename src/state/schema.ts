import { z } from 'zod';
const id = z.string().regex(/^P(0[1-9]|1[0-2])-\d{2}$/);
export const taskStatus = z.enum([
  'pending',
  'ready',
  'in_progress',
  'verifying',
  'awaiting_review',
  'blocked',
  'completed',
  'failed',
]);
export const projectSchema = z.strictObject({
  schemaVersion: z.literal(1),
  project: z.literal('retail-campaign-intelligence'),
  status: z.enum(['active', 'awaiting_foundation_approval', 'blocked']),
  currentPhase: z.string().regex(/^P(0[1-9]|1[0-2])$/),
  activeTask: id.nullable(),
  execution: z.strictObject({
    mode: z.literal('bounded-autonomous'),
    maxTasksPerRun: z.literal(3),
    maxRepairAttempts: z.literal(2),
    paidModelExecution: z.literal(false),
    externalWritesEnabled: z.literal(false),
    autoMergeEnabled: z.literal(false),
  }),
  budget: z.strictObject({
    currency: z.literal('USD'),
    approvedPaidBudget: z.literal(0),
  }),
  foundationApproved: z.boolean(),
  blockedTasks: z.array(id),
  pendingOwnerDecisions: z.array(z.string()),
  lastCompletedTask: id.nullable(),
  lastVerifiedCommit: z
    .string()
    .regex(/^[a-f0-9]{40}$/)
    .nullable(),
});
export const taskSchema = z.strictObject({
  id,
  phase: z.string(),
  title: z.string().min(1),
  description: z.string().min(1),
  priority: z.number().int().nonnegative(),
  dependencies: z.array(id),
  acceptanceCriteria: z.array(z.string().min(1)).min(1),
  verificationCommands: z.array(z.string().min(1)).min(1),
  status: taskStatus,
  attemptCount: z.number().int().min(0).max(2),
  blocker: z.string().nullable(),
  issue: z.string().nullable(),
  pullRequest: z.string().nullable(),
  completionEvidence: z.array(z.string()),
  implementationCommit: z.string().nullable(),
  mergedCommit: z.string().nullable(),
});
export const roadmapSchema = z
  .strictObject({
    schemaVersion: z.literal(1),
    phases: z.array(
      z.strictObject({
        id: z.string(),
        title: z.string(),
        acceptanceCriteria: z.array(z.string()),
      }),
    ),
    tasks: z.array(taskSchema),
  })
  .superRefine((r, ctx) => {
    const ids = new Set(r.tasks.map((t) => t.id));
    if (ids.size !== r.tasks.length)
      ctx.addIssue({ code: 'custom', message: 'Duplicate task IDs' });
    const phases = new Set(r.phases.map((p) => p.id));
    for (const t of r.tasks) {
      if (!phases.has(t.phase) || !t.id.startsWith(t.phase + '-'))
        ctx.addIssue({
          code: 'custom',
          message: 'Unknown/mismatched phase ' + t.id,
        });
      if (t.dependencies.some((d) => !ids.has(d) || d === t.id))
        ctx.addIssue({ code: 'custom', message: 'Invalid dependency ' + t.id });
      if (
        t.status === 'completed' &&
        (!t.completionEvidence.length || !t.implementationCommit)
      )
        ctx.addIssue({
          code: 'custom',
          message:
            'Completion requires verification and commit evidence ' + t.id,
        });
      if (t.status === 'blocked' && !t.blocker)
        ctx.addIssue({
          code: 'custom',
          message: 'Blocked task requires explanation',
        });
    }
    const visiting = new Set<string>(),
      done = new Set<string>();
    function visit(key: string): boolean {
      if (visiting.has(key)) return true;
      if (done.has(key)) return false;
      visiting.add(key);
      const t = r.tasks.find((x) => x.id === key);
      if (t?.dependencies.some(visit)) return true;
      visiting.delete(key);
      done.add(key);
      return false;
    }
    if (r.tasks.some((t) => visit(t.id)))
      ctx.addIssue({ code: 'custom', message: 'Cyclic dependencies' });
  });
export type Project = z.infer<typeof projectSchema>;
export type Roadmap = z.infer<typeof roadmapSchema>;
export function validateState(project: unknown, roadmap: unknown) {
  const p = projectSchema.parse(project),
    r = roadmapSchema.parse(roadmap);
  const ids = new Set(r.tasks.map((t) => t.id));
  for (const key of [p.activeTask, p.lastCompletedTask, ...p.blockedTasks])
    if (key && !ids.has(key)) throw new Error('Unknown project task reference');
  const active = r.tasks.filter((t) =>
    ['in_progress', 'verifying'].includes(t.status),
  );
  if (active.length > 1) throw new Error('Only one active execution allowed');
  if (p.activeTask && active[0]?.id !== p.activeTask)
    throw new Error('Active task state mismatch');
  for (const t of r.tasks)
    if (
      t.status === 'completed' &&
      t.dependencies.some(
        (d) => r.tasks.find((x) => x.id === d)?.status !== 'completed',
      )
    )
      throw new Error('Completed task has unfinished dependency');
  return { project: p, roadmap: r };
}
