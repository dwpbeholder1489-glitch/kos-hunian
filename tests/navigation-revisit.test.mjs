import assert from 'node:assert/strict';
import test from 'node:test';
import { createRevisitCache } from '../lib/navigation-revisit.mjs';

test('revisit uses same-user business data immediately, only within the freshness window', () => {
  let now = 100;
  const cache = createRevisitCache(15000, () => now);
  const data = { products:[{id:'sample'}] };
  cache.write('a:retail:0:false', data);
  now += 14999;
  assert.equal(cache.read('a:retail:0:false'), data);
  now++;
  assert.equal(cache.read('a:retail:0:false'), null);
});
test('other accounts, businesses, data revisions or location modes never reuse the snapshot', () => {
  const cache = createRevisitCache(15000, () => 0);
  const key = 'u1:retail:4:false';
  cache.write(key, { version:4 });
  for (const other of ['u2:retail:4:false', 'u1:property:4:false', 'u1:retail:5:false', 'u1:retail:4:true', null]) {
    assert.equal(cache.read(other), null);
  }
  cache.write('u1:retail:5:false', {version:5});
  assert.equal(cache.read(key), null);
});
