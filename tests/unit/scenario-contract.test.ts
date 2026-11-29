import { describe, it, expect } from 'vitest';
import {
  scenarioIds,
  validateScenarioContract,
} from '../../src/domain/scenarios/contract.js';
import { buildScenarioContract } from '../../src/domain/scenarios/cases.js';
import { validateRetailDataset } from '../../src/domain/retail/validation.js';

const contract = buildScenarioContract();
const scenario = (id: string) => {
  const found = contract.cases.find((c) => c.id === id);
  if (!found) throw new Error('Missing scenario ' + id);
  return found;
};

describe('difficult scenario contract', () => {
  it('registers every brief scenario with machine-readable expectations', () => {
    const result = validateScenarioContract(contract);
    if (!result.success)
      throw new Error(
        'Invalid scenario contract: ' +
          result.issues.map((i) => `${i.path} ${i.reason}`).join('; '),
      );
    expect(contract.cases.map((c) => c.id)).toEqual([...scenarioIds]);
    expect(contract.dataType).toBe('synthetic');
  });
  it('keeps every scenario dataset inside the retail data contract', () => {
    for (const scenarioCase of contract.cases) {
      if (!scenarioCase.dataset) continue;
      const result = validateRetailDataset(scenarioCase.dataset);
      if (!result.success)
        throw new Error(
          `${scenarioCase.id} dataset invalid: ` +
            result.issues
              .slice(0, 5)
              .map((i) => `${i.path} ${i.reason}`)
              .join('; '),
        );
    }
  });
  it('contrasts high stock with high velocity against seasonal overstock', () => {
    const high = scenario('high_stock_high_velocity').dataset!;
    const stock = high.inventory.find((r) => r.skuId === 'SKU_HV_01')!;
    const sales = high.weeklySales.filter((r) => r.skuId === 'SKU_HV_01');
    expect(stock.onHand).toBe(400);
    expect(sales).toHaveLength(12);
    expect(sales.every((r) => r.unitsSold === 80)).toBe(true);
    // 400 units at 80/week is 5 weeks of stock: high stock, not overstock.
    expect(stock.onHand / sales[0]!.unitsSold).toBeLessThan(6);
    const seasonal = scenario('seasonal_overstock').dataset!;
    expect(seasonal.products[0]!.season).toBe('spring_summer');
    expect(seasonal.inventory[0]!.onHand).toBe(600);
    const trend = seasonal.weeklySales.map((r) => r.unitsSold);
    expect(trend[trend.length - 1]).toBeLessThan(trend[0]!);
    expect(trend[trend.length - 1]).toBeLessThan(5);
  });
  it('exhibits zero sales, size gaps and stale observations exactly', () => {
    const zero = scenario('zero_sales').dataset!;
    const zeroSales = zero.weeklySales.map((r) => r.unitsSold);
    expect(zeroSales).toEqual(Array(12).fill(0));
    // Every consumer window, full history or recency-based, sees zero units
    // sold, so zero-velocity handling is always exercised (PR #3 review).
    expect(zeroSales.reduce((a, b) => a + b, 0) / zeroSales.length).toBe(0);
    expect(zeroSales.slice(-4).reduce((a, b) => a + b, 0) / 4).toBe(0);
    const gap = scenario('size_gap').dataset!;
    expect(gap.skus.map((s) => s.size).sort()).toEqual([
      'L',
      'M',
      'S',
      'XL',
      'XS',
    ]);
    expect(gap.inventory.map((r) => r.skuId).sort()).toEqual([
      'SKU_GAP_L',
      'SKU_GAP_M',
      'SKU_GAP_S',
    ]);
    const stale = scenario('stale_inventory').dataset!;
    const observationAgeDays =
      (Date.parse(stale.asOf) - Date.parse(stale.inventory[0]!.observedAt)) /
      86_400_000;
    expect(observationAgeDays).toBeGreaterThan(30);
  });
  it('exhibits the negative-margin discount and the active campaign conflict', () => {
    const margin = scenario('negative_margin').dataset!;
    const price = margin.prices[0]!;
    const promotion = margin.promotions[0]!;
    const discountedNetMinor = Math.round(
      (price.unitNetPriceMinor * (10_000 - promotion.discountBps)) / 10_000,
    );
    expect(discountedNetMinor).toBeLessThan(price.unitCostMinor);
    const conflict = scenario('campaign_conflict').dataset!;
    const active = conflict.promotions[0]!;
    expect(
      active.startsAt < conflict.asOf && conflict.asOf < active.endsAt,
    ).toBe(true);
  });
  it('rejects every quarantined record with its expected machine-readable reason', () => {
    for (const scenarioCase of contract.cases) {
      for (const invalid of scenarioCase.invalidRecords ?? []) {
        const base = structuredClone(scenario('seasonal_overstock').dataset!);
        const collection =
          invalid.recordType === 'product'
            ? base.products
            : invalid.recordType === 'sku'
              ? base.skus
              : null;
        if (!collection) throw new Error('Unhandled record type');
        (collection as unknown[]).push(invalid.record);
        const result = validateRetailDataset(base);
        expect(result.success, scenarioCase.id).toBe(false);
        if (result.success) continue;
        for (const reason of invalid.expectedReasons)
          expect(
            result.issues.some((i) => i.reason === reason),
            `${scenarioCase.id} expects ${reason}`,
          ).toBe(true);
      }
    }
  });
  it('only references subjects that exist in the scenario dataset', () => {
    for (const scenarioCase of contract.cases) {
      const data = scenarioCase.dataset;
      if (!data) continue;
      for (const expectation of scenarioCase.expectations) {
        const subject =
          'subject' in expectation ? expectation.subject : undefined;
        if (subject?.skuId)
          expect(
            data.skus.some((s) => s.id === subject.skuId),
            scenarioCase.id,
          ).toBe(true);
        if (subject?.productId)
          expect(
            data.products.some((p) => p.id === subject.productId),
            scenarioCase.id,
          ).toBe(true);
        if (subject?.marketId)
          expect(
            data.markets.some((m) => m.id === subject.marketId),
            scenarioCase.id,
          ).toBe(true);
        if (subject?.promotionId)
          expect(
            data.promotions.some((p) => p.id === subject.promotionId),
            scenarioCase.id,
          ).toBe(true);
      }
    }
  });
  it('rejects duplicate scenario ids instead of silently overwriting', () => {
    const duplicated = structuredClone(contract);
    duplicated.cases.push({ ...duplicated.cases[0]! });
    const result = validateScenarioContract(duplicated);
    expect(result.success).toBe(false);
    if (!result.success)
      expect(result.issues.some((i) => i.reason === 'duplicate_record')).toBe(
        true,
      );
  });
});
