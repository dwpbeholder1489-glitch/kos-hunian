import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PDFDocument } from 'pdf-lib';
import { createKasirCartShare, kasirCartShareText, makeKasirCartPdf, shareKasirCart } from '../lib/kasir-cart-share.mjs';

const create = (patch = {}) => createKasirCartShare({
  business: 'TOKO UJI',
  lines: [
    { name: 'Barang\nHijau', unit: 'pak', qty: 2, price: 4000, cost: 'RAHASIA 1', product_id: 'RAHASIA 2' },
    { name: 'Barang Biru', unit: 'kg', qty: 1.25, price: 8000, hpp: 'RAHASIA 3', serials: 'RAHASIA 4' },
  ],
  subtotal: 18000, promo: 1000, discount: 2000, total: 15000, ...patch,
});

test('export uses the actual sales quantities, and never serializes cost, customer, notes, IDs or serials', () => {
  const data = create({ customer: 'RAHASIA 5', note: 'RAHASIA 6' });
  assert.deepEqual(data.rows, [['Barang Hijau', 2, 'pak', 4000, 8000], ['Barang Biru', 1.25, 'kg', 8000, 10000]]);
  assert.doesNotMatch(JSON.stringify(data), /RAHASIA/);
  assert.match(kasirCartShareText(data), /2 pak.*Rp 8\.000/);
  assert.match(kasirCartShareText(data), /1,25 kg.*Rp 10\.000/);
  assert.match(kasirCartShareText(data), /Total belanja: Rp 15\.000/);
  assert.match(kasirCartShareText(data), /Bukan bukti pembayaran/);
  assert.match(kasirCartShareText(create({ estimated: true })), /Perkiraan harga/);
});

test('native sharing, abort without copying, clipboard fallback and selectable-text fallback', async () => {
  const data = create();
  let payload;
  assert.equal(await shareKasirCart(data, { share: async p => { payload = p; } }), 'shared');
  assert.equal(payload.text, kasirCartShareText(data));
  const abort = async () => { throw new DOMException('Cancelled', 'AbortError'); };
  assert.equal(await shareKasirCart(data, { share: abort, clipboard: { writeText: () => assert.fail('Do not copy after cancellation') } }), 'cancelled');
  assert.equal(await shareKasirCart(data, { clipboard: { writeText: async text => assert.equal(text, payload.text) } }), 'copied');
  assert.equal(await shareKasirCart(data, {}), 'manual');
});

test('PDF exports an actual portrait document', async () => {
  const blob = await makeKasirCartPdf(create());
  assert.equal(blob.type, 'application/pdf');
  const doc = await PDFDocument.load(await blob.arrayBuffer());
  assert.equal(doc.getTitle(), 'Ringkasan keranjang');
  const [page] = doc.getPages();
  assert.ok(page.getHeight() > page.getWidth());
});
