import { describe, expect, it } from 'vitest';
import { campaignDraftSchema } from '../../src/domain/campaign/draft.js';
import { commercialStrategies } from '../../src/domain/commercial/options.js';
import { buildScenarioContract } from '../../src/domain/scenarios/cases.js';
import {
  generateOfflineCampaignDraft,
  type StrategistScope,
} from '../../src/mastra/agents/strategist.js';

function setup() {
  const snapshot = buildScenarioContract().cases.find(
    (row) => row.id === 'seasonal_overstock',
  )?.dataset;
  const stock = snapshot?.inventory.find((row) => row.marketId === 'SE');
  if (!snapshot || !stock) throw new Error('Missing fixture');
  const segment = {
    id: 'SEG_TEST',
    marketId: 'SE' as const,
    name: 'Seasonal shoppers',
    description: 'Simulated aggregate audience',
    estimatedAudienceSize: 100,
  };
  snapshot.audienceSegments.push(segment);
  const scope: StrategistScope = {
    campaign: {
      marketId: 'SE',
      currency: 'SEK',
      skuIds: [stock.skuId],
      channels: ['email'],
      startsAt: snapshot.asOf,
      endsAt: '2026-12-01T00:00:00Z',
    },
    approvedSegmentIds: [segment.id],
    commercialPolicy: {
      minimumMarginBps: 0,
      maximumDiscountBps: 1000,
      maximumInventoryAgeHours: 72,
      allowedCategories: ['knitwear', 'outerwear', 'basics'],
      allowedSeasons: ['spring_summer', 'autumn_winter', 'all_season'],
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
  return { snapshot, scope };
}

describe('offline campaign drafts', () => {
  it('uses the Mastra mock to produce a structured proposal for the supplied scope', async () => {
    const { snapshot, scope } = setup();
    const draft = await generateOfflineCampaignDraft(snapshot, scope);
    expect(draft).toMatchObject({
      marketId: 'SE',
      audienceSegmentId: 'SEG_TEST',
      strategy: 'discount',
      discountBps: 1000,
      skuIds: ['SKU_SEASONAL_01'],
      productIds: ['PROD_SEASONAL_OVERSTOCK'],
      evidence: [{ skuId: 'SKU_SEASONAL_01', availableStock: 590 }],
    });
    expect(await generateOfflineCampaignDraft(snapshot, scope)).toEqual(draft);
  });

  it('fails closed without an approved segment or viable option', async () => {
    const { snapshot, scope } = setup();
    await expect(
      generateOfflineCampaignDraft(snapshot, {
        ...scope,
        approvedSegmentIds: [],
      }),
    ).rejects.toThrow('No permitted strategy or approved audience');
    scope.commercialPolicy.allowedCategories = [];
    await expect(generateOfflineCampaignDraft(snapshot, scope)).rejects.toThrow(
      'No permitted strategy or approved audience',
    );
  });

  it('rejects invalid dates, channels and strategy-discount pairs', async () => {
    const { snapshot, scope } = setup();
    const draft = await generateOfflineCampaignDraft(snapshot, scope);
    for (const invalid of [
      { ...draft, endsAt: draft.startsAt },
      { ...draft, channels: [] },
      { ...draft, strategy: 'increased_visibility' },
      { ...draft, discountBps: 0 },
      { ...draft, publish: true },
    ])
      expect(campaignDraftSchema.safeParse(invalid).success).toBe(false);
  });
});
