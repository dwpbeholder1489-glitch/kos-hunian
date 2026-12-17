import test from 'node:test';
import assert from 'node:assert/strict';
import { reportPeriod, productReportPath, productReport, productCsv } from '../components/product-intelligence/report.mjs';

test('shared product route has the selected date and window, not business data', () => {
  const link = productReportPath('/analisis/product-intelligence/sku-id', '2026-12-16', 90);
  const query = Object.fromEntries(new URL(link, 'https://example.com').searchParams);
  assert.deepEqual(query, { akhir: '2026-12-16', hari: '90' });
  assert.deepEqual(reportPeriod(query, '2026-12-17'), { end: '2026-12-16', days: 90 });
  assert.deepEqual(reportPeriod({ akhir: '2026-02-30', hari: '90' }, '2026-12-17'), { end: '2026-12-17', days: 30 });
  assert.equal(reportPeriod({ akhir: '2026-12-16', hari: '99999' }, '2026-12-17').days, 30);
});
test('report preserves unknown HPP and names files by item and range', () => {
  const item = { id: '71e23f00-fake', name: 'Teh / Melati', base_unit: 'pcs', sku: '=CAT' };
  const range = { from: '2026-12-01', to: '2026-12-17' };
  const summary = { revenue: 1500, profit: null, margin: null, qty: 1, days: [{ date: range.to, revenue: 1500, profit: null, qty: 1, stock: 0, price: 1500, unitCost: null }] };
  const report = productReport(item, 'Toko', range, summary);
  assert.match(report.filename, /teh-melati.*2026-12-01-2026-12-17/);
  assert.notEqual(report.filename, productReport({ ...item, id: '75e23f00-fake' }, 'Toko', range, summary).filename);
  assert.deepEqual(report.sheets[1].rows[0].slice(3), [1500, null, 1, 0, 1500, null]);
  const csv = productCsv(report.sheets[1]);
  assert.ok(csv.includes('"1500";"";"1";"0"'));
  assert.ok(csv.includes('"\'=CAT"'));
});
