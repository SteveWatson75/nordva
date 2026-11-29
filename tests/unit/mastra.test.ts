import { it, expect } from 'vitest';
import { createApplication } from '../../src/mastra/index.js';
it('runs a real Mastra workflow and agent without a provider', async () => {
  const app = createApplication();
  const run = await app.getWorkflow('foundationWorkflow').createRun();
  const r = await run.start({ inputData: { retailer: 'NORDVA' } });
  expect(r.status).toBe('success');
  if (r.status === 'success')
    expect(r.result).toEqual({
      retailer: 'NORDVA',
      mode: 'mock',
      paidCalls: 0,
    });
  const a = await app
    .getAgent('foundationAgent')
    .generate('ready', { maxSteps: 1, abortSignal: AbortSignal.timeout(5000) });
  expect(a.text).toBe('NORDVA offline foundation ready');
});
