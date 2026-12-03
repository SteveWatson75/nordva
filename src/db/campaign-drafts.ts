import { isDeepStrictEqual } from 'node:util';
import { eq } from 'drizzle-orm';
import type { createDatabase } from './client.js';
import {
  reviewableDraftSchema,
  campaignDigest,
  campaignReviewEventSchema,
  type CampaignReviewEvent,
  type ReviewableDraft,
} from '../domain/campaign/approval.js';
import {
  campaignDrafts,
  campaignExecutions,
  campaignReviewEvents,
} from './schema.js';
import {
  storedCampaignDraftSchema,
  type StoredCampaignDraft,
} from '../mastra/workflows/campaign-draft.js';

export function createCampaignDraftStore(
  db: ReturnType<typeof createDatabase>['db'],
) {
  return {
    async saveDraft(record: StoredCampaignDraft) {
      const valid = storedCampaignDraftSchema.parse(record);
      const inserted = await db
        .insert(campaignDrafts)
        .values(valid)
        .onConflictDoNothing()
        .returning({ id: campaignDrafts.id });
      if (inserted.length) return;
      const [existing] = await db
        .select({ draft: campaignDrafts.draft })
        .from(campaignDrafts)
        .where(eq(campaignDrafts.id, valid.id));
      if (!existing || !isDeepStrictEqual(existing.draft, valid.draft))
        throw new Error('Campaign draft ID already has different content');
    },
    async getReviewableDraft(id: string) {
      const [row] = await db
        .select({
          id: campaignDrafts.id,
          draft: campaignDrafts.draft,
          revision: campaignDrafts.revision,
          decision: campaignDrafts.decision,
        })
        .from(campaignDrafts)
        .where(eq(campaignDrafts.id, id));
      return row ? reviewableDraftSchema.parse(row) : null;
    },
    async saveDecision(
      record: ReviewableDraft,
      expectedRevision: number,
      event: CampaignReviewEvent,
    ) {
      const valid = reviewableDraftSchema.parse(record);
      const audit = campaignReviewEventSchema.parse(event);
      if (valid.revision !== expectedRevision + 1)
        throw new Error('Review revision must advance by one');
      return db.transaction(async (tx) => {
        const [locked] = await tx
          .select({ revision: campaignDrafts.revision })
          .from(campaignDrafts)
          .where(eq(campaignDrafts.id, valid.id))
          .for('update');
        if (locked?.revision !== expectedRevision) return false;
        const [executed] = await tx
          .select({ id: campaignExecutions.draftId })
          .from(campaignExecutions)
          .where(eq(campaignExecutions.draftId, valid.id));
        if (executed) return false;
        await tx
          .update(campaignDrafts)
          .set({
            draft: valid.draft,
            revision: valid.revision,
            decision: valid.decision,
          })
          .where(eq(campaignDrafts.id, valid.id));
        await tx.insert(campaignReviewEvents).values({
          ...audit,
          draftId: valid.id,
          revision: valid.revision,
          digest: campaignDigest(valid.draft),
        });
        return true;
      });
    },
    async getDraft(id: string) {
      const [row] = await db
        .select({ id: campaignDrafts.id, draft: campaignDrafts.draft })
        .from(campaignDrafts)
        .where(eq(campaignDrafts.id, id));
      return row ? storedCampaignDraftSchema.parse(row) : null;
    },
  };
}
