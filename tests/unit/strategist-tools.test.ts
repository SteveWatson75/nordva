import { describe, expect, it, vi } from 'vitest';
import { buildScenarioContract } from '../../src/domain/scenarios/cases.js';
import { commercialStrategies } from '../../src/domain/commercial/options.js';
import {
  createCampaignStrategist,
  createStrategistReads,
  createStrategistTools,
} from '../../src/mastra/agents/strategist.js';

function reads() {
  const snapshot = buildScenarioContract().cases.find(
    (row) => row.id === 'seasonal_overstock',
  )?.dataset;
  const stock = snapshot?.inventory.find((row) => row.marketId === 'SE');
  if (!snapshot || !stock) throw new Error('Missing fixture');
  return createStrategistReads(snapshot, {
    campaign: {
      marketId: 'SE',
      currency: 'SEK',
      skuIds: [stock.skuId],
      channels: ['email'],
      startsAt: snapshot.asOf,
      endsAt: '2026-12-01T00:00:00Z',
    },
    approvedSegmentIds: [],
    commercialPolicy: {
      minimumMarginBps: 0,
      maximumDiscountBps: 1000,
      maximumInventoryAgeHours: 72,
      allowedCategories: ['knitwear', 'outerwear', 'basics'],
      allowedSeasons: ['spring_summer', 'autumn_winter', 'all_season'],
      requiredSizes: [],
      markets: {
        SE: { currency: 'SEK', budgetMinor: 100, channels: ['email'] },
      },
    },
    strategyConfig: {
      discountBps: 1000,
      spendByStrategyMinor: Object.fromEntries(
        commercialStrategies.map((strategy) => [strategy, 0]),
      ),
    },
  });
}

describe('campaign strategist tools', () => {
  it('exposes exactly six scoped reads and runs the offline agent', async () => {
    const source = reads();
    const tools = createStrategistTools(source);
    expect(Object.keys(tools)).toEqual([
      'products',
      'inventory',
      'segments',
      'history',
      'brand',
      'options',
    ]);
    expect(await tools.products.execute?.({})).toMatchObject({
      skus: [expect.any(Object)],
    });
    expect(await tools.inventory.execute?.({})).toEqual([
      expect.objectContaining({ marketId: 'SE' }),
    ]);
    expect(await tools.segments.execute?.({})).toEqual([]);
    expect(await tools.history.execute?.({})).toEqual([]);
    expect(await tools.options.execute?.({})).toHaveLength(6);
    expect(
      (await createCampaignStrategist(source).generate('Check readiness')).text,
    ).toBe('NORDVA strategist tools ready');
  });

  it('rejects unexpected arguments and enforces a shared call limit', async () => {
    const source = reads();
    const brand = vi.fn(source.brand);
    const tools = createStrategistTools({ ...source, brand });
    const execute = tools.brand.execute;
    if (!execute) throw new Error('Missing tool handler');
    expect(
      await Reflect.apply(execute, tools.brand, [{ override: true }]),
    ).toMatchObject({ error: true });
    expect(brand).not.toHaveBeenCalled();
    await Promise.all(
      Array.from({ length: 12 }, () => tools.brand.execute?.({})),
    );
    expect(brand).toHaveBeenCalledTimes(12);
    await expect(tools.products.execute?.({})).rejects.toThrow('call limit');
    await expect(
      createStrategistTools(source).products.execute?.({}),
    ).resolves.toBeDefined();
  });

  it('times out a pending provider and supplies an aborted signal', async () => {
    const source = reads();
    const brand = vi.fn<(signal: AbortSignal) => Promise<never>>(
      () => new Promise<never>(() => {}),
    );
    await expect(
      createStrategistTools({ ...source, brand }).brand.execute?.({}),
    ).rejects.toThrow('timed out');
    expect(brand.mock.calls[0]?.[0].aborted).toBe(true);
  });
});
