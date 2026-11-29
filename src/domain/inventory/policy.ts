import { z } from 'zod';

// Target-weeks policy for inventory analysis. Every threshold is explicit
// configuration, never a model choice (docs/business-rules.md). Resolution
// order for a SKU/market pair: category:market, then category, then market,
// then the default.
export const targetWeeksSchema = z.number().positive().max(52);
export const inventoryPolicySchema = z.strictObject({
  velocityWindowWeeks: z.number().int().min(1).max(52),
  defaultTargetWeeks: targetWeeksSchema,
  categoryTargetWeeks: z.strictObject({
    knitwear: targetWeeksSchema.optional(),
    outerwear: targetWeeksSchema.optional(),
    basics: targetWeeksSchema.optional(),
  }),
  marketTargetWeeks: z.strictObject({
    SE: targetWeeksSchema.optional(),
    DE: targetWeeksSchema.optional(),
    GB: targetWeeksSchema.optional(),
  }),
  categoryMarketTargetWeeks: z.record(
    z.string().regex(/^(knitwear|outerwear|basics):(SE|DE|GB)$/),
    targetWeeksSchema,
  ),
  severityRatioThresholds: z
    .strictObject({
      low: z.number().positive(),
      medium: z.number().positive(),
      high: z.number().positive(),
    })
    .refine(
      (bands) => bands.low < bands.medium && bands.medium < bands.high,
      'Severity thresholds must increase',
    ),
});

export type InventoryPolicy = z.infer<typeof inventoryPolicySchema>;

export const defaultInventoryPolicy: InventoryPolicy = {
  velocityWindowWeeks: 8,
  defaultTargetWeeks: 12,
  categoryTargetWeeks: { knitwear: 12, outerwear: 16, basics: 8 },
  marketTargetWeeks: { SE: 12, DE: 10, GB: 10 },
  categoryMarketTargetWeeks: {},
  severityRatioThresholds: { low: 1, medium: 1.5, high: 2.5 },
};

export type TargetWeeksSource =
  'category_market' | 'category' | 'market' | 'default';

export function resolveTargetWeeks(
  policy: InventoryPolicy,
  category: keyof InventoryPolicy['categoryTargetWeeks'],
  marketId: keyof InventoryPolicy['marketTargetWeeks'],
): { targetWeeks: number; source: TargetWeeksSource } {
  const combined = policy.categoryMarketTargetWeeks[`${category}:${marketId}`];
  if (combined !== undefined)
    return { targetWeeks: combined, source: 'category_market' };
  const byCategory = policy.categoryTargetWeeks[category];
  if (byCategory !== undefined)
    return { targetWeeks: byCategory, source: 'category' };
  const byMarket = policy.marketTargetWeeks[marketId];
  if (byMarket !== undefined)
    return { targetWeeks: byMarket, source: 'market' };
  return { targetWeeks: policy.defaultTargetWeeks, source: 'default' };
}

// Same boundary style as the retail validators: machine-readable reasons and
// bounded messages without echoing payloads.
export function parseInventoryPolicy(input: unknown) {
  const result = inventoryPolicySchema.safeParse(input);
  if (result.success) return { success: true as const, data: result.data };
  return {
    success: false as const,
    issues: result.error.issues.map((issue) => ({
      path: issue.path.map(String).join('.'),
      reason:
        issue.code === 'custom' && typeof issue.params?.reason === 'string'
          ? issue.params.reason
          : issue.code,
      message: issue.message,
    })),
  };
}
