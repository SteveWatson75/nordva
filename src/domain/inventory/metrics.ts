import type { RetailDataset } from '../retail/schema.js';
import {
  defaultInventoryPolicy,
  resolveTargetWeeks,
  type InventoryPolicy,
  type TargetWeeksSource,
} from './policy.js';

type Product = RetailDataset['products'][number];
type MarketId = RetailDataset['markets'][number]['id'];

export type OverstockSeverity = 'none' | 'low' | 'medium' | 'high' | 'unknown';
export type MetricFlag = 'zero_velocity' | 'missing_sales_data' | 'no_stock';

export interface InventoryMetricRow {
  skuId: string;
  marketId: MarketId;
  productId: string;
  category: Product['category'];
  season: Product['season'];
  onHandUnits: number;
  reservedUnits: number;
  availableStockUnits: number;
  windowWeeks: number;
  observedWeeks: number;
  missingWeeks: number;
  windowUnitsSold: number;
  salesVelocityUnitsPerWeek: number | null;
  weeksOfStock: number | null;
  targetWeeks: number;
  targetWeeksSource: TargetWeeksSource;
  targetStockUnits: number | null;
  excessInventoryUnits: number | null;
  inventoryAgeDays: number;
  sellThroughRate: number | null;
  overstockSeverity: OverstockSeverity;
  estimatedInventoryValueMinor: number | null;
  flags: MetricFlag[];
}

const DAY_MS = 86_400_000;
const isoDate = (ms: number): string => new Date(ms).toISOString().slice(0, 10);

// The most recent completed Monday-to-Monday UTC weeks before the dataset
// as-of date, ascending.
const completedWeekStarts = (asOfMs: number, count: number): string[] => {
  const starts: string[] = [];
  let ms = asOfMs - 7 * DAY_MS;
  ms -= ((new Date(ms).getUTCDay() + 6) % 7) * DAY_MS;
  for (let i = 0; i < count; i += 1) {
    starts.push(isoDate(ms));
    ms -= 7 * DAY_MS;
  }
  return starts.reverse();
};

// Deterministic inventory metrics over validated synthetic records. Missing
// sales rows are missing data and never counted as zero units; observed zero
// rows are real zeroes. Rows without an inventory observation produce no
// metric row (sparse stock is absence, not invented availability).
export function computeInventoryMetrics(
  dataset: RetailDataset,
  policy: InventoryPolicy = defaultInventoryPolicy,
): InventoryMetricRow[] {
  const asOfMs = Date.parse(dataset.asOf);
  const windowStarts = new Set(
    completedWeekStarts(asOfMs, policy.velocityWindowWeeks),
  );
  const historyWeeks = new Set(dataset.weeklySales.map((row) => row.weekStart))
    .size;
  const expectedWeeks = Math.min(policy.velocityWindowWeeks, historyWeeks);
  const products = new Map(dataset.products.map((p) => [p.id, p]));
  const skus = new Map(dataset.skus.map((s) => [s.id, s]));
  const prices = new Map(
    dataset.prices.map((p) => [`${p.skuId}:${p.marketId}`, p]),
  );
  const salesByPair = new Map<string, RetailDataset['weeklySales']>();
  for (const row of dataset.weeklySales) {
    const key = `${row.skuId}:${row.marketId}`;
    const rows = salesByPair.get(key) ?? [];
    rows.push(row);
    salesByPair.set(key, rows);
  }

  return dataset.inventory.map((stock) => {
    const sku = skus.get(stock.skuId);
    const product = sku ? products.get(sku.productId) : undefined;
    if (!sku || !product)
      throw new Error('Inventory references an unknown SKU or product');
    const { targetWeeks, source: targetWeeksSource } = resolveTargetWeeks(
      policy,
      product.category,
      stock.marketId,
    );
    const windowRows = (
      salesByPair.get(`${stock.skuId}:${stock.marketId}`) ?? []
    ).filter((row) => windowStarts.has(row.weekStart));
    const observedWeeks = new Set(windowRows.map((r) => r.weekStart)).size;
    const windowUnitsSold = windowRows.reduce((sum, r) => sum + r.unitsSold, 0);
    const missingWeeks = Math.max(0, expectedWeeks - observedWeeks);
    const availableStockUnits = stock.onHand - stock.reserved;

    const flags: MetricFlag[] = [];
    if (missingWeeks > 0 || observedWeeks === 0)
      flags.push('missing_sales_data');
    if (observedWeeks > 0 && windowUnitsSold === 0) flags.push('zero_velocity');
    if (availableStockUnits === 0) flags.push('no_stock');

    const salesVelocityUnitsPerWeek =
      observedWeeks === 0 ? null : windowUnitsSold / observedWeeks;
    const weeksOfStock =
      salesVelocityUnitsPerWeek === null || salesVelocityUnitsPerWeek === 0
        ? null
        : availableStockUnits / salesVelocityUnitsPerWeek;
    const targetStockUnits =
      salesVelocityUnitsPerWeek === null
        ? null
        : Math.round(targetWeeks * salesVelocityUnitsPerWeek);
    const excessInventoryUnits =
      targetStockUnits === null
        ? null
        : Math.max(0, availableStockUnits - targetStockUnits);
    const sellThroughDenominator = windowUnitsSold + availableStockUnits;
    const sellThroughRate =
      observedWeeks === 0 || sellThroughDenominator === 0
        ? null
        : windowUnitsSold / sellThroughDenominator;

    let overstockSeverity: OverstockSeverity;
    if (salesVelocityUnitsPerWeek === null) overstockSeverity = 'unknown';
    else if (availableStockUnits === 0) overstockSeverity = 'none';
    else if (salesVelocityUnitsPerWeek === 0) overstockSeverity = 'high';
    else {
      const ratio = (weeksOfStock ?? 0) / targetWeeks;
      const bands = policy.severityRatioThresholds;
      overstockSeverity =
        ratio <= bands.low
          ? 'none'
          : ratio <= bands.medium
            ? 'low'
            : ratio <= bands.high
              ? 'medium'
              : 'high';
    }

    const price = prices.get(`${stock.skuId}:${stock.marketId}`);
    return {
      skuId: stock.skuId,
      marketId: stock.marketId,
      productId: product.id,
      category: product.category,
      season: product.season,
      onHandUnits: stock.onHand,
      reservedUnits: stock.reserved,
      availableStockUnits,
      windowWeeks: policy.velocityWindowWeeks,
      observedWeeks,
      missingWeeks,
      windowUnitsSold,
      salesVelocityUnitsPerWeek,
      weeksOfStock,
      targetWeeks,
      targetWeeksSource,
      targetStockUnits,
      excessInventoryUnits,
      inventoryAgeDays: Math.floor(
        (asOfMs - Date.parse(stock.receivedAt)) / DAY_MS,
      ),
      sellThroughRate,
      overstockSeverity,
      estimatedInventoryValueMinor: price
        ? availableStockUnits * price.unitCostMinor
        : null,
      flags,
    };
  });
}
