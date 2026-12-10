import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { findGuides, popular, quickGuides, shortcuts, topics } from '../app/panduan/guide-data.mjs';

const page = readFileSync(new URL('../app/panduan/page.jsx', import.meta.url), 'utf8');
test('search recognises tasks, common spellings and phrases in Indonesian', () => {
  assert.equal(findGuides(quickGuides, 'cara ubah harga di Kasir')[0].id, 'ubah-harga-keranjang');
  assert.equal(findGuides(quickGuides, 'export PDF keranjang')[0].id, 'ekspor-keranjang');
  assert.equal(findGuides(quickGuides, 'transaksi pertama')[0].id, 'penjualan-pertama');
  assert.equal(findGuides(quickGuides, 'xqz TidakTersedia').length, 0);
  assert.equal(findGuides(quickGuides, '  ').length, 0);
});
test('preserve topic pointers and use stable aliases for the corrected Rekap', () => {
  const ids = new Set(quickGuides.map(x=>x.id));
  assert.equal(ids.size, quickGuides.length);
  for (const [,id] of popular) assert.ok(ids.has(id) || Object.values(shortcuts).includes(id));
  for (const [,group] of Object.entries(topics)) {
    assert.equal(group.steps.length,4);
    for (const [, ,id] of group.steps) assert.ok(ids.has(id) || /^langkah-\d+$/.test(id), id);
  }
  assert.equal(shortcuts[141],'baca-rekap-bisnis');
  assert.equal(shortcuts[142],'arsip-rekap-bisnis');
  assert.match(page, /href="#bagian-AN">Langkah 144–146/);
  assert.doesNotMatch(page, /href="#langkah-138">Baca rekap periode/);
});
test('Cashier visuals and demos stay in the Retail cashier module', async () => {
  const { kasirPath, kasirTopic, searchForTopic, relatedByTopic } = await import('../app/panduan/guide-data.mjs');
  const idx = quickGuides.map(item => ({ ...item, topic: kasirTopic(item) }));
  assert.equal(searchForTopic(idx, 'ekspor keranjang', 'ritel')[0].id, 'ekspor-keranjang');
  for (const topic of ['properti','jasa','kuliner','pendidikan']) {
    assert.equal(searchForTopic(idx, 'ekspor keranjang', topic).length, 0);
    assert.ok(relatedByTopic[topic].every(([,id]) => !kasirPath(id)));
  }
  const home = readFileSync(new URL('../app/panduan/GuideHome.jsx', import.meta.url), 'utf8');
  const cashier = readFileSync(new URL('../app/panduan/kasir/page.jsx', import.meta.url), 'utf8');
  assert.doesNotMatch(page, /<VisualGuide/);
  assert.match(home, /topic === "ritel" && <Link[^>]+href="\/panduan\/kasir"/);
  assert.match(cashier, /<VisualGuide\s*\/>/);
  assert.match(cashier, /href="\/panduan\/demo-kasir"/);
  assert.equal(kasirPath('langkah-26'), '/panduan/kasir#panduan-kasir-lengkap');
});

test('industry search does not mix sector articles but still returns general help', async () => {
  const { searchForTopic, guideTopics } = await import('../app/panduan/guide-data.mjs');
  const index = [
    {id:'langkah-54',title:'Booking kamar',section:'H'},
    {id:'langkah-67',title:'Dapur: pesanan meja',section:'M',step:67},
    {id:'program-pendidikan',title:'Siapkan program pendidikan'},
    {id:'langkah-119',title:'Neraca saldo',section:'AE'},
    {id:'langkah-144',title:'Aktifkan notifikasi',section:'AN'},
  ].map(item=>({...item,topics:guideTopics(item)}));
  assert.equal(searchForTopic(index,'booking kamar','ritel').length,0);
  assert.equal(searchForTopic(index,'booking kamar','properti').length,1);
  assert.equal(searchForTopic(index,'dapur','jasa').length,0);
  assert.equal(searchForTopic(index,'dapur','kuliner').length,1);
  assert.equal(searchForTopic(index,'program pendidikan','properti').length,0);
  assert.equal(searchForTopic(index,'program pendidikan','pendidikan').length,1);
  assert.equal(searchForTopic(index,'notifikasi','kuliner').length,1);
});
