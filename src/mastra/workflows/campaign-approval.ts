import { createStep, createWorkflow } from '@mastra/core/workflows';
import type { RequestContext } from '@mastra/core/request-context';
import { z } from 'zod';
import {
  campaignDraftSchema,
  type CampaignDraft,
} from '../../domain/campaign/draft.js';
import {
  campaignDigest,
  hasCurrentApproval,
  reviewableDraftSchema,
  type ReviewableDraft,
  type CampaignReviewEvent,
} from '../../domain/campaign/approval.js';

const reviewTarget = reviewableDraftSchema
  .pick({ id: true, revision: true })
  .extend({
    digest: z.string().regex(/^[a-f0-9]{64}$/),
  });
const response = z
  .strictObject({
    action: z.enum(['approve', 'reject', 'edit']),
    editedDraft: campaignDraftSchema.optional(),
  })
  .refine(
    (value) => (value.action === 'edit') === (value.editedDraft !== undefined),
  );

export interface CampaignApprovalDependencies {
  getReviewableDraft(id: string): Promise<ReviewableDraft | null>;
  saveDecision(
    record: ReviewableDraft,
    expectedRevision: number,
    event: CampaignReviewEvent,
  ): Promise<boolean>;
  authenticateReviewer(
    context: RequestContext,
    draft: ReviewableDraft,
  ): Promise<string | null>;
  verifyEdit(draft: CampaignDraft, previous: ReviewableDraft): Promise<boolean>;
  now(): Date;
}

export function reviewTargetFor(record: ReviewableDraft) {
  return {
    id: record.id,
    revision: record.revision,
    digest: campaignDigest(record.draft),
  };
}

export function createCampaignApprovalWorkflow(
  deps: CampaignApprovalDependencies,
) {
  const review = createStep({
    id: 'human-campaign-review',
    inputSchema: reviewTarget,
    outputSchema: reviewableDraftSchema,
    suspendSchema: reviewTarget,
    resumeSchema: response,
    execute: async ({ inputData, resumeData, requestContext, suspend }) => {
      const current = await deps.getReviewableDraft(inputData.id);
      if (
        !current ||
        current.revision !== inputData.revision ||
        campaignDigest(current.draft) !== inputData.digest
      ) {
        throw new Error('Campaign review target is stale');
      }
      if (!resumeData) return await suspend(inputData);
      const actor = await deps.authenticateReviewer(requestContext, current);
      if (!actor?.trim())
        throw new Error('Authenticated human reviewer required');

      const now = deps.now();
      if (!Number.isFinite(now.getTime()))
        throw new Error('Invalid review clock');
      const next: ReviewableDraft = {
        ...current,
        revision: current.revision + 1,
      };
      if (resumeData.action === 'edit' && resumeData.editedDraft) {
        if (!(await deps.verifyEdit(resumeData.editedDraft, current)))
          throw new Error('Edited draft failed validation');
        next.draft = resumeData.editedDraft;
        next.decision = null;
      } else if (resumeData.action === 'reject') {
        next.decision = {
          status: 'rejected',
          reviewer: actor,
          reviewedAt: now.toISOString(),
        };
      } else if (resumeData.action === 'approve') {
        if (
          current.decision?.status === 'rejected' ||
          hasCurrentApproval(current, now)
        ) {
          throw new Error('Campaign draft is not awaiting approval');
        }
        next.decision = {
          status: 'approved',
          reviewer: actor,
          digest: inputData.digest,
          reviewedAt: now.toISOString(),
          expiresAt: new Date(now.getTime() + 15 * 60_000).toISOString(),
        };
      } else {
        throw new Error('Invalid review action');
      }

      if (
        !(await deps.saveDecision(next, current.revision, {
          actor,
          action: resumeData.action,
          recordedAt: now,
        }))
      )
        throw new Error('Campaign review was superseded');
      return reviewableDraftSchema.parse(next);
    },
  });
  return createWorkflow({
    id: 'campaign-approval',
    inputSchema: reviewTarget,
    outputSchema: reviewableDraftSchema,
  })
    .then(review)
    .commit();
}
