import test from 'node:test';
import assert from 'node:assert/strict';
import { cartQuantity, cartUnitLabels, convertedWholesalePrice, planCashierPackages, cashierCartSubtotal } from '../lib/kasir-cart.mjs';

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

const sachet = { product_id: 'emeron', name: 'sachet', qty: '1.000', price: 500 };
const renteng = { product_id: 'emeron', name: 'renteng', qty: '12.000', price: 5000 };
const box60 = { product_id: 'emeron', name: 'box', qty: 60, price: 24000 };
const stockUsed = (lines) => lines.reduce((sum, line) => sum + line.qty * line.unit_qty, 0);
const formatParts = ({ lines }) => lines.map(({ unit, qty, price }) => [unit, qty, price]);
const input = (qty, patch = {}) => ({ product_id: 'emeron', name: 'Emeron', key: 'emeron|sachet',
  unit: 'sachet', unit_qty: 1, qty, auto: true, price: 500, ...patch });
const priceOf = (u) => u.price;
const plan = (qty, units = [sachet, renteng, box60]) => planCashierPackages([input(qty)], units, priceOf);

test('Kasir keeps 11 sachets as singles, uses one full renteng at 12, then only prices the remainder as singles', () => {
  for (const [qty, parts, total] of [
    [11, [['sachet',11,500]], 5500],
    [12, [['renteng',1,5000]], 5000],
    [13, [['renteng',1,5000], ['sachet',1,500]], 5500],
    [24, [['renteng',2,5000]], 10000],
    [73, [['box',1,24000],['renteng',1,5000],['sachet',1,500]], 29500],
  ]) {
    const r = plan(qty);
    assert.deepEqual(formatParts(r), parts);
    assert.equal(cashierCartSubtotal(r.lines), total);
    assert.equal(stockUsed(r.lines), qty);
  }
});

test('recalculation never mutates the cart or rounds up the requested quantity', () => {
  const rows=[Object.freeze(input(13))];
  const a=planCashierPackages(rows, [sachet,renteng],priceOf);
  assert.equal(a.byLine.get(rows[0].key).length,2);
  assert.equal(rows[0].qty,13);
  const b=planCashierPackages([input(11)], [sachet,renteng],priceOf);
  assert.equal(b.byLine.size,0);
  assert.equal(stockUsed(b.lines),11);
});

test('non-base sell units can convert only when the target is an exact multiple', () => {
  const x=input(6,{unit:'renteng',unit_qty:12,price:5000});
  const other = { ...box60, name:'pak 50', qty:50, price:19000 };
  const r=planCashierPackages([x],[sachet,renteng,other,box60],priceOf);
  assert.deepEqual(formatParts(r),[['box',1,24000],['renteng',1,5000]]);
  assert.equal(stockUsed(r.lines),72);
});

test('manual prices, serials, fractional quantities, unknown factors and zero-priced packs are preserved', () => {
  for (const x of [input(13,{auto:false}), input(13,{serials:''}), input(13.5), input(13,{unit_qty:2})]) {
    assert.deepEqual(planCashierPackages([x],[sachet,renteng],priceOf).lines,[x]);
  }
  assert.deepEqual(plan(12,[sachet,{...renteng,price:0}]).lines,[input(12)]);
});

test('charges the configured full-pack price, same-size packs use lowest valid price, and respects the original row cap', () => {
  assert.equal(cashierCartSubtotal(plan(12,[sachet,{...renteng,price:10000}]).lines),10000);
  const r=plan(12,[sachet,renteng,{...renteng,name:'bundel lain',price:4800}]);
  assert.deepEqual(formatParts(r),[['bundel lain',1,4800]]);
  assert.deepEqual(planCashierPackages([input(13)],[sachet,renteng],priceOf,1).lines,[input(13)]);
});

test('calls price resolver with counts of actual units (including quantity breaks and leftover)', () => {
  const r=planCashierPackages([input(25)],[sachet,renteng],(u,qty,source) => {
    assert.equal(source.name,'sachet');
    return u.name==='renteng' && qty >= 2 ? 4700 : u.price;
  });
  assert.deepEqual(formatParts(r),[['renteng',2,4700],['sachet',1,500]]);
  assert.ok(r.lines.every(x=>x.auto && x.packageSplit));
});
