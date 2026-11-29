import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { validateRetailDataset } from '../retail/validation.js';
import {
  DEFAULT_SEED,
  generateSyntheticDataset,
  type SyntheticDatasetOptions,
} from './generator.js';

export const DEFAULT_OUTPUT_DIR = 'data/synthetic/generated';
export const DATASET_FILE = 'dataset.json';
export const MANIFEST_FILE = 'manifest.json';

export interface SeedManifest {
  schemaVersion: 1;
  dataType: 'synthetic';
  retailer: 'NORDVA';
  seed: number;
  asOf: string;
  counts: Record<string, number>;
  datasetSha256: string;
}

export interface SeedResult {
  outputDir: string;
  datasetPath: string;
  manifestPath: string;
  manifest: SeedManifest;
}

// Materialises a deterministic dataset on disk. The manifest intentionally
// contains no wall-clock fields so repeated seeds are byte-identical.
export function seedSyntheticDataset(
  options: SyntheticDatasetOptions & { outputDir?: string } = {},
): SeedResult {
  const outputDir = options.outputDir ?? DEFAULT_OUTPUT_DIR;
  const dataset = generateSyntheticDataset(options);
  const validation = validateRetailDataset(dataset);
  if (!validation.success)
    throw new Error(
      'Generated dataset failed contract validation: ' +
        validation.issues
          .slice(0, 5)
          .map((i) => `${i.path} ${i.reason}`)
          .join('; '),
    );
  const serialized = JSON.stringify(dataset, null, 2) + '\n';
  const manifest: SeedManifest = {
    schemaVersion: 1,
    dataType: 'synthetic',
    retailer: 'NORDVA',
    seed: options.seed ?? DEFAULT_SEED,
    asOf: dataset.asOf,
    counts: {
      markets: dataset.markets.length,
      products: dataset.products.length,
      skus: dataset.skus.length,
      inventory: dataset.inventory.length,
      prices: dataset.prices.length,
      weeklySales: dataset.weeklySales.length,
      promotions: dataset.promotions.length,
      audienceSegments: dataset.audienceSegments.length,
      historicalCampaigns: dataset.historicalCampaigns.length,
    },
    datasetSha256: createHash('sha256').update(serialized).digest('hex'),
  };
  mkdirSync(outputDir, { recursive: true });
  const datasetPath = join(outputDir, DATASET_FILE);
  const manifestPath = join(outputDir, MANIFEST_FILE);
  writeFileSync(datasetPath, serialized);
  writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n');
  return { outputDir, datasetPath, manifestPath, manifest };
}

// Removes only the known generated artifacts; nothing else is ever deleted.
export function resetSyntheticDataset(
  outputDir: string = DEFAULT_OUTPUT_DIR,
): string[] {
  const removed: string[] = [];
  for (const file of [DATASET_FILE, MANIFEST_FILE]) {
    const path = join(outputDir, file);
    if (existsSync(path)) {
      rmSync(path);
      removed.push(path);
    }
  }
  return removed;
}
