import assert from 'node:assert/strict';
import { readQuantity, readPrice } from '../lib/stockSuggestion.mjs';

// Rumus Saran Belanja diuji di tests/buy-plan.test.mjs; berkas ini hanya pembaca isian jumlah & harga.
assert.equal(readQuantity('2,125'), 2.125);
assert.equal(readQuantity('2,1259'), null);
assert.equal(readPrice('1250,25'), 1250.25);
assert.equal(readPrice(''), null);
console.log('Pembaca jumlah & harga lulus.');
