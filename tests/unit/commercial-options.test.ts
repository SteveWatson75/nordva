import { expect, it } from 'vitest';
import { buildScenarioContract } from '../../src/domain/scenarios/cases.js';
import type {
  CommercialPolicy,
  CommercialProposal,
} from '../../src/domain/commercial/constraints.js';
import {
  commercialStrategies,
  generateCommercialOptions,
} from '../../src/domain/commercial/options.js';

const policy: CommercialPolicy = {
  minimumMarginBps: 0,
  maximumDiscountBps: 5000,
  maximumInventoryAgeHours: 72,
  allowedCategories: ['knitwear', 'outerwear', 'basics'],
  allowedSeasons: ['spring_summer', 'autumn_winter', 'all_season'],
  requiredSizes: [],
  markets: { SE: { currency: 'SEK', budgetMinor: 100, channels: ['email'] } },
};

const config = {
  discountBps: 1000,
  spendByStrategyMinor: {
    discount: 100,
    increased_visibility: 100,
    product_recommendations: 100,
    complementary_bundle: 100,
    targeted_merchandising: 100,
    inventory_transfer_recommendation: 100,
  },
};

function fixture() {
  const data = buildScenarioContract().cases.find(
    (row) => row.id === 'seasonal_overstock',
  )?.dataset;
  const stock = data?.inventory.find((row) => row.marketId === 'SE');
  if (!data || !stock) throw new Error('Missing fixture');
  const campaign: Omit<CommercialProposal, 'discountBps' | 'spendMinor'> = {
    skuIds: [stock.skuId],
    marketId: 'SE',
    currency: 'SEK',
    channels: ['email'],
    startsAt: data.asOf,
    endsAt: '2026-12-01T00:00:00Z',
  };
  return { data, campaign };
}

it('returns six deterministic options when all satisfy the policy', () => {
  const { data, campaign } = fixture();
  const options = generateCommercialOptions(data, policy, campaign, config);
  expect(options.permitted.map((row) => row.strategy)).toEqual(
    commercialStrategies,
  );
  expect(options.permitted.map((row) => row.proposal.discountBps)).toEqual([
    1000, 0, 0, 0, 0, 0,
  ]);
  expect(options.rejected).toEqual([]);
});

it('preserves independent rule failures for each strategy', () => {
  const { data, campaign } = fixture();
  const options = generateCommercialOptions(
    data,
    { ...policy, maximumDiscountBps: 0 },
    campaign,
    {
      ...config,
      spendByStrategyMinor: {
        ...config.spendByStrategyMinor,
        complementary_bundle: 101,
      },
    },
  );
  expect(options.permitted).toHaveLength(4);
  expect(options.rejected).toEqual([
    { strategy: 'discount', reasons: ['discount_exceeds_maximum'] },
    { strategy: 'complementary_bundle', reasons: ['budget_exceeded'] },
  ]);
});

it('does not exempt non-discount strategies from eligibility rules', () => {
  const { data, campaign } = fixture();
  const options = generateCommercialOptions(
    data,
    policy,
    { ...campaign, channels: ['push'] },
    config,
  );
  expect(options.permitted).toEqual([]);
  expect(options.rejected).toHaveLength(6);
  for (const rejection of options.rejected)
    expect(rejection.reasons).toContain('channel_not_approved');
});

it('fails closed if any strategy cost is missing', () => {
  const { data, campaign } = fixture();
  const options = generateCommercialOptions(data, policy, campaign, {
    ...config,
    spendByStrategyMinor: {},
  });
  expect(options.permitted).toEqual([]);
  expect(options.rejected).toHaveLength(6);
  for (const rejection of options.rejected)
    expect(rejection.reasons).toEqual(['invalid_strategy_config']);
});
