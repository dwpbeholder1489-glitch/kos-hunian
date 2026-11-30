import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { test } from 'node:test';

registerHooks({
  resolve(specifier, context, nextResolve) {
    let resolved = specifier.startsWith('@/') ? new URL('../' + specifier.slice(2) + '.js', import.meta.url).href : specifier;
    if (specifier.startsWith('./') && context.parentURL?.includes('/lib/search/') && !specifier.endsWith('.js')) resolved = new URL(specifier + '.js', context.parentURL).href;
    return nextResolve(resolved, context);
  },
});

const S = await import('../lib/search/engine.js');
const today = '2026-11-29';
const retail = { business_type: 'retail', my_role: 'pemilik' };
const kasir = { business_type: 'retail', my_role: 'kasir' };
const kos = { business_type: 'properti', my_role: 'pemilik' };
const laundry = { business_type: 'jasa', template_code: 'laundry', my_role: 'pemilik' };
const ids = (a) => a.intents.map((i) => i.id);

test('bahasa sehari-hari dikenali sebagai maksud', () => {
  assert.deepEqual(ids(S.analyze('barang habis', retail, { today })), ['stok_habis']);
  assert.deepEqual(ids(S.analyze('stok hampir habis', retail, { today })), ['stok_menipis']);
  assert.deepEqual(ids(S.analyze('siapa yang belum bayar', retail, { today })), ['kasbon']);
  assert.deepEqual(ids(S.analyze('omset hari ini', retail, { today })), ['penjualan']);
  assert.deepEqual(ids(S.analyze('untung bulan ini', retail, { today })), ['laba']);
  assert.deepEqual(ids(S.analyze('hutang ke supplier', retail, { today })), ['utang']);
  assert.deepEqual(ids(S.analyze('produk paling laku', retail, { today })), ['terlaris']);
  assert.deepEqual(ids(S.analyze('kamar kosong', kos, { today })), ['kamar_kosong']);
  assert.ok(ids(S.analyze('siapa belum bayar', kos, { today })).includes('kasbon'));
  assert.equal(S.analyze('siapa belum bayar', kos, { today }).intents[0].server, 'tagihan');
  assert.deepEqual(ids(S.analyze('cucian telat', laundry, { today })), ['pesanan']);
});

test('maksud tidak relevan untuk jenis bisnis lain tidak muncul', () => {
  assert.deepEqual(ids(S.analyze('kamar kosong', retail, { today })), []);
  assert.deepEqual(ids(S.analyze('pesanan terlambat', retail, { today })), []);
});

test('salah ketik dikoreksi', () => {
  const a = S.analyze('penjulan hri ini', retail, { today });
  assert.deepEqual(ids(a), ['penjualan']);
  assert.equal(a.period.key, 'hari');
  assert.ok(a.corrected);
  assert.deepEqual(ids(S.analyze('kasbn pelangan', retail, { today })), ['kasbon']);
  assert.deepEqual(ids(S.analyze('barang habsi', retail, { today })), ['stok_habis']);
});

test('kata sisa = nama barang/pelanggan, kata maksud & waktu dibuang', () => {
  assert.equal(S.analyze('barang habis', retail, { today }).terms, '');
  assert.equal(S.analyze('siapa belum bayar', retail, { today }).terms, '');
  assert.equal(S.analyze('indomie', retail, { today }).terms, 'indomie');
  assert.equal(S.analyze('penjualan indomie bulan ini', retail, { today }).terms, 'indomie');
  assert.equal(S.analyze('kasbon budi', retail, { today }).terms, 'budi');
});

