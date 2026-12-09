import test from 'node:test';
import assert from 'node:assert/strict';
import { parseVoiceSale, voiceSaleChoices, readVoiceResults, joinVoiceParts } from '../lib/kasir-voice.mjs';

const products = [
  {id:'red', name:'Kecap Manis Sedaap Original 77 g (Merah)', base_unit:'pcs'},
  {id:'green', name:'Kecap Manis Sedaap Spesial 77 g (Hijau)', base_unit:'pcs'},
  {id:'mango', name:'Marimas Mangga', base_unit:'pcs'},
  {id:'cup', name:'Mie Sedaap Cup Ayam Jerit', base_unit:'cup'},
  {id:'disabled', name:'Marimas Mangga', base_unit:'pcs', active:false},
];
const units = [
  {product_id:'red',name:'pcs',qty:1}, {product_id:'red',name:'dus',qty:48},
  {product_id:'green',name:'pcs',qty:1}, {product_id:'mango',name:'rtg',qty:10},
  {product_id:'mango',name:'pcs',qty:1}, {product_id:'cup',name:'cup',qty:1},
];
const choices = phrase => voiceSaleChoices(parseVoiceSale(phrase), products, units);

test('Satuan dan jumlah Indonesia dipahami sebelum atau sesudah nama', () => {
  assert.equal(parseVoiceSale('Tolong tambah dua renteng Marimas Mangga.').qty, 2);
  assert.equal(parseVoiceSale('Marimas Mangga dua puluh tiga renteng').qty, 23);
  assert.equal(parseVoiceSale('Kecap 3pcs').unit, 'pcs');
  assert.equal(choices('Marimas Mangga 2 renceng').choices[0].unit.name, 'rtg');
});

test('Produk tersaring unik tanpa menebak, termasuk variasi ejaan', () => {
  const result = choices('kecap sedap merah tiga pcs');
  assert.equal(result.kind, 'unique');
  assert.equal(result.choices[0].product.id, 'red');
  assert.equal(choices('Mi Sedap Cup Ayam Jerit 2 pcs').choices[0].unit.name, 'cup');
});

test('Nama ambigu tidak ditambahkan otomatis, bahkan jika hanya satu unit cocok', () => {
  assert.equal(choices('kecap tiga pcs').kind, 'choose');
  assert.equal(choices('kecap tiga pcs').choices.length, 2);
  assert.equal(choices('kecap dua dus').kind, 'choose');
  assert.equal(choices('kecap dua dus').choices.length, 1);
});

test('Satuan berbeda, varian tidak ada, atau perintah tidak lengkap tidak ditebak', () => {
  assert.equal(choices('kecap merah tiga renteng').kind, 'unit');
  assert.equal(choices('kecap ungu tiga pcs').kind, 'unknown');
  for (const sample of ['bayar tunai', 'kecap', 'kecap 0 pcs', 'kecap 1000 pcs', 'kecap 1,5 pcs', 'kecap 3', 'kecap 3 pcs gula 2 pcs', 'tiga pcs kecap dua dus']) {
    assert.equal(parseVoiceSale(sample), null, sample);
  }
});

test('Jumlah berat yang jadi bagian nama bukan jumlah pesanan', () => {
  const cmd = parseVoiceSale('Kecap Sedaap 77g merah 3 pcs');
  assert.equal(cmd.qty, 3);
  assert.match(cmd.query, /77g/);
});

test('Pecahan suara hanya digabung dan ditafsirkan setelah akhir yang lengkap', () => {
  const r = (transcript, isFinal) => Object.assign([{transcript}], {isFinal});
  const first = readVoiceResults([r('Kecap Sedap.',true), r('merah tiga',false)]);
  assert.deepEqual(first,{final:'Kecap Sedap', display:'Kecap Sedap merah tiga',hasInterim:true});
  assert.equal(parseVoiceSale(first.final),null);
  const full = readVoiceResults([r('Kecap Sedap.',true),r('merah tiga',true),r('p c s.',true)]);
  assert.equal(parseVoiceSale(full.final).qty,3);
  assert.equal(choices(full.final).choices[0].product.id,'red');
  assert.equal(choices(joinVoiceParts('Kecap sedap','merah tiga pcs')).kind,'unique');
  assert.equal(choices(joinVoiceParts('Kecap','tiga pcs')).kind,'choose');
});
