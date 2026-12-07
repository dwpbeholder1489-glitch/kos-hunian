import assert from 'node:assert/strict';
import { test } from 'node:test';
import { recentProductPeriods, recentProducts } from '../lib/recent-products.js';

test('Produk Baru uses WIB calendar boundaries and newest creation first', () => {
  const products = [
    { id: 'awal-minggu', created_at: '2026-11-30T17:00:00.000Z' },
    { id: 'baru', created_at: '2026-12-07T06:15:00.000Z' },
    { id: 'awal-hari', created_at: '2026-12-06T17:00:00.000Z' },
    { id: 'awal-tiga-hari', created_at: '2026-12-04T17:00:00.000Z' },
    { id: 'sebelum-awal-hari', created_at: '2026-12-06T16:59:59.999Z' },
    { id: 'lama-diedit-hari-ini', created_at: '2026-11-30T16:59:59.999Z', updated_at: '2026-12-07T05:00:00.000Z' },
    { id: 'besok', created_at: '2026-12-07T17:00:00.000Z' },
    { id: 'tanpa-tanggal', created_at: null },
  ];
  const rows = recentProducts(products, '2026-12-07');
  assert.deepEqual(rows.map(({ product, age }) => [product.id, age]), [
    ['baru', 1], ['awal-hari', 1], ['sebelum-awal-hari', 2], ['awal-tiga-hari', 3], ['awal-minggu', 7],
  ]);
  assert.deepEqual(recentProductPeriods.map(({ days }) => rows.filter(({ age }) => age <= days).length), [2, 4, 5]);
});
