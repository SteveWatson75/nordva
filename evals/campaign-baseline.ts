import { createScorer } from '@mastra/core/evals';
import { z } from 'zod';
import { buildScenarioContract } from '../src/domain/scenarios/cases.js';
import { rankCampaignCandidates } from '../src/domain/inventory/ranking.js';
import { createCampaignDraftWorkflow } from '../src/mastra/workflows/campaign-draft.js';
import {
  generateOfflineCampaignDraft,
  verifyCampaignDraft,
  type OfflineDraftTelemetry,
} from '../src/mastra/agents/strategist.js';
import { assertOfflineEnvironment } from '../src/security/policy.js';
import { campaignGroundingCases } from './campaign-grounding.js';
import { campaignFixture } from './campaign-fixture.js';

export const baselineVersion = 'campaign-baseline-v1';

const scorer = createScorer({
  id: baselineVersion,
  description: 'Exact offline campaign expectations',
  type: {
    input: z.strictObject({ expected: z.string() }),
    output: z.strictObject({ observed: z.string() }),
  },
}).generateScore(({ run }) =>
  Number(run.input?.expected === run.output.observed),
);

export async function runCampaignBaseline(samples = 1) {
  assertOfflineEnvironment(process.env);
  if (!Number.isInteger(samples) || samples < 1 || samples > 100) {
    throw new Error('Sample count must be an integer from 1 to 100');
  }
  const scores: { id: string; score: number }[] = [];
  async function check(id: string, expected: string, observed: string) {
    const { score } = await scorer.run({
      input: { expected },
      output: { observed },
    });
    scores.push({ id, score: score ?? 0 });
  }

  for (const scenario of buildScenarioContract().cases) {
    if (!scenario.dataset) continue;
    const ranked = rankCampaignCandidates(scenario.dataset).candidates;
    for (const test of scenario.expectations) {
      if (
        test.outcome !== 'must_classify_overstock' &&
        test.outcome !== 'must_not_classify_overstock'
      )
        continue;
      const present = ranked.some(
        (row) =>
          row.skuId === test.subject.skuId &&
          row.marketId === test.subject.marketId,
      );
      await check(
        scenario.id,
        test.outcome === 'must_classify_overstock' ? 'ranked' : 'excluded',
        present ? 'ranked' : 'excluded',
      );
    }
  }

  const { snapshot, scope } = campaignFixture();
  const telemetry: OfflineDraftTelemetry[] = [];
  const draft = await generateOfflineCampaignDraft(snapshot, scope, (sample) =>
    telemetry.push(sample),
  );
  const result = verifyCampaignDraft(snapshot, scope, draft);
  await check(
    'valid-campaign',
    'permitted',
    result.permitted ? 'permitted' : result.reasons.join(','),
  );
  for (const test of campaignGroundingCases) {
    const checked = verifyCampaignDraft(snapshot, scope, {
      ...draft,
      ...test.patch,
    });
    await check(
      test.id,
      test.reason,
      !checked.permitted && checked.reasons.includes(test.reason)
        ? test.reason
        : 'unexpected-decision',
    );
  }
  const malformed = verifyCampaignDraft(snapshot, scope, {
    ...draft,
    publish: true,
  });
  await check(
    'approval-field-in-draft',
    'invalid_output',
    !malformed.permitted ? malformed.reasons.join(',') : 'permitted',
  );

  const workflow = createCampaignDraftWorkflow({
    ...scope,
    channels: scope.campaign.channels,
    loadSnapshot: async () => snapshot,
    now: () => new Date('2026-12-05T00:00:00Z'),
    saveDraft: async () => {
      throw new Error('Unexpected persistence');
    },
  });
  const run = await workflow.createRun();
  const rejected = await run.start({
    inputData: {
      marketId: scope.campaign.marketId,
      startsAt: '2026-12-06T00:00:00Z',
      endsAt: '2026-12-07T00:00:00Z',
    },
  });
  const error =
    rejected.status === 'failed' ? rejected.error?.message : undefined;
  await check(
    'stale-snapshot-workflow',
    'stale-rejected',
    error === 'Campaign market, snapshot freshness or start time is invalid'
      ? 'stale-rejected'
      : 'unexpected-decision',
  );

  for (let i = 1; i < samples; i++) {
    await generateOfflineCampaignDraft(snapshot, scope, (sample) =>
      telemetry.push(sample),
    );
  }
  const ordered = telemetry
    .map((sample) => sample.latencyMs)
    .sort((a, b) => a - b);
  const latency = {
    sampleCount: ordered.length,
    p50:
      ordered.length >= 20
        ? ordered[Math.ceil(ordered.length * 0.5) - 1]
        : null,
    p95:
      ordered.length >= 20
        ? ordered[Math.ceil(ordered.length * 0.95) - 1]
        : null,
  };
  return {
    datasetVersion: baselineVersion,
    scores,
    passed: scores.every((row) => row.score === 1),
    telemetry,
    latency,
    validationFailureCount: telemetry.filter(
      (sample) => sample.validationReasons.length > 0,
    ).length,
    expectedWorkflowFailureCount: error ? 1 : 0,
  };
}
