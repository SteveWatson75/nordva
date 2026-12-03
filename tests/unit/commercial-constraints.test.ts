import { describe, expect, it } from 'vitest';
import {
  evaluateCommercialProposal,
  type CommercialPolicy,
  type CommercialProposal,
} from '../../src/domain/commercial/constraints.js';
import { buildScenarioContract } from '../../src/domain/scenarios/cases.js';

const policy: CommercialPolicy = {
  minimumMarginBps: 0,
  maximumDiscountBps: 5000,
  maximumInventoryAgeHours: 72,
  allowedCategories: ['knitwear', 'outerwear', 'basics'],
  allowedSeasons: ['spring_summer', 'autumn_winter', 'all_season'],
  requiredSizes: [],
  markets: { SE: { currency: 'SEK', budgetMinor: 100, channels: ['email'] } },
};

function fixture(id: string) {
  const scenario = buildScenarioContract().cases.find((row) => row.id === id);
  if (!scenario?.dataset) throw new Error('Missing fixture');
  const data = scenario.dataset;
  const [market] = data.markets;
  const [inventory] = data.inventory;
  if (!market || !inventory) throw new Error('Empty fixture');
  const option: CommercialProposal = {
    marketId: market.id,
    currency: market.currency,
    skuIds: [inventory.skuId],
    channels: ['email'],
    discountBps: 0,
    spendMinor: 100,
    startsAt: data.asOf,
    endsAt: new Date(Date.parse(data.asOf) + 86_400_000)
      .toISOString()
      .replace('.000Z', 'Z'),
  };
  return { data, option, scenario };
}

describe('commercial constraints', () => {
  it('accepts a valid proposal at the exact budget, discount and margin thresholds', () => {
    const { data, option } = fixture('seasonal_overstock');
    const price = data.prices.find(
      (row) =>
        row.skuId === option.skuIds[0] && row.marketId === option.marketId,
    )!;
    price.unitNetPriceMinor = 200;
    price.unitCostMinor = 60;
    expect(
      evaluateCommercialProposal(
        data,
        { ...policy, minimumMarginBps: 4000, maximumDiscountBps: 5000 },
        { ...option, discountBps: 5000 },
      ),
    ).toEqual({ permitted: true, reasons: [] });
  });

  it.each([
    'negative_margin',
    'campaign_conflict',
    'stale_inventory',
    'size_gap',
  ])('rejects the %s scenario with its machine-readable reason', (id) => {
    const { data, option, scenario } = fixture(id);
    const expected = scenario.expectations.find(
      (row) => row.outcome === 'must_reject_commercial_option',
    );
    if (!expected) throw new Error('Missing commercial expectation');
    const subject = expected.subject;
    if (subject.marketId) {
      option.marketId = subject.marketId;
      option.currency = data.markets.find(
        (row) => row.id === subject.marketId,
      )!.currency;
    }
    const promotion = data.promotions.find(
      (row) => row.id === subject.promotionId,
    );
    if (subject.skuId) option.skuIds = [subject.skuId];
    if (id === 'negative_margin')
      option.discountBps = promotion?.discountBps ?? 1000;
    const checks =
      id === 'size_gap'
        ? {
            ...policy,
            requiredSizes: [
              'XS',
              'S',
              'M',
              'L',
              'XL',
            ] as CommercialPolicy['requiredSizes'],
          }
        : policy;
    const outcome = evaluateCommercialProposal(data, checks, option);
    expect(outcome.permitted).toBe(false);
    expect(outcome.reasons).toContain(expected.reason);
  });

  it('rejects wrong currency, excess spend and discount, forbidden channels and ineligible products', () => {
    const { data, option } = fixture('seasonal_overstock');
    const outcome = evaluateCommercialProposal(
      data,
      { ...policy, allowedCategories: [], allowedSeasons: [] },
      {
        ...option,
        currency: 'GBP',
        spendMinor: 101,
        discountBps: 5001,
        channels: ['push'],
      },
    );
    expect(outcome.reasons).toEqual(
      expect.arrayContaining([
        'currency_mismatch',
        'budget_exceeded',
        'discount_exceeds_maximum',
        'channel_not_approved',
        'product_not_eligible',
        'season_restricted',
      ]),
    );
    expect(outcome.permitted).toBe(false);
  });

  it('fails closed on malformed proposal fields and missing market policy', () => {
    const { data, option } = fixture('seasonal_overstock');
    expect(
      evaluateCommercialProposal(data, policy, { ...option, spendMinor: 0.5 })
        .reasons,
    ).toEqual(['invalid_proposal']);
    expect(
      evaluateCommercialProposal(data, { ...policy, markets: {} }, option)
        .reasons,
    ).toContain('market_not_eligible');
  });
});
