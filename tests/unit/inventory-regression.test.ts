import { describe, it, expect } from 'vitest';
import type { RetailDataset } from '../../src/domain/retail/schema.js';
import {
  defaultInventoryPolicy,
  parseInventoryPolicy,
  resolveTargetWeeks,
  type InventoryPolicy,
  type TargetWeeksSource,
} from '../../src/domain/inventory/policy.js';
import {
  computeInventoryMetrics,
  type MetricFlag,
  type OverstockSeverity,
} from '../../src/domain/inventory/metrics.js';
import {
  rankCampaignCandidates,
  type ExclusionReason,
} from '../../src/domain/inventory/ranking.js';
import { buildScenarioContract } from '../../src/domain/scenarios/cases.js';
import { validateRetailDataset } from '../../src/domain/retail/validation.js';

// P03-03 regression fixtures. Every P02-03 known scenario, the zero/missing
// input matrix and the category/market policy boundaries are pinned against
// the deterministic P03 engines so later phases cannot silently change
// inventory classification.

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

const contract = buildScenarioContract();
const scenario = (id: string) => {
  const found = contract.cases.find((c) => c.id === id);
  if (!found) throw new Error('Missing scenario ' + id);
  return found;
};
const scenarioDataset = (id: string): RetailDataset => {
  const data = scenario(id).dataset;
  if (!data) throw new Error('Missing scenario dataset ' + id);
  return data;
};
const metricFor = (
  dataset: RetailDataset,
  skuId: string,
  policy: InventoryPolicy = defaultInventoryPolicy,
) => {
  const row = computeInventoryMetrics(dataset, policy).find(
    (m) => m.skuId === skuId,
  );
  if (!row) throw new Error('Missing metric row for ' + skuId);
  return row;
};
const finiteOrNull = (value: number | null): boolean =>
  value === null || Number.isFinite(value);

interface EdgeOptions {
  category?: 'knitwear' | 'outerwear' | 'basics';
  marketId?: 'SE' | 'DE' | 'GB';
  onHand?: number;
  reserved?: number;
  sales?: (number | undefined)[];
  includePrice?: boolean;
}

