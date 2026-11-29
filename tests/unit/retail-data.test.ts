import { readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';
import {
  retailDatasetSchema,
  retailRecordSchemas,
} from '../../src/domain/retail/schema.js';
import {
  validateRetailDataset,
  quarantinedFixtureSchema,
} from '../../src/domain/retail/validation.js';
const load = () =>
  retailDatasetSchema.parse(
    JSON.parse(readFileSync('data/synthetic/schema-fixture.json', 'utf8')),
  );

describe('synthetic retail data contract', () => {
  it('loads a labelled fixture covering every record type across three currencies', () => {
    const data = load();
    expect(data.dataType).toBe('synthetic');
    expect(data.markets.map((m) => m.currency)).toEqual(['SEK', 'EUR', 'GBP']);
    expect(data.skus).toHaveLength(4);
    expect(data.promotions).toHaveLength(1);
    expect(data.audienceSegments).toHaveLength(3);
    expect(data.historicalCampaigns[0]?.resultType).toBe('simulated');
  });
  it.each([
    ['products', 'name', ''],
    ['inventory', 'onHand', -1],
    ['prices', 'unitCostMinor', 0.5],
    ['weeklySales', 'unitsSold', Number.MAX_SAFE_INTEGER + 1],
  ])('rejects invalid %s.%s values', (collection, field, value) => {
    const data: Record<string, unknown> = load();
    const rows = data[collection] as Record<string, unknown>[];
    rows[0]![field] = value;
    expect(validateRetailDataset(data).success).toBe(false);
  });
  it('rejects unknown payload fields instead of silently retaining personal data', () => {
    const data = load();
    expect(
      validateRetailDataset({
        ...data,
        customerEmails: ['person@example.invalid'],
      }).success,
    ).toBe(false);
    expect(
      retailRecordSchemas.audienceSegment.safeParse({
        ...data.audienceSegments[0],
        customers: [{ email: 'person@example.invalid' }],
      }).success,
    ).toBe(false);
  });
  it.each([
    'unknown_product',
    'unknown_sku',
    'unknown_market',
    'market_not_eligible',
    'missing_price',
    'currency_mismatch',
    'duplicate_record',
    'invalid_audience_reference',
    'future_observation',
    'future_campaign_result',
    'incomplete_sales_week',
  ])('returns machine-readable %s issues', (reason) => {
    const data = load();
    switch (reason) {
      case 'unknown_product':
        data.skus[0]!.productId = 'MISSING';
        break;
      case 'unknown_sku':
        data.inventory[0]!.skuId = 'MISSING';
        break;
      case 'unknown_market':
        data.markets = data.markets.filter((m) => m.id !== 'SE');
        break;
      case 'market_not_eligible':
        data.products[0]!.eligibleMarkets = ['DE'];
        break;
      case 'missing_price':
        data.prices.shift();
        break;
      case 'currency_mismatch':
        data.prices[0]!.currency = 'EUR';
        break;
      case 'duplicate_record':
        data.weeklySales.push({ ...data.weeklySales[0]! });
        break;
      case 'invalid_audience_reference':
        data.historicalCampaigns[0]!.audienceSegmentId = 'SEGMENT_GB';
        break;
      case 'future_observation':
        data.inventory[0]!.observedAt = '2026-11-30T12:00:00Z';
        break;
      case 'future_campaign_result':
        data.historicalCampaigns[0]!.endsAt = '2026-12-10T00:00:00Z';
        break;
      case 'incomplete_sales_week':
        data.weeklySales[0]!.weekStart = '2026-11-23';
        break;
    }
    const result = validateRetailDataset(data);
    expect(result.success).toBe(false);
    if (!result.success)
      expect(result.issues.some((i) => i.reason === reason)).toBe(true);
  });
  it('validates all reference-bearing promotion and sales records', () => {
    const data = load();
    data.promotions[0]!.skuIds = ['MISSING'];
    data.weeklySales[0]!.skuId = 'MISSING';
    const result = validateRetailDataset(data);
    if (result.success) throw new Error('Orphan references accepted');
    expect(
      result.issues.some(
        (i) => i.path === 'promotions.0.skuIds.0' && i.reason === 'unknown_sku',
      ),
    ).toBe(true);
    expect(
      result.issues.some(
        (i) => i.path === 'weeklySales.0.skuId' && i.reason === 'unknown_sku',
      ),
    ).toBe(true);
  });
  it('rejects duplicate natural keys even when SKU ids differ', () => {
    const data = load();
    data.skus.push({ ...data.skus[0]!, id: 'SKU_DUPLICATE' });
    expect(validateRetailDataset(data).success).toBe(false);
  });
  it('rejects invalid dates, fractional percentages, reservation overflow and funnel counts', () => {
    const data = load();
    expect(
      retailRecordSchemas.weeklySale.safeParse({
        ...data.weeklySales[0],
        weekStart: '2026-11-17',
      }).success,
    ).toBe(false);
    expect(
      retailRecordSchemas.weeklySale.safeParse({
        ...data.weeklySales[0],
        weekStart: '2026-02-30',
      }).success,
    ).toBe(false);
    expect(
      retailRecordSchemas.promotion.safeParse({
        ...data.promotions[0],
        discountBps: 10.5,
      }).success,
    ).toBe(false);
    expect(
      retailRecordSchemas.inventory.safeParse({
        ...data.inventory[0],
        reserved: 101,
      }).success,
    ).toBe(false);
    expect(
      retailRecordSchemas.historicalCampaign.safeParse({
        ...data.historicalCampaigns[0],
        clicks: 10001,
      }).success,
    ).toBe(false);
  });
  it('retains commercially difficult but structurally valid data for downstream decisions', () => {
    const data = load();
    data.inventory[0]!.observedAt = '2026-09-01T00:00:00Z';
    data.weeklySales[0]!.unitsSold = 0;
    data.weeklySales[0]!.netRevenueMinor = 0;
    data.prices[0]!.unitCostMinor = 80000;
    data.promotions[0]!.discountBps = 10000;
    expect(validateRetailDataset(data).success).toBe(true);
    // Staleness, no demand, incomplete sizes and unprofitable options belong to P03/P04.
  });
  it('keeps intentionally invalid examples separate and rejects each at its declared field', () => {
    const fixtures = JSON.parse(
      readFileSync('data/synthetic/quarantined-fixtures.json', 'utf8'),
    ) as unknown[];
    expect(fixtures).toHaveLength(4);
    for (const raw of fixtures) {
      const fixture = quarantinedFixtureSchema.parse(raw);
      const result = retailRecordSchemas[fixture.recordType].safeParse(
        fixture.record,
      );
      expect(result.success, fixture.id).toBe(false);
      if (!result.success)
        for (const path of fixture.expectedIssuePaths)
          expect(
            result.error.issues.map((i) => i.path.join('.')),
            fixture.id,
          ).toContain(path);
    }
    expect(validateRetailDataset(load()).success).toBe(true);
  });
});
