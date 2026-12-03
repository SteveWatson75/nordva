import { createHash } from 'node:crypto';
import { z } from 'zod';
import { campaignDraftSchema, type CampaignDraft } from './draft.js';

const timestamp = z.iso.datetime();
const reviewer = z.string().trim().min(1).max(128);
const digest = z.string().regex(/^[a-f0-9]{64}$/);

export const draftDecisionSchema = z.discriminatedUnion('status', [
  z.strictObject({
    status: z.literal('approved'),
    reviewer,
    expiresAt: timestamp,
    reviewedAt: timestamp,
    digest,
  }),
  z.strictObject({
    status: z.literal('rejected'),
    reviewer,
    reviewedAt: timestamp,
  }),
]);

export const reviewableDraftSchema = z.strictObject({
  id: z.string().min(1).max(128),
  draft: campaignDraftSchema,
  revision: z.number().int().positive(),
  decision: draftDecisionSchema.nullable(),
});

export const campaignReviewEventSchema = z.strictObject({
  actor: reviewer,
  action: z.enum(['approve', 'reject', 'edit']),
  recordedAt: z.date(),
});
export type CampaignReviewEvent = z.infer<typeof campaignReviewEventSchema>;

export type ReviewableDraft = z.infer<typeof reviewableDraftSchema>;

export function campaignDigest(draft: CampaignDraft) {
  return createHash('sha256')
    .update(JSON.stringify(campaignDraftSchema.parse(draft)))
    .digest('hex');
}

export function hasCurrentApproval(record: ReviewableDraft, now: Date) {
  const decision = record.decision;
  const time = now.getTime();
  return (
    decision?.status === 'approved' &&
    decision.digest === campaignDigest(record.draft) &&
    Date.parse(decision.reviewedAt) <= time &&
    time < Date.parse(decision.expiresAt)
  );
}
