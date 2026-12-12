import test from 'node:test';
import assert from 'node:assert/strict';
import { DIMENSIONS, normalizeVisualVector, visualCosine, visualVectorFromBase64, visualVectorToBase64, quantizeVisualVector } from '../lib/kasir-visual-embedding.mjs';
import { createVisualStability, rankVisualCandidates, searchVisualIndex, VISUAL_RULES, visualCoverage } from '../lib/kasir-visual-vectors.mjs';

function vec(seed) {
  let x = seed * 9301 + 49297;
  return normalizeVisualVector(Float32Array.from({ length: DIMENSIONS }, () => ((x = (x * 9301 + 49297) % 233280) / 233280) - .5));
}
// vektor dengan cosine tertentu terhadap `base`
function near(base, raw, cos) {
  let dot = 0;
  for (let i = 0; i < DIMENSIONS; i++) dot += raw[i] * base[i];
  const other = normalizeVisualVector(Float32Array.from(raw, (v, i) => v - dot * base[i])); // tegak lurus base
  const mix = Float32Array.from(base, (v, i) => v * cos + other[i] * Math.sqrt(1 - cos * cos));
  return normalizeVisualVector(mix);
}

const products = [
  { id: 'mint', name: 'Sabun Selaras Mint 75 g', variant_label: 'Mint', variant_group_id: 'selaras' },
  { id: 'lemon', name: 'Sabun Selaras Lemon 75 g', variant_label: 'Lemon', variant_group_id: 'selaras' },
  { id: 'kopi', name: 'Kopi Kapal Api Special 165 g' },
  { id: 'teh', name: 'Teh Pucuk Harum 350 ml' },
];

test('sidik jari int8 → base64 → kembali hampir sama (cosine > 0,998) dan panjangnya 384 byte', () => {
  const v = vec(3);
  const b64 = visualVectorToBase64(v);
  assert.equal(Buffer.from(b64, 'base64').length, DIMENSIONS);
  assert.deepEqual(new Int8Array(Buffer.from(b64, 'base64')), quantizeVisualVector(v));
  assert.ok(visualCosine(v, visualVectorFromBase64(b64)) > .998);
  assert.equal(visualVectorFromBase64('AAAA'), null);
  assert.equal(visualVectorFromBase64(''), null);
});

test('pencarian: skor barang = foto terbaiknya; satu foto dipakai dua barang; barang tidak aktif diabaikan', () => {
  const q = vec(1);
  const refs = [
    { products: ['mint'], vector: near(q, vec(2), .7) },
    { products: ['mint'], vector: near(q, vec(4), .9) },
    { products: ['kopi', 'teh'], vector: near(q, vec(5), .6) },
    { products: ['lemon'], vector: null },
  ];
  const scores = searchVisualIndex(q, refs, new Set(['mint', 'kopi']));
  assert.ok(Math.abs(scores.get('mint') - .9) < 1e-3);
  assert.ok(Math.abs(scores.get('kopi') - .6) < 1e-3);
  assert.equal(scores.has('teh'), false);
  assert.equal(scores.has('lemon'), false);
});

test('tanpa tulisan: kandidat dari gambar saja; di bawah ambang tampil = tidak ada saran', () => {
  const strong = rankVisualCandidates({ products, scores: new Map([['kopi', .78], ['teh', .70], ['mint', .74]]) });
  assert.deepEqual(strong.choices.map(c => c.productId), ['kopi', 'mint']);
  assert.equal(strong.sure, false); // selisih .04 < .05
  const clear = rankVisualCandidates({ products, scores: new Map([['kopi', .80], ['teh', .62]]) });
  assert.equal(clear.sure, true);
  assert.deepEqual(clear.choices.map(c => c.productId), ['kopi']);
  const weak = rankVisualCandidates({ products, scores: new Map([['kopi', VISUAL_RULES.show - .01]]) });
  assert.equal(weak.choices.length, 0);
});

test('tulisan varian yang bertentangan menyingkirkan foto yang lebih mirip; tulisan jelas memunculkan barang tanpa foto', () => {
  const result = rankVisualCandidates({ products, text: 'Selaras mint 75 g', scores: new Map([['lemon', .9], ['mint', .8]]) });
  assert.deepEqual(result.choices.map(c => c.productId), ['mint']);
  const noPhoto = rankVisualCandidates({ products, text: 'Kopi Kapal Api Special 165 g', scores: new Map() });
  assert.equal(noPhoto.choices[0]?.productId, 'kopi');
  assert.equal(noPhoto.choices[0]?.visualScore, null);
});

