// Pusat Tindak Lanjut: aturan tampilan lib/followup.js harus cocok dengan deteksi di database (migrasi 20261205120000).
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { test } from 'node:test';
import {
  FOLLOWUP, followupView, sortFollowups, filterFollowups, openCount, historyLine,
  purchaseLines, topSupplier, purchaseTotals, whenTxt, EVENT,
} from '../lib/followup.js';

const sql = readFileSync(new URL('../supabase/migrations/20261205120000_pusat_tindak_lanjut.sql', import.meta.url), 'utf8');
const commerce = readFileSync(new URL('../supabase/migrations/20261205130000_chat_commerce_actions.sql', import.meta.url), 'utf8').replaceAll("''", "'");
const areaSql = Object.fromEntries([...(sql + commerce).matchAll(/when '([a-z_]+)' then '([a-z,]+)'/g)].map((m) => [m[1], m[2]]));

test('setiap kode temuan di database punya aturan tampilan dengan area yang sama', () => {
  const codes = Object.keys(areaSql);
  assert.ok(codes.length >= 16, 'followup_area harus terbaca');
  for (const c of codes) {
    assert.ok(FOLLOWUP[c], `kode ${c} belum ada di FOLLOWUP`);
    assert.equal(FOLLOWUP[c].area, areaSql[c], `area ${c}`);
  }
  for (const c of Object.keys(FOLLOWUP)) assert.ok(areaSql[c], `kode ${c} tidak dideteksi database`);
});

test('setiap kejadian riwayat yang diizinkan database punya label', () => {
  const ev = sql.match(/event text not null check \(event in \(([^)]*)\)\)/);
  assert.ok(ev, 'check event terbaca');
  for (const e of ev[1].match(/'([a-z_]+)'/g).map((x) => x.slice(1, -1))) assert.ok(EVENT[e], `label kejadian ${e}`);
});

test('tampilan tidak gagal walau ringkasan/baris kosong, dan tautan menuju halaman yang ada', () => {
  for (const code of Object.keys(FOLLOWUP)) {
    const v = followupView({ code, priority: 'sedang', status: 'baru', count: 1, items: [{ id: 'x', name: 'A' }], summary: {} });
    assert.ok(v.title && v.reason && v.rec, code);
    for (const a of [v.action, v.second].filter(Boolean)) {
      assert.match(a.href, /^\/[a-z]/, `${code} href`);
      const dir = a.href.split('?')[0].split('/').filter(Boolean)[0];
      assert.ok(existsSync(new URL(`../app/(app)/${dir}`, import.meta.url)), `${code}: halaman /${dir} ada`);
    }
    for (const r of v.rows) if (r.href) assert.ok(existsSync(new URL(`../app/(app)/${r.href.split('?')[0].split('/').filter(Boolean)[0]}`, import.meta.url)), `${code} baris → ${r.href}`);
  }
});

test('tombol disembunyikan bila izin/modul tidak terpenuhi', () => {
  const v = followupView({ code: 'stok_menipis', priority: 'tinggi', items: [], summary: {} }, (need) => !need.module);
  assert.equal(v.action, null);
  assert.ok(v.second);
  assert.equal(followupView({ code: 'tidak_dikenal' }), null);
});

test('urutan & tab: aktif dulu, prioritas tinggi dulu, ditunda terpisah', () => {
  const list = [
    { code: 'tanpa_barcode', priority: 'rendah', status: 'baru', count: 30 },
    { code: 'stok_menipis', priority: 'tinggi', status: 'proses', count: 2 },
    { code: 'piutang_jatuh_tempo', priority: 'tinggi', status: 'ditunda', count: 9 },
    { code: 'harga_bawah_modal', priority: 'sedang', status: 'baru', count: 5 },
    { code: 'tidak_dikenal', priority: 'tinggi', status: 'baru', count: 1 },
  ];
  assert.deepEqual(sortFollowups(list).map((f) => f.code), ['stok_menipis', 'harga_bawah_modal', 'tanpa_barcode', 'piutang_jatuh_tempo']);
  assert.deepEqual(filterFollowups(list, 'prioritas').map((f) => f.code), ['stok_menipis']);
  assert.deepEqual(filterFollowups(list, 'lainnya').map((f) => f.code), ['harga_bawah_modal', 'tanpa_barcode']);
  assert.deepEqual(filterFollowups(list, 'ditunda').map((f) => f.code), ['piutang_jatuh_tempo']);
  assert.equal(filterFollowups(list, 'semua').length, 3);
  assert.equal(openCount(list), 3);
  assert.equal(historyLine({ code: 'stok_menipis', event: 'proses', status: 'proses' }).event, EVENT.proses);
});

test('baris pembelian: saran Belanja dipakai, cadangan 2× minimum, harga kosong tetap kosong', () => {
  const items = [
    { id: 'p1', name: 'Gula', stock: 2, min: 10, unit: 'kg', on_order: 0 },
    { id: 'p2', name: 'Kopi', stock: 1, min: 5, unit: 'pcs', on_order: 3 },
    { id: 'p3', name: 'Teh', stock: 0, min: 4, unit: 'pcs', on_order: 0 },
  ];
  const suggest = [
    { product_id: 'p1', unit: 'Karung', unit_qty: 50, suggest: 1, price: 600000, supplier_id: 's1', supplier: 'CV A' },
    { product_id: 'p3', unit: 'pcs', unit_qty: 1, suggest: 6, price: null, supplier_id: 's1', supplier: 'CV A' },
  ];
  const ls = purchaseLines(items, suggest);
  assert.equal(ls[0].unit, 'Karung'); assert.equal(ls[0].qty, 1); assert.equal(ls[0].price, 600000);
  assert.equal(ls[1].qty, 6); assert.equal(ls[1].price, null); // 2×5 − 1 − 3
  assert.equal(ls[2].price, null); assert.equal(ls[2].qty, 6);
  assert.equal(topSupplier(ls), 's1');
  const t = purchaseTotals(ls);
  assert.deepEqual(t, { items: 3, base: 50 + 6 + 6, value: 600000, unpriced: 2 });
});

test('waktu kejadian memakai zona Asia/Jakarta', () => {
  const now = new Date('2026-12-05T03:00:00Z'); // 10.00 WIB
  assert.equal(whenTxt('2026-12-05T01:31:00Z', now), 'Hari ini, 08.31');
  assert.equal(whenTxt('2026-12-04T18:00:00Z', now), 'Hari ini, 01.00');
  assert.match(whenTxt('2026-12-04T07:20:00Z', now), /^Kemarin, 14\.20$/);
  assert.equal(whenTxt(null), '');
});
