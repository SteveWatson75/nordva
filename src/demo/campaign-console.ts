import { randomBytes } from 'node:crypto';
import { Mastra } from '@mastra/core/mastra';
import { RequestContext } from '@mastra/core/request-context';
import { PostgresStore } from '@mastra/pg';
import { z } from 'zod';
import { createDatabase } from '../db/client.js';
import { createCampaignDraftStore } from '../db/campaign-drafts.js';
import { createCampaignExecutionStore } from '../db/campaign-executions.js';
import type { ReviewableDraft } from '../domain/campaign/approval.js';
import { createApprovalTokenCodec } from '../domain/campaign/execution.js';
import type { CommercialPolicy } from '../domain/commercial/constraints.js';
import { commercialStrategies } from '../domain/commercial/options.js';
import { rankCampaignCandidates } from '../domain/inventory/ranking.js';
import { marketSchema, skuSchema } from '../domain/retail/schema.js';
import { generateSyntheticDataset } from '../domain/synthetic/generator.js';
import { assertOfflineEnvironment } from '../security/policy.js';
import {
  createCampaignApprovalWorkflow,
  reviewTargetFor,
} from '../mastra/workflows/campaign-approval.js';
import { createCampaignDraftWorkflow } from '../mastra/workflows/campaign-draft.js';
import { createLocalObservability } from '../mastra/observability.js';
import { createCampaignExecution } from '../mastra/workflows/campaign-execution.js';
import type { StrategistScope } from '../mastra/agents/strategist.js';

const target = { id: z.uuid(), revision: z.number().int().positive() };
export const consoleActionSchema = z.discriminatedUnion('action', [
  z.strictObject({
    action: z.literal('generate'),
    marketId: marketSchema.shape.id,
    skuId: skuSchema.shape.id,
  }),
  z.strictObject({ action: z.literal('approve'), ...target }),
  z.strictObject({ action: z.literal('reject'), ...target }),
  z.strictObject({ action: z.literal('simulate'), ...target }),
]);

export class ConsoleError extends Error {}

export function parseDemoDatabaseUrl(value: string) {
  const database = new URL(value);
  if (
    !['postgres:', 'postgresql:'].includes(database.protocol) ||
    !['127.0.0.1', '[::1]'].includes(database.hostname) ||
    database.search ||
    database.hash
  ) {
    throw new ConsoleError(
      'Set DATABASE_URL to a loopback PostgreSQL IP without connection options.',
    );
  }
  return database.href;
}

