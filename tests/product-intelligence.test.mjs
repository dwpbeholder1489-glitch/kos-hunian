import assert from 'node:assert/strict';
import { test } from 'node:test';
import { healthOf, periods, saleEvent, summarize } from '../lib/product-intelligence.mjs';

const product = { active: true, stock: 18 };
const limits = { margin: 30, stock: 5, growth: 10 };

test('period comparison uses adjacent windows with the same number of Jakarta calendar days', () => {
  assert.deepEqual(periods('2024-03-01', 3), {
    current: { from: '2024-02-28', to: '2024-03-01', days: 3 },
    previous: { from: '2024-02-25', to: '2024-02-27', days: 3 },
  });
});

test('discounts, tax, pack sizes and returns are reflected in product profitability', () => {
  const sale = saleEvent({ id: 1, qty: 2, unit_qty: 6, cost: 2000, line_total: 48000, tax_amount: 3960,
    sale: { id: 1, sale_date: '2025-01-01', sold_at: '2025-01-01T09:30:00Z', subtotal: 48000, total: 44000, contact_id: 'C' } });
  const refund = saleEvent({ id: 2, qty: 1, unit_qty: 6, cost: 2000, amount: 22000,
    original: { qty: 2, tax_amount: 3960 }, ret: { sale_id: 1, return_date: '2025-01-02', created_at: '2025-01-02T10:00:00Z' } }, true);
  assert.equal(sale.at, '2025-01-01T09:30:00Z');
  assert.equal(refund.at, '2025-01-02T10:00:00Z');
  const summary = summarize({
    product, events: [sale, refund], baseline: 24,
    moves: [{ date: '2025-01-01', stock_after: 12 }, { date: '2025-01-02', stock_after: 18 }],
  }, periods('2025-01-03', 3).current, 100100);

  assert.equal(summary.revenue, 20020);
  assert.equal(summary.profit, 8020);
  assert.equal(summary.qty, 6);
  assert.equal(summary.sold, 12);
  assert.equal(summary.share, 20);
  assert.equal(summary.turnover, 6 / 16);
  assert.deepEqual(summary.days.map((day) => day.stock), [12, 18, 18]);
  assert.equal(summary.days[0].price, 3336.67);
  assert.equal(summary.buyers.get('C').receipts.size, 1);
});

test('missing costs and unreconstructable stock history stay unknown', () => {
  const summary = summarize({
    product, events: [{ date: '2025-01-02', qty: 2, revenue: 10000, cost: 0, costKnown: false }],
    baseline: null, moves: [{ date: '2025-01-02', stock_after: 18 }],
  }, periods('2025-01-02', 2).current, 0);
  assert.equal(summary.profit, null);
  assert.equal(summary.margin, null);
  assert.equal(summary.turnover, null);
  assert.equal(summary.share, null);
  assert.equal(healthOf(product, summary, { qty: 0 }, 2, limits).score, null);
});

test('health uses equal-window growth and reflects low current stock', () => {
  const summary = { qty: 110, sold: 110, margin: 30 };
  const prior = { qty: 100, margin: 32 };
  const health = healthOf({ ...product, stock: 4 }, summary, prior, 30, limits);
  assert.equal(health.score, 70);
  assert.equal(health.growth, 10);
  assert.equal(health.marginChange, -2);
  assert.equal(health.lowStock, true);
});
