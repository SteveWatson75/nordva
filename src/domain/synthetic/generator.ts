import type { RetailDataset } from '../retail/schema.js';

type Product = RetailDataset['products'][number];
type Sku = RetailDataset['skus'][number];
type MarketId = RetailDataset['markets'][number]['id'];
type MarketRow = RetailDataset['markets'][number];
type InventoryRow = RetailDataset['inventory'][number];
type PriceRow = RetailDataset['prices'][number];
type WeeklySaleRow = RetailDataset['weeklySales'][number];
type PromotionRow = RetailDataset['promotions'][number];
type SegmentRow = RetailDataset['audienceSegments'][number];
type CampaignRow = RetailDataset['historicalCampaigns'][number];

export interface SeededRandom {
  next(): number;
  int(maxExclusive: number): number;
  pick<T>(items: readonly T[]): T;
  sample<T>(items: readonly T[], count: number): T[];
  chance(probability: number): boolean;
}

// Deterministic mulberry32 PRNG: identical seeds produce identical datasets.
export function createSeededRandom(seed: number): SeededRandom {
  let state = seed >>> 0;
  const next = (): number => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const int = (maxExclusive: number): number =>
    Math.floor(next() * maxExclusive);
  const sample = <T>(items: readonly T[], count: number): T[] => {
    const pool = [...items];
    const picked: T[] = [];
    for (let i = 0; i < count && pool.length > 0; i += 1)
      picked.push(pool.splice(int(pool.length), 1)[0]!);
    return picked;
  };
  return {
    next,
    int,
    sample,
    pick: (items) => items[int(items.length)]!,
    chance: (probability) => next() < probability,
  };
}

export interface SyntheticDatasetOptions {
  seed?: number;
  asOf?: string;
  styleCount?: number;
  salesWeeks?: number;
}

export const DEFAULT_SEED = 42;
export const DEFAULT_AS_OF = '2026-11-29T12:00:00Z';
export const DEFAULT_STYLE_COUNT = 108;
export const DEFAULT_SALES_WEEKS = 12;

const DAY_MS = 86_400_000;
const MARKETS: readonly MarketRow[] = [
  { id: 'SE', currency: 'SEK' },
  { id: 'DE', currency: 'EUR' },
  { id: 'GB', currency: 'GBP' },
];
const MARKET_IDS: readonly MarketId[] = MARKETS.map((m) => m.id);
const SIZES = ['XS', 'S', 'M', 'L', 'XL'] as const;
const COLOURS = [
  'black',
  'white',
  'navy',
  'beige',
  'grey',
  'burgundy',
  'olive',
  'stone',
  'camel',
  'light blue',
] as const;
const CATEGORIES = ['knitwear', 'outerwear', 'basics'] as const;
const SEASONS_BY_CATEGORY = {
  knitwear: ['autumn_winter', 'autumn_winter', 'all_season'],
  outerwear: ['autumn_winter', 'autumn_winter', 'spring_summer'],
  basics: ['all_season', 'all_season', 'spring_summer'],
} as const;
const MATERIALS = [
  'cotton',
  'wool',
  'recycled_polyester',
  'viscose',
  'blend',
] as const;
const CHANNELS = ['email', 'push', 'web_merchandising', 'paid_social'] as const;
const STYLE_WORDS = [
  'Aurora',
  'Berg',
  'Coast',
  'Dune',
  'Ember',
  'Fjord',
  'Grove',
  'Harbor',
  'Ivy',
  'Juniper',
  'Kelp',
  'Lumen',
] as const;
const CATEGORY_LABEL = {
  knitwear: 'Knit',
  outerwear: 'Outer',
  basics: 'Basic',
} as const;
const SEGMENT_NAMES = [
  'Quality-focused loyalists',
  'Seasonal wardrobe refreshers',
  'Value-seeking families',
  'Outdoor enthusiasts',
  'Workwear basics buyers',
  'Premium material fans',
] as const;

const isoDate = (ms: number): string => new Date(ms).toISOString().slice(0, 10);
const isoTimestamp = (ms: number): string =>
  new Date(ms).toISOString().replace(/\.\d{3}Z$/, 'Z');

interface Pair {
  skuId: string;
  marketId: MarketId;
  unitNetPriceMinor: number;
  unitCostMinor: number;
  season: Product['season'];
  baseDemand: number;
}

