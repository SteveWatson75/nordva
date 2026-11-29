import { z } from 'zod';
export const executionPolicy = z.strictObject({
  modelMode: z.literal('mock'),
  paidModelExecution: z.literal(false),
  externalWritesEnabled: z.literal(false),
  maxSteps: z.literal(1),
});
export const offlinePolicy = executionPolicy.parse({
  modelMode: 'mock',
  paidModelExecution: false,
  externalWritesEnabled: false,
  maxSteps: 1,
});
export function assertOfflineEnvironment(env: NodeJS.ProcessEnv) {
  for (const key of ['PAID_MODEL_EXECUTION', 'EXTERNAL_WRITES_ENABLED']) {
    if (env[key] && env[key] !== 'false')
      throw new Error('Unsafe execution configuration rejected');
  }
  if (env.MODEL_MODE && env.MODEL_MODE !== 'mock')
    throw new Error('Only offline mock execution is enabled');
}
