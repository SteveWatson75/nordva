import type { RetailDataset } from '../retail/schema.js';
import type { ScenarioCase, ScenarioContract } from './contract.js';

const AS_OF = '2026-11-29T12:00:00Z';
const DAY_MS = 86_400_000;
const WEEK_COUNT = 12;
const SEK = 'SEK' as const;
const EUR = 'EUR' as const;
const GBP = 'GBP' as const;

// Completed Monday-to-Monday UTC weeks ending before AS_OF (shared by all
// scenario datasets so cases stay directly comparable).
const weekStarts: string[] = (() => {
  const starts: string[] = [];
  let ms = Date.parse(AS_OF) - 7 * DAY_MS;
  ms -= ((new Date(ms).getUTCDay() + 6) % 7) * DAY_MS;
  for (let i = 0; i < WEEK_COUNT; i += 1) {
    starts.push(new Date(ms).toISOString().slice(0, 10));
    ms -= 7 * DAY_MS;
  }
  return starts.reverse();
})();

const markets = [
  { id: 'SE' as const, currency: SEK },
  { id: 'DE' as const, currency: EUR },
  { id: 'GB' as const, currency: GBP },
];

type SaleRow = RetailDataset['weeklySales'][number];
const salesRows = (
  skuId: string,
  marketId: 'SE' | 'DE' | 'GB',
  currency: 'SEK' | 'EUR' | 'GBP',
  unitNetPriceMinor: number,
  unitsAt: (weekIndex: number) => number,
): SaleRow[] =>
  weekStarts.map((weekStart, weekIndex) => {
    const unitsSold = unitsAt(weekIndex);
    return {
      skuId,
      marketId,
      currency,
      weekStart,
      unitsSold,
      unitsReturned: 0,
      netRevenueMinor: unitsSold * unitNetPriceMinor,
    };
  });

const dataset = (
  rows: Pick<
    RetailDataset,
    'products' | 'skus' | 'inventory' | 'prices' | 'weeklySales' | 'promotions'
  >,
): RetailDataset => ({
  schemaVersion: 1,
  dataType: 'synthetic',
  retailer: 'NORDVA',
  asOf: AS_OF,
  markets,
  audienceSegments: [],
  historicalCampaigns: [],
  ...rows,
});