test('saran hanya muncul bila kandidat teratas sama dua bingkai berturut-turut (atau tulisan cocok kuat)', () => {
  const gate = createVisualStability(2);
  const frame = id => ({ choices: [{ productId: id }] });
  assert.equal(gate.accept(frame('kopi')), false);
  assert.equal(gate.accept(frame('teh')), false);
  assert.equal(gate.accept(frame('teh')), true);
  assert.equal(gate.accept({ choices: [] }), false);
  assert.equal(gate.accept(frame('teh')), false);
  assert.equal(gate.accept({ choices: [{ productId: 'mint', textStrong: true }] }), true);
});

test('cakupan katalog dari data server', () => {
  assert.deepEqual(visualCoverage({ products: 10, with_photo: 7, refs: [1, 2, 3, 4, 5, 6, 7, 8] }, 5),
    { products: 10, withPhoto: 7, withoutPhoto: 3, refs: 8, ready: 5, pending: 3 });
});

const shop = [
  { id: 'rendang', name: 'Indomie Goreng Rendang 91g' }, { id: 'ori', name: 'Indomie Goreng Original 85g' },
  { id: 'aqua6', name: 'Aqua Air Mineral 600 ml' }, { id: 'aqua15', name: 'Aqua Air Mineral 1500 ml' },
  { id: 'chitato', name: 'Chitato Sapi Panggang 68g' }, { id: 'pepsodent', name: 'Pepsodent Pencegah Gigi Berlubang 190g' },
  { id: 'kopi', name: 'Kopi Kapal Api Special Mix 25g' },
];

test('barang TANPA foto dikenali dari nama katalog: satu kata khas (merek) atau dua kata nama sudah cukup untuk saran', () => {
  const ids = text => rankVisualCandidates({ products: shop, text }).choices.map(c => c.productId);
  assert.deepEqual(ids('CHITATO'), ['chitato']);
  assert.deepEqual(ids('Pepsodent'), ['pepsodent']);
  assert.equal(ids('INDOMIE mi goreng rasa RENDANG')[0], 'rendang');
  assert.deepEqual(ids('AQUA').sort(), ['aqua15', 'aqua6']);
  assert.deepEqual(ids('AQUA 1500ml'), ['aqua15']);         // ukuran terbaca menyingkirkan yang lain
  assert.equal(ids('lndomie goreng rendang')[0], 'rendang'); // salah baca satu huruf
  assert.deepEqual(ids('mi instan air mineral'), []);       // hanya kata umum → tidak ada saran
  const named = rankVisualCandidates({ products: shop, text: 'CHITATO' }).choices[0];
  assert.equal(named.byName, true);
  assert.equal(named.visualScore, null);
});

test('saran dari nama tidak menimpa gambar: barang berfoto yang gambarnya jauh berbeda tidak disarankan dari kata lemah', () => {
  const far = rankVisualCandidates({ products: shop, text: 'CHITATO', scores: new Map([['chitato', .30]]) });
  assert.deepEqual(far.choices, []);
  // Tulisan "Pepsodent" menunjuk keluarga nama Pepsodent: gambar kopi yang mirip bukan barang ini.
  const both = rankVisualCandidates({ products: shop, text: 'Pepsodent', scores: new Map([['kopi', .8]]) });
  assert.deepEqual(both.choices.map(c => c.productId), ['pepsodent']);
});

// Kasus nyata 12 Des 2026: kemasan Good Day Freeze, OCR hanya membaca "GoedDay" (huruf bergaya), sidik jari foto baru 48/538.
const goodday = [
  { id: 'gdf', name: 'Good Day Freeze Hazelnut Macchiato 30 g' },
  { id: 'gdm', name: 'GOOD DAY FREEZE MOCAFRIO' },
  { id: 'gdc', name: 'Good Day Cappuccino dengan Coklat Granul 25 g' },
  { id: 'gdv', name: 'Good Day Vanilla Latte 20 g' },
  { id: 'gtd', name: 'GOOD TIME DOUBLE CHOC 26,5G' },
  { id: 'top', name: 'TOP WHITE COFFE 3in1' },
  { id: 'tong', name: 'Tong Tji Jasmine Tea Melati 4 Kantong' },
  { id: 'racik', name: 'Indofood Racik Bumbu Sayur Sop 20 g' },
];

