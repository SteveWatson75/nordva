import { describe, it, expect } from 'vitest';
import type { RetailDataset } from '../../src/domain/retail/schema.js';
import {
  defaultInventoryPolicy,
  parseInventoryPolicy,
  resolveTargetWeeks,
  type InventoryPolicy,
} from '../../src/domain/inventory/policy.js';
import { computeInventoryMetrics } from '../../src/domain/inventory/metrics.js';
import { buildScenarioContract } from '../../src/domain/scenarios/cases.js';

// Twelve completed weeks before the 2026-11-29T12:00:00Z as-of; the default
// 8-week velocity window covers the last eight of them.
const HISTORY_WEEKS = [
  '2026-08-31',
  '2026-09-07',
  '2026-09-14',
  '2026-09-21',
  '2026-09-28',
  '2026-10-05',
  '2026-10-12',
  '2026-10-19',
  '2026-10-26',
  '2026-11-02',
  '2026-11-09',
  '2026-11-16',
];

const makeDataset = (options: {
  category?: 'knitwear' | 'outerwear' | 'basics';
  marketId?: 'SE' | 'DE' | 'GB';
  onHand?: number;
  reserved?: number;
  receivedAt?: string;
  unitCostMinor?: number;
  sales?: (number | undefined)[];
}): RetailDataset => {
  const marketId = options.marketId ?? 'SE';
  const currency: 'SEK' | 'EUR' | 'GBP' =
    marketId === 'SE' ? 'SEK' : marketId === 'DE' ? 'EUR' : 'GBP';
  const sales: (number | undefined)[] = options.sales ?? Array(12).fill(10);
  const saleRows = sales.flatMap((unitsSold, i) =>
    unitsSold === undefined
      ? []
      : [
          {
            skuId: 'SKU_T',
            marketId,
            currency,
            weekStart: HISTORY_WEEKS[i]!,
            unitsSold,
            unitsReturned: 0,
            netRevenueMinor: unitsSold * 10_000,
          },
        ],
  );
  return {
    schemaVersion: 1,
    dataType: 'synthetic',
    retailer: 'NORDVA',
    asOf: '2026-11-29T12:00:00Z',
    markets: [
      { id: 'SE', currency: 'SEK' },
      { id: 'DE', currency: 'EUR' },
      { id: 'GB', currency: 'GBP' },
    ],
    products: [
      {
        id: 'PROD_T',
        name: 'NORDVA Test Style',
        category: options.category ?? 'basics',
        season: 'all_season',
        material: 'cotton',
        releasedOn: '2025-01-01',
        eligibleMarkets: [marketId],
      },
    ],
    skus: [
      { id: 'SKU_T', productId: 'PROD_T', size: 'M', colour: 'black' },
      { id: 'SKU_REF', productId: 'PROD_T', size: 'L', colour: 'black' },
    ],
    inventory: [
      {
        skuId: 'SKU_T',
        marketId,
        onHand: options.onHand ?? 200,
        reserved: options.reserved ?? 20,
        receivedAt: options.receivedAt ?? '2026-09-01T00:00:00Z',
        observedAt: '2026-11-28T06:00:00Z',
      },
    ],
    prices: [
      {
        skuId: 'SKU_T',
        marketId,
        currency,
        unitNetPriceMinor: 10_000,
        unitCostMinor: options.unitCostMinor ?? 4_000,
      },
      {
        skuId: 'SKU_REF',
        marketId,
        currency,
        unitNetPriceMinor: 10_000,
        unitCostMinor: 4_000,
      },
    ],
    weeklySales: [
      ...saleRows,
      // Reference rows keep dataset-wide calendar coverage complete so gaps
      // in SKU_T rows are detectable missing data.
      ...HISTORY_WEEKS.map((weekStart) => ({
        skuId: 'SKU_REF',
        marketId,
        currency,
        weekStart,
        unitsSold: 1,
        unitsReturned: 0,
        netRevenueMinor: 10_000,
      })),
    ],
    promotions: [],
    audienceSegments: [],
    historicalCampaigns: [],
  };
};

const metricFor = (
  dataset: RetailDataset,
  policy: InventoryPolicy = defaultInventoryPolicy,
  skuId = 'SKU_T',
) => {
  const row = computeInventoryMetrics(dataset, policy).find(
    (m) => m.skuId === skuId,
  );
  if (!row) throw new Error('Missing metric row for ' + skuId);
  return row;
};

