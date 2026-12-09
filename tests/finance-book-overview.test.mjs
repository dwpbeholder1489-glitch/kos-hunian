import test from 'node:test';
import assert from 'node:assert/strict';
import {bookChart,bookDelta} from '../lib/finance-book-overview.mjs';
import {deriveFinance,formatFinanceNumber} from '../lib/finance-workspace.mjs';

test('perbandingan tidak mengarang angka ketika data hilang atau pembanding nol',()=>{
 assert.equal(bookDelta(null,100),null);
 assert.equal(bookDelta(100,0),null);
 assert.equal(bookDelta(0,100),-1);
 assert.equal(bookDelta(-10,-20),.5);
 assert.equal(bookDelta('120','100'),.2);
});

test('grafik mempunyai baseline nol, titik laba negatif, dan celah untuk bulan tak diketahui',()=>{
 const chart=bookChart([
  {month:'2026-10-01',revenue:100,cogs:75,net_income:9},
  {month:'2026-11-01',revenue:0,cogs:null,net_income:null},
  {month:'2026-12-01',revenue:125,cogs:76,net_income:-26},
 ]);
 const [oct,nov,dec]=chart.points;
 const zero=chart.ticks.find(x=>x.v===0).y;
 assert.ok(oct.profitY < zero);
 assert.equal(nov.revenue.height,0);
 assert.equal(nov.cogs,null);
 assert.equal(nov.profitY,null);
 assert.ok(dec.profitY > zero);
 assert.equal((chart.profitLine.match(/M/g)??[]).length,2);
 assert.ok(!chart.profitLine.includes(' L'));
 assert.deepEqual(bookChart([{month:'2026-12-01'}]).points,[]);
});

test('aritmetika referensi dan rasio memakai pembuka serta penutup, bukan satu snapshot',()=>{
 const v={revenue:12500,cogs:7600,gross_profit:4900,operating_expense:2300,net_income:2600,assets:36800,liabilities:14200,equity:22600,operating_cash:3200,investing_cash:-1100,financing_cash:500};
 assert.equal(v.revenue-v.cogs-v.operating_expense,v.net_income);
 assert.equal(v.assets,v.liabilities+v.equity);
 const x=deriveFinance(v);
 assert.equal(x.net_cash_change,2600);
 assert.equal(x.gross_margin,.392);
 assert.equal(x.roa,null);
 assert.equal(x.roe,null);
 const open=deriveFinance({...v,opening_assets:30000,opening_equity:20000});
 assert.equal(open.roa,2600/33400);
 assert.equal(open.roe,2600/21300);
 assert.equal(formatFinanceNumber(null,'revenue'),'—');
 assert.notEqual(formatFinanceNumber(0,'revenue'),'—');
});
