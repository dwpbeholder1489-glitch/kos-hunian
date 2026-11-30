import test from 'node:test';
import assert from 'node:assert/strict';
import { OPTION_INFO, planProduct, lineResult, budgetOf, cartTotals, buildOptions, demandOf, timeTo, emptyTime, balanceAt } from '../lib/buyPlan.mjs';

const today = '2026-12-01';
const opt = (options, key) => options.find((o) => o.key === key || o.alias.includes(OPTION_INFO[key].name));
const ctx = { today, cover: 7, nextTrip: 7, lead: '' };
const botol = [{ name: 'dus', factor: 12, moq: null, price: 60000, price_source: 'supplier' }, { name: 'botol', factor: 1, moq: null, price: 5500, price_source: 'purchase' }];
// 24 botol, 8 botol/hari selama 28 hari penuh, waktu kirim 2 hari, tanpa stok minimum
const row = (over = {}) => ({
  id: 'p1', name: 'Teh Botol', base_unit: 'botol', stock: 24, reserved: 0, held: 0, min_stock: 0, max_stock: null,
  lead: 2, lead_source: 'supplier', lead_samples: [], supplier_unit: 'dus', units: botol, inbound: [],
  demand28: { window_days: 28, empty_days: 0, exposure_days: 28, sold_gross: 230, returned: 6, sold_net: 224, sold_days: 28 }, ...over,
});

test('Contoh 1: tanpa stok minimum → habis ±3 hari, sisa 8 saat tiba, beli 48 botol = 4 dus', () => {
  const p = planProduct(row(), ctx);
  assert.equal(p.rate, 8);                // (230 − 6 retur) ÷ 28 hari
  assert.equal(p.daysLeft, 3);
  assert.equal(p.atArrival, 8);
  assert.equal(p.need, 48);
  assert.equal(p.unit.name, 'dus');
  assert.equal(p.packs, 4);
  assert.equal(p.status, 'pesan');
  assert.equal(p.gap, 0);
  assert.equal(p.orderBy, '2026-12-02');  // habis hari ke-3, kirim 2 hari → paling lambat pesan besok
  const l = lineResult(p, 'dus', 4);
  assert.equal(l.qtyBase, 48); assert.equal(l.after, 56); assert.equal(l.lasts, 7); assert.equal(l.subtotal, 240000);
});

test('Contoh 2: diubah jadi 2 dus → 32 botol setelah tiba, cukup ±4 hari, biaya ikut berubah', () => {
  const p = planProduct(row(), ctx);
  const l = lineResult(p, 'dus', 2);
  assert.equal(l.after, 32); assert.equal(l.lasts, 4); assert.equal(l.subtotal, 120000);
  const b = budgetOf({ allowed: true, kas: 2000000, bank: 0, kewajiban: { utang_usaha: 800000 } }, { account: 'semua', reserve: '500000', cap: '', obl: { utang: true } });
  assert.equal(cartTotals([l], b).sisaAnggaran, 580000);
  const satuan = lineResult(p, 'botol', 24);
  assert.equal(satuan.after, 32); assert.equal(satuan.subtotal, 132000);
});

test('Contoh 3: 2 dus dalam perjalanan tiba di hari yang sama → saran turun ke 2 dus', () => {
  const p = planProduct(row({ inbound: [{ id: 'po', number: 'BL-1', type: 'purchase', date: '2026-12-03', qty: 24 }] }), ctx);
  assert.equal(p.atArrival, 32); assert.equal(p.need, 24); assert.equal(p.packs, 2);
});

test('Contoh 4: kas 2 jt − kewajiban 800 rb − cadangan 500 rb = anggaran 700 rb; keranjang 550 rb', () => {
  const b = budgetOf({ allowed: true, kas: 1500000, bank: 500000, kewajiban: { utang_usaha: 600000, pinjaman: 200000, pajak: 0 } },
    { account: 'semua', reserve: '500000', cap: '', obl: { utang: true, pinjaman: true, pajak: true } });
  assert.equal(b.balance, 2000000); assert.equal(b.obligations, 800000); assert.equal(b.budget, 700000);
  const t = cartTotals([{ count: 1, subtotal: 550000 }], b);
  assert.equal(t.sisaKas, 1450000); assert.equal(t.sisaAnggaran, 150000); assert.equal(t.fits, true);
  // Batas manual menggantikan anggaran hitungan, kas tetap ditampilkan
  const m = budgetOf({ allowed: true, kas: 2000000, bank: 0, kewajiban: {} }, { account: 'kas', reserve: '', cap: '300000', obl: {} });
  assert.equal(m.budget, 300000); assert.equal(cartTotals([{ count: 1, subtotal: 550000 }], m).fits, false);
  // Tanpa izin keuangan: hanya batas manual
  const n = budgetOf({ allowed: false }, { cap: '' });
  assert.equal(n.budget, null); assert.equal(cartTotals([{ count: 1, subtotal: 1000 }], n).sisaKas, null);
});

test('Produk lama tanpa stok minimum tetap dianalisis; stok minimum = peringatan tambahan', () => {
  const lama = planProduct(row({ stock: 200 }), ctx);
  assert.equal(lama.minSet, false); assert.equal(lama.status, 'aman'); assert.equal(lama.packs, 0);
  const min = planProduct(row({ stock: 60, min_stock: 70 }), ctx);
  assert.equal(min.belowMin, true); assert.equal(min.status, 'minimum');
  assert.equal(min.need, 8 * 7 + 70 - (60 - 16));   // penjualan 7 hari + stok minimum − saldo saat tiba
});

