import { z } from 'zod';

const identifier = z.string().regex(/^[A-Z][A-Z0-9_-]{1,63}$/);
const text = z.string().trim().min(1).max(240);
const count = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);
const money = count;
const timestamp = z.iso.datetime({ precision: 0 });
const marketId = z.enum(['SE', 'DE', 'GB']);
const currency = z.enum(['SEK', 'EUR', 'GBP']);
const channel = z.enum(['email', 'push', 'web_merchandising', 'paid_social']);
const unique = <T>(items: T[]) => new Set(items).size === items.length;
const skuReferences = z
  .array(identifier)
  .min(1)
  .refine(unique, 'Duplicate SKU reference');

export const marketSchema = z.strictObject({ id: marketId, currency });
export const productSchema = z.strictObject({
  id: identifier,
  name: text,
  category: z.enum(['knitwear', 'outerwear', 'basics']),
  season: z.enum(['spring_summer', 'autumn_winter', 'all_season']),
  material: z.enum([
    'cotton',
    'wool',
    'recycled_polyester',
    'viscose',
    'blend',
  ]),
  releasedOn: z.iso.date(),
  eligibleMarkets: z
    .array(marketId)
    .min(1)
    .refine(unique, 'Duplicate eligible market'),
});
export const skuSchema = z.strictObject({
  id: identifier,
  productId: identifier,
  size: z.enum(['XS', 'S', 'M', 'L', 'XL']),
  colour: text,
});
export const inventorySchema = z
  .strictObject({
    skuId: identifier,
    marketId,
    onHand: count,
    reserved: count,
    receivedAt: timestamp,
    observedAt: timestamp,
  })
  .superRefine((row, ctx) => {
    if (row.reserved > row.onHand)
      ctx.addIssue({
        code: 'custom',
        path: ['reserved'],
        message: 'Reserved units exceed on-hand stock',
        params: { reason: 'reserved_exceeds_stock' },
      });
    if (row.receivedAt > row.observedAt)
      ctx.addIssue({
        code: 'custom',
        path: ['receivedAt'],
        message: 'Receipt is later than snapshot',
        params: { reason: 'invalid_chronology' },
      });
  });
export const priceSchema = z.strictObject({
  skuId: identifier,
  marketId,
  currency,
  unitNetPriceMinor: money.positive(),
  unitCostMinor: money,
});
export const weeklySaleSchema = z
  .strictObject({
    skuId: identifier,
    marketId,
    currency,
    weekStart: z.iso.date(),
    unitsSold: count,
    unitsReturned: count,
    netRevenueMinor: money,
  })
  .superRefine((row, ctx) => {
    if (new Date(row.weekStart + 'T00:00:00Z').getUTCDay() !== 1)
      ctx.addIssue({
        code: 'custom',
        path: ['weekStart'],
        message: 'Week starts on Monday UTC',
        params: { reason: 'invalid_week_start' },
      });
    if (row.unitsReturned > row.unitsSold)
      ctx.addIssue({
        code: 'custom',
        path: ['unitsReturned'],
        message: 'Cohort returns exceed sold units',
        params: { reason: 'invalid_return_count' },
      });
  });
export const promotionSchema = z
  .strictObject({
    id: identifier,
    marketId,
    skuIds: skuReferences,
    channel,
    discountBps: z.number().int().min(0).max(10000),
    startsAt: timestamp,
    endsAt: timestamp,
  })
  .refine((row) => row.endsAt > row.startsAt, {
    path: ['endsAt'],
    message: 'Promotion end must follow start',
  });
