import { measureSimulatedCampaign } from '../../domain/campaign/measurement.js';
import { z } from 'zod';
import {
  createApprovalTokenCodec,
  executionTokenSchema,
  simulateCampaign,
  type ExecutionReceipt,
} from '../../domain/campaign/execution.js';
import {
  campaignDigest,
  type ReviewableDraft,
} from '../../domain/campaign/approval.js';
import type { MarketingSimulator } from '../../domain/campaign/marketing-simulator.js';
import { retailDatasetSchema } from '../../domain/retail/schema.js';
import {
  verifyCampaignDraft,
  createStrategistReads,
  type StrategistScope,
} from '../agents/strategist.js';

const request = z.strictObject({
  id: z.string().min(1).max(128),
  token: executionTokenSchema,
});

export interface CampaignExecutionDependencies {
  now(): Date;
  simulator?: MarketingSimulator;
  loadCurrentContext(
    draft: ReviewableDraft,
    signal: AbortSignal,
  ): Promise<{ snapshot: unknown; scope: StrategistScope }>;
  executeOnce(
    id: string,
    decide: (
      draft: ReviewableDraft,
      existing: ExecutionReceipt | null,
    ) => Promise<ExecutionReceipt>,
  ): Promise<ExecutionReceipt>;
}

/** Runs outside serialized workflow inputs so execution tokens stay out of workflow snapshots. */
export function createCampaignExecution(
  deps: CampaignExecutionDependencies,
  signingKey: Uint8Array,
) {
  const codec = createApprovalTokenCodec(signingKey);
  return async (input: unknown) => {
    const { id, token } = request.parse(input);
    return deps.executeOnce(id, async (record, existing) => {
      codec.assertValid(token, record, deps.now());
      if (existing) {
        if (
          existing.draftId !== record.id ||
          existing.revision !== record.revision ||
          existing.digest !== campaignDigest(record.draft)
        ) {
          throw new Error(
            'Campaign already executed under a different approval',
          );
        }
        return existing;
      }

      const controller = new AbortController();
      let timer: ReturnType<typeof setTimeout> | undefined;
      const deadline = new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          reject(new Error('Current campaign context timed out'));
          controller.abort();
        }, 2000);
      });
      const { snapshot, scope } = await Promise.race([
        deadline,
        Promise.resolve().then(() =>
          deps.loadCurrentContext(structuredClone(record), controller.signal),
        ),
      ]).finally(() => clearTimeout(timer));
      const data = retailDatasetSchema.parse(snapshot);
      const checked = verifyCampaignDraft(data, scope, record.draft);
      if (!checked.permitted)
        throw new Error(
          `Campaign revalidation failed: ${checked.reasons.join(', ')}`,
        );
      const now = deps.now();
      codec.assertValid(token, record, now);
      const time = now.getTime();
      const asOf = Date.parse(data.asOf);
      const maxAge =
        scope.commercialPolicy.maximumInventoryAgeHours * 3_600_000;
      const freshSkus = new Set(
        data.inventory
          .filter(
            (row) =>
              row.marketId === record.draft.marketId &&
              time - Date.parse(row.observedAt) <= maxAge,
          )
          .map((row) => row.skuId),
      );
      if (
        asOf > time ||
        time - asOf > maxAge ||
        Date.parse(record.draft.endsAt) <= time ||
        record.draft.skuIds.some((id) => !freshSkus.has(id))
      ) {
        throw new Error('Campaign stock snapshot or execution window is stale');
      }
      const receipt = simulateCampaign(record, data.asOf, now, deps.simulator);
      if (receipt.status === 'simulation_failed') return receipt;
      const option = createStrategistReads(data, scope)
        .options()
        .find((item) => item.strategy === record.draft.strategy);
      if (!option)
        throw new Error('Measurement requires verified campaign expenditure');
      return {
        ...receipt,
        measurement: measureSimulatedCampaign(
          JSON.stringify([record.id, record.revision, receipt.digest]),
          record.draft,
          data,
          option.proposal.spendMinor,
        ),
      };
    });
  };
}
