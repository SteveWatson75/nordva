import { createStep, createWorkflow } from '@mastra/core/workflows';
import { z } from 'zod';
import { offlinePolicy } from '../../security/policy.js';
const input = z.strictObject({ retailer: z.literal('NORDVA') });
const output = z.strictObject({
  retailer: z.literal('NORDVA'),
  mode: z.literal('mock'),
  paidCalls: z.literal(0),
});
const readiness = createStep({
  id: 'offline-readiness',
  inputSchema: input,
  outputSchema: output,
  execute: async ({ inputData }) => ({
    ...inputData,
    mode: offlinePolicy.modelMode,
    paidCalls: 0 as const,
  }),
});
export const foundationWorkflow = createWorkflow({
  id: 'foundation-workflow',
  inputSchema: input,
  outputSchema: output,
})
  .then(readiness)
  .commit();
