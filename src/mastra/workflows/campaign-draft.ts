import { createStep, createWorkflow } from '@mastra/core/workflows';
import { z } from 'zod';
import {
  campaignDraftSchema,
  type CampaignDraft,
} from '../../domain/campaign/draft.js';
import { rankCampaignCandidates } from '../../domain/inventory/ranking.js';
import {
  marketSchema,
  promotionSchema,
  retailDatasetSchema,
  skuSchema,
} from '../../domain/retail/schema.js';
import {
  createStrategistReads,
  generateOfflineCampaignDraft,
  verifyCampaignDraft,
  type StrategistScope,
} from '../agents/strategist.js';

const inputSchema = z
  .strictObject({
    marketId: marketSchema.shape.id,
    skuId: skuSchema.shape.id.optional(),
    startsAt: promotionSchema.shape.startsAt,
    endsAt: promotionSchema.shape.endsAt,
  })
  .refine((value) => value.startsAt < value.endsAt);

export const storedCampaignDraftSchema = z.strictObject({
  id: z.string().min(1).max(128),
  draft: campaignDraftSchema,
});
export type StoredCampaignDraft = z.infer<typeof storedCampaignDraftSchema>;

export interface DraftWorkflowDependencies {
  loadSnapshot(
    marketId: z.infer<typeof marketSchema.shape.id>,
  ): Promise<unknown>;
  now(): Date;
  channels: StrategistScope['campaign']['channels'];
  approvedSegmentIds: StrategistScope['approvedSegmentIds'];
  commercialPolicy: StrategistScope['commercialPolicy'];
  strategyConfig: StrategistScope['strategyConfig'];
  saveDraft(record: StoredCampaignDraft): Promise<void>;
  generateDraft?(
    snapshot: unknown,
    scope: StrategistScope,
  ): Promise<CampaignDraft>;
}

export function createCampaignDraftWorkflow(deps: DraftWorkflowDependencies) {
  const draft = createStep({
    id: 'rank-generate-and-persist-draft',
    inputSchema,
    outputSchema: storedCampaignDraftSchema,
    execute: async ({ inputData, runId }) => {
      const snapshot = retailDatasetSchema.parse(
        await deps.loadSnapshot(inputData.marketId),
      );
      const market = snapshot.markets.find(
        (row) => row.id === inputData.marketId,
      );
      const now = deps.now().getTime();
      const asOf = Date.parse(snapshot.asOf);
      const maxAge = deps.commercialPolicy.maximumInventoryAgeHours * 3_600_000;
      if (
        !market ||
        !Number.isFinite(now) ||
        asOf > now ||
        now - asOf > maxAge ||
        Date.parse(inputData.startsAt) < now
      ) {
        throw new Error(
          'Campaign market, snapshot freshness or start time is invalid',
        );
      }

      const fresh = new Set(
        snapshot.inventory
          .filter(
            (row) =>
              row.marketId === market.id &&
              now - Date.parse(row.observedAt) <= maxAge,
          )
          .map((row) => row.skuId),
      );
      const groups = new Map<string, string[]>();
      for (const candidate of rankCampaignCandidates(snapshot).candidates) {
        if (
          candidate.marketId !== market.id ||
          !fresh.has(candidate.skuId) ||
          (inputData.skuId && inputData.skuId !== candidate.skuId)
        )
          continue;
        const group = groups.get(candidate.productId) ?? [];
        if (group.length < 25) group.push(candidate.skuId);
        groups.set(candidate.productId, group);
      }

      for (const skuIds of groups.values()) {
        const scope: StrategistScope = {
          campaign: {
            marketId: inputData.marketId,
            startsAt: inputData.startsAt,
            endsAt: inputData.endsAt,
            currency: market.currency,
            channels: deps.channels,
            skuIds,
          },
          approvedSegmentIds: deps.approvedSegmentIds,
          commercialPolicy: deps.commercialPolicy,
          strategyConfig: deps.strategyConfig,
        };
        if (createStrategistReads(snapshot, scope).options().length === 0)
          continue;
        const candidate = await (
          deps.generateDraft ?? generateOfflineCampaignDraft
        )(structuredClone(snapshot), structuredClone(scope));
        const checked = verifyCampaignDraft(snapshot, scope, candidate);
        if (!checked.permitted)
          throw new Error(
            `Campaign draft rejected: ${checked.reasons.join(', ')}`,
          );
        const record = storedCampaignDraftSchema.parse({
          id: runId,
          draft: checked.draft,
        });
        await deps.saveDraft(record);
        return record;
      }
      throw new Error('No fresh commercially eligible overstock opportunity');
    },
  });

  return createWorkflow({
    id: 'campaign-draft',
    inputSchema,
    outputSchema: storedCampaignDraftSchema,
  })
    .then(draft)
    .commit();
}
