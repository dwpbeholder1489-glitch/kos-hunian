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
