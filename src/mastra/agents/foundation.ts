import { Agent } from '@mastra/core/agent';
import { createMockModel } from '@mastra/core/test-utils/llm-mock';
// The supported Mastra mock cannot route to a real model or network provider.
export const foundationAgent = new Agent({
  id: 'foundation-agent',
  name: 'NORDVA Foundation',
  instructions:
    'Return only the offline foundation readiness message. No campaign generation or publication is available.',
  model: createMockModel({
    version: 'v2',
    mockText: 'NORDVA offline foundation ready',
  }),
  tools: {},
  maxRetries: 0,
  defaultOptions: { maxSteps: 1 },
});
