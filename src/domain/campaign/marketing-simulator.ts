import { createHash } from 'node:crypto';
import { z } from 'zod';
import { promotionSchema } from '../retail/schema.js';

type Channel = z.infer<typeof promotionSchema.shape.channel>;
const outcomeSchema = z.enum([
  'simulated',
  'temporary_failure',
  'permanent_failure',
]);
type Outcome = z.infer<typeof outcomeSchema>;

export const channelSimulationSchema = z.strictObject({
  channel: promotionSchema.shape.channel,
  idempotencyKey: z.string().regex(/^[a-f0-9]{64}$/),
  attempts: z.array(outcomeSchema).min(1).max(3),
});

export interface MarketingSimulationRequest {
  readonly channel: Channel;
  readonly idempotencyKey: string;
  readonly attempt: number;
}

/** Implementations must be deterministic and side-effect free. */
export type MarketingSimulator = Readonly<
  Record<Channel, (request: MarketingSimulationRequest) => Outcome>
>;

export function createMarketingSimulator(
  scenarios: Partial<Record<Channel, readonly Outcome[]>> = {},
): MarketingSimulator {
  function adapter(channel: Channel) {
    const script = [...(scenarios[channel] ?? [])];
    return ({ attempt }: MarketingSimulationRequest) =>
      script[attempt - 1] ?? 'simulated';
  }
  return {
    email: adapter('email'),
    push: adapter('push'),
    web_merchandising: adapter('web_merchandising'),
    paid_social: adapter('paid_social'),
  };
}

export function simulateMarketingChannels(
  draftId: string,
  revision: number,
  channels: readonly Channel[],
  simulator: MarketingSimulator,
) {
  return channels.map((channel) => {
    const idempotencyKey = createHash('sha256')
      .update(JSON.stringify([draftId, revision, channel]))
      .digest('hex');
    const attempts: Outcome[] = [];
    for (let attempt = 1; attempt <= 3; attempt++) {
      const outcome = outcomeSchema.parse(
        simulator[channel]({ channel, idempotencyKey, attempt }),
      );
      attempts.push(outcome);
      if (outcome !== 'temporary_failure') break;
    }
    return { channel, idempotencyKey, attempts };
  });
}
