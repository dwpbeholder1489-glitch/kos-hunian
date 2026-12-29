import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sharedRequest } from '../lib/shared-request.mjs';

test('memakai hasil yang sama selama ttl, lalu mengambil ulang', async () => {
  const cache = new Map(); let calls = 0;
  const fetcher = async () => ({ data: { n: ++calls }, error: null });
  const a = await sharedRequest(cache, { key: 'k:1', group: 'k', ttl: 1000, now: 0 }, fetcher);
  const b = await sharedRequest(cache, { key: 'k:1', group: 'k', ttl: 1000, now: 999 }, fetcher);
  const c = await sharedRequest(cache, { key: 'k:1', group: 'k', ttl: 1000, now: 1000 }, fetcher);
  assert.deepEqual([a.data.n, b.data.n, c.data.n], [1, 1, 2]);
});

test('versi data baru langsung diambil ulang dan kunci lama dibuang', async () => {
  const cache = new Map(); let calls = 0;
  const fetcher = async () => ({ data: ++calls, error: null });
  await sharedRequest(cache, { key: 'toko:1', group: 'toko', ttl: 60000, now: 0 }, fetcher);
  const r = await sharedRequest(cache, { key: 'toko:2', group: 'toko', ttl: 60000, now: 10 }, fetcher);
  assert.equal(r.data, 2);
  assert.deepEqual([...cache.keys()], ['toko:2']);
});

test('kelompok lain tidak ikut terhapus', async () => {
  const cache = new Map();
  const fetcher = async () => ({ data: 1, error: null });
  await sharedRequest(cache, { key: 'a:1', group: 'a', ttl: 60000, now: 0 }, fetcher);
  await sharedRequest(cache, { key: 'b:1', group: 'b', ttl: 60000, now: 0 }, fetcher);
  assert.equal(cache.size, 2);
});

test('galat dan putus koneksi tidak disimpan', async () => {
  const cache = new Map(); let calls = 0;
  const bad = await sharedRequest(cache, { key: 'k:1', group: 'k', ttl: 60000, now: 0 }, async () => { calls++; return { data: null, error: { message: 'x' } }; });
  assert.equal(bad.ok, false);
  assert.equal(cache.size, 0);
  const off = await sharedRequest(cache, { key: 'k:1', group: 'k', ttl: 60000, now: 1 }, async () => { calls++; throw new Error('offline'); });
  assert.equal(off.ok, false);
  const ok = await sharedRequest(cache, { key: 'k:1', group: 'k', ttl: 60000, now: 2 }, async () => { calls++; return { data: 5, error: null }; });
  assert.deepEqual([ok.ok, ok.data, calls], [true, 5, 3]);
});
