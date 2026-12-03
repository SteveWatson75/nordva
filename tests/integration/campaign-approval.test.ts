import { randomUUID } from 'node:crypto';
import { Mastra } from '@mastra/core/mastra';
import { RequestContext } from '@mastra/core/request-context';
import { PostgresStore } from '@mastra/pg';
import { eq } from 'drizzle-orm';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { expect, it } from 'vitest';
import { createCampaignDraftStore } from '../../src/db/campaign-drafts.js';
import { createDatabase } from '../../src/db/client.js';
import { campaignDrafts, campaignReviewEvents } from '../../src/db/schema.js';
import { hasCurrentApproval } from '../../src/domain/campaign/approval.js';
import type { CampaignDraft } from '../../src/domain/campaign/draft.js';
import {
  createCampaignApprovalWorkflow,
  reviewTargetFor,
} from '../../src/mastra/workflows/campaign-approval.js';

const draft: CampaignDraft = {
  name: 'Synthetic draft',
  productIds: ['PROD_TEST'],
  skuIds: ['SKU_TEST'],
  marketId: 'SE',
  audienceSegmentId: 'SEG_TEST',
  channels: ['email'],
  strategy: 'discount',
  discountBps: 1000,
  startsAt: '2026-12-03T13:00:00Z',
  endsAt: '2026-12-04T13:00:00Z',
  emailSubject: 'Synthetic',
  emailBody: 'Synthetic',
  pushCopy: 'Synthetic',
  creativeBrief: 'Synthetic',
  evidence: [{ skuId: 'SKU_TEST', availableStock: 10 }],
  assumptions: [],
  risks: [],
  successMetrics: ['units_sold'],
};

it('restores suspended review from PostgreSQL and enforces reviewer, revision, edit and expiry rules', async () => {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL required');
  const { db, pool } = createDatabase(url);
  const drafts = createCampaignDraftStore(db);
  const id = randomUUID();
  let time = new Date('2026-12-03T12:00:00Z');
  const reviewerContext = new RequestContext();
  reviewerContext.set('testVerifiedReviewer', 'test-human');
  const newApp = () =>
    new Mastra({
      storage: new PostgresStore({
        id: 'approval-test',
        connectionString: url,
        schemaName: 'mastra',
      }),
      workflows: {
        approval: createCampaignApprovalWorkflow({
          ...drafts,
          authenticateReviewer: async (context) =>
            context.get('testVerifiedReviewer') === 'test-human'
              ? 'test-human'
              : null,
          verifyEdit: async (change) => change.discountBps <= 1000,
          now: () => time,
        }),
      },
    });
  let app = newApp();
  try {
    await migrate(db, { migrationsFolder: 'src/db/migrations' });
    await drafts.saveDraft({ id, draft });
    const read = async () => {
      const row = await drafts.getReviewableDraft(id);
      if (!row) throw new Error('Missing draft');
      return row;
    };
    const suspend = async () => {
      const run = await app.getWorkflow('approval').createRun();
      expect(
        (await run.start({ inputData: reviewTargetFor(await read()) })).status,
      ).toBe('suspended');
      return run;
    };

    const denied = await suspend();
    expect(
      (await denied.resume({ resumeData: { action: 'approve' } })).status,
    ).toBe('failed');
    expect((await read()).decision).toBeNull();

    const approval = await suspend();
    const competing = await suspend();
    await app.getStorage()?.close();
    app = newApp();
    const restored = await app
      .getWorkflow('approval')
      .createRun({ runId: approval.runId });
    expect(
      (
        await restored.resume({
          resumeData: { action: 'approve' },
          requestContext: reviewerContext,
        })
      ).status,
    ).toBe('success');
    expect(hasCurrentApproval(await read(), time)).toBe(true);
    const stale = await app
      .getWorkflow('approval')
      .createRun({ runId: competing.runId });
    expect(
      (
        await stale.resume({
          resumeData: { action: 'reject' },
          requestContext: reviewerContext,
        })
      ).status,
    ).toBe('failed');

    time = new Date('2026-12-03T12:15:00Z');
    expect(hasCurrentApproval(await read(), time)).toBe(false);
    const renewed = await suspend();
    expect(
      (
        await renewed.resume({
          resumeData: { action: 'approve' },
          requestContext: reviewerContext,
        })
      ).status,
    ).toBe('success');
    expect(hasCurrentApproval(await read(), time)).toBe(true);

    const edit = await suspend();
    expect(
      (
        await edit.resume({
          resumeData: {
            action: 'edit',
            editedDraft: { ...draft, discountBps: 500 },
          },
          requestContext: reviewerContext,
        })
      ).status,
    ).toBe('success');
    expect((await read()).draft.discountBps).toBe(500);
    expect((await read()).decision).toBeNull();

    const reject = await suspend();
    expect(
      (
        await reject.resume({
          resumeData: { action: 'reject' },
          requestContext: reviewerContext,
        })
      ).status,
    ).toBe('success');
    expect((await read()).decision?.status).toBe('rejected');
    const rejected = await suspend();
    expect(
      (
        await rejected.resume({
          resumeData: { action: 'approve' },
          requestContext: reviewerContext,
        })
      ).status,
    ).toBe('failed');
    expect(hasCurrentApproval(await read(), time)).toBe(false);
  } finally {
    try {
      await db
        .delete(campaignReviewEvents)
        .where(eq(campaignReviewEvents.draftId, id));
      await db.delete(campaignDrafts).where(eq(campaignDrafts.id, id));
    } finally {
      await app.getStorage()?.close();
      await pool.end();
    }
  }
});
