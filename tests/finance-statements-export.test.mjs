import test from 'node:test';
import assert from 'node:assert/strict';
import {statementDerived,statementExport} from '../lib/finance-statements.mjs';
import {makePdf} from '../lib/pdfExport.js';
import {makeXlsx} from '../lib/xlsx.js';
test('statement export keeps ledger totals, actual zero, missing values, internal scope and separate CaLK',async()=>{
 const data={basis:'akrual_sederhana',current:statementDerived({revenue:477,cogs:123,gross_profit:354,net_income:0,assets:1000,current_assets:400,liabilities:450,current_liabilities:250,equity:550,cash:100,financing_cash:0}),prior:{revenue:100},equityMovements:[{key:'opening_equity',label:'Ekuitas pembukaan',amount:550}],notes:['Arus belum terklasifikasi.']};
 const meta={business:'Uji internal',from:'2026-01-01',to:'2026-01-31',branch:'Lokasi A',review:{status:'draft',profile:'sak_emkm',notes:{general:'Contoh pengungkapan tes'}},validation:{checks:[{label:'Neraca',status:'pass',difference:0}],reconciliation:{balance:{difference:0}}}};
 const report=statementExport(data,meta);
 assert.equal(data.current.noncurrent_assets,600);assert.equal(data.current.noncurrent_liabilities,200);
 assert.equal(statementDerived({assets:900}).noncurrent_assets,null);
 assert.deepEqual(report.sheets[0].rows.find(r=>r[0]==='Harga Pokok Penjualan').slice(1),[-123,null]);
 assert.deepEqual(report.sheets[0].rows.find(r=>r[0]==='Laba Bersih').slice(1),[0,null]);
 assert.ok(report.sheets[4].rows.some(r=>r.includes('Contoh pengungkapan tes')));
 assert.ok(report.subtitle.startsWith('Draft'));assert.ok(report.period.endsWith('Lokasi A'));
 assert.ok((await makePdf(report)).size>1500);assert.ok(makeXlsx(report.sheets).size>1800);
});
