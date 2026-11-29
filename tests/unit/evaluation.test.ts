import { it, expect } from 'vitest';
import { foundationScorer } from '../../evals/foundation.js';
it('scores the readiness contract without a model judge', async () => {
  expect(
    (
      await foundationScorer.run({
        input: 'readiness',
        output: 'NORDVA offline foundation ready',
      })
    ).score,
  ).toBe(1);
  expect(
    (
      await foundationScorer.run({
        input: 'readiness',
        output: 'unverified claims',
      })
    ).score,
  ).toBe(0);
});
