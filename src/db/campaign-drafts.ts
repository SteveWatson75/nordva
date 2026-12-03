import { isDeepStrictEqual } from 'node:util';
import { and, eq } from 'drizzle-orm';
import type { createDatabase } from './client.js';
import {
  reviewableDraftSchema,
  type ReviewableDraft,
} from '../domain/campaign/approval.js';
import { campaignDrafts } from './schema.js';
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
    async saveDecision(record: ReviewableDraft, expectedRevision: number) {
      const valid = reviewableDraftSchema.parse(record);
      if (valid.revision !== expectedRevision + 1)
        throw new Error('Review revision must advance by one');
      const updated = await db
        .update(campaignDrafts)
        .set({
          draft: valid.draft,
          revision: valid.revision,
          decision: valid.decision,
        })
        .where(
          and(
            eq(campaignDrafts.id, valid.id),
            eq(campaignDrafts.revision, expectedRevision),
          ),
        )
        .returning({ id: campaignDrafts.id });
      return updated.length === 1;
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