test('tulisan merek menyingkirkan tebakan gambar dari merek lain (Good Day bukan Top White)', () => {
  const scores = new Map([['top', .58], ['tong', .57], ['racik', .56], ['gdv', .52]]);
  const read = rankVisualCandidates({ products: goodday, text: 'GoedDay) PEEL)', scores });
  const ids = read.choices.map(c => c.productId);
  assert.ok(!ids.some(id => ['top', 'tong', 'racik', 'gtd'].includes(id)), ids.join());
  assert.equal(ids[0], 'gdv');                       // anggota keluarga dengan gambar paling mirip lebih dulu
  assert.ok(ids.includes('gdf') && ids.includes('gdm'));
  // Kata lebih banyak terbaca → keluarga menyempit.
  assert.deepEqual(rankVisualCandidates({ products: goodday, text: 'Good Day Freeze', scores }).choices.map(c => c.productId).sort(), ['gdf', 'gdm']);
  assert.deepEqual(rankVisualCandidates({ products: goodday, text: 'Good Day Freeze HAZELNUT MACCHIATO', scores }).choices.map(c => c.productId), ['gdf']);
});

test('sidik jari foto belum lengkap: tebakan yang hanya dari gambar tidak ditampilkan', () => {
  const scores = new Map([['top', .62], ['tong', .58]]);
  assert.deepEqual(rankVisualCandidates({ products: goodday, scores, complete: false }).choices, []);
  assert.deepEqual(rankVisualCandidates({ products: goodday, scores, complete: true }).choices.map(c => c.productId), ['top', 'tong']);
  // Tulisan tetap bisa menyarankan selama indeks disiapkan.
  assert.ok(rankVisualCandidates({ products: goodday, scores, complete: false, text: 'Good Day Freeze' }).choices.length > 0);
});

test('saran dari nama saja perlu dua pembacaan tulisan yang berbeda (bacaan sama tidak dihitung dua kali)', () => {
  const gate = createVisualStability(2);
  const named = { choices: [{ productId: 'chitato', byName: true }] };
  assert.equal(gate.accept(named, 1), false);
  assert.equal(gate.accept(named, 1), false);
  assert.equal(gate.accept(named, 2), true);
});

test('"Nama lain di kemasan" ikut dicocokkan: tulisan kemasan yang berbeda dari nama barang tetap mengenali barangnya', () => {
  const catalog = [...shop, { id: 'tehbotol', name: 'Teh Manis Botol 350 ml', packaging_aliases: ['Sosro Teh Botol'] }];
  const ids = text => rankVisualCandidates({ products: catalog, text }).choices.map(c => c.productId);
  assert.deepEqual(ids('SOSRO'), ['tehbotol']);
  assert.deepEqual(rankVisualCandidates({ products: shop, text: 'SOSRO' }).choices, []);
});

test('saran dari gambar menunggu satu pembacaan tulisan sejak kandidat muncul', () => {
  const gate = createVisualStability(2);
  const seen = { choices: [{ productId: 'top', visualScore: .6 }] };
  assert.equal(gate.accept(seen, 3, false), false);     // muncul di bingkai tanpa pembacaan baru
  assert.equal(gate.waitingRead(3), true);
  assert.equal(gate.accept(seen, 3, false), false);     // 2 bingkai, tetapi tulisan belum dibaca
  assert.equal(gate.accept(seen, 4, true), true);       // tulisan sudah dibaca → boleh tampil
  const fresh = createVisualStability(2);
  assert.equal(fresh.accept(seen, 7, true), false);
  assert.equal(fresh.accept(seen, 7, false), true);     // bingkai pertama sudah ikut dibaca
  const noReader = createVisualStability(2);            // pembaca tulisan gagal dimuat → gambar tetap bisa menyarankan
  assert.equal(noReader.accept(seen, undefined), false);
  assert.equal(noReader.accept(seen, undefined), true);
});
