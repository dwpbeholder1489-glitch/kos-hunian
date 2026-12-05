import test from 'node:test';
import assert from 'node:assert/strict';
import { cartQuantity, cartUnitLabels, convertedWholesalePrice } from '../lib/kasir-cart.mjs';

const pcs = { product_id: 'beng', qty: 1, price_wholesale: 0 };
const box = { product_id: 'beng', qty: 24, price_wholesale: 37000 };
const dus = { product_id: 'beng', qty: 48, price_wholesale: 70000 };
const catalog = [pcs, box, dus, { product_id: 'choki', qty: 12, price_wholesale: 9000 }];

test('wholesale uses the actual product conversion and preserves whole Rupiah totals', () => {
  const price = (unit, qty, normal) => convertedWholesalePrice(catalog, unit, qty, normal);
  assert.equal(price(pcs, 23.999, 2000), 2000);
  assert.equal(price(pcs, 24, 2000) * 24, 37000);
  assert.equal(price(pcs, 25, 2000) * 25, 38542);
  assert.equal(price(pcs, 48, 2000) * 48, 70000);
  assert.equal(price(box, 1, 40000), 37000);
  assert.equal(price(box, 2, 40000), 35000);
  assert.equal(price(pcs, 24, 1300), 1300);
});

test('cart quantities accept positive decimals with comma or period', () => {
  for (const text of ['1,25', '1.25', ' 1,250 ']) assert.equal(cartQuantity(text), 1.25);
  for (const text of ['0', '-1', '', '1.2345', '1box', '1e2']) assert.equal(cartQuantity(text), null);
});


test('quick unit labels shorten common names and keep product variants distinct', () => {
  const labels = (...names) => cartUnitLabels(names.map((name) => ({ name })));
  assert.deepEqual(labels('Pcs', 'Renteng 10', 'Renteng 20', 'Kilogram', 'Dus khusus'), ['Pcs', 'Rtg 10', 'Rtg 20', 'kg', 'Dus khusus']);
  assert.deepEqual(labels('Renteng', 'Rtg', 'Mililiter 250'), ['Renteng', 'Rtg', 'mL 250']);
});

test('nama satuan "1 dus = 40 pcs" ditampilkan singkat', () => {
  assert.deepEqual(cartUnitLabels([{ name: 'pcs' }, { name: '1 dus = 40 pcs' }, { name: 'Box' }]), ['pcs', 'dus', 'Box']);
  assert.deepEqual(cartUnitLabels([{ name: 'dus' }, { name: '1 dus = 40 pcs' }]), ['dus', '1 dus = 40 pcs']);
});
