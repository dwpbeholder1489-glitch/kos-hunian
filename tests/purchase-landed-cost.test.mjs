import test from 'node:test';
import assert from 'node:assert/strict';
import { allocatePurchaseCosts, previewPurchaseCosts } from '../lib/purchaseLandedCost.mjs';
test('allocates discounts and freight proportionally and balances to the cent', () => {
  const input = [{ quantity: 3, price: 1000 }, { quantity: 7, price: 1000 }, { quantity: 1, price: 0 }];
  const r = allocatePurchaseCosts(input, 333, 111);
  assert.equal(r.total, 9778);
  assert.deepEqual(r.lines.map(x => x.discount), [99.9, 233.1, 0]);
  assert.deepEqual(r.lines.map(x => x.freight), [33.3, 77.7, 0]);
  assert.equal(r.lines.reduce((n,x) => n + Math.round(x.total * 100), 0), 977800);
});
test('keeps the exact total when qty cannot divide a rupiah evenly', () => {
  const r = allocatePurchaseCosts([{ quantity: 43, price: 9000 }], 1, 0);
  assert.equal(r.lines[0].total, 386999);
  assert.equal(Math.round(Number(r.lines[0].price) * 43 * 100), 38699900);
});
test('handles fractional quantities and deterministic one-cent allocation', () => {
  const r = allocatePurchaseCosts(Array(3).fill({ quantity: .333, price: 1000 }), 1, 0);
  assert.deepEqual(r.lines.map(x => x.discount), [.34, .33, .33]);
  assert.equal(r.total, 998);
  for (const x of r.lines) assert.equal(Math.round(Number(x.price) * .333 * 100), Math.round(x.total * 100));
});
test('rejects invalid input, discount-only zero totals, zero subtotals and excessive precision', () => {
  const line = [{ quantity: 1, price: 1000 }];
  for (const [d,f] of [[-1,5],[1001,1],[1000,0]]) assert.ok(allocatePurchaseCosts(line,d,f).error);
  assert.ok(allocatePurchaseCosts([{ quantity:1, price:0 }],0,1).error);
  assert.ok(allocatePurchaseCosts([{ quantity:1.2345, price:1000 }],1,0).error);
  assert.equal(allocatePurchaseCosts(line,0,0),null);
});
test('preview uses incoming base units and combines repeated rows for one SKU', () => {
  const p = { id:'x', stock:40, cost:3000, unit:'pcs' };
  const r = previewPurchaseCosts([{ ...p, factor:10, quantity:6, price:32000 }, { ...p, factor:1, quantity:10, price:3120 }]);
  assert.deepEqual(r, [{ id:'x', unit:'pcs', firstCost:3000, cost:3120, incoming:70, stock:110 }]);
});
