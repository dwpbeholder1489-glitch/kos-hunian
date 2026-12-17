import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequestCache } from '../components/product-intelligence/request-cache.mjs';

test('deduplicates in-flight and completed reports, then reloads after TTL', async () => {
  let clock = 0;
  let calls = 0;
  const cache = createRequestCache({ ttl: 30, now: () => clock });
  const load = async () => ++calls;
  const pending = cache.get('reports', load);
  assert.equal(cache.get('reports', load), pending);
  assert.equal(await pending, 1);
  assert.equal(await cache.get('reports', load), 1);
  clock = 30;
  assert.equal(await cache.get('reports', load), 2);
});

test('failed responses can retry and one scope never reads another scope', async () => {
  const a = createRequestCache({ max: 1 });
  const b = createRequestCache({ max: 1 });
  await assert.rejects(a.get('period', () => { throw new Error('offline'); }));
  assert.equal(await a.get('period', () => 'A'), 'A');
  assert.equal(await b.get('period', () => 'B'), 'B');
  await a.get('other', () => 'C');
  assert.equal(await a.get('period', () => 'reloaded'), 'reloaded');
  await a.get('empty', () => null, Boolean);
  assert.equal(await a.get('empty', () => 'available'), 'available');
});
