import { expect, it } from 'vitest';
import {
  createMarketingSimulator,
  simulateMarketingChannels,
} from '../../src/domain/campaign/marketing-simulator.js';

it('routes all channels offline with bounded retries and stable per-channel keys', () => {
  const channels = [
    'email',
    'push',
    'web_merchandising',
    'paid_social',
  ] as const;
  const simulator = createMarketingSimulator({
    email: ['temporary_failure', 'simulated'],
    push: ['permanent_failure', 'simulated'],
    paid_social: [
      'temporary_failure',
      'temporary_failure',
      'temporary_failure',
      'simulated',
    ],
  });
  const result = simulateMarketingChannels('draft', 1, channels, simulator);
  expect(result.map((item) => item.attempts)).toEqual([
    ['temporary_failure', 'simulated'],
    ['permanent_failure'],
    ['simulated'],
    ['temporary_failure', 'temporary_failure', 'temporary_failure'],
  ]);
  expect(new Set(result.map((item) => item.idempotencyKey)).size).toBe(4);
  expect(simulateMarketingChannels('draft', 1, channels, simulator)).toEqual(
    result,
  );
  expect(
    simulateMarketingChannels('draft', 2, channels, simulator).map(
      (item) => item.idempotencyKey,
    ),
  ).not.toEqual(result.map((item) => item.idempotencyKey));
});
