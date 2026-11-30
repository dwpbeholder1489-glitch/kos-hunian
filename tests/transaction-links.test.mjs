import { strict as assert } from 'node:assert';
import test from 'node:test';
import { appendTransactionLinks, customerTransactionUrl, staffTransactionPath, transactionLoginReturn, validTransactionToken } from '../lib/transactionLinks.js';

const id = '8d4c0c1f-541a-4cfa-93fe-94ac389887f6';
const path = `/transaksi/staf?jenis=order&id=${id}`;

test('staff login restores only a recognized transaction path', () => {
  assert.equal(transactionLoginReturn(path), path);
  assert.equal(transactionLoginReturn(path + '&next=https://other.example'), path);
  for (const unsafe of ['//other.example', 'https://other.example' + path, '/masuk?lanjut=' + path, '/transaksi/staf?jenis=unknown&id=' + id, '/transaksi/staf?jenis=order&id=../../admin']) {
    assert.equal(transactionLoginReturn(unsafe), null);
  }
  assert.equal(staffTransactionPath('invoice',id), `/transaksi/staf?jenis=invoice&id=${id}`);
});

test('customer credentials stay in the URL fragment and separate from staff links', () => {
  const token = 'a'.repeat(64);
  const url = new URL(customerTransactionUrl('https://prasara.example',token));
  assert.equal(url.pathname,'/transaksi/pelanggan');
  assert.equal(url.search,'');
  assert.equal(url.hash,'#'+token);
  assert.equal(validTransactionToken(token),true);
  assert.equal(validTransactionToken(id),false);
  assert.equal(transactionLoginReturn(url.href),null);
  assert.equal(appendTransactionLinks('Pesanan', [url.href]), 'Pesanan\n\nLihat detail transaksi: ' + url.href);
});
