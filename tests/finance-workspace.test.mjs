import test from 'node:test';
import assert from 'node:assert/strict';
import {deriveFinance,budgetRows,buildFinanceIntelligence,financeExport,knownNumber,formatFinanceNumber} from '../lib/finance-workspace.mjs';

test('real zero is not data missing; no ratio is invented when denominator is absent or zero',()=>{
  assert.equal(knownNumber('0'),0);
  assert.equal(knownNumber(false),null);
  assert.equal(formatFinanceNumber(null,'fcf'),'—');
  const d=deriveFinance({revenue:0,net_income:-10,current_assets:5,current_liabilities:null});
  assert.equal(d.net_margin,null);
  assert.equal(d.current_ratio,null);
  assert.equal(d.working_capital,undefined);
  const b=deriveFinance({revenue:100,net_income:18,current_assets:25,current_liabilities:30});
  assert.equal(b.net_margin,.18);
  assert.equal(b.working_capital,-5);
});
test('health score requires all dimensions and negative operational cash is not silently green',()=>{
  const empty=buildFinanceIntelligence({net_income:10});
  assert.equal(empty.health.score,null);
  assert.deepEqual(empty.insights,[]);
  const observed=buildFinanceIntelligence({revenue:100,net_income:7,gross_profit:12,assets:100,liabilities:35,operating_cash:-2,fcf:-10,current_assets:20,current_liabilities:10});
  assert.equal(observed.health.score,80);
  assert.ok(observed.insights.some(x=>x.key==='cash_gap'&&x.target==='cash'));
});
test('budgets never use nonexistent targets and reports retain scope and nulls',()=>{
  const b=budgetRows({aktif:true,pendapatan:{realisasi:0,target:100},biaya:{realisasi:50,anggaran:0}});
  assert.deepEqual(b,[{key:'revenue',label:'Target Pendapatan',actual:0,target:100}]);
  const e=financeExport({current:{revenue:0,fcf:null},prior:{},budget:b,notes:['kas belum diklasifikasi']},{from:'2026-12-01',to:'2026-12-09'},'Test','Gudang');
  const fcf=e.sheets[0].rows.find(row=>row[0]==='Free Cash Flow');
  assert.deepEqual(fcf.slice(1,3),[null,null]);
  assert.ok(e.sheets.some(s=>s.name==='Arus kas'));
  assert.match(e.period,/Gudang/);
});

test('overview ratios and operating cash reconcile with known and missing inputs',()=>{
  const common={revenue:1000,operating_profit:200,net_income:90,operating_cash:75,investing_cash:-50,financing_cash:15,opening_assets:450,assets:550,opening_equity:250,equity:350,current_liabilities:120,cash:240,liabilities:200};
  const m=deriveFinance(common);
  assert.equal(m.net_cash_change,40);
  assert.equal(m.operating_margin,.2);
  assert.equal(m.roa,.18);
  assert.equal(m.roe,.3);
  assert.equal(m.cash_ratio,2);
  assert.equal(m.asset_turnover,2);
  assert.equal(deriveFinance({...common,net_income:-20,opening_assets:null,investing_cash:null}).cash_conversion,null);
  assert.equal(deriveFinance({...common,opening_assets:null}).roa,null);
  assert.equal(deriveFinance({...common,investing_cash:null}).net_cash_change,null);
});