export function createCampaignConsole(databaseUrl: string) {
  assertOfflineEnvironment(process.env);
  const localDatabaseUrl = parseDemoDatabaseUrl(databaseUrl);
  const snapshot = generateSyntheticDataset();
  const ranking = rankCampaignCandidates(snapshot);
  const createdAt = Date.now();
  const now = () =>
    new Date(Date.parse(snapshot.asOf) + Math.max(0, Date.now() - createdAt));
  const channels = ['email'] as const;
  const approvedSegmentIds = snapshot.audienceSegments.map((row) => row.id);
  const commercialPolicy: CommercialPolicy = {
    minimumMarginBps: 1500,
    maximumDiscountBps: 1000,
    maximumInventoryAgeHours: 168,
    allowedCategories: ['knitwear', 'outerwear', 'basics'],
    allowedSeasons: ['spring_summer', 'autumn_winter', 'all_season'],
    requiredSizes: [],
    markets: Object.fromEntries(
      snapshot.markets.map((row) => [
        row.id,
        { currency: row.currency, budgetMinor: 0, channels: [...channels] },
      ]),
    ),
  };
  const strategyConfig = {
    discountBps: 1000,
    spendByStrategyMinor: Object.fromEntries(
      commercialStrategies.map((strategy) => [strategy, 0]),
    ),
  };
  const { db, pool } = createDatabase(localDatabaseUrl);
  const drafts = createCampaignDraftStore(db);
  const storage = new PostgresStore({
    id: 'demo-console',
    connectionString: localDatabaseUrl,
    schemaName: 'mastra',
  });
  const app = new Mastra({
    storage,
    observability: createLocalObservability(),
    workflows: {
      draft: createCampaignDraftWorkflow({
        ...drafts,
        now,
        loadSnapshot: async () => snapshot,
        channels: [...channels],
        approvedSegmentIds,
        commercialPolicy,
        strategyConfig,
      }),
      approval: createCampaignApprovalWorkflow({
        ...drafts,
        now,
        authenticateReviewer: async (context) =>
          context.get('demoHumanReview') === true
            ? 'local-demo-reviewer'
            : null,
        verifyEdit: async () => false,
      }),
    },
  });
  const key = randomBytes(32);
  const codec = createApprovalTokenCodec(key);
  const execute = createCampaignExecution(
    {
      ...createCampaignExecutionStore(db),
      now,
      loadCurrentContext: async ({ draft }) => {
        const market = snapshot.markets.find(
          (row) => row.id === draft.marketId,
        );
        if (!market)
          throw new ConsoleError('The selected market is unavailable.');
        const scope: StrategistScope = {
          approvedSegmentIds,
          commercialPolicy,
          strategyConfig,
          campaign: {
            marketId: draft.marketId,
            currency: market.currency,
            channels: draft.channels,
            skuIds: draft.skuIds,
            startsAt: draft.startsAt,
            endsAt: draft.endsAt,
          },
        };
        return { snapshot, scope };
      },
    },
    key,
  );
  // Only IDs created through this process can be reviewed by its local demo console.
  const active = new Set<string>();
  const ready = storage.init();

  function impact(record: ReviewableDraft) {
    const { draft } = record;
    const candidate = ranking.candidates.find(
      (row) => row.marketId === draft.marketId && row.skuId === draft.skuIds[0],
    );
    const price = snapshot.prices.find(
      (row) => row.marketId === draft.marketId && row.skuId === draft.skuIds[0],
    );
    if (!candidate || !price)
      throw new ConsoleError(
        'The selected campaign has no price or inventory evidence.',
      );
    const discounted = Number(
      (BigInt(price.unitNetPriceMinor) * BigInt(10_000 - draft.discountBps)) /
        10_000n,
    );
    return {
      currency: price.currency,
      excessUnits: candidate.excessInventoryUnits,
      unitNetPriceMinor: discounted,
      grossProfitMinor:
        (discounted - price.unitCostMinor) * candidate.excessInventoryUnits,
    };
  }

  return {
    async dispatch(input: z.infer<typeof consoleActionSchema>) {
      await ready;
      if (input.action === 'generate') {
        if (active.size >= 100)
          throw new ConsoleError(
            'Restart the local demo to begin another session.',
          );
        const startsAt = new Date(now().getTime() + 60 * 60_000)
          .toISOString()
          .replace(/\.\d{3}Z$/, 'Z');
        const endsAt = new Date(Date.parse(startsAt) + 86_400_000)
          .toISOString()
          .replace(/\.\d{3}Z$/, 'Z');
        const run = await app.getWorkflow('draft').createRun();
        const result = await run.start({
          inputData: {
            marketId: input.marketId,
            skuId: input.skuId,
            startsAt,
            endsAt,
          },
        });
        if (result.status !== 'success') {
          throw new ConsoleError(
            'This SKU has no eligible campaign. Select another opportunity and try again.',
          );
        }
        const record = await drafts.getReviewableDraft(result.result.id);
        if (!record) throw new Error('Persisted draft missing');
        active.add(record.id);
        return { record, impact: impact(record) };
      }

      if (!active.has(input.id))
        throw new ConsoleError(
          'This draft is outside the current demo session. Generate a new draft.',
        );
      const record = await drafts.getReviewableDraft(input.id);
      if (!record || record.revision !== input.revision) {
        throw new ConsoleError(
          'This draft changed. Generate a new draft before continuing.',
        );
      }
      if (input.action === 'simulate') {
        try {
          const receipt = await execute({
            id: record.id,
            token: codec.issue(record, now()),
          });
          return { record, impact: impact(record), receipt };
        } catch {
          throw new ConsoleError(
            'Simulation needs a current approval and fresh, permitted stock. Generate and approve a new draft.',
          );
        }
      }

      const run = await app.getWorkflow('approval').createRun();
      if (
        (await run.start({ inputData: reviewTargetFor(record) })).status !==
        'suspended'
      ) {
        throw new ConsoleError(
          'This draft could not be opened for review. Generate a new draft.',
        );
      }
      const context = new RequestContext();
      context.set('demoHumanReview', true);
      const review = await run.resume({
        resumeData: { action: input.action },
        requestContext: context,
      });
      if (review.status !== 'success')
        throw new ConsoleError(
          'This decision is no longer available. Generate a new draft.',
        );
      return { record: review.result, impact: impact(review.result) };
    },
    async close() {
      try {
        await ready.catch(() => undefined);
        await storage.close();
      } finally {
        await pool.end();
      }
    },
  };
}

export type CampaignConsoleResponse = Awaited<
  ReturnType<ReturnType<typeof createCampaignConsole>['dispatch']>
>;
