import { runCampaignBaseline } from '../../evals/campaign-baseline.js';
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

it('passes every deterministic baseline case and records actual mock telemetry', async () => {
  const report = await runCampaignBaseline();
  expect(report.passed, JSON.stringify(report.scores)).toBe(true);
  expect(report.scores.length).toBeGreaterThanOrEqual(10);
  expect(report.validationFailureCount).toBe(0);
  expect(report.expectedWorkflowFailureCount).toBe(1);
  expect(report.telemetry).toMatchObject([
    {
      model: 'mastra-v2-mock',
      promptVersion: 'campaign-strategist-v1',
      toolCalls: 0,
      estimatedCostUsd: 0,
    },
  ]);
  expect(report.latency).toEqual({ sampleCount: 1, p50: null, p95: null });
});
