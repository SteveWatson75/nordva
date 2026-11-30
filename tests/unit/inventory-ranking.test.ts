import { describe, it, expect } from 'vitest';
import type { RetailDataset } from '../../src/domain/retail/schema.js';
import {
  defaultInventoryPolicy,
  type InventoryPolicy,
} from '../../src/domain/inventory/policy.js';
import {
  rankCampaignCandidates,
  type EvidenceCode,
} from '../../src/domain/inventory/ranking.js';
import { buildScenarioContract } from '../../src/domain/scenarios/cases.js';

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

interface PairInput {
  skuId: string;
  onHand?: number;
  reserved?: number;
  salesPerWeek?: number;
  skipSales?: boolean;
  unitCostMinor?: number;
}

const pairsDataset = (pairs: PairInput[]): RetailDataset => ({
  schemaVersion: 1,
  dataType: 'synthetic',
  retailer: 'NORDVA',
  asOf: '2026-11-29T12:00:00Z',
  markets: [
    { id: 'SE', currency: 'SEK' },
    { id: 'DE', currency: 'EUR' },
    { id: 'GB', currency: 'GBP' },
  ],
  products: pairs.map((pair) => ({
    id: `PROD_${pair.skuId}`,
    name: `NORDVA ${pair.skuId}`,
    category: 'basics' as const,
    season: 'all_season' as const,
    material: 'cotton' as const,
    releasedOn: '2025-01-01',
    eligibleMarkets: ['SE' as const],
  })),
  skus: pairs.map((pair) => ({
    id: pair.skuId,
    productId: `PROD_${pair.skuId}`,
    size: 'M' as const,
    colour: 'black',
  })),
  inventory: pairs.map((pair) => ({
    skuId: pair.skuId,
    marketId: 'SE' as const,
    onHand: pair.onHand ?? 200,
    reserved: pair.reserved ?? 0,
    receivedAt: '2026-09-01T00:00:00Z',
    observedAt: '2026-11-28T06:00:00Z',
  })),
  prices: pairs.map((pair) => ({
    skuId: pair.skuId,
    marketId: 'SE' as const,
    currency: 'SEK' as const,
    unitNetPriceMinor: 10_000,
    unitCostMinor: pair.unitCostMinor ?? 4_000,
  })),
  weeklySales: pairs.flatMap((pair) =>
    pair.skipSales
      ? []
      : HISTORY_WEEKS.map((weekStart) => ({
          skuId: pair.skuId,
          marketId: 'SE' as const,
          currency: 'SEK' as const,
          weekStart,
          unitsSold: pair.salesPerWeek ?? 10,
          unitsReturned: 0,
          netRevenueMinor: (pair.salesPerWeek ?? 10) * 10_000,
        })),
  ),
  promotions: [],
  audienceSegments: [],
  historicalCampaigns: [],
});

const rankingPolicy: InventoryPolicy = {
  velocityWindowWeeks: 8,
  defaultTargetWeeks: 10,
  categoryTargetWeeks: {},
  marketTargetWeeks: {},
  categoryMarketTargetWeeks: {},
  severityRatioThresholds: { low: 1, medium: 1.5, high: 2.5 },
};

const scenarioDataset = (id: string): RetailDataset => {
  const scenario = buildScenarioContract().cases.find((c) => c.id === id);
  if (!scenario?.dataset) throw new Error('Missing scenario dataset ' + id);
  return scenario.dataset;
};