export const audienceSegmentSchema = z.strictObject({
  id: identifier,
  marketId,
  name: text,
  description: text,
  estimatedAudienceSize: count,
});
export const historicalCampaignSchema = z
  .strictObject({
    id: identifier,
    marketId,
    currency,
    skuIds: skuReferences,
    audienceSegmentId: identifier,
    channels: z.array(channel).min(1).refine(unique, 'Duplicate channel'),
    startsAt: timestamp,
    endsAt: timestamp,
    impressions: count,
    clicks: count,
    conversions: count,
    unitsSold: count,
    unitsReturned: count,
    netRevenueMinor: money,
    grossProfitMinor: z
      .number()
      .int()
      .min(-Number.MAX_SAFE_INTEGER)
      .max(Number.MAX_SAFE_INTEGER),
    expenditureMinor: money,
    resultType: z.literal('simulated'),
  })
  .superRefine((row, ctx) => {
    if (row.endsAt <= row.startsAt)
      ctx.addIssue({
        code: 'custom',
        path: ['endsAt'],
        message: 'Campaign end must follow start',
      });
    if (
      row.clicks > row.impressions ||
      row.conversions > row.clicks ||
      row.unitsReturned > row.unitsSold
    )
      ctx.addIssue({
        code: 'custom',
        message: 'Inconsistent campaign funnel/cohort counts',
        params: { reason: 'invalid_campaign_counts' },
      });
  });

const datasetShape = z.strictObject({
  schemaVersion: z.literal(1),
  dataType: z.literal('synthetic'),
  retailer: z.literal('NORDVA'),
  asOf: timestamp,
  markets: z.array(marketSchema).min(1),
  products: z.array(productSchema).min(1),
  skus: z.array(skuSchema).min(1),
  inventory: z.array(inventorySchema).min(1),
  prices: z.array(priceSchema).min(1),
  weeklySales: z.array(weeklySaleSchema),
  promotions: z.array(promotionSchema),
  audienceSegments: z.array(audienceSegmentSchema),
  historicalCampaigns: z.array(historicalCampaignSchema),
});

