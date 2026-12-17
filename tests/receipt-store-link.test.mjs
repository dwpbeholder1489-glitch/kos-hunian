import test from 'node:test';
import assert from 'node:assert/strict';
import { receiptStoreUrl, receiptStoreCopy } from '../lib/receipt-store-link.mjs';
import { qrMatrix } from '../lib/qr.js';

const origin = 'https://prasara-id.vercel.app';
const owner = '5bd4ae9c-7a49-48f8-a786-6336939a42b7';
const page = { live: true, slug: 'toko-subur' };

test('Toko Subur receipt QR and footer point to the catalog', () => {
  const url = receiptStoreUrl(origin, owner, page);
  assert.equal(url, origin + '/b/toko-subur?tampilan=katalog');
  assert.equal(receiptStoreCopy(url).title, 'Belanja Lagi');
  assert.match(receiptStoreCopy(url).hint, /katalog/);
  assert.ok(qrMatrix(url).length >= 21);
});
test('other workspaces keep their general portal footer', () => {
  const url = receiptStoreUrl(origin, 'other', { live: true, slug: 'usaha-lain' });
  assert.equal(url, origin + '/b/usaha-lain');
  assert.equal(receiptStoreCopy(url).title, 'Portal Bisnis');
});
test('no promotional link for unpublished or missing portals', () => {
  for (const p of [null, { ...page, live: false }, {live: true}]) {
    assert.equal(receiptStoreUrl(origin, owner, p), '');
  }
});
