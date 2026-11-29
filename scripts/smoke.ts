import { createApplication } from '../src/mastra/index.js';
const app = createApplication();
const run = await app.getWorkflow('foundationWorkflow').createRun();
const result = await run.start({ inputData: { retailer: 'NORDVA' } });
if (result.status !== 'success') throw new Error('Foundation workflow failed');
const response = await app.getAgent('foundationAgent').generate('Readiness', {
  maxSteps: 1,
  abortSignal: AbortSignal.timeout(5000),
});
if (response.text !== 'NORDVA offline foundation ready')
  throw new Error('Mock agent failed');
console.log(JSON.stringify({ workflow: result.result, agent: response.text }));
