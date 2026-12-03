import { z } from 'zod';
import {
  evaluateCommercialProposal,
  type CommercialPolicy,
  type CommercialProposal,
  type CommercialRejection,
} from './constraints.js';

export const commercialStrategies = [
  'discount',
  'increased_visibility',
  'product_recommendations',
  'complementary_bundle',
  'targeted_merchandising',
  'inventory_transfer_recommendation',
] as const;

export type CommercialStrategy = (typeof commercialStrategies)[number];

const strategyConfig = z.strictObject({
  discountBps: z.number().int().min(1).max(10_000),
  spendByStrategyMinor: z.record(
    z.enum(commercialStrategies),
    z.number().int().nonnegative(),
  ),
});

type StrategyOption = {
  strategy: CommercialStrategy;
  proposal: CommercialProposal;
};

export function generateCommercialOptions(
  dataset: unknown,
  policy: CommercialPolicy,
  campaign: Omit<CommercialProposal, 'discountBps' | 'spendMinor'>,
  config: unknown,
) {
  const permitted: StrategyOption[] = [];
  const rejected: {
    strategy: CommercialStrategy;
    reasons: (CommercialRejection | 'invalid_strategy_config')[];
  }[] = [];
  const result = strategyConfig.safeParse(config);
  for (const strategy of commercialStrategies) {
    if (!result.success) {
      rejected.push({ strategy, reasons: ['invalid_strategy_config'] });
      continue;
    }
    const proposal = {
      ...campaign,
      discountBps: strategy === 'discount' ? result.data.discountBps : 0,
      spendMinor: result.data.spendByStrategyMinor[strategy],
    };
    const decision = evaluateCommercialProposal(dataset, policy, proposal);
    if (decision.permitted) permitted.push({ strategy, proposal });
    else rejected.push({ strategy, reasons: decision.reasons });
  }
  return { permitted, rejected };
}