export const retailDatasetSchema = datasetShape.superRefine((data, ctx) => {
  const issue = (path: (string | number)[], reason: string, message: string) =>
    ctx.addIssue({ code: 'custom', path, message, params: { reason } });
  const deduplicate = <T>(
    rows: T[],
    key: (row: T) => string,
    collection: string,
  ) => {
    const seen = new Set<string>();
    rows.forEach((row, i) => {
      const value = key(row);
      if (seen.has(value))
        issue(
          [collection, i],
          'duplicate_record',
          `Duplicate ${collection} key`,
        );
      seen.add(value);
    });
  };
  const pair = (row: { skuId: string; marketId: string }) =>
    `${row.skuId}:${row.marketId}`;
  deduplicate(data.markets, (r) => r.id, 'markets');
  deduplicate(data.products, (r) => r.id, 'products');
  deduplicate(data.skus, (r) => r.id, 'skus');
  deduplicate(data.skus, (r) => `${r.productId}:${r.size}:${r.colour}`, 'skus');
  deduplicate(data.inventory, pair, 'inventory');
  deduplicate(data.prices, pair, 'prices');
  deduplicate(
    data.weeklySales,
    (r) => `${pair(r)}:${r.weekStart}`,
    'weeklySales',
  );
  deduplicate(data.promotions, (r) => r.id, 'promotions');
  deduplicate(data.audienceSegments, (r) => r.id, 'audienceSegments');
  deduplicate(data.historicalCampaigns, (r) => r.id, 'historicalCampaigns');
  const markets = new Map(data.markets.map((r) => [r.id, r]));
  const products = new Map(data.products.map((r) => [r.id, r]));
  const skus = new Map(data.skus.map((r) => [r.id, r]));
  const segments = new Map(data.audienceSegments.map((r) => [r.id, r]));
  const prices = new Set(data.prices.map(pair));
  const expectedCurrency = { SE: 'SEK', DE: 'EUR', GB: 'GBP' };
  const checkMarket = (
    id: z.infer<typeof marketId>,
    path: (string | number)[],
    denomination?: string,
  ) => {
    if (!markets.has(id))
      issue(path, 'unknown_market', 'Market is absent from dataset');
    if (denomination && markets.get(id)?.currency !== denomination)
      issue(
        path,
        'currency_mismatch',
        'Currency must match the market; no implicit FX',
      );
  };
  const checkSku = (
    id: string,
    market: z.infer<typeof marketId>,
    path: (string | number)[],
  ) => {
    const sku = skus.get(id);
    if (!sku) {
      issue(path, 'unknown_sku', 'Unknown SKU reference');
      return;
    }
    const product = products.get(sku.productId);
    if (product && !product.eligibleMarkets.includes(market))
      issue(
        path,
        'market_not_eligible',
        'SKU product is not eligible for this market',
      );
  };
  data.markets.forEach((row, i) => {
    if (expectedCurrency[row.id] !== row.currency)
      issue(
        ['markets', i, 'currency'],
        'currency_mismatch',
        'Configured market currency does not match fixture policy',
      );
  });
  data.products.forEach((row, i) => {
    row.eligibleMarkets.forEach((id, k) =>
      checkMarket(id, ['products', i, 'eligibleMarkets', k]),
    );
    if (row.releasedOn > data.asOf.slice(0, 10))
      issue(
        ['products', i, 'releasedOn'],
        'future_release',
        'Dataset only includes released products',
      );
  });
  data.skus.forEach((row, i) => {
    if (!products.has(row.productId))
      issue(
        ['skus', i, 'productId'],
        'unknown_product',
        'Unknown product reference',
      );
  });
  for (const collection of ['prices', 'inventory', 'weeklySales'] as const)
    data[collection].forEach((row, i) => {
      checkMarket(
        row.marketId,
        [collection, i, 'marketId'],
        'currency' in row ? row.currency : undefined,
      );
      checkSku(row.skuId, row.marketId, [collection, i, 'skuId']);
      if (collection !== 'prices' && !prices.has(pair(row)))
        issue(
          [collection, i],
          'missing_price',
          'SKU/market has no price and cost record',
        );
    });
  data.inventory.forEach((row, i) => {
    if (row.observedAt > data.asOf)
      issue(
        ['inventory', i, 'observedAt'],
        'future_observation',
        'Inventory observation is after dataset as-of',
      );
  });
  data.weeklySales.forEach((row, i) => {
    if (
      Date.parse(row.weekStart + 'T00:00:00Z') + 7 * 86400000 >
      Date.parse(data.asOf)
    )
      issue(
        ['weeklySales', i, 'weekStart'],
        'incomplete_sales_week',
        'Sales must describe a completed UTC week',
      );
  });
  data.promotions.forEach((row, i) => {
    checkMarket(row.marketId, ['promotions', i, 'marketId']);
    row.skuIds.forEach((id, k) =>
      checkSku(id, row.marketId, ['promotions', i, 'skuIds', k]),
    );
  });
  data.audienceSegments.forEach((row, i) =>
    checkMarket(row.marketId, ['audienceSegments', i, 'marketId']),
  );
  data.historicalCampaigns.forEach((row, i) => {
    checkMarket(
      row.marketId,
      ['historicalCampaigns', i, 'marketId'],
      row.currency,
    );
    row.skuIds.forEach((id, k) =>
      checkSku(id, row.marketId, ['historicalCampaigns', i, 'skuIds', k]),
    );
    const segment = segments.get(row.audienceSegmentId);
    if (!segment || segment.marketId !== row.marketId)
      issue(
        ['historicalCampaigns', i, 'audienceSegmentId'],
        'invalid_audience_reference',
        'Audience must exist in the campaign market',
      );
    if (row.endsAt > data.asOf)
      issue(
        ['historicalCampaigns', i, 'endsAt'],
        'future_campaign_result',
        'Historical results cannot end after dataset as-of',
      );
  });
});
export type RetailDataset = z.infer<typeof retailDatasetSchema>;
export const retailRecordSchemas = {
  product: productSchema,
  sku: skuSchema,
  market: marketSchema,
  inventory: inventorySchema,
  price: priceSchema,
  weeklySale: weeklySaleSchema,
  promotion: promotionSchema,
  audienceSegment: audienceSegmentSchema,
  historicalCampaign: historicalCampaignSchema,
};
