import { isDeepStrictEqual } from 'node:util';
import { eq } from 'drizzle-orm';
import type { createDatabase } from './client.js';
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
    async getDraft(id: string) {
      const [row] = await db
        .select({ id: campaignDrafts.id, draft: campaignDrafts.draft })
        .from(campaignDrafts)
        .where(eq(campaignDrafts.id, id));
      return row ? storedCampaignDraftSchema.parse(row) : null;
    },
  };
}