test('Produk baru tanpa penjualan: tanpa tanggal habis, tanpa angka karangan', () => {
  const p = planProduct(row({ demand28: { window_days: 3, exposure_days: 3, sold_net: 0 } }), ctx);
  assert.equal(p.status, 'nodata'); assert.equal(p.daysLeft, null); assert.equal(p.orderBy, null); assert.equal(p.packs, 0);
  const sedikit = planProduct(row({ demand28: { window_days: 5, exposure_days: 5, sold_net: 10, sold_days: 3 } }), ctx);
  assert.equal(sedikit.demand.early, true); assert.equal(sedikit.rate, 2);
});

test('Stok kosong: ditandai Stok habis; hari kosong seharian tidak ikut pembagi', () => {
  const p = planProduct(row({ stock: 0, demand28: { window_days: 28, empty_days: 8, exposure_days: 20, sold_net: 160, sold_days: 20 } }), ctx);
  assert.equal(p.status, 'habis'); assert.equal(p.rate, 8); assert.equal(p.gap, 2);
  assert.equal(p.need, 56); assert.equal(p.packs, 5);
  const tanpaJual = planProduct(row({ stock: 0, demand28: { window_days: 28, empty_days: 28, exposure_days: 0, sold_net: 0 } }), ctx);
  assert.equal(tanpaJual.status, 'habis'); assert.equal(tanpaJual.daysLeft, null);
  assert.equal(demandOf({ demand28: { exposure_days: 0, sold_net: 0 } }).rate, 0);
});

test('Waktu kirim belum diketahui: tampil hari habis + minta isi; asumsi dipakai dan dicatat sumbernya', () => {
  const p = planProduct(row({ lead: null, lead_source: null }), ctx);
  assert.equal(p.status, 'lead'); assert.equal(p.daysLeft, 3); assert.equal(p.need, null);
  const a = planProduct(row({ lead: null, lead_source: null }), { ...ctx, lead: '2' });
  assert.equal(a.lead.source, 'asumsi'); assert.equal(a.packs, 4);
  const one = planProduct(row({ lead: null, lead_source: null, lead_samples: [{ days: 3 }] }), ctx);
  assert.equal(one.lead.source, 'receipt1'); assert.equal(one.L, 3);
});

test('Kiriman tiba setelah stok habis → risiko jeda kehabisan', () => {
  const p = planProduct(row({ lead: 5 }), ctx);
  assert.equal(p.status, 'mendesak'); assert.equal(p.gap, 2); assert.equal(p.atArrival, 0);
});

test('Harga belum ada: keranjang belum bisa dinyatakan sesuai anggaran', () => {
  const p = planProduct(row({ units: [{ name: 'dus', factor: 12, price: null }] }), ctx);
  const l = lineResult(p, 'dus', 4);
  assert.equal(l.subtotal, null);
  const t = cartTotals([l], { balance: 1e6, budget: 1e6 });
  assert.equal(t.missing, 1); assert.equal(t.fits, null);
  assert.equal(lineResult(p, 'dus', 4, '50000').subtotal, 200000);
});

test('Beberapa produk bersaing di anggaran yang sama: yang mendesak didahulukan, sisanya ditunda dengan alasan', () => {
  const plans = [
    planProduct(row({ id: 'a', name: 'Aman sampai kulakan', stock: 120 }), ctx),        // nanti
    planProduct(row({ id: 'b', name: 'Mendesak', stock: 8 }), ctx),                     // habis hari ke-1, kirim 2 hari
    planProduct(row({ id: 'c', name: 'Perlu sekarang', stock: 40 }), ctx),              // habis hari ke-5
  ];
  assert.deepEqual(plans.map((p) => p.status), ['nanti', 'mendesak', 'pesan']);
  const budget = { budget: 400000, balance: 1000000 };
  const { options, recommended } = buildOptions(plans, budget, ctx);
  const s = opt(options, 'seimbang');
  // b: butuh 56 (sisa 0 saat tiba) = 5 dus = 300 rb; c: butuh 56 − 24 = 32 = 3 dus = 180 rb → total 480 rb > 400 rb
  const got = Object.fromEntries(s.lines.map((l) => [l.id, l.count]));
  assert.equal(got.b, 5);
  assert.ok(got.c < 3 && got.c >= 1);
  assert.ok(s.totals.total <= 400000);
  assert.ok(s.deferred.some((d) => d.id === 'c' && d.reason === 'dikurangi'));
  assert.ok(s.deferred.some((d) => d.id === 'a' && d.reason === 'menunggu'));
  assert.ok(recommended);
  const lama = opt(options, 'lama');
  assert.ok(lama);
  // Dana tidak cukup untuk satu kemasan → kekurangannya dijelaskan
  const tiny = opt(buildOptions(plans, { budget: 20000, balance: 20000 }, ctx).options, 'hemat');
  const d = tiny.deferred.find((x) => x.id === 'b');
  assert.equal(d.reason, 'dana'); assert.equal(d.onePack, 60000); assert.equal(d.short, 40000);
});

test('Opsi dengan keranjang sama hanya tampil sekali', () => {
  const plans = [planProduct(row(), ctx)];
  const { options } = buildOptions(plans, { budget: null, balance: null }, ctx);
  const sigs = options.map((o) => o.signature);
  assert.equal(new Set(sigs).size, sigs.length);
  assert.ok(options.some((o) => o.alias.length > 0));   // Hemat = Seimbang bila kulakan berikutnya = target
});

test('Simulasi: kedatangan & kosong', () => {
  assert.equal(timeTo(24, 8, [], 0), 3);
  assert.equal(balanceAt(24, 8, [{ day: 2, qty: 24 }], 2), 32);
  assert.equal(emptyTime(8, 8, [], 3), 2);
  assert.equal(timeTo(8, 8, [{ day: 2, qty: 24 }], 0), 1);
});
