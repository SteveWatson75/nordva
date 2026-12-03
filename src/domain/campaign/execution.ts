import { createHmac, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import { promotionSchema } from '../retail/schema.js';
import {
  campaignDigest,
  hasCurrentApproval,
  type ReviewableDraft,
} from './approval.js';

export const executionTokenSchema = z.string().regex(/^[a-f0-9]{64}$/);

export const executionReceiptSchema = z.strictObject({
  draftId: z.string().min(1).max(128),
  revision: z.number().int().positive(),
  digest: executionTokenSchema,
  reviewer: z.string().min(1).max(128),
  snapshotAsOf: z.iso.datetime(),
  recordedAt: z.iso.datetime(),
  channels: z.array(promotionSchema.shape.channel).min(1).max(4),
  status: z.literal('simulated'),
});
export type ExecutionReceipt = z.infer<typeof executionReceiptSchema>;

export function createApprovalTokenCodec(signingKey: Uint8Array) {
  if (signingKey.byteLength < 32)
    throw new Error('Approval signing key requires at least 32 bytes');
  const key = Buffer.from(signingKey);
  function issue(record: ReviewableDraft, now: Date) {
    if (
      record.decision?.status !== 'approved' ||
      !hasCurrentApproval(record, now)
    ) {
      throw new Error('Current campaign approval required');
    }
    const payload = JSON.stringify([
      record.id,
      record.revision,
      campaignDigest(record.draft),
      record.decision.expiresAt,
    ]);
    return createHmac('sha256', key).update(payload).digest('hex');
  }
  return {
    issue,
    assertValid(token: string, record: ReviewableDraft, now: Date) {
      const received = executionTokenSchema.parse(token);
      const expected = issue(record, now);
      if (
        !timingSafeEqual(
          Buffer.from(received, 'hex'),
          Buffer.from(expected, 'hex'),
        )
      ) {
        throw new Error('Approval token does not match the current draft');
      }
    },
  };
}

export function simulateCampaign(
  record: ReviewableDraft,
  snapshotAsOf: string,
  now: Date,
): ExecutionReceipt {
  if (
    record.decision?.status !== 'approved' ||
    !hasCurrentApproval(record, now)
  ) {
    throw new Error('Current campaign approval required');
  }
  return executionReceiptSchema.parse({
    draftId: record.id,
    revision: record.revision,
    digest: record.decision.digest,
    reviewer: record.decision.reviewer,
    snapshotAsOf,
    channels: record.draft.channels,
    recordedAt: now.toISOString(),
    status: 'simulated',
  });
}
