import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it, expect } from 'vitest';
import {
  DEFAULT_SEED,
  generateSyntheticDataset,
} from '../../src/domain/synthetic/generator.js';
import {
  DATASET_FILE,
  MANIFEST_FILE,
  resetSyntheticDataset,
  seedSyntheticDataset,
} from '../../src/domain/synthetic/seed.js';
import { validateRetailDataset } from '../../src/domain/retail/validation.js';

const scaleOptions = { seed: DEFAULT_SEED, styleCount: 101, salesWeeks: 4 };

describe('reproducible synthetic generator', () => {
  it('generates identical records for identical seeds', () => {
    const first = generateSyntheticDataset(scaleOptions);
    const second = generateSyntheticDataset(scaleOptions);
    expect(JSON.stringify(first)).toBe(JSON.stringify(second));
    expect(
      JSON.stringify(generateSyntheticDataset({ ...scaleOptions, seed: 7 })),
    ).not.toBe(
      JSON.stringify(generateSyntheticDataset({ ...scaleOptions, seed: 8 })),
    );
  });
  it('generates schema-valid records at >=100-style scale', () => {
    const data = generateSyntheticDataset(scaleOptions);
    const result = validateRetailDataset(data);
    if (!result.success)
      throw new Error(
        'Generated records are invalid: ' +
          result.issues
            .slice(0, 5)
            .map((i) => `${i.path} ${i.reason}`)
            .join('; '),
      );
    expect(data.dataType).toBe('synthetic');
    expect(data.markets.map((m) => m.currency)).toEqual(['SEK', 'EUR', 'GBP']);
    expect(data.products.length).toBeGreaterThanOrEqual(100);
    expect(data.weeklySales.length).toBeGreaterThan(0);
    expect(new Set(data.weeklySales.map((r) => r.weekStart)).size).toBe(
      scaleOptions.salesWeeks,
    );
  });
  it('gives every style multiple sizes and colours across >=3 markets', () => {
    const data = generateSyntheticDataset(scaleOptions);
    const skusByProduct = new Map<string, typeof data.skus>();
    for (const sku of data.skus) {
      const rows = skusByProduct.get(sku.productId) ?? [];
      rows.push(sku);
      skusByProduct.set(sku.productId, rows);
    }
    expect(skusByProduct.size).toBe(data.products.length);
    for (const [productId, rows] of skusByProduct) {
      expect(new Set(rows.map((r) => r.size)).size, productId).toBeGreaterThan(
        1,
      );
      expect(
        new Set(rows.map((r) => r.colour)).size,
        productId,
      ).toBeGreaterThan(1);
    }
    const markets = new Set(data.inventory.map((r) => r.marketId));
    expect(markets.size).toBeGreaterThanOrEqual(3);
  });
  it('keeps every SKU/market stock row backed by price, inventory and sales', () => {
    const data = generateSyntheticDataset(scaleOptions);
    const key = (r: { skuId: string; marketId: string }) =>
      `${r.skuId}:${r.marketId}`;
    const priced = new Set(data.prices.map(key));
    const stocked = new Set(data.inventory.map(key));
    const sold = new Set(data.weeklySales.map(key));
    expect(stocked.size).toBeGreaterThan(0);
    for (const pair of stocked) {
      expect(priced.has(pair), pair).toBe(true);
      expect(sold.has(pair), pair).toBe(true);
    }
  });
  it('seeds byte-identical validated artifacts and resets only those files', () => {
    const dir = mkdtempSync(join(tmpdir(), 'retail-synthetic-'));
    try {
      const first = seedSyntheticDataset({ ...scaleOptions, outputDir: dir });
      const firstBytes = readFileSync(first.datasetPath, 'utf8');
      const second = seedSyntheticDataset({ ...scaleOptions, outputDir: dir });
      expect(readFileSync(second.datasetPath, 'utf8')).toBe(firstBytes);
      expect(first.manifest.datasetSha256).toBe(
        createHash('sha256').update(firstBytes).digest('hex'),
      );
      expect(first.manifest.counts.products).toBeGreaterThanOrEqual(100);
      expect(validateRetailDataset(JSON.parse(firstBytes)).success).toBe(true);
      const removed = resetSyntheticDataset(dir);
      expect(removed.map((p) => p.split('/').pop())).toEqual([
        DATASET_FILE,
        MANIFEST_FILE,
      ]);
      expect(resetSyntheticDataset(dir)).toEqual([]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