// Pure deterministic generation: no clock, randomness source, network or
// database. The same options always produce the same records in the same
// order. Difficult scenario fixtures are a P02-03 concern, not this generator.
export function generateSyntheticDataset(
  options: SyntheticDatasetOptions = {},
): RetailDataset {
  const seed = options.seed ?? DEFAULT_SEED;
  const asOf = options.asOf ?? DEFAULT_AS_OF;
  const styleCount = options.styleCount ?? DEFAULT_STYLE_COUNT;
  const salesWeeks = options.salesWeeks ?? DEFAULT_SALES_WEEKS;
  if (!Number.isInteger(seed) || seed < 0)
    throw new Error('seed must be a non-negative integer');
  if (!Number.isInteger(styleCount) || styleCount < 1)
    throw new Error('styleCount must be a positive integer');
  if (!Number.isInteger(salesWeeks) || salesWeeks < 1)
    throw new Error('salesWeeks must be a positive integer');
  const asOfMs = Date.parse(asOf);
  if (!Number.isFinite(asOfMs))
    throw new Error('asOf must be an ISO timestamp');
  const random = createSeededRandom(seed);

  // Completed Monday-to-Monday UTC weeks only; the latest week still open at
  // asOf is excluded so every sales row is a finished week.
  const weekStarts: string[] = [];
  let weekMs = asOfMs - 7 * DAY_MS;
  weekMs -= ((new Date(weekMs).getUTCDay() + 6) % 7) * DAY_MS;
  for (let i = 0; i < salesWeeks; i += 1) {
    weekStarts.push(isoDate(weekMs));
    weekMs -= 7 * DAY_MS;
  }
  weekStarts.reverse();

  const products: Product[] = [];
  for (let i = 0; i < styleCount; i += 1) {
    const category = random.pick(CATEGORIES);
    products.push({
      id: `STYLE${String(i + 1).padStart(4, '0')}`,
      name: `NORDVA ${random.pick(STYLE_WORDS)} ${CATEGORY_LABEL[category]} ${String(i + 1).padStart(3, '0')}`,
      category,
      season: random.pick(SEASONS_BY_CATEGORY[category]),
      material: random.pick(MATERIALS),
      releasedOn: isoDate(asOfMs - (30 + random.int(900)) * DAY_MS),
      eligibleMarkets: random.sample(MARKET_IDS, 1 + random.int(3)),
    });
  }

  const skus: Sku[] = [];
  const prices: PriceRow[] = [];
  const inventory: InventoryRow[] = [];
  const pairs: Pair[] = [];
  let skuCounter = 0;
  for (const product of products) {
    const colours = random.sample(COLOURS, 2 + random.int(2));
    const sizes = random.sample(SIZES, 3 + random.int(3));
    const stockedMarkets = random.sample(
      product.eligibleMarkets,
      1 + random.int(product.eligibleMarkets.length),
    );
    for (const colour of colours) {
      for (const size of sizes) {
        skuCounter += 1;
        const skuId = `SKU${String(skuCounter).padStart(5, '0')}`;
        skus.push({ id: skuId, productId: product.id, size, colour });
        for (const marketId of stockedMarkets) {
          const unitCostMinor = 400 + random.int(20_000);
          const unitNetPriceMinor = Math.round(
            (unitCostMinor * (11_500 + random.int(7_500))) / 10_000,
          );
          prices.push({
            skuId,
            marketId,
            currency: MARKETS.find((m) => m.id === marketId)!.currency,
            unitNetPriceMinor,
            unitCostMinor,
          });
          const onHand = random.int(320);
          const observedAt = asOfMs - random.int(14) * DAY_MS;
          inventory.push({
            skuId,
            marketId,
            onHand,
            reserved: random.int(Math.floor(onHand * 0.2) + 1),
            receivedAt: isoTimestamp(observedAt - random.int(400) * DAY_MS),
            observedAt: isoTimestamp(observedAt),
          });
          pairs.push({
            skuId,
            marketId,
            unitNetPriceMinor,
            unitCostMinor,
            season: product.season,
            baseDemand: 1 + random.int(9),
          });
        }
      }
    }
  }

  const weeklySales: WeeklySaleRow[] = [];
  for (const pair of pairs) {
    const currency = MARKETS.find((m) => m.id === pair.marketId)!.currency;
    weekStarts.forEach((weekStart, weekIndex) => {
      const phase = salesWeeks > 1 ? weekIndex / (salesWeeks - 1) : 0.5;
      const seasonal =
        pair.season === 'autumn_winter'
          ? 0.6 + 0.9 * phase
          : pair.season === 'spring_summer'
            ? 1.5 - 0.9 * phase
            : 1;
      let unitsSold = Math.round(
        pair.baseDemand * seasonal * (0.4 + random.next() * 1.2),
      );
      if (random.chance(0.07)) unitsSold = 0;
      let unitsReturned = 0;
      if (unitsSold > 0 && random.chance(0.22))
        unitsReturned = Math.min(
          unitsSold,
          1 + random.int(Math.max(1, Math.floor(unitsSold * 0.2))),
        );
      weeklySales.push({
        skuId: pair.skuId,
        marketId: pair.marketId,
        currency,
        weekStart,
        unitsSold,
        unitsReturned,
        netRevenueMinor: (unitsSold - unitsReturned) * pair.unitNetPriceMinor,
      });
    });
  }

  const promotions: PromotionRow[] = [];
  for (let i = 0; i < 8 + random.int(6); i += 1) {
    const market = random.pick(MARKETS);
    const pool = [
      ...new Set(
        pairs.filter((p) => p.marketId === market.id).map((p) => p.skuId),
      ),
    ];
    const startsAt = asOfMs - random.int(180) * DAY_MS;
    promotions.push({
      id: `PROMO${String(i + 1).padStart(3, '0')}`,
      marketId: market.id,
      skuIds: random.sample(pool, Math.min(pool.length, 2 + random.int(5))),
      channel: random.pick(CHANNELS),
      discountBps: 500 + random.int(2_501),
      startsAt: isoTimestamp(startsAt),
      endsAt: isoTimestamp(startsAt + (7 + random.int(60)) * DAY_MS),
    });
  }

  const audienceSegments: SegmentRow[] = [];
  for (const market of MARKETS) {
    for (let i = 0; i < 2 + random.int(2); i += 1) {
      const name = random.pick(SEGMENT_NAMES);
      audienceSegments.push({
        id: `SEG_${market.id}_${i + 1}`,
        marketId: market.id,
        name,
        description: `Aggregate synthetic segment in ${market.id}: ${name.toLowerCase()}. Counts only; no personal data.`,
        estimatedAudienceSize: 5_000 + random.int(195_001),
      });
    }
  }

  const pairBySkuMarket = new Map(
    pairs.map((p) => [`${p.skuId}:${p.marketId}`, p]),
  );
  const historicalCampaigns: CampaignRow[] = [];
  for (let i = 0; i < 12 + random.int(7); i += 1) {
    const market = random.pick(MARKETS);
    const marketPairs = pairs.filter((p) => p.marketId === market.id);
    const skuIds = random.sample(
      [...new Set(marketPairs.map((p) => p.skuId))],
      Math.min(
        new Set(marketPairs.map((p) => p.skuId)).size,
        1 + random.int(5),
      ),
    );
    const unitPrices = skuIds.map(
      (id) => pairBySkuMarket.get(`${id}:${market.id}`)!.unitNetPriceMinor,
    );
    const unitCosts = skuIds.map(
      (id) => pairBySkuMarket.get(`${id}:${market.id}`)!.unitCostMinor,
    );
    const avgUnitPriceMinor = Math.round(
      unitPrices.reduce((a, b) => a + b, 0) / unitPrices.length,
    );
    const avgUnitCostMinor = Math.round(
      unitCosts.reduce((a, b) => a + b, 0) / unitCosts.length,
    );
    const impressions = 10_000 + random.int(490_001);
    const clicks = Math.floor(impressions * (0.01 + random.next() * 0.04));
    const conversions = Math.floor(clicks * (0.02 + random.next() * 0.08));
    const unitsSold = conversions + random.int(Math.max(1, conversions));
    const unitsReturned =
      unitsSold > 0 && random.chance(0.3)
        ? Math.min(
            unitsSold,
            1 + random.int(Math.max(1, Math.floor(unitsSold * 0.15))),
          )
        : 0;
    const netRevenueMinor = (unitsSold - unitsReturned) * avgUnitPriceMinor;
    const endsAt = asOfMs - (1 + random.int(80)) * DAY_MS;
    historicalCampaigns.push({
      id: `CAMP${String(i + 1).padStart(3, '0')}`,
      marketId: market.id,
      currency: market.currency,
      skuIds,
      audienceSegmentId: random.pick(
        audienceSegments.filter((s) => s.marketId === market.id),
      ).id,
      channels: random.sample(CHANNELS, 1 + random.int(3)),
      startsAt: isoTimestamp(endsAt - (5 + random.int(40)) * DAY_MS),
      endsAt: isoTimestamp(endsAt),
      impressions,
      clicks,
      conversions,
      unitsSold,
      unitsReturned,
      netRevenueMinor,
      grossProfitMinor: netRevenueMinor - unitsSold * avgUnitCostMinor,
      expenditureMinor:
        Math.floor(netRevenueMinor * (0.2 + random.next() * 0.3)) + 1_000,
      resultType: 'simulated',
    });
  }

  return {
    schemaVersion: 1,
    dataType: 'synthetic',
    retailer: 'NORDVA',
    asOf: isoTimestamp(asOfMs),
    markets: [...MARKETS],
    products,
    skus,
    inventory,
    prices,
    weeklySales,
    promotions,
    audienceSegments,
    historicalCampaigns,
  };
}
