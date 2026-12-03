import { eq } from 'drizzle-orm';
import {
  reviewableDraftSchema,
  type ReviewableDraft,
} from '../domain/campaign/approval.js';
import {
  executionReceiptSchema,
  type ExecutionReceipt,
} from '../domain/campaign/execution.js';
import type { createDatabase } from './client.js';
import { campaignDrafts, campaignExecutions } from './schema.js';

export function createCampaignExecutionStore(
  db: ReturnType<typeof createDatabase>['db'],
) {
  return {
    async executeOnce(
      id: string,
      decide: (
        draft: ReviewableDraft,
        existing: ExecutionReceipt | null,
      ) => Promise<ExecutionReceipt>,
    ) {
      return db.transaction(async (tx) => {
        const [row] = await tx
          .select({
            id: campaignDrafts.id,
            draft: campaignDrafts.draft,
            revision: campaignDrafts.revision,
            decision: campaignDrafts.decision,
          })
          .from(campaignDrafts)
          .where(eq(campaignDrafts.id, id))
          .for('update');
        if (!row) throw new Error('Campaign draft not found');
        const draft = reviewableDraftSchema.parse(row);
        const [existing] = await tx
          .select({ receipt: campaignExecutions.receipt })
          .from(campaignExecutions)
          .where(eq(campaignExecutions.draftId, id));
        const result = await decide(
          draft,
          existing ? executionReceiptSchema.parse(existing.receipt) : null,
        );
        const receipt = executionReceiptSchema.parse(result);
        if (!existing)
          await tx.insert(campaignExecutions).values({ draftId: id, receipt });
        return receipt;
      });
    },
  };
}