describe('inventory policy and metrics', () => {
  it('computes available stock, inventory age and cost-basis value', () => {
    const row = metricFor(makeDataset({ onHand: 200, reserved: 20 }));
    expect(row.availableStockUnits).toBe(180);
    expect(row.inventoryAgeDays).toBe(89);
    expect(row.estimatedInventoryValueMinor).toBe(180 * 4_000);
  });
  it('averages velocity over observed window weeks and ignores older sales', () => {
    const row = metricFor(
      makeDataset({
        sales: [100, 100, 100, 100, 10, 10, 10, 10, 10, 10, 10, 10],
      }),
    );
    expect(row.observedWeeks).toBe(8);
    expect(row.missingWeeks).toBe(0);
    expect(row.windowUnitsSold).toBe(80);
    expect(row.salesVelocityUnitsPerWeek).toBe(10);
  });
  it('computes weeks of stock, target stock and excess under the resolved policy', () => {
    const row = metricFor(makeDataset({ onHand: 200, reserved: 20 }));
    expect(row.weeksOfStock).toBe(18);
    expect(row.targetWeeks).toBe(8); // basics category policy
    expect(row.targetWeeksSource).toBe('category');
    expect(row.targetStockUnits).toBe(80);
    expect(row.excessInventoryUnits).toBe(100);
    expect(row.sellThroughRate).toBeCloseTo(80 / 260, 5);
  });
  it('resolves target weeks with category-market precedence and differs by category', () => {
    const policy: InventoryPolicy = {
      velocityWindowWeeks: 4,
      defaultTargetWeeks: 20,
      categoryTargetWeeks: { knitwear: 14 },
      marketTargetWeeks: { SE: 11 },
      categoryMarketTargetWeeks: { 'knitwear:SE': 6 },
      severityRatioThresholds: { low: 1, medium: 1.5, high: 2.5 },
    };
    expect(resolveTargetWeeks(policy, 'knitwear', 'SE')).toEqual({
      targetWeeks: 6,
      source: 'category_market',
    });
    expect(resolveTargetWeeks(policy, 'knitwear', 'DE')).toEqual({
      targetWeeks: 14,
      source: 'category',
    });
    expect(resolveTargetWeeks(policy, 'basics', 'SE')).toEqual({
      targetWeeks: 11,
      source: 'market',
    });
    expect(resolveTargetWeeks(policy, 'basics', 'GB')).toEqual({
      targetWeeks: 20,
      source: 'default',
    });
    // Category defaults must not collapse into one universal target.
    expect(defaultInventoryPolicy.categoryTargetWeeks.knitwear).not.toBe(
      defaultInventoryPolicy.categoryTargetWeeks.basics,
    );
  });
  it('handles observed zero sales safely without dividing by zero', () => {
    const zeroCase = buildScenarioContract().cases.find(
      (c) => c.id === 'zero_sales',
    );
    const row = metricFor(
      zeroCase!.dataset!,
      defaultInventoryPolicy,
      'SKU_ZERO_01',
    );
    expect(row.salesVelocityUnitsPerWeek).toBe(0);
    expect(row.weeksOfStock).toBeNull();
    expect(row.targetStockUnits).toBe(0);
    expect(row.excessInventoryUnits).toBe(150);
    expect(row.sellThroughRate).toBe(0);
    expect(row.overstockSeverity).toBe('high');
    expect(row.flags).toContain('zero_velocity');
    expect(row.flags).not.toContain('missing_sales_data');
  });
  it('treats missing sales rows as missing data, not zero units', () => {
    const row = metricFor(
      makeDataset({
        sales: [
          undefined,
          undefined,
          undefined,
          undefined,
          10,
          10,
          10,
          10,
          undefined,
          undefined,
          undefined,
          undefined,
        ],
      }),
    );
    expect(row.observedWeeks).toBe(4);
    expect(row.missingWeeks).toBe(4);
    expect(row.salesVelocityUnitsPerWeek).toBe(10); // observed weeks only
    expect(row.flags).toContain('missing_sales_data');
    const absent = metricFor(makeDataset({ sales: Array(12).fill(undefined) }));
    expect(absent.salesVelocityUnitsPerWeek).toBeNull();
    expect(absent.weeksOfStock).toBeNull();
    expect(absent.targetStockUnits).toBeNull();
    expect(absent.excessInventoryUnits).toBeNull();
    expect(absent.sellThroughRate).toBeNull();
    expect(absent.overstockSeverity).toBe('unknown');
  });
  it('handles zero stock and zero-denominator sell-through explicitly', () => {
    const row = metricFor(
      makeDataset({
        onHand: 0,
        reserved: 0,
        sales: Array(12).fill(0),
      }),
    );
    expect(row.availableStockUnits).toBe(0);
    expect(row.weeksOfStock).toBeNull(); // 0/0 is undefined, never a fake zero
    expect(row.sellThroughRate).toBeNull();
    expect(row.overstockSeverity).toBe('none');
    expect(row.flags).toContain('no_stock');
    expect(row.estimatedInventoryValueMinor).toBe(0);
  });
  it('grades overstock severity against configurable ratio bands', () => {
    const policy: InventoryPolicy = {
      velocityWindowWeeks: 8,
      defaultTargetWeeks: 10,
      categoryTargetWeeks: {},
      marketTargetWeeks: {},
      categoryMarketTargetWeeks: {},
      severityRatioThresholds: { low: 1, medium: 1.5, high: 2.5 },
    };
    // velocity 10/week, target 10 weeks: ratio = available / 100.
    const severityFor = (onHand: number) =>
      metricFor(makeDataset({ onHand, reserved: 0 }), policy).overstockSeverity;
    expect(severityFor(100)).toBe('none');
    expect(severityFor(120)).toBe('low');
    expect(severityFor(200)).toBe('medium');
    expect(severityFor(300)).toBe('high');
  });
  it('validates policy configuration at the boundary', () => {
    const valid = parseInventoryPolicy(defaultInventoryPolicy);
    expect(valid.success).toBe(true);
    for (const broken of [
      { ...defaultInventoryPolicy, velocityWindowWeeks: 0 },
      { ...defaultInventoryPolicy, defaultTargetWeeks: -1 },
      { ...defaultInventoryPolicy, unknownSetting: 1 },
      {
        ...defaultInventoryPolicy,
        severityRatioThresholds: { low: 2, medium: 1.5, high: 2.5 },
      },
    ]) {
      const result = parseInventoryPolicy(broken);
      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.issues.length).toBeGreaterThan(0);
        expect(typeof result.issues[0]!.reason).toBe('string');
      }
    }
  });
});
