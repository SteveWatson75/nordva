import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { expect, it } from 'vitest';
import { createCampaignDraftStore } from '../../src/db/campaign-drafts.js';
import { createDatabase } from '../../src/db/client.js';
import { campaignDrafts } from '../../src/db/schema.js';
import { commercialStrategies } from '../../src/domain/commercial/options.js';
import { buildScenarioContract } from '../../src/domain/scenarios/cases.js';
import { generateOfflineCampaignDraft } from '../../src/mastra/agents/strategist.js';
import {
  createCampaignDraftWorkflow,
  type DraftWorkflowDependencies,
} from '../../src/mastra/workflows/campaign-draft.js';

it('persists validated workflow proposals and rejects stale or tampered output before saving', async () => {
  const snapshot = buildScenarioContract().cases.find(
    (row) => row.id === 'seasonal_overstock',
  )?.dataset;
  const url = process.env.DATABASE_URL;
  if (!snapshot || !url)
    throw new Error('Synthetic snapshot and DATABASE_URL required');
  snapshot.audienceSegments.push({
    id: 'TEST_SEGMENT',
    marketId: 'SE',
    name: 'Seasonal shoppers',
    description: 'Synthetic aggregate',
    estimatedAudienceSize: 100,
  });
  const { db, pool } = createDatabase(url);
  const store = createCampaignDraftStore(db);
  const ids = [randomUUID(), randomUUID(), randomUUID()];
  const inputData = {
    marketId: 'SE' as const,
    startsAt: snapshot.asOf,
    endsAt: '2026-12-01T00:00:00Z',
  };
  const deps: DraftWorkflowDependencies = {
    ...store,
    loadSnapshot: async () => snapshot,
    now: () => new Date(snapshot.asOf),
    channels: ['email'],
    approvedSegmentIds: ['TEST_SEGMENT'],
    commercialPolicy: {
      minimumMarginBps: 0,
      maximumDiscountBps: 1000,
      maximumInventoryAgeHours: 72,
      allowedCategories: ['outerwear'],
      allowedSeasons: ['spring_summer'],
      requiredSizes: [],
      markets: {
        SE: { currency: 'SEK', budgetMinor: 100, channels: ['email'] },
      },
    },
    strategyConfig: {
      discountBps: 1000,
      spendByStrategyMinor: Object.fromEntries(
        commercialStrategies.map((strategy) => [strategy, 0]),
      ),
    },
  };
  try {
    await migrate(db, { migrationsFolder: 'src/db/migrations' });
    const [validId, staleId, invalidId] = ids;
    const run = await createCampaignDraftWorkflow(deps).createRun({
      runId: validId,
    });
    const result = await run.start({ inputData });
    if (result.status !== 'success')
      throw new Error(`Draft workflow failed: ${result.status}`);
    expect(result.result.draft.skuIds).toEqual(['SKU_SEASONAL_01']);
    expect(await store.getDraft(run.runId)).toEqual(result.result);
    await expect(store.saveDraft(result.result)).resolves.toBeUndefined();
    await expect(
      store.saveDraft({
        ...result.result,
        draft: { ...result.result.draft, name: 'Changed draft' },
      }),
    ).rejects.toThrow('different content');

    const stale = await createCampaignDraftWorkflow({
      ...deps,
      now: () => new Date('2026-12-05T00:00:00Z'),
    }).createRun({ runId: staleId });
    expect((await stale.start({ inputData })).status).toBe('failed');
    expect(await store.getDraft(stale.runId)).toBeNull();

    const tampered = await createCampaignDraftWorkflow({
      ...deps,
      generateDraft: async (data, scope) => ({
        ...(await generateOfflineCampaignDraft(data, scope)),
        discountBps: 9000,
      }),
    }).createRun({ runId: invalidId });
    expect((await tampered.start({ inputData })).status).toBe('failed');
    expect(await store.getDraft(tampered.runId)).toBeNull();
  } finally {
    try {
      for (const id of ids)
        await db.delete(campaignDrafts).where(eq(campaignDrafts.id, id));
    } finally {
      await pool.end();
    }
  }
});
