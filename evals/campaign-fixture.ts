import { commercialStrategies } from '../src/domain/commercial/options.js';
import { buildScenarioContract } from '../src/domain/scenarios/cases.js';
import type { StrategistScope } from '../src/mastra/agents/strategist.js';

export function campaignFixture() {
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