describe('campaign candidate ranking', () => {
  it('ranks overstocked pairs by severity then excess value with stable tie-breaks', () => {
    const result = rankCampaignCandidates(
      pairsDataset([
        { skuId: 'SKU_A', onHand: 300 }, // ratio 3.0 -> high
        { skuId: 'SKU_B', onHand: 200 }, // ratio 2.0 -> medium
        { skuId: 'SKU_E', onHand: 200 }, // tie with SKU_B
        { skuId: 'SKU_C', onHand: 120 }, // ratio 1.2 -> low
        { skuId: 'SKU_D', onHand: 90 }, // ratio 0.9 -> not overstocked
      ]),
      rankingPolicy,
    );
    expect(result.candidates.map((c) => c.skuId)).toEqual([
      'SKU_A',
      'SKU_B',
      'SKU_E',
      'SKU_C',
    ]);
    expect(result.candidates.map((c) => c.rank)).toEqual([1, 2, 3, 4]);
    expect(result.candidates.map((c) => c.overstockSeverity)).toEqual([
      'high',
      'medium',
      'medium',
      'low',
    ]);
    expect(result.candidates[0]!.excessInventoryUnits).toBe(200);
    expect(result.candidates[0]!.excessValueMinor).toBe(200 * 4_000);
    const excludedD = result.excluded.find((e) => e.skuId === 'SKU_D');
    expect(excludedD?.reason).toBe('not_overstocked');
  });
  it('never flags the high-stock high-demand scenario as a candidate', () => {
    const result = rankCampaignCandidates(
      scenarioDataset('high_stock_high_velocity'),
      defaultInventoryPolicy,
    );
    expect(result.candidates.map((c) => c.skuId)).not.toContain('SKU_HV_01');
    const excluded = result.excluded.find((e) => e.skuId === 'SKU_HV_01');
    expect(excluded?.reason).toBe('not_overstocked');
  });
  it('ranks the seasonal overstock scenario with machine-readable evidence', () => {
    const result = rankCampaignCandidates(
      scenarioDataset('seasonal_overstock'),
      defaultInventoryPolicy,
    );
    const candidate = result.candidates[0]!;
    expect(candidate.skuId).toBe('SKU_SEASONAL_01');
    expect(candidate.rank).toBe(1);
    expect(candidate.evidence.map((e) => e.code)).toEqual(
      expect.arrayContaining([
        'excess_inventory',
        'weeks_of_stock',
        'inventory_value_at_risk',
      ]),
    );
    expect(candidate.explanation).toContain('SKU_SEASONAL_01');
  });
  it('explains zero-velocity candidates without inventing weeks of stock', () => {
    const result = rankCampaignCandidates(
      scenarioDataset('zero_sales'),
      defaultInventoryPolicy,
    );
    const candidate = result.candidates.find((c) => c.skuId === 'SKU_ZERO_01')!;
    expect(candidate.metrics.weeksOfStock).toBeNull();
    expect(candidate.evidence.map((e) => e.code)).toContain('zero_velocity');
    expect(candidate.evidence.map((e) => e.code)).not.toContain(
      'weeks_of_stock',
    );
    expect(candidate.explanation).toContain('unbounded');
  });
  it('excludes missing-data and zero-stock rows with machine-readable reasons', () => {
    const result = rankCampaignCandidates(
      pairsDataset([
        { skuId: 'SKU_GAP', skipSales: true, onHand: 500 },
        { skuId: 'SKU_EMPTY', onHand: 0 },
      ]),
      rankingPolicy,
    );
    expect(result.candidates).toEqual([]);
    expect(result.excluded.map((e) => [e.skuId, e.reason])).toEqual(
      expect.arrayContaining([
        ['SKU_GAP', 'insufficient_data'],
        ['SKU_EMPTY', 'no_stock'],
      ]),
    );
  });
  it('is deterministic and keeps evidence machine-readable', () => {
    const dataset = pairsDataset([
      { skuId: 'SKU_A', onHand: 300 },
      { skuId: 'SKU_C', onHand: 120 },
    ]);
    const first = rankCampaignCandidates(dataset, rankingPolicy);
    const second = rankCampaignCandidates(dataset, rankingPolicy);
    expect(JSON.stringify(first)).toBe(JSON.stringify(second));
    const codes: EvidenceCode[] = [
      'excess_inventory',
      'weeks_of_stock',
      'zero_velocity',
      'missing_sales_data',
      'inventory_value_at_risk',
    ];
    for (const candidate of first.candidates) {
      expect(candidate.evidence.length).toBeGreaterThan(0);
      for (const item of candidate.evidence) {
        expect(codes).toContain(item.code);
        expect(item.detail.length).toBeGreaterThan(0);
        expect(item.metric === null || typeof item.metric === 'number').toBe(
          true,
        );
      }
      expect(candidate.explanation.length).toBeGreaterThan(0);
    }
  });
});
