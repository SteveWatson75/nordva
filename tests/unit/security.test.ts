import { describe, it, expect } from 'vitest';
import {
  executionPolicy,
  assertOfflineEnvironment,
} from '../../src/security/policy.js';
describe('fail-closed execution', () => {
  it.each(['true', '1', 'TRUE'])('rejects unsafe flag %s', (value) => {
    expect(() =>
      assertOfflineEnvironment({ PAID_MODEL_EXECUTION: value }),
    ).toThrow();
    expect(() =>
      assertOfflineEnvironment({ EXTERNAL_WRITES_ENABLED: value }),
    ).toThrow();
  });
  it('rejects model switching and policy expansion', () => {
    expect(() => assertOfflineEnvironment({ MODEL_MODE: 'openai' })).toThrow();
    expect(
      executionPolicy.safeParse({
        modelMode: 'mock',
        paidModelExecution: true,
        externalWritesEnabled: false,
        maxSteps: 1,
      }).success,
    ).toBe(false);
  });
});
