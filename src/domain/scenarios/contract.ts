import { z } from 'zod';
import { retailDatasetSchema } from '../retail/schema.js';

const identifier = z.string().regex(/^[A-Z][A-Z0-9_-]{1,63}$/);
const text = z.string().trim().min(1).max(240);

// The difficult scenarios required by docs/project-brief.md §P02. Each case
// carries a dataset (or quarantined invalid records) plus machine-readable
// expectations that later deterministic phases (P03 inventory classification,
// P04 commercial constraints) must satisfy. Expectations state direction and
// reason codes only; numeric thresholds stay explicit P03/P04 configuration.
export const scenarioIds = [
  'high_stock_high_velocity',
  'seasonal_overstock',
  'zero_sales',
  'size_gap',
  'negative_margin',
  'campaign_conflict',
  'stale_inventory',
  'invalid_records',
] as const;
export const scenarioIdSchema = z.enum(scenarioIds);
export const recordTypeSchema = z.enum([
  'product',
  'sku',
  'market',
  'inventory',
  'price',
  'weeklySale',
  'promotion',
  'audienceSegment',
  'historicalCampaign',
]);
export const sizeSchema = z.enum(['XS', 'S', 'M', 'L', 'XL']);
export const rejectionReasonSchema = z.enum([
  'negative_margin',
  'active_campaign_conflict',
  'stale_inventory',
  'incomplete_size_availability',
]);

const subjectSchema = z.strictObject({
  skuId: identifier.optional(),
  productId: identifier.optional(),
  marketId: z.enum(['SE', 'DE', 'GB']).optional(),
  promotionId: identifier.optional(),
});

export const expectationSchema = z.discriminatedUnion('outcome', [
  z.strictObject({
    outcome: z.literal('must_classify_overstock'),
    subject: subjectSchema,
  }),
  z.strictObject({
    outcome: z.literal('must_not_classify_overstock'),
    subject: subjectSchema,
  }),
  z.strictObject({
    outcome: z.literal('must_handle_zero_sales_safely'),
    subject: subjectSchema,
  }),
  z.strictObject({
    outcome: z.literal('must_flag_incomplete_sizes'),
    subject: subjectSchema,
    availableSizes: z.array(sizeSchema).min(1),
    missingSizes: z.array(sizeSchema).min(1),
  }),
  z.strictObject({
    outcome: z.literal('must_flag_stale_inventory'),
    subject: subjectSchema,
  }),
  z.strictObject({
    outcome: z.literal('must_reject_commercial_option'),
    subject: subjectSchema,
    reason: rejectionReasonSchema,
  }),
  z.strictObject({
    outcome: z.literal('must_reject_record'),
    recordType: recordTypeSchema,
    reason: z.string().min(1),
  }),
]);

export const invalidRecordSchema = z.strictObject({
  recordType: recordTypeSchema,
  record: z.unknown(),
  expectedReasons: z.array(z.string().min(1)).min(1),
});

export const scenarioCaseSchema = z
  .strictObject({
    id: scenarioIdSchema,
    title: text,
    description: text,
    dataset: retailDatasetSchema.optional(),
    invalidRecords: z.array(invalidRecordSchema).optional(),
    expectations: z.array(expectationSchema).min(1),
  })
  .superRefine((scenario, ctx) => {
    const invalid = scenario.id === 'invalid_records';
    if (invalid ? scenario.dataset : scenario.invalidRecords)
      ctx.addIssue({
        code: 'custom',
        message:
          'invalid_records holds quarantined records; every other scenario holds one dataset',
        params: { reason: 'invalid_scenario_payload' },
      });
    if (invalid ? !scenario.invalidRecords?.length : !scenario.dataset)
      ctx.addIssue({
        code: 'custom',
        message: 'Scenario payload is required for its kind',
        params: { reason: 'missing_scenario_payload' },
      });
  });

export const scenarioContractSchema = z
  .strictObject({
    schemaVersion: z.literal(1),
    dataType: z.literal('synthetic'),
    cases: z.array(scenarioCaseSchema).min(1),
  })
  .superRefine((contract, ctx) => {
    const seen = new Set<string>();
    contract.cases.forEach((scenario, index) => {
      if (seen.has(scenario.id))
        ctx.addIssue({
          code: 'custom',
          path: ['cases', index],
          message: 'Duplicate scenario id',
          params: { reason: 'duplicate_record' },
        });
      seen.add(scenario.id);
    });
  });

export type Expectation = z.infer<typeof expectationSchema>;
export type InvalidRecord = z.infer<typeof invalidRecordSchema>;
export type ScenarioCase = z.infer<typeof scenarioCaseSchema>;
export type ScenarioContract = z.infer<typeof scenarioContractSchema>;

// Same boundary style as validateRetailDataset: machine-readable reasons and
// bounded messages, never echoed payloads.
export function validateScenarioContract(input: unknown) {
  const result = scenarioContractSchema.safeParse(input);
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
