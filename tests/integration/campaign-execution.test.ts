import { randomBytes, randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { expect, it } from 'vitest';
import { createCampaignDraftStore } from '../../src/db/campaign-drafts.js';
import { createCampaignExecutionStore } from '../../src/db/campaign-executions.js';
import { createDatabase } from '../../src/db/client.js';
import {
  campaignDrafts,
  campaignExecutions,
  campaignReviewEvents,
} from '../../src/db/schema.js';
import {
  campaignDigest,
  type ReviewableDraft,
} from '../../src/domain/campaign/approval.js';
import { createApprovalTokenCodec } from '../../src/domain/campaign/execution.js';
import { createMarketingSimulator } from '../../src/domain/campaign/marketing-simulator.js';
import { commercialStrategies } from '../../src/domain/commercial/options.js';
import { buildScenarioContract } from '../../src/domain/scenarios/cases.js';
import {
  generateOfflineCampaignDraft,
  type StrategistScope,
} from '../../src/mastra/agents/strategist.js';
import { createCampaignExecution } from '../../src/mastra/workflows/campaign-execution.js';

it('rejects invalid approvals and changed stock, then records exactly one recoverable simulation', async () => {
  const snapshot = buildScenarioContract().cases.find(
    (row) => row.id === 'seasonal_overstock',
  )?.dataset;
  const url = process.env.DATABASE_URL;
  if (!snapshot || !url)
    throw new Error('Synthetic snapshot and DATABASE_URL required');
  snapshot.audienceSegments.push({
    id: 'TEST_SEGMENT',
    marketId: 'SE',
    name: 'Seasonal shoppers',
    description: 'Synthetic aggregate',
    estimatedAudienceSize: 100,
  });
  const scope: StrategistScope = {
    campaign: {
      marketId: 'SE',
      currency: 'SEK',
      skuIds: ['SKU_SEASONAL_01'],
      channels: ['email', 'push'],
      startsAt: snapshot.asOf,
      endsAt: '2026-12-01T00:00:00Z',
    },
    approvedSegmentIds: ['TEST_SEGMENT'],
    commercialPolicy: {
      minimumMarginBps: 0,
      maximumDiscountBps: 1000,
      maximumInventoryAgeHours: 72,
      allowedCategories: ['outerwear'],
      allowedSeasons: ['spring_summer'],
      requiredSizes: [],
      markets: {
        SE: { currency: 'SEK', budgetMinor: 100, channels: ['email', 'push'] },
      },
    },
    strategyConfig: {
      discountBps: 1000,
      spendByStrategyMinor: Object.fromEntries(
        commercialStrategies.map((strategy) => [strategy, 0]),
      ),
    },
  };
  const draft = await generateOfflineCampaignDraft(snapshot, scope);
  const { db, pool } = createDatabase(url);
  const drafts = createCampaignDraftStore(db);
  const id = randomUUID();
  let time = new Date(snapshot.asOf);
  const expiresAt = new Date(time.getTime() + 15 * 60_000).toISOString();
  const key = randomBytes(32);
  const codec = createApprovalTokenCodec(key);
  let mode: 'changed_stock' | 'interrupted' | 'valid' = 'changed_stock';
  let reads = 0;
  let attempts = 0;
  const adapters = createMarketingSimulator({
    email: ['temporary_failure', 'simulated'],
    push: ['permanent_failure'],
  });
  const createExecutor = () =>
    createCampaignExecution(
      {
        ...createCampaignExecutionStore(db),
        now: () => time,
        simulator: {
          ...adapters,
          email: (request) => {
            attempts++;
            return adapters.email(request);
          },
          push: (request) => {
            attempts++;
            return adapters.push(request);
          },
        },
        loadCurrentContext: async () => {
          reads++;
          if (mode === 'interrupted')
            throw new Error('Snapshot temporarily unavailable');
          const current = structuredClone(snapshot);
          const [row] = current.inventory;
          if (mode === 'changed_stock' && row) row.reserved = row.onHand;
          return { snapshot: current, scope };
        },
      },
      key,
    );
  const receipts = () =>
    db
      .select()
      .from(campaignExecutions)
      .where(eq(campaignExecutions.draftId, id));

  try {
    await migrate(db, { migrationsFolder: 'src/db/migrations' });
    await drafts.saveDraft({ id, draft });
    const rejected: ReviewableDraft = {
      id,
      draft,
      revision: 2,
      decision: {
        status: 'rejected',
        reviewer: 'test-human',
        reviewedAt: time.toISOString(),
      },
    };
    await expect(
      drafts.saveDecision(rejected, 1, {
        actor: 'test-human',
        action: 'reject',
        recordedAt: time,
      }),
    ).resolves.toBe(true);
    await expect(
      createExecutor()({ id, token: '0'.repeat(64) }),
    ).rejects.toThrow('Current campaign approval required');

    const editedDraft = { ...draft, discountBps: 500 };
    await expect(
      drafts.saveDecision(
        { id, draft: editedDraft, revision: 3, decision: null },
        2,
        {
          actor: 'test-human',
          action: 'edit',
          recordedAt: time,
        },
      ),
    ).resolves.toBe(true);
    scope.strategyConfig = {
      discountBps: 500,
      spendByStrategyMinor: Object.fromEntries(
        commercialStrategies.map((strategy) => [strategy, 0]),
      ),
    };
    const approved: ReviewableDraft = {
      id,
      draft: editedDraft,
      revision: 4,
      decision: {
        status: 'approved',
        reviewer: 'test-human',
        reviewedAt: time.toISOString(),
        expiresAt,
        digest: campaignDigest(editedDraft),
      },
    };
    await expect(
      drafts.saveDecision(approved, 3, {
        actor: 'test-human',
        action: 'approve',
        recordedAt: time,
      }),
    ).resolves.toBe(true);
    const token = codec.issue(approved, time);
    await expect(
      createExecutor()({ id, token: '0'.repeat(64) }),
    ).rejects.toThrow('does not match');
    await expect(createExecutor()({ id, token })).rejects.toThrow(
      'Campaign revalidation failed',
    );
    mode = 'interrupted';
    await expect(createExecutor()({ id, token })).rejects.toThrow(
      'temporarily unavailable',
    );
    expect(await receipts()).toHaveLength(0);
    expect(attempts).toBe(0);

    mode = 'valid';
    const before = reads;
    const [first, second] = await Promise.all([
      createExecutor()({ id, token }),
      createExecutor()({ id, token }),
    ]);
    expect(first).toMatchObject({
      draftId: id,
      revision: 4,
      status: 'partially_simulated',
      measurement: { version: 1, resultType: 'simulated', currency: 'SEK' },
      channelResults: [
        { channel: 'email', attempts: ['temporary_failure', 'simulated'] },
        { channel: 'push', attempts: ['permanent_failure'] },
      ],
      reviewer: 'test-human',
    });
    expect(second).toEqual(first);
    expect(await createExecutor()({ id, token })).toEqual(first);
    expect(reads - before).toBe(1);
    expect(attempts).toBe(3);
    expect(await receipts()).toEqual([{ draftId: id, receipt: first }]);
    expect(
      await db
        .select()
        .from(campaignReviewEvents)
        .where(eq(campaignReviewEvents.draftId, id)),
    ).toHaveLength(3);
    await expect(
      drafts.saveDecision({ ...approved, revision: 5, decision: null }, 4, {
        actor: 'test-human',
        action: 'edit',
        recordedAt: time,
      }),
    ).resolves.toBe(false);

    time = new Date(expiresAt);
    await expect(createExecutor()({ id, token })).rejects.toThrow(
      'Current campaign approval required',
    );
  } finally {
    try {
      await db
        .delete(campaignExecutions)
        .where(eq(campaignExecutions.draftId, id));
      await db
        .delete(campaignReviewEvents)
        .where(eq(campaignReviewEvents.draftId, id));
      await db.delete(campaignDrafts).where(eq(campaignDrafts.id, id));
    } finally {
      await pool.end();
    }
  }
});