test('periode waktu & pembanding', () => {
  const p = (t) => S.parsePeriod(t, today);
  assert.deepEqual([p('hari ini').from, p('hari ini').to, p('hari ini').cmp_from], ['2026-11-29', '2026-11-29', '2026-11-28']);
  assert.deepEqual([p('kemarin').from, p('kemaren').to], ['2026-11-28', '2026-11-28']);
  assert.deepEqual([p('bulan ini').from, p('bulan ini').to, p('bulan ini').cmp_from, p('bulan ini').cmp_to], ['2026-11-01', '2026-11-29', '2026-10-01', '2026-10-29']);
  assert.deepEqual([p('bulan lalu').from, p('bulan lalu').to], ['2026-10-01', '2026-10-31']);
  assert.deepEqual([p('minggu ini').from, p('minggu ini').to], ['2026-11-23', '2026-11-29']);   // 29 Nov 2026 = Minggu
  assert.deepEqual([p('7 hari terakhir').from], ['2026-11-23']);
  assert.deepEqual([p('oktober').from, p('oktober').to], ['2026-10-01', '2026-10-31']);
  assert.deepEqual([p('desember').from], ['2025-12-01']);   // bulan yang belum tiba = tahun lalu
  assert.deepEqual([p('tahun ini').from, p('tahun ini').cmp_from, p('tahun ini').cmp_to], ['2026-01-01', '2025-01-01', '2025-11-29']);
  assert.equal(p('barang habis'), null);
  // periode bawaan: penjualan = hari ini, laba = bulan ini
  assert.equal(S.analyze('penjualan', retail, { today }).period.key, 'hari');
  assert.equal(S.analyze('laba', retail, { today }).period.key, 'bulan');
});

test('fitur & submodul ditemukan, disaring hak akses', () => {
  const t = (q, k = retail) => S.searchFeatures(S.analyze(q, k, { today }), k).map((f) => f.href);
  assert.ok(t('rekonsiliasi bank').includes('/pembukuan?tab=bank'));
  assert.ok(t('alokasi laba').includes('/dana?m=alokasi'));
  assert.ok(t('buku besar').includes('/pembukuan?tab=buku'));
  assert.ok(t('purchase order').includes('/belanja/baru'));
  assert.ok(t('kasir').includes('/kasir'));
  // kasir tidak menemukan menu keuangan
  assert.ok(!t('alokasi laba', kasir).some((h) => h.startsWith('/dana')));
  assert.ok(!t('buku besar', kasir).some((h) => h.startsWith('/pembukuan')));
  // tautan dari maksud juga disaring
  const a = S.analyze('barang habis', kasir, { today });
  const links = S.intentLinks(a.intents[0], a, kasir);
  assert.ok(links.pages.every(([h]) => !h.startsWith('/belanja')));
});

test('tautan detail membawa filter', () => {
  const a = S.analyze('penjualan hari ini', retail, { today });
  const { pages } = S.intentLinks(a.intents[0], a, retail);
  assert.equal(pages[0][0], '/penjualan?tanggal=2026-11-29');
  assert.ok(pages.some(([h]) => h === '/laporan-toko?dari=2026-11-29&sampai=2026-11-29'));
  assert.equal(S.entityLink({ type: 'customer', id: 'x' }), '/kontak?kontak=x');
  assert.equal(S.entityLink({ type: 'product', title: 'Gula', sku: null }), '/barang?cari=Gula');
});

test('autocomplete, kata terkait & alternatif', () => {
  assert.ok(S.autocomplete('pen', retail, ['penjualan kemarin']).some((x) => x.text === 'penjualan kemarin' && x.kind === 'riwayat'));
  assert.ok(S.autocomplete('', retail, []).length >= 5);
  const rel = S.relatedFor(S.analyze('penjualan hari ini', retail, { today }), retail);
  assert.ok(rel.includes('penjualan kemarin'));
  assert.ok(!rel.includes('penjualan hari ini'));
  assert.ok(S.relatedFor(S.analyze('barang habis', retail, { today }), retail).every((x) => !x.includes('kamar')));
  const alt = S.alternativesFor(S.analyze('zzzz qqqq', retail, { today }), retail);
  assert.ok(alt.examples.length >= 4);
});

test('jarak edit', () => {
  assert.equal(S.editDistance('habsi', 'habis', 2), 1);
  assert.equal(S.editDistance('penjulan', 'penjualan', 2), 1);
  assert.ok(S.editDistance('gula', 'gaji', 1) > 1);
});
