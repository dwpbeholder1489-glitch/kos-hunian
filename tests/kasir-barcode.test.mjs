import assert from 'node:assert/strict';
import test from 'node:test';
import { createCameraBarcodeGate, lookupKasirBarcode } from '../lib/kasir-barcode.mjs';

const product = { id: 'coklat', sku: 'stok-1' };
const other = { id: 'wafer', sku: 'ALIAS' };
const unit = { product_id: product.id, name: 'Dus', barcode: '036000291452', codes: ['Alias'] };
const orphan = { product_id: 'inactive', barcode: 'Alias' };
const catalog = { products: [product, other], units: [orphan, unit] };

test('barcode utama, barcode tambahan dan SKU memiliki hasil yang konsisten', () => {
  for (const code of ['036000291452', '0036000291452', ' Alias ']) {
    assert.deepEqual(lookupKasirBarcode(catalog, code), { product, unit });
  }
  assert.deepEqual(lookupKasirBarcode(catalog, 'STOK-1'), { product, unit: null });
  assert.equal(lookupKasirBarcode(catalog, '0036000291453'), null);
});

test('barcode ambigu ditolak pada setiap urutan satuan', () => {
  const duplicate = { product_id: other.id, name: 'Pcs', barcode: '0036000291452', codes: ['ALIAS'] };
  for (const units of [[unit, duplicate], [duplicate, unit]]) {
    for (const code of ['alias', '036000291452', '0036000291452']) {
      assert.deepEqual(lookupKasirBarcode({ ...catalog, units }, code), { reason: 'duplikat' });
    }
  }
});

test('kamera mengabaikan label yang masih terlihat dan bisa memindai ulang setelah diangkat', () => {
  const gate = createCameraBarcodeGate();
  assert.equal(gate('036000291452', 0), true);
  assert.equal(gate('0036000291452', 9000), false);
  for (const ms of [9100, 9300, 9500, 9700, 9900]) assert.equal(gate(null, ms), false);
  assert.equal(gate('036000291452', 10000), false);
  for (const ms of [10100, 10500, 10900, 11300, 11700]) assert.equal(gate(null, ms), false);
  assert.equal(gate('036000291452', 11800), true);
  assert.equal(gate('barang-lain', 11900), true);
  assert.equal(gate('036000291452', 12000), true);
});
