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

describe('commercial boundaries', () => {
  it('rejects invalid snapshots, policies and undeclared model override fields', () => {
    const { data, option } = fixture('seasonal_overstock');
    expect(
      evaluateCommercialProposal({ ...data, dataType: 'live' }, policy, option)
        .reasons,
    ).toEqual(['invalid_dataset']);
    expect(
      evaluateCommercialProposal(
        data,
        { ...policy, maximumDiscountBps: 10_001 },
        option,
      ).reasons,
    ).toEqual(['invalid_policy']);
    expect(
      evaluateCommercialProposal(data, policy, {
        ...option,
        forceApproval: true,
      }).reasons,
    ).toEqual(['invalid_proposal']);
    expect(
      evaluateCommercialProposal(data, policy, { ...option, discountBps: -1 })
        .reasons,
    ).toEqual(['invalid_proposal']);
  });

  it('uses net minor units and rejects a margin one basis point above the rounded result', () => {
    const { data, option } = fixture('seasonal_overstock');
    const price = data.prices.find(
      (row) =>
        row.skuId === option.skuIds[0] && row.marketId === option.marketId,
    )!;
    price.unitNetPriceMinor = 101;
    price.unitCostMinor = 89;
    const discounted = { ...option, discountBps: 1000 };
    // 101 × 0.9 rounds down to 90. One unit of profit is just above 111 bps.
    expect(
      evaluateCommercialProposal(
        data,
        { ...policy, minimumMarginBps: 111 },
        discounted,
      ).permitted,
    ).toBe(true);
    expect(
      evaluateCommercialProposal(
        data,
        { ...policy, minimumMarginBps: 112 },
        discounted,
      ).reasons,
    ).toEqual(['margin_below_minimum']);
    price.unitCostMinor = 91;
    expect(
      evaluateCommercialProposal(data, policy, discounted).reasons,
    ).toContain('negative_margin');
  });

  it('rejects a wrong budget denomination even when the amount is within its limit', () => {
    const { data, option } = fixture('seasonal_overstock');
    const wrongBudget: CommercialPolicy = {
      ...policy,
      markets: {
        SE: { currency: 'EUR', budgetMinor: 100, channels: ['email'] },
      },
    };
    expect(
      evaluateCommercialProposal(data, wrongBudget, option).reasons,
    ).toEqual(['currency_mismatch']);
  });

  it('accepts inventory at the freshness cutoff and rejects one second beyond it', () => {
    const { data, option } = fixture('seasonal_overstock');
    const stock = data.inventory.find(
      (row) =>
        row.skuId === option.skuIds[0] && row.marketId === option.marketId,
    )!;
    const asOf = Date.parse(data.asOf);
    stock.observedAt = new Date(asOf - 72 * 3_600_000)
      .toISOString()
      .replace('.000Z', 'Z');
    expect(evaluateCommercialProposal(data, policy, option).permitted).toBe(
      true,
    );
    stock.observedAt = new Date(asOf - 72 * 3_600_000 - 1000)
      .toISOString()
      .replace('.000Z', 'Z');
    expect(evaluateCommercialProposal(data, policy, option).reasons).toEqual([
      'stale_inventory',
    ]);
  });

  it('rejects a missing SKU, missing market pair, fully reserved stock and past starts', () => {
    const { data, option } = fixture('seasonal_overstock');
    const stock = data.inventory.find(
      (row) =>
        row.skuId === option.skuIds[0] && row.marketId === option.marketId,
    )!;
    expect(
      evaluateCommercialProposal(data, policy, {
        ...option,
        skuIds: ['SKU_UNKNOWN'],
      }).reasons,
    ).toEqual(['product_not_eligible']);
    const otherMarket = { ...option, marketId: 'DE', currency: 'EUR' } as const;
    expect(
      evaluateCommercialProposal(data, policy, otherMarket).reasons,
    ).toEqual(
      expect.arrayContaining([
        'market_not_eligible',
        'missing_price',
        'stock_unavailable',
      ]),
    );
    stock.reserved = stock.onHand;
    expect(
      evaluateCommercialProposal(data, policy, {
        ...option,
        startsAt: '2026-11-01T00:00:00Z',
      }).reasons,
    ).toEqual(['campaign_starts_in_past', 'stock_unavailable']);
  });

  it('treats a promotion ending exactly at campaign start as non-overlapping', () => {
    const { data, option } = fixture('seasonal_overstock');
    const promotion = {
      id: 'PROMO_BOUNDARY',
      marketId: option.marketId,
      skuIds: option.skuIds,
      channel: 'push' as const,
      discountBps: 0,
      startsAt: '2026-11-01T00:00:00Z',
      endsAt: option.startsAt,
    };
    data.promotions.push(promotion);
    expect(evaluateCommercialProposal(data, policy, option).permitted).toBe(
      true,
    );
    promotion.endsAt = new Date(Date.parse(option.startsAt) + 1000)
      .toISOString()
      .replace('.000Z', 'Z');
    expect(evaluateCommercialProposal(data, policy, option).reasons).toEqual([
      'active_campaign_conflict',
    ]);
  });
});
