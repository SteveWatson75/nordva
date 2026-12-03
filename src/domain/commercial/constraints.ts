import { z } from 'zod';
import {
  marketSchema,
  productSchema,
  promotionSchema,
  retailDatasetSchema,
  skuSchema,
} from '../retail/schema.js';

const bps = z.number().int().min(0).max(10_000);
const minor = z.number().int().nonnegative();
const timestamp = promotionSchema.shape.startsAt;
const channel = promotionSchema.shape.channel;
const policySchema = z.strictObject({
  minimumMarginBps: bps,
  maximumDiscountBps: bps,
  maximumInventoryAgeHours: z.number().int().nonnegative(),
  allowedCategories: z.array(productSchema.shape.category),
  allowedSeasons: z.array(productSchema.shape.season),
  requiredSizes: z.array(skuSchema.shape.size),
  markets: z.partialRecord(
    marketSchema.shape.id,
    z.strictObject({
      currency: marketSchema.shape.currency,
      budgetMinor: minor,
      channels: z.array(channel),
    }),
  ),
});
const proposalSchema = z
  .strictObject({
    marketId: marketSchema.shape.id,
    currency: marketSchema.shape.currency,
    skuIds: z
      .array(skuSchema.shape.id)
      .min(1)
      .refine((ids) => new Set(ids).size === ids.length),
    channels: z.array(channel).min(1),
    discountBps: bps,
    spendMinor: minor,
    startsAt: timestamp,
    endsAt: timestamp,
  })
  .refine((proposal) => proposal.startsAt < proposal.endsAt);

export type CommercialPolicy = z.infer<typeof policySchema>;
export type CommercialProposal = z.infer<typeof proposalSchema>;

export type CommercialRejection =
  | 'invalid_dataset'
  | 'invalid_policy'
  | 'invalid_proposal'
  | 'market_not_eligible'
  | 'currency_mismatch'
  | 'budget_exceeded'
  | 'channel_not_approved'
  | 'discount_exceeds_maximum'
  | 'campaign_starts_in_past'
  | 'product_not_eligible'
  | 'season_restricted'
  | 'incomplete_size_availability'
  | 'stock_unavailable'
  | 'stale_inventory'
  | 'missing_price'
  | 'negative_margin'
  | 'margin_below_minimum'
  | 'active_campaign_conflict';

export function evaluateCommercialProposal(
  dataset: unknown,
  policy: unknown,
  proposal: unknown,
): {
  permitted: boolean;
  reasons: CommercialRejection[];
} {
  const validatedDataset = retailDatasetSchema.safeParse(dataset);
  const validatedPolicy = policySchema.safeParse(policy);
  const validatedProposal = proposalSchema.safeParse(proposal);
  if (!validatedDataset.success)
    return { permitted: false, reasons: ['invalid_dataset'] };
  if (!validatedPolicy.success)
    return { permitted: false, reasons: ['invalid_policy'] };
  if (!validatedProposal.success)
    return { permitted: false, reasons: ['invalid_proposal'] };

  const data = validatedDataset.data;
  const rules = validatedPolicy.data;
  const option = validatedProposal.data;
  const reasons = new Set<CommercialRejection>();
  const market = data.markets.find((row) => row.id === option.marketId);
  const marketRules = rules.markets[option.marketId];
  if (!market || !marketRules) reasons.add('market_not_eligible');
  if (
    market &&
    marketRules &&
    (market.currency !== option.currency ||
      marketRules.currency !== option.currency)
  )
    reasons.add('currency_mismatch');
  if (marketRules && option.spendMinor > marketRules.budgetMinor)
    reasons.add('budget_exceeded');
  if (
    marketRules &&
    option.channels.some((value) => !marketRules.channels.includes(value))
  )
    reasons.add('channel_not_approved');
  if (option.discountBps > rules.maximumDiscountBps)
    reasons.add('discount_exceeds_maximum');
  if (option.startsAt < data.asOf) reasons.add('campaign_starts_in_past');

  const inventory = new Map(
    data.inventory
      .filter((row) => row.marketId === option.marketId)
      .map((row) => [row.skuId, row]),
  );
  const prices = new Map(
    data.prices
      .filter((row) => row.marketId === option.marketId)
      .map((row) => [row.skuId, row]),
  );
  const skus = new Map(data.skus.map((row) => [row.id, row]));
  const products = new Map(data.products.map((row) => [row.id, row]));
  const availableSizes = new Map<string, Set<string>>();
  const ageLimitMs = rules.maximumInventoryAgeHours * 3_600_000;
  const asOf = Date.parse(data.asOf);

  for (const id of option.skuIds) {
    const sku = skus.get(id);
    const product = sku && products.get(sku.productId);
    if (!sku || !product) {
      reasons.add('product_not_eligible');
      continue;
    }
    if (!rules.allowedCategories.includes(product.category))
      reasons.add('product_not_eligible');
    if (!product.eligibleMarkets.includes(option.marketId))
      reasons.add('market_not_eligible');
    if (!rules.allowedSeasons.includes(product.season))
      reasons.add('season_restricted');

    const sizes = availableSizes.get(product.id) ?? new Set<string>();
    availableSizes.set(product.id, sizes);
    const stock = inventory.get(id);
    if (!stock || stock.onHand <= stock.reserved)
      reasons.add('stock_unavailable');
    const fresh = stock && asOf - Date.parse(stock.observedAt) <= ageLimitMs;
    if (stock && !fresh) reasons.add('stale_inventory');
    if (stock && fresh && stock.onHand > stock.reserved) sizes.add(sku.size);

    const price = prices.get(id);
    if (!price) {
      reasons.add('missing_price');
      continue;
    }
    // Round down the net selling price to a whole minor unit before testing margin.
    const net =
      (BigInt(price.unitNetPriceMinor) * BigInt(10_000 - option.discountBps)) /
      10_000n;
    const profit = net - BigInt(price.unitCostMinor);
    if (profit < 0n) reasons.add('negative_margin');
    if (net === 0n || profit * 10_000n < net * BigInt(rules.minimumMarginBps))
      reasons.add('margin_below_minimum');
  }
  if (
    [...availableSizes.values()].some((sizes) =>
      rules.requiredSizes.some((size) => !sizes.has(size)),
    )
  ) {
    reasons.add('incomplete_size_availability');
  }

  const requestedSkus = new Set(option.skuIds);
  if (
    data.promotions.some(
      (row) =>
        row.marketId === option.marketId &&
        row.startsAt < option.endsAt &&
        option.startsAt < row.endsAt &&
        row.skuIds.some((id) => requestedSkus.has(id)),
    )
  )
    reasons.add('active_campaign_conflict');

  return { permitted: reasons.size === 0, reasons: [...reasons].sort() };
}