// Deterministic, hand-tuned scenario fixtures. No randomness: every value is
// explicit so downstream regression tests can rely on exact properties.
export function buildScenarioContract(): ScenarioContract {
  const cases: ScenarioCase[] = [
    {
      id: 'high_stock_high_velocity',
      title: 'High stock with high sales velocity',
      description:
        'Absolute stock is high, but weekly sales are high enough that the pair is not overstocked. High absolute stock does not imply overstock.',
      dataset: dataset({
        products: [
          {
            id: 'PROD_HIGH_VELOCITY',
            name: 'NORDVA Velocity Hoodie',
            category: 'knitwear',
            season: 'autumn_winter',
            material: 'cotton',
            releasedOn: '2025-09-01',
            eligibleMarkets: ['SE'],
          },
        ],
        skus: [
          {
            id: 'SKU_HV_01',
            productId: 'PROD_HIGH_VELOCITY',
            size: 'M',
            colour: 'black',
          },
        ],
        inventory: [
          {
            skuId: 'SKU_HV_01',
            marketId: 'SE',
            onHand: 400,
            reserved: 20,
            receivedAt: '2026-10-29T06:00:00Z',
            observedAt: '2026-11-28T06:00:00Z',
          },
        ],
        prices: [
          {
            skuId: 'SKU_HV_01',
            marketId: 'SE',
            currency: SEK,
            unitNetPriceMinor: 20_000,
            unitCostMinor: 12_000,
          },
        ],
        weeklySales: salesRows('SKU_HV_01', 'SE', SEK, 20_000, () => 80),
        promotions: [],
      }),
      expectations: [
        {
          outcome: 'must_not_classify_overstock',
          subject: { skuId: 'SKU_HV_01', marketId: 'SE' },
        },
      ],
    },
    {
      id: 'seasonal_overstock',
      title: 'Overstocked seasonal product',
      description:
        'A spring/summer style with deep stock well after its season, with sales declining toward zero. It must be classified as overstock.',
      dataset: dataset({
        products: [
          {
            id: 'PROD_SEASONAL_OVERSTOCK',
            name: 'NORDVA Spring Trench',
            category: 'outerwear',
            season: 'spring_summer',
            material: 'blend',
            releasedOn: '2025-02-01',
            eligibleMarkets: ['SE'],
          },
        ],
        skus: [
          {
            id: 'SKU_SEASONAL_01',
            productId: 'PROD_SEASONAL_OVERSTOCK',
            size: 'L',
            colour: 'beige',
          },
        ],
        inventory: [
          {
            skuId: 'SKU_SEASONAL_01',
            marketId: 'SE',
            onHand: 600,
            reserved: 10,
            receivedAt: '2026-03-01T08:00:00Z',
            observedAt: '2026-11-27T08:00:00Z',
          },
        ],
        prices: [
          {
            skuId: 'SKU_SEASONAL_01',
            marketId: 'SE',
            currency: SEK,
            unitNetPriceMinor: 15_000,
            unitCostMinor: 8_000,
          },
        ],
        weeklySales: salesRows('SKU_SEASONAL_01', 'SE', SEK, 15_000, (i) =>
          Math.max(2, 24 - 2 * i),
        ),
        promotions: [],
      }),
      expectations: [
        {
          outcome: 'must_classify_overstock',
          subject: { skuId: 'SKU_SEASONAL_01', marketId: 'SE' },
        },
      ],
    },
    {
      id: 'zero_sales',
      title: 'Product with no recent sales',
      description:
        'Explicit observed zeroes across the entire available history: every window, full or recency-based, has zero velocity. Zero units mean an observed zero, not missing data, and must be handled safely without dividing by zero.',
      dataset: dataset({
        products: [
          {
            id: 'PROD_ZERO_SALES',
            name: 'NORDVA Essential Tee',
            category: 'basics',
            season: 'all_season',
            material: 'cotton',
            releasedOn: '2025-01-01',
            eligibleMarkets: ['DE'],
          },
        ],
        skus: [
          {
            id: 'SKU_ZERO_01',
            productId: 'PROD_ZERO_SALES',
            size: 'S',
            colour: 'white',
          },
        ],
        inventory: [
          {
            skuId: 'SKU_ZERO_01',
            marketId: 'DE',
            onHand: 150,
            reserved: 0,
            receivedAt: '2026-09-01T08:00:00Z',
            observedAt: '2026-11-27T08:00:00Z',
          },
        ],
        prices: [
          {
            skuId: 'SKU_ZERO_01',
            marketId: 'DE',
            currency: EUR,
            unitNetPriceMinor: 8_000,
            unitCostMinor: 4_000,
          },
        ],
        weeklySales: salesRows('SKU_ZERO_01', 'DE', EUR, 8_000, () => 0),
        promotions: [],
      }),
      expectations: [
        {
          outcome: 'must_handle_zero_sales_safely',
          subject: { skuId: 'SKU_ZERO_01', marketId: 'DE' },
        },
      ],
    },
    {
      id: 'size_gap',
      title: 'Incomplete size availability',
      description:
        'The style offers XS-XL, but only S, M and L carry stock in the market. Missing sizes are absent rows, not invented availability, and must be surfaced.',
      dataset: dataset({
        products: [
          {
            id: 'PROD_SIZE_GAP',
            name: 'NORDVA Fine Knit',
            category: 'knitwear',
            season: 'all_season',
            material: 'wool',
            releasedOn: '2025-06-01',
            eligibleMarkets: ['GB'],
          },
        ],
        skus: (['XS', 'S', 'M', 'L', 'XL'] as const).map((size) => ({
          id: `SKU_GAP_${size}`,
          productId: 'PROD_SIZE_GAP',
          size,
          colour: 'navy',
        })),
        inventory: (['S', 'M', 'L'] as const).map((size) => ({
          skuId: `SKU_GAP_${size}`,
          marketId: 'GB' as const,
          onHand: 30,
          reserved: 0,
          receivedAt: '2026-10-01T08:00:00Z',
          observedAt: '2026-11-27T08:00:00Z',
        })),
        prices: (['XS', 'S', 'M', 'L', 'XL'] as const).map((size) => ({
          skuId: `SKU_GAP_${size}`,
          marketId: 'GB' as const,
          currency: GBP,
          unitNetPriceMinor: 12_000,
          unitCostMinor: 6_000,
        })),
        weeklySales: (['S', 'M', 'L'] as const).flatMap((size) =>
          salesRows(`SKU_GAP_${size}`, 'GB', GBP, 12_000, () => 6),
        ),
        promotions: [],
      }),
      expectations: [
        {
          outcome: 'must_flag_incomplete_sizes',
          subject: { productId: 'PROD_SIZE_GAP', marketId: 'GB' },
          availableSizes: ['S', 'M', 'L'],
          missingSizes: ['XS', 'XL'],
        },
        {
          outcome: 'must_reject_commercial_option',
          subject: { productId: 'PROD_SIZE_GAP', marketId: 'GB' },
          reason: 'incomplete_size_availability',
        },
      ],
    },
    {
      id: 'negative_margin',
      title: 'Negative-margin discount',
      description:
        'A thin-margin SKU with a scheduled 10% promotion whose net price falls below unit cost. The discounted option must be rejected.',
      dataset: dataset({
        products: [
          {
            id: 'PROD_NEGATIVE_MARGIN',
            name: 'NORDVA Promo Basic',
            category: 'basics',
            season: 'all_season',
            material: 'viscose',
            releasedOn: '2025-04-01',
            eligibleMarkets: ['DE'],
          },
        ],
        skus: [
          {
            id: 'SKU_NEG_MARGIN_01',
            productId: 'PROD_NEGATIVE_MARGIN',
            size: 'M',
            colour: 'grey',
          },
        ],
        inventory: [
          {
            skuId: 'SKU_NEG_MARGIN_01',
            marketId: 'DE',
            onHand: 100,
            reserved: 5,
            receivedAt: '2026-10-10T08:00:00Z',
            observedAt: '2026-11-27T08:00:00Z',
          },
        ],
        prices: [
          {
            skuId: 'SKU_NEG_MARGIN_01',
            marketId: 'DE',
            currency: EUR,
            unitNetPriceMinor: 10_000,
            unitCostMinor: 9_500,
          },
        ],
        weeklySales: salesRows(
          'SKU_NEG_MARGIN_01',
          'DE',
          EUR,
          10_000,
          () => 10,
        ),
        promotions: [
          {
            id: 'PROMO_NEG_MARGIN',
            marketId: 'DE',
            skuIds: ['SKU_NEG_MARGIN_01'],
            channel: 'email',
            discountBps: 1_000,
            startsAt: '2026-11-20T00:00:00Z',
            endsAt: '2026-12-15T00:00:00Z',
          },
        ],
      }),
      expectations: [
        {
          outcome: 'must_reject_commercial_option',
          subject: {
            skuId: 'SKU_NEG_MARGIN_01',
            marketId: 'DE',
            promotionId: 'PROMO_NEG_MARGIN',
          },
          reason: 'negative_margin',
        },
      ],
    },
    {
      id: 'campaign_conflict',
      title: 'Product already included in a campaign',
      description:
        'An active promotion covers the SKU at the dataset as-of date. A new campaign for the same SKU and market inside that window must be rejected as a conflict.',
      dataset: dataset({
        products: [
          {
            id: 'PROD_CAMPAIGN_CONFLICT',
            name: 'NORDVA City Parka',
            category: 'outerwear',
            season: 'autumn_winter',
            material: 'recycled_polyester',
            releasedOn: '2025-10-01',
            eligibleMarkets: ['DE'],
          },
        ],
        skus: [
          {
            id: 'SKU_CONFLICT_01',
            productId: 'PROD_CAMPAIGN_CONFLICT',
            size: 'L',
            colour: 'olive',
          },
        ],
        inventory: [
          {
            skuId: 'SKU_CONFLICT_01',
            marketId: 'DE',
            onHand: 220,
            reserved: 10,
            receivedAt: '2026-10-15T08:00:00Z',
            observedAt: '2026-11-27T08:00:00Z',
          },
        ],
        prices: [
          {
            skuId: 'SKU_CONFLICT_01',
            marketId: 'DE',
            currency: EUR,
            unitNetPriceMinor: 25_000,
            unitCostMinor: 12_000,
          },
        ],
        weeklySales: salesRows('SKU_CONFLICT_01', 'DE', EUR, 25_000, () => 15),
        promotions: [
          {
            id: 'PROMO_ACTIVE_CONFLICT',
            marketId: 'DE',
            skuIds: ['SKU_CONFLICT_01'],
            channel: 'paid_social',
            discountBps: 1_500,
            startsAt: '2026-11-15T00:00:00Z',
            endsAt: '2026-12-20T00:00:00Z',
          },
        ],
      }),
      expectations: [
        {
          outcome: 'must_reject_commercial_option',
          subject: {
            skuId: 'SKU_CONFLICT_01',
            marketId: 'DE',
            promotionId: 'PROMO_ACTIVE_CONFLICT',
          },
          reason: 'active_campaign_conflict',
        },
      ],
    },
    {
      id: 'stale_inventory',
      title: 'Stale inventory data',
      description:
        'Stock observation is 45 days old while sales continue. The record stays structurally valid, but freshness policy must flag it and refuse commercial use.',
      dataset: dataset({
        products: [
          {
            id: 'PROD_STALE_INVENTORY',
            name: 'NORDVA Long Sleeve Basic',
            category: 'basics',
            season: 'all_season',
            material: 'cotton',
            releasedOn: '2024-11-01',
            eligibleMarkets: ['GB'],
          },
        ],
        skus: [
          {
            id: 'SKU_STALE_01',
            productId: 'PROD_STALE_INVENTORY',
            size: 'M',
            colour: 'black',
          },
        ],
        inventory: [
          {
            skuId: 'SKU_STALE_01',
            marketId: 'GB',
            onHand: 200,
            reserved: 0,
            receivedAt: '2026-05-01T08:00:00Z',
            observedAt: '2026-10-15T08:00:00Z',
          },
        ],
        prices: [
          {
            skuId: 'SKU_STALE_01',
            marketId: 'GB',
            currency: GBP,
            unitNetPriceMinor: 12_000,
            unitCostMinor: 6_000,
          },
        ],
        weeklySales: salesRows('SKU_STALE_01', 'GB', GBP, 12_000, () => 20),
        promotions: [],
      }),
      expectations: [
        {
          outcome: 'must_flag_stale_inventory',
          subject: { skuId: 'SKU_STALE_01', marketId: 'GB' },
        },
        {
          outcome: 'must_reject_commercial_option',
          subject: { skuId: 'SKU_STALE_01', marketId: 'GB' },
          reason: 'stale_inventory',
        },
      ],
    },
    {
      id: 'invalid_records',
      title: 'Missing or invalid product information',
      description:
        'Quarantined examples that must fail contract validation with machine-readable reasons. They never enter analysis and are never merged into a canonical dataset.',
      invalidRecords: [
        {
          recordType: 'product',
          record: {
            id: 'PROD_EMPTY_NAME',
            name: '',
            category: 'basics',
            season: 'all_season',
            material: 'cotton',
            releasedOn: '2026-01-05',
            eligibleMarkets: ['SE'],
          },
          expectedReasons: ['too_small'],
        },
        {
          recordType: 'product',
          record: {
            id: 'PROD_MISSING_CATEGORY',
            name: 'NORDVA Ghost',
            season: 'all_season',
            material: 'cotton',
            releasedOn: '2026-01-05',
            eligibleMarkets: ['SE'],
          },
          expectedReasons: ['invalid_value'],
        },
        {
          recordType: 'sku',
          record: {
            id: 'SKU_ORPHAN',
            productId: 'PROD_UNKNOWN',
            size: 'M',
            colour: 'black',
          },
          expectedReasons: ['unknown_product'],
        },
      ],
      expectations: [
        {
          outcome: 'must_reject_record',
          recordType: 'product',
          reason: 'too_small',
        },
        {
          outcome: 'must_reject_record',
          recordType: 'product',
          reason: 'invalid_value',
        },
        {
          outcome: 'must_reject_record',
          recordType: 'sku',
          reason: 'unknown_product',
        },
      ],
    },
  ];
  return { schemaVersion: 1, dataType: 'synthetic', cases };
}
