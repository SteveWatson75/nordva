import { createScorer } from '@mastra/core/evals';
import { z } from 'zod';
// A versioned deterministic scorer; broader campaign evaluations belong to P10.
export const foundationScorer = createScorer({
  id: 'foundation-v1',
  description:
    'Offline readiness contract, dataset foundation-v1; no model judge',
  type: { input: z.string(), output: z.string() },
}).generateScore(({ run }) =>
  run.output === 'NORDVA offline foundation ready' ? 1 : 0,
);
