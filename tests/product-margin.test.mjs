import assert from 'node:assert/strict';
import { test } from 'node:test';
import { marginTarget, packageMargin, productPrice } from '../lib/product-margin.js';

test('editing catalog prices preserves fractional purchase costs', () => {
  assert.equal(productPrice('Rp 1.855,25'), 1855.25);
  assert.equal(productPrice('855,25'), 855.25);
  assert.equal(productPrice('3,5 rb'), 3500);
  assert.ok(Number.isNaN(productPrice('lima ratus')));
});

test('package margin distinguishes losses, below target and on target', () => {
  const cost = 855 * 4;
  assert.equal(packageMargin(cost, 3400, 20).status, 'loss');
  assert.equal(packageMargin(cost, 3500, 20).gross, 80);
  assert.equal(packageMargin(cost, 3500, 20).status, 'low');
  assert.equal(packageMargin(cost, 4275, 20).status, 'target');
  assert.equal(packageMargin(cost, 3500, 20).suggested, 4275);
  assert.equal(packageMargin(855.25, 1000, 20).suggested, 1070);
  assert.equal(packageMargin(0, 1000, 20).suggested, null);
  assert.equal(marginTarget('20,25'), 20.25);
  assert.equal(marginTarget(100), null);
  assert.equal(packageMargin(100, 110, null).suggested, null);
});
