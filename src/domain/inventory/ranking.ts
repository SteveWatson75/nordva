import type { RetailDataset } from '../retail/schema.js';
import { computeInventoryMetrics, type InventoryMetricRow } from './metrics.js';
import { defaultInventoryPolicy, type InventoryPolicy } from './policy.js';

export type EvidenceCode =
  | 'excess_inventory'
  | 'weeks_of_stock'
  | 'zero_velocity'
  | 'missing_sales_data'
  | 'inventory_value_at_risk';

export type ExclusionReason =
  'not_overstocked' | 'insufficient_data' | 'no_stock';

export interface CandidateEvidence {
  code: EvidenceCode;
  detail: string;
  metric: number | null;
}

export interface RankedCandidate {
  rank: number;
  skuId: string;
  marketId: InventoryMetricRow['marketId'];
  productId: string;
  category: InventoryMetricRow['category'];
  season: InventoryMetricRow['season'];
  overstockSeverity: CandidateSeverity;
  excessInventoryUnits: number;
  excessValueMinor: number;
  metrics: InventoryMetricRow;
  evidence: CandidateEvidence[];
  explanation: string;
}

export interface ExcludedCandidate {
  skuId: string;
  marketId: InventoryMetricRow['marketId'];
  productId: string;
  reason: ExclusionReason;
  metrics: InventoryMetricRow;
}

export interface RankingResult {
  asOf: string;
  candidates: RankedCandidate[];
  excluded: ExcludedCandidate[];
}

type CandidateSeverity = 'high' | 'medium' | 'low';
const severityOrder: Record<CandidateSeverity, number> = {
  high: 3,
  medium: 2,
  low: 1,
};

const evidenceFor = (
  row: InventoryMetricRow,
  excessValueMinor: number,
): CandidateEvidence[] => {
  const evidence: CandidateEvidence[] = [
    {
      code: 'excess_inventory',
      detail: `${row.excessInventoryUnits} units above the ${row.targetStockUnits}-unit target`,
      metric: row.excessInventoryUnits,
    },
  ];
  if (row.weeksOfStock !== null)
    evidence.push({
      code: 'weeks_of_stock',
      detail: `${row.weeksOfStock.toFixed(1)} weeks of stock against a ${row.targetWeeks}-week target`,
      metric: row.weeksOfStock,
    });
  if (row.flags.includes('zero_velocity'))
    evidence.push({
      code: 'zero_velocity',
      detail: `no units sold in ${row.observedWeeks} observed weeks; weeks of stock are unbounded`,
      metric: 0,
    });
  if (row.flags.includes('missing_sales_data'))
    evidence.push({
      code: 'missing_sales_data',
      detail: `sales coverage incomplete: ${row.missingWeeks} of ${row.observedWeeks + row.missingWeeks} window weeks missing`,
      metric: row.missingWeeks,
    });
  if (excessValueMinor > 0)
    evidence.push({
      code: 'inventory_value_at_risk',
      detail: `${excessValueMinor} minor units of excess stock at cost`,
      metric: excessValueMinor,
    });
  return evidence;
};

const explanationFor = (
  row: InventoryMetricRow,
  excessValueMinor: number,
): string => {
  const weeks =
    row.weeksOfStock === null
      ? 'unbounded weeks of stock (no observed sales)'
      : `${row.weeksOfStock.toFixed(1)} weeks of stock against ${row.targetWeeks} target weeks`;
  return (
    `${row.skuId} in ${row.marketId} is ${row.excessInventoryUnits} units ` +
    `above target with ${weeks} (severity ${row.overstockSeverity}); ` +
    `${excessValueMinor} minor units of excess stock at cost.`
  );
};

// Deterministic campaign-candidate ranking over validated synthetic records.
// Priority order: overstock severity (high > medium > low), then excess value
// at cost, then weeks of stock (unbounded first), then skuId/marketId. Rows
// without overstock or without data are excluded with machine-readable
// reasons: high stock with high demand is never a candidate.
export function rankCampaignCandidates(
  dataset: RetailDataset,
  policy: InventoryPolicy = defaultInventoryPolicy,
): RankingResult {
  const metrics = computeInventoryMetrics(dataset, policy);
  const costs = new Map(
    dataset.prices.map((p) => [`${p.skuId}:${p.marketId}`, p.unitCostMinor]),
  );
  const candidates: RankedCandidate[] = [];
  const excluded: ExcludedCandidate[] = [];
  for (const row of metrics) {
    const base = {
      skuId: row.skuId,
      marketId: row.marketId,
      productId: row.productId,
    };
    if (row.availableStockUnits === 0) {
      excluded.push({ ...base, reason: 'no_stock', metrics: row });
      continue;
    }
    if (row.overstockSeverity === 'unknown') {
      excluded.push({ ...base, reason: 'insufficient_data', metrics: row });
      continue;
    }
    const excessInventoryUnits = row.excessInventoryUnits ?? 0;
    if (row.overstockSeverity === 'none' || excessInventoryUnits <= 0) {
      excluded.push({ ...base, reason: 'not_overstocked', metrics: row });
      continue;
    }
    const excessValueMinor =
      excessInventoryUnits * (costs.get(`${row.skuId}:${row.marketId}`) ?? 0);
    candidates.push({
      ...base,
      rank: 0, // assigned after deterministic sorting
      category: row.category,
      season: row.season,
      overstockSeverity: row.overstockSeverity,
      excessInventoryUnits,
      excessValueMinor,
      metrics: row,
      evidence: evidenceFor(row, excessValueMinor),
      explanation: explanationFor(row, excessValueMinor),
    });
  }
  candidates.sort(
    (a, b) =>
      severityOrder[b.overstockSeverity] - severityOrder[a.overstockSeverity] ||
      b.excessValueMinor - a.excessValueMinor ||
      (b.metrics.weeksOfStock ?? Number.POSITIVE_INFINITY) -
        (a.metrics.weeksOfStock ?? Number.POSITIVE_INFINITY) ||
      a.skuId.localeCompare(b.skuId) ||
      a.marketId.localeCompare(b.marketId),
  );
  candidates.forEach((candidate, index) => {
    candidate.rank = index + 1;
  });
  return {
    asOf: dataset.asOf,
    candidates,
    excluded,
  };
}
