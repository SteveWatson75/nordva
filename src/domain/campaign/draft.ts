import { z } from 'zod';
import { commercialStrategies } from '../commercial/options.js';
import {
  marketSchema,
  productSchema,
  promotionSchema,
  skuSchema,
} from '../retail/schema.js';

const briefText = z.string().trim().min(1).max(500);
const unique = (values: string[]) => new Set(values).size === values.length;

export const campaignDraftSchema = z
  .strictObject({
    name: briefText,
    productIds: z.array(productSchema.shape.id).min(1).max(25).refine(unique),
    skuIds: z.array(skuSchema.shape.id).min(1).max(25).refine(unique),
    marketId: marketSchema.shape.id,
    audienceSegmentId: productSchema.shape.id,
    channels: z
      .array(promotionSchema.shape.channel)
      .min(1)
      .max(4)
      .refine(unique),
    strategy: z.enum(commercialStrategies),
    discountBps: promotionSchema.shape.discountBps,
    startsAt: promotionSchema.shape.startsAt,
    endsAt: promotionSchema.shape.endsAt,
    emailSubject: briefText,
    emailBody: briefText,
    pushCopy: briefText,
    creativeBrief: briefText,
    evidence: z
      .array(
        z.strictObject({
          skuId: skuSchema.shape.id,
          availableStock: z.number().int().nonnegative(),
        }),
      )
      .min(1)
      .max(25),
    assumptions: z.array(briefText).max(10),
    risks: z.array(briefText).max(10),
    successMetrics: z
      .array(z.enum(['units_sold', 'gross_profit', 'stock_reduction']))
      .min(1)
      .max(3)
      .refine(unique),
  })
  .superRefine((draft, context) => {
    if (draft.endsAt <= draft.startsAt)
      context.addIssue({
        code: 'custom',
        path: ['endsAt'],
        message: 'Campaign end must follow start',
      });
    if ((draft.strategy === 'discount') !== draft.discountBps > 0)
      context.addIssue({
        code: 'custom',
        path: ['discountBps'],
        message: 'Only discount strategies require a positive discount',
      });
  });

export type CampaignDraft = z.infer<typeof campaignDraftSchema>;

// This offline prototype only accepts approved copy. Future free-form text
// requires a separate way to verify each claim against trusted evidence.
export const offlineCampaignCopy = Object.freeze({
  name: 'NORDVA stock reduction campaign',
  emailSubject: 'Explore the NORDVA selection',
  emailBody: 'Browse selected styles from NORDVA.',
  pushCopy: 'Explore selected NORDVA styles.',
  creativeBrief: 'Feature the selected styles and approved campaign terms.',
  assumption: 'The supplied stock snapshot is the basis for this draft.',
  risk: 'Stock and eligibility can change before approval.',
});
