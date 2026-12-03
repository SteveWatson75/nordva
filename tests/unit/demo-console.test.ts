import { expect, it } from 'vitest';
import { parseDemoDatabaseUrl } from '../../src/demo/campaign-console.js';

it('requires a literal loopback database endpoint and rejects driver connection overrides', () => {
  expect(parseDemoDatabaseUrl('postgresql://127.0.0.1:5432/retail')).toBe(
    'postgresql://127.0.0.1:5432/retail',
  );
  expect(parseDemoDatabaseUrl('postgresql://[::1]:5432/retail')).toBe(
    'postgresql://[::1]:5432/retail',
  );
  expect(() =>
    parseDemoDatabaseUrl(
      'postgresql://127.0.0.1:5432/retail?host=example.test',
    ),
  ).toThrow('loopback PostgreSQL IP');
  expect(() =>
    parseDemoDatabaseUrl('postgresql://example.test/retail'),
  ).toThrow('loopback PostgreSQL IP');
});