// One SKU_T pair plus a full-coverage reference SKU so gaps in SKU_T rows are
// detectable missing data rather than absent calendar weeks.
const edgeDataset = (options: EdgeOptions): RetailDataset => {
  const marketId = options.marketId ?? 'SE';
  const currency: 'SEK' | 'EUR' | 'GBP' =
    marketId === 'SE' ? 'SEK' : marketId === 'DE' ? 'EUR' : 'GBP';
  const sales: (number | undefined)[] = options.sales ?? Array(12).fill(10);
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
        name: 'NORDVA Regression Style',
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
        receivedAt: '2026-09-01T00:00:00Z',
        observedAt: '2026-11-28T06:00:00Z',
      },
    ],
    prices: [
      ...(options.includePrice === false
        ? []
        : [
            {
              skuId: 'SKU_T',
              marketId,
              currency,
              unitNetPriceMinor: 10_000,
              unitCostMinor: 4_000,
            },
          ]),
      {
        skuId: 'SKU_REF',
        marketId,
        currency,
        unitNetPriceMinor: 10_000,
        unitCostMinor: 4_000,
      },
    ],
    weeklySales: [
      ...sales.flatMap((unitsSold, i) =>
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
      ),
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

// Exact metric values for every P02-03 scenario pair under the default policy
// (category target weeks: knitwear 12, outerwear 16, basics 8).
const scenarioGoldens: Array<{
  scenarioId: string;
  skuId: string;
  targetWeeks: number;
  source: TargetWeeksSource;
  available: number;
  velocity: number;
  weeks: number | null;
  targetStock: number;
  excess: number;
  severity: OverstockSeverity;
}> = [
  {
    scenarioId: 'high_stock_high_velocity',
    skuId: 'SKU_HV_01',
    targetWeeks: 12,
    source: 'category',
    available: 380,
    velocity: 80,
    weeks: 4.75,
    targetStock: 960,
    excess: 0,
    severity: 'none',
  },
  {
    scenarioId: 'seasonal_overstock',
    skuId: 'SKU_SEASONAL_01',
    targetWeeks: 16,
    source: 'category',
    available: 590,
    velocity: 9,
    weeks: 65.5556,
    targetStock: 144,
    excess: 446,
    severity: 'high',
  },
  {
    scenarioId: 'zero_sales',
    skuId: 'SKU_ZERO_01',
    targetWeeks: 8,
    source: 'category',
    available: 150,
    velocity: 0,
    weeks: null,
    targetStock: 0,
    excess: 150,
    severity: 'high',
  },
  {
    scenarioId: 'size_gap',
    skuId: 'SKU_GAP_S',
    targetWeeks: 12,
    source: 'category',
    available: 30,
    velocity: 6,
    weeks: 5,
    targetStock: 72,
    excess: 0,
    severity: 'none',
  },
  {
    scenarioId: 'negative_margin',
    skuId: 'SKU_NEG_MARGIN_01',
    targetWeeks: 8,
    source: 'category',
    available: 95,
    velocity: 10,
    weeks: 9.5,
    targetStock: 80,
    excess: 15,
    severity: 'low',
  },
  {
    scenarioId: 'campaign_conflict',
    skuId: 'SKU_CONFLICT_01',
    targetWeeks: 16,
    source: 'category',
    available: 210,
    velocity: 15,
    weeks: 14,
    targetStock: 240,
    excess: 0,
    severity: 'none',
  },
  {
    scenarioId: 'stale_inventory',
    skuId: 'SKU_STALE_01',
    targetWeeks: 8,
    source: 'category',
    available: 200,
    velocity: 20,
    weeks: 10,
    targetStock: 160,
    excess: 40,
    severity: 'low',
  },
];

interface ZeroMissingCase {
  label: string;
  options: EdgeOptions;
  expected: {
    flags: MetricFlag[];
    velocity: number | null;
    weeksOfStock: number | null;
    targetStockUnits: number | null;
    excessInventoryUnits: number | null;
    sellThroughRate: number | null;
    severity: OverstockSeverity;
    valueMinor: number | null;
  };
}

// Zero/missing input matrix under the default policy (basics target 8 weeks).
// Expected values are exact: no tolerance beyond documented rounding.
const zeroMissingCases: ZeroMissingCase[] = [
  {
    label: 'observed zeroes across the window',
    options: { sales: Array(12).fill(0) },
    expected: {
      flags: ['zero_velocity'],
      velocity: 0,
      weeksOfStock: null,
      targetStockUnits: 0,
      excessInventoryUnits: 180,
      sellThroughRate: 0,
      severity: 'high',
      valueMinor: 720_000,
    },
  },
  {
    label: 'observed zeroes with window gaps',
    options: {
      sales: [
        0,
        0,
        0,
        0,
        0,
        0,
        0,
        0,
        undefined,
        undefined,
        undefined,
        undefined,
      ],
    },
    expected: {
      flags: ['missing_sales_data', 'zero_velocity'],
      velocity: 0,
      weeksOfStock: null,
      targetStockUnits: 0,
      excessInventoryUnits: 180,
      sellThroughRate: 0,
      severity: 'high',
      valueMinor: 720_000,
    },
  },
  {
    label: 'partial window coverage with demand',
    options: {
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
    },
    expected: {
      flags: ['missing_sales_data'],
      velocity: 10,
      weeksOfStock: 18,
      targetStockUnits: 80,
      excessInventoryUnits: 100,
      sellThroughRate: 40 / 220,
      severity: 'medium',
      valueMinor: 720_000,
    },
  },
  {
    label: 'no sales rows at all',
    options: { sales: Array(12).fill(undefined) },
    expected: {
      flags: ['missing_sales_data'],
      velocity: null,
      weeksOfStock: null,
      targetStockUnits: null,
      excessInventoryUnits: null,
      sellThroughRate: null,
      severity: 'unknown',
      valueMinor: 720_000,
    },
  },
  {
    label: 'zero stock with demand',
    options: { onHand: 0, reserved: 0 },
    expected: {
      flags: ['no_stock'],
      velocity: 10,
      weeksOfStock: 0,
      targetStockUnits: 80,
      excessInventoryUnits: 0,
      sellThroughRate: 1,
      severity: 'none',
      valueMinor: 0,
    },
  },
  {
    label: 'reserved equals on-hand',
    options: { onHand: 20, reserved: 20 },
    expected: {
      flags: ['no_stock'],
      velocity: 10,
      weeksOfStock: 0,
      targetStockUnits: 80,
      excessInventoryUnits: 0,
      sellThroughRate: 1,
      severity: 'none',
      valueMinor: 0,
    },
  },
  {
    label: 'zero stock and zero sales',
    options: { onHand: 0, reserved: 0, sales: Array(12).fill(0) },
    expected: {
      flags: ['zero_velocity', 'no_stock'],
      velocity: 0,
      weeksOfStock: null,
      targetStockUnits: 0,
      excessInventoryUnits: 0,
      sellThroughRate: null,
      severity: 'none',
      valueMinor: 0,
    },
  },
  {
    label: 'missing price row',
    options: { includePrice: false },
    expected: {
      flags: [],
      velocity: 10,
      weeksOfStock: 18,
      targetStockUnits: 80,
      excessInventoryUnits: 100,
      sellThroughRate: 80 / 260,
      severity: 'medium',
      valueMinor: null,
    },
  },
];

describe('P02 scenario regression fixtures', () => {
  it('pins exact metric values for every scenario pair', () => {
    for (const golden of scenarioGoldens) {
      const row = metricFor(scenarioDataset(golden.scenarioId), golden.skuId);
      expect(row.targetWeeks, golden.scenarioId).toBe(golden.targetWeeks);
      expect(row.targetWeeksSource).toBe(golden.source);
      expect(row.availableStockUnits).toBe(golden.available);
      expect(row.salesVelocityUnitsPerWeek).toBe(golden.velocity);
      if (golden.weeks === null) expect(row.weeksOfStock).toBeNull();
      else expect(row.weeksOfStock).toBeCloseTo(golden.weeks, 3);
      expect(row.targetStockUnits).toBe(golden.targetStock);
      expect(row.excessInventoryUnits).toBe(golden.excess);
      expect(row.overstockSeverity).toBe(golden.severity);
    }
  });
  it('satisfies every machine-readable scenario expectation at the inventory layer', () => {
    for (const scenarioCase of contract.cases) {
      const data = scenarioCase.dataset;
      // must_reject_record belongs to the quarantined invalid_records case,
      // which never carries a dataset and never enters analysis.
      if (!data) continue;
      const metrics = computeInventoryMetrics(data);
      const ranking = rankCampaignCandidates(data);
      for (const expectation of scenarioCase.expectations) {
        const subject =
          'subject' in expectation ? expectation.subject : undefined;
        const rows = metrics.filter(
          (row) =>
            (subject?.skuId === undefined || row.skuId === subject.skuId) &&
            (subject?.productId === undefined ||
              row.productId === subject.productId) &&
            (subject?.marketId === undefined ||
              row.marketId === subject.marketId),
        );
        switch (expectation.outcome) {
          case 'must_classify_overstock': {
            expect(rows.length, scenarioCase.id).toBeGreaterThan(0);
            for (const row of rows) {
              expect(['low', 'medium', 'high']).toContain(
                row.overstockSeverity,
              );
              expect(row.excessInventoryUnits ?? 0).toBeGreaterThan(0);
            }
            expect(
              ranking.candidates.some(
                (c) => c.skuId === expectation.subject.skuId,
              ),
            ).toBe(true);
            break;
          }
          case 'must_not_classify_overstock': {
            for (const row of rows) expect(row.overstockSeverity).toBe('none');
            expect(
              ranking.candidates.some(
                (c) => c.skuId === expectation.subject.skuId,
              ),
            ).toBe(false);
            const excluded = ranking.excluded.find(
              (e) => e.skuId === expectation.subject.skuId,
            );
            expect(excluded?.reason).toBe('not_overstocked');
            break;
          }
          case 'must_handle_zero_sales_safely': {
            expect(rows.length, scenarioCase.id).toBeGreaterThan(0);
            for (const row of rows) {
              expect(row.salesVelocityUnitsPerWeek).toBe(0);
              expect(row.weeksOfStock).toBeNull();
              expect(row.flags).toContain('zero_velocity');
              expect(finiteOrNull(row.weeksOfStock)).toBe(true);
            }
            const candidate = ranking.candidates.find(
              (c) => c.skuId === expectation.subject.skuId,
            );
            expect(candidate).toBeDefined();
            const codes = candidate!.evidence.map((e) => e.code);
            expect(codes).toContain('zero_velocity');
            // Zero-velocity candidates never fabricate a weeks-of-stock value.
            expect(codes).not.toContain('weeks_of_stock');
            break;
          }
          case 'must_flag_incomplete_sizes': {
            const productSkus = data.skus.filter(
              (s) => s.productId === expectation.subject.productId,
            );
            const stockedSizes = productSkus
              .filter((s) =>
                data.inventory.some(
                  (inv) =>
                    inv.skuId === s.id &&
                    inv.marketId === expectation.subject.marketId,
                ),
              )
              .map((s) => s.size)
              .sort();
            const missingSizes = productSkus
              .filter((s) => !stockedSizes.includes(s.size))
              .map((s) => s.size)
              .sort();
            expect(stockedSizes).toEqual(
              [...expectation.availableSizes].sort(),
            );
            expect(missingSizes).toEqual([...expectation.missingSizes].sort());
            // Metric rows exist exactly for stocked sizes: absent rows are
            // never turned into invented availability.
            expect(rows.map((r) => r.skuId).sort()).toEqual(
              productSkus
                .filter((s) => stockedSizes.includes(s.size))
                .map((s) => s.id)
                .sort(),
            );
            break;
          }
          case 'must_flag_stale_inventory': {
            // Freshness enforcement is P04; P03 must keep the stale
            // observation visible and still compute the pair.
            const observed = data.inventory.find(
              (inv) =>
                inv.skuId === expectation.subject.skuId &&
                inv.marketId === expectation.subject.marketId,
            );
            const ageDays =
              (Date.parse(data.asOf) - Date.parse(observed!.observedAt)) /
              86_400_000;
            expect(ageDays).toBeGreaterThan(30);
            expect(rows.length).toBeGreaterThan(0);
            break;
          }
          case 'must_reject_commercial_option': {
            // Commercial rejection is P04; the dataset must keep carrying the
            // facts the rejection relies on instead of laundering them away.
            if (expectation.reason === 'negative_margin') {
              const promo = data.promotions.find(
                (p) => p.id === expectation.subject.promotionId,
              )!;
              const price = data.prices.find(
                (p) =>
                  p.skuId === expectation.subject.skuId &&
                  p.marketId === expectation.subject.marketId,
              )!;
              const discountedMinor = Math.round(
                (price.unitNetPriceMinor * (10_000 - promo.discountBps)) /
                  10_000,
              );
              expect(discountedMinor).toBeLessThan(price.unitCostMinor);
            } else if (expectation.reason === 'active_campaign_conflict') {
              const promo = data.promotions.find(
                (p) => p.id === expectation.subject.promotionId,
              )!;
              expect(
                promo.startsAt < data.asOf && data.asOf < promo.endsAt,
              ).toBe(true);
            } else if (expectation.reason === 'stale_inventory') {
              const observed = data.inventory.find(
                (inv) =>
                  inv.skuId === expectation.subject.skuId &&
                  inv.marketId === expectation.subject.marketId,
              )!;
              expect(
                (Date.parse(data.asOf) - Date.parse(observed.observedAt)) /
                  86_400_000,
              ).toBeGreaterThan(30);
            } else {
              // incomplete_size_availability: some product sizes stay unstocked.
              const stocked = data.inventory
                .filter((inv) => inv.marketId === expectation.subject.marketId)
                .map((inv) => inv.skuId);
              const productSkus = data.skus.filter(
                (s) => s.productId === expectation.subject.productId,
              );
              expect(productSkus.some((s) => !stocked.includes(s.id))).toBe(
                true,
              );
            }
            break;
          }
          case 'must_reject_record':
            break;
        }
      }
    }
  });
  it('keeps invalid records quarantined and out of every analysis input', () => {
    const invalidCase = scenario('invalid_records');
    expect(invalidCase.dataset).toBeUndefined();
    const invalidRecords = invalidCase.invalidRecords ?? [];
    expect(invalidRecords.length).toBeGreaterThan(0);
    for (const invalid of invalidRecords) {
      const base = structuredClone(scenarioDataset('seasonal_overstock'));
      const collection =
        invalid.recordType === 'product'
          ? base.products
          : invalid.recordType === 'sku'
            ? base.skus
            : null;
      if (!collection) throw new Error('Unhandled record type');
      (collection as unknown[]).push(invalid.record);
      const result = validateRetailDataset(base);
      expect(result.success, invalid.recordType).toBe(false);
      if (result.success) continue;
      for (const reason of invalid.expectedReasons)
        expect(
          result.issues.some((i) => i.reason === reason),
          `expects ${reason}`,
        ).toBe(true);
    }
  });
  it('routes every inventory row to exactly one machine-readable outcome', () => {
    const reasons: ExclusionReason[] = [
      'not_overstocked',
      'insufficient_data',
      'no_stock',
    ];
    for (const scenarioCase of contract.cases) {
      const data = scenarioCase.dataset;
      if (!data) continue;
      const result = rankCampaignCandidates(data);
      const metrics = computeInventoryMetrics(data);
      expect(result.candidates.length + result.excluded.length).toBe(
        metrics.length,
      );
      const seen = new Set<string>();
      for (const entry of [...result.candidates, ...result.excluded]) {
        const key = `${entry.skuId}:${entry.marketId}`;
        expect(seen.has(key), scenarioCase.id).toBe(false);
        seen.add(key);
      }
      result.candidates.forEach((candidate, index) => {
        expect(candidate.rank).toBe(index + 1);
      });
      for (const entry of result.excluded)
        expect(reasons).toContain(entry.reason);
    }
  });
  it('is byte-identical for identical scenario inputs', () => {
    for (const scenarioCase of contract.cases) {
      const data = scenarioCase.dataset;
      if (!data) continue;
      expect(
        JSON.stringify(rankCampaignCandidates(data)),
        scenarioCase.id,
      ).toBe(JSON.stringify(rankCampaignCandidates(data)));
    }
  });
});

describe('missing and zero input handling', () => {
  it('handles the zero and missing input matrix explicitly', () => {
    for (const testCase of zeroMissingCases) {
      const row = metricFor(edgeDataset(testCase.options), 'SKU_T');
      const expected = testCase.expected;
      expect(row.flags, testCase.label).toEqual(expected.flags);
      expect(row.salesVelocityUnitsPerWeek).toBe(expected.velocity);
      if (expected.weeksOfStock === null) expect(row.weeksOfStock).toBeNull();
      else expect(row.weeksOfStock).toBeCloseTo(expected.weeksOfStock, 5);
      expect(row.targetStockUnits).toBe(expected.targetStockUnits);
      expect(row.excessInventoryUnits).toBe(expected.excessInventoryUnits);
      if (expected.sellThroughRate === null)
        expect(row.sellThroughRate).toBeNull();
      else expect(row.sellThroughRate).toBeCloseTo(expected.sellThroughRate, 5);
      expect(row.overstockSeverity).toBe(expected.severity);
      expect(row.estimatedInventoryValueMinor).toBe(expected.valueMinor);
    }
  });
  it('reports zero excess value without cost data instead of failing', () => {
    const result = rankCampaignCandidates(
      edgeDataset({ onHand: 300, reserved: 0, includePrice: false }),
    );
    const candidate = result.candidates.find((c) => c.skuId === 'SKU_T');
    expect(candidate).toBeDefined();
    expect(candidate!.excessValueMinor).toBe(0);
    expect(candidate!.evidence.map((e) => e.code)).not.toContain(
      'inventory_value_at_risk',
    );
    expect(candidate!.metrics.estimatedInventoryValueMinor).toBeNull();
  });
  it('never emits NaN or Infinity for zero or missing inputs', () => {
    const datasets = [
      ...zeroMissingCases.map((c) => edgeDataset(c.options)),
      ...contract.cases.flatMap((c) => (c.dataset ? [c.dataset] : [])),
    ];
    for (const data of datasets) {
      for (const row of computeInventoryMetrics(data)) {
        for (const value of [
          row.salesVelocityUnitsPerWeek,
          row.weeksOfStock,
          row.targetStockUnits,
          row.excessInventoryUnits,
          row.sellThroughRate,
          row.estimatedInventoryValueMinor,
        ]) {
          expect(finiteOrNull(value), row.skuId).toBe(true);
        }
        if (row.weeksOfStock !== null)
          expect(row.weeksOfStock).toBeGreaterThanOrEqual(0);
        if (row.sellThroughRate !== null) {
          expect(row.sellThroughRate).toBeGreaterThanOrEqual(0);
          expect(row.sellThroughRate).toBeLessThanOrEqual(1);
        }
      }
    }
  });
});

describe('category and market policy boundaries', () => {
  const categories = ['knitwear', 'outerwear', 'basics'] as const;
  const markets = ['SE', 'DE', 'GB'] as const;

  it('resolves category:market over category over market over default for every pair', () => {
    const layered: InventoryPolicy = {
      velocityWindowWeeks: 8,
      defaultTargetWeeks: 20,
      categoryTargetWeeks: { knitwear: 14, outerwear: 18 },
      marketTargetWeeks: { SE: 11, DE: 9 },
      categoryMarketTargetWeeks: { 'knitwear:SE': 6, 'outerwear:GB': 4 },
      severityRatioThresholds: { low: 1, medium: 1.5, high: 2.5 },
    };
    const matrix: Array<{
      category: (typeof categories)[number];
      market: (typeof markets)[number];
      targetWeeks: number;
      source: TargetWeeksSource;
    }> = [
      {
        category: 'knitwear',
        market: 'SE',
        targetWeeks: 6,
        source: 'category_market',
      },
      {
        category: 'knitwear',
        market: 'DE',
        targetWeeks: 14,
        source: 'category',
      },
      {
        category: 'knitwear',
        market: 'GB',
        targetWeeks: 14,
        source: 'category',
      },
      {
        category: 'outerwear',
        market: 'SE',
        targetWeeks: 18,
        source: 'category',
      },
      {
        category: 'outerwear',
        market: 'DE',
        targetWeeks: 18,
        source: 'category',
      },
      {
        category: 'outerwear',
        market: 'GB',
        targetWeeks: 4,
        source: 'category_market',
      },
      { category: 'basics', market: 'SE', targetWeeks: 11, source: 'market' },
      { category: 'basics', market: 'DE', targetWeeks: 9, source: 'market' },
      { category: 'basics', market: 'GB', targetWeeks: 20, source: 'default' },
    ];
    for (const cell of matrix) {
      expect(
        resolveTargetWeeks(layered, cell.category, cell.market),
        `${cell.category}:${cell.market}`,
      ).toEqual({ targetWeeks: cell.targetWeeks, source: cell.source });
    }
  });
  it('keeps default targets distinct per category and per market', () => {
    const categoryTargets = categories.map((category) =>
      resolveTargetWeeks(defaultInventoryPolicy, category, 'SE'),
    );
    expect(categoryTargets.map((t) => t.targetWeeks)).toEqual([12, 16, 8]);
    expect(categoryTargets.every((t) => t.source === 'category')).toBe(true);
    const marketPolicy: InventoryPolicy = {
      ...defaultInventoryPolicy,
      categoryTargetWeeks: {},
    };
    const marketTargets = markets.map((market) =>
      resolveTargetWeeks(marketPolicy, 'basics', market),
    );
    expect(marketTargets.map((t) => t.targetWeeks)).toEqual([12, 10, 10]);
    expect(marketTargets.every((t) => t.source === 'market')).toBe(true);
  });
  it('applies a category-market override end to end in metric targets', () => {
    const policy: InventoryPolicy = {
      ...defaultInventoryPolicy,
      categoryMarketTargetWeeks: { 'knitwear:SE': 6 },
    };
    const row = metricFor(
      edgeDataset({ category: 'knitwear', marketId: 'SE' }),
      'SKU_T',
      policy,
    );
    expect(row.targetWeeks).toBe(6);
    expect(row.targetWeeksSource).toBe('category_market');
    expect(row.targetStockUnits).toBe(60); // 6 weeks at 10 units/week
  });
  it('grades severity exactly at the configurable band edges', () => {
    const policy: InventoryPolicy = {
      velocityWindowWeeks: 8,
      defaultTargetWeeks: 10,
      categoryTargetWeeks: {},
      marketTargetWeeks: {},
      categoryMarketTargetWeeks: {},
      severityRatioThresholds: { low: 1, medium: 1.5, high: 2.5 },
    };
    // Velocity 10/week against a 10-week target: the ratio is available / 100.
    const edges: Array<[number, OverstockSeverity]> = [
      [100, 'none'], // ratio 1.00 exactly on the low edge
      [101, 'low'],
      [150, 'low'], // ratio 1.50 exactly on the medium edge
      [151, 'medium'],
      [250, 'medium'], // ratio 2.50 exactly on the high edge
      [251, 'high'],
    ];
    for (const [onHand, severity] of edges) {
      const row = metricFor(
        edgeDataset({ onHand, reserved: 0 }),
        'SKU_T',
        policy,
      );
      expect(row.overstockSeverity, `onHand ${onHand}`).toBe(severity);
    }
  });
  it('rejects policy configuration outside its documented limits', () => {
    const validPolicies: InventoryPolicy[] = [
      { ...defaultInventoryPolicy, velocityWindowWeeks: 1 },
      { ...defaultInventoryPolicy, velocityWindowWeeks: 52 },
      { ...defaultInventoryPolicy, defaultTargetWeeks: 52 },
      {
        ...defaultInventoryPolicy,
        categoryMarketTargetWeeks: { 'knitwear:SE': 52 },
      },
    ];
    for (const policy of validPolicies) {
      const result = parseInventoryPolicy(policy);
      expect(result.success, JSON.stringify(policy)).toBe(true);
    }
    const invalidPolicies: unknown[] = [
      { ...defaultInventoryPolicy, velocityWindowWeeks: 0 },
      { ...defaultInventoryPolicy, velocityWindowWeeks: 53 },
      { ...defaultInventoryPolicy, velocityWindowWeeks: 1.5 },
      { ...defaultInventoryPolicy, defaultTargetWeeks: 0 },
      { ...defaultInventoryPolicy, defaultTargetWeeks: 52.5 },
      {
        ...defaultInventoryPolicy,
        categoryMarketTargetWeeks: { 'knitwear:XX': 6 },
      },
      {
        ...defaultInventoryPolicy,
        categoryMarketTargetWeeks: { 'shoes:SE': 6 },
      },
      {
        ...defaultInventoryPolicy,
        severityRatioThresholds: { low: 1, medium: 1, high: 2 },
      },
    ];
    for (const policy of invalidPolicies) {
      const result = parseInventoryPolicy(policy);
      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.issues.length).toBeGreaterThan(0);
        expect(typeof result.issues[0]!.reason).toBe('string');
      }
    }
  });
});
