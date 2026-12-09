import test from 'node:test';
import assert from 'node:assert/strict';
import {buildPerformance,periodShift,performanceExport,PERFORMANCE_VIEWS} from '../lib/finance-performance.mjs';
const prior={from:'2026-11-01',to:'2026-11-09',revenue:900000,cogs:500000,gross_profit:400000,operating_expense:150000,operating_profit:240000,net_income:190000,ebit:240000,ebitda:250000,depreciation:10000,amortization:0,other_income:0,other_expense:0,interest:10000,tax:40000,opening_assets:500000,assets:600000};
const current={...prior,from:'2026-12-01',to:'2026-12-09',revenue:1000000,cogs:600000,operating_expense:200000,depreciation:50000,operating_profit:150000,net_income:100000,ebit:150000,ebitda:200000,opening_assets:600000,assets:800000,opening_equity:400000,equity:600000};
const expected={
 revenue:1000000,cogs:600000,opex:200000,gross_profit:400000,net_profit:100000,ebit:150000,ebitda:200000,
 gross_margin:40,operating_margin:15,net_margin:10,ebitda_margin:20,
 operating_expense_ratio:20,cost_income_ratio:85,inventory_turnover:3,fixed_asset_turnover:2.5,
 total_asset_turnover:1000000/700000,roa:100000/700000*100,roe:20,
 roi:25,roic:16,wacc:9.6,contribution_margin:30,contribution_profit:300000,bep:500000,ltv:90000,cac:10000,
};
const balances={opening:{inventory:100000,fixed_assets:300000,invested_capital:700000},closing:{inventory:300000,fixed_assets:500000,invested_capital:800000}};
const parameters={taxRate:20,costEquity:12,equityWeight:60,costDebt:7.5,investmentGain:25000,investmentCost:100000,variableCost:700000,fixedCost:150000,averageOrderValue:50000,purchasesPerCustomer:3,lifespan:2,acquisitionCost:50000,newCustomers:5};
const report=(o={})=>buildPerformance({data:{current,prior,series:[]},balances,parameters,from:'2026-12-01',to:'2026-12-09',mom:prior,yoy:{...prior,revenue:500000},...o});
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-9,a+' vs '+b);
test('sembilan layar memiliki kunci unik, rumus dengan satuan yang tepat dan EVA disetarakan periode',()=>{
 assert.equal(new Set(PERFORMANCE_VIEWS.map(x=>x[0])).size,10);
 const d=report();for(const [k,v] of Object.entries(expected))near(d.metrics[k],v);
 near(d.metrics.eva,120000-750000*(Math.pow(1.096,9/365)-1));
 assert.equal(d.basis.roi,'configured');assert.equal(d.basis.roa,'actual');
 near(d.comparison.mom.revenue,100000/900000*100);near(d.comparison.yoy.revenue,100);
 near(d.comparison.mom.gross_margin,40-400000/900000*100);
 near(d.factors.reduce((s,x)=>s+x.amount,0),current.net_income-prior.net_income);
});
test('HPP kosong menahan rasio berbasis laba, bukan menghapus nominal jurnal atau mengarang penyebut',()=>{
 const r=report({data:{current:{...current,coverage:{no_cost_sales:'1'}},prior}});
 assert.equal(r.metrics.gross_profit,400000);assert.equal(r.metrics.gross_margin,null);
 assert.equal(r.metrics.inventory_turnover,null);assert.equal(r.metrics.roa,null);
 assert.equal(r.metrics.contribution_margin,30);assert.equal(r.basis.contribution_margin,'configured');
 assert.equal(r.metrics.operating_expense_ratio,20);assert.match(r.reasons.net_profit,/tanpa HPP/);
 assert.equal(r.comparison.mom.net_profit,null);assert.equal(r.signals[0].key,'cogs');
});
test('absen dan penyebut nol, rugi, bobot di luar rentang, dan pelanggan pecahan tidak dipalsukan',()=>{
 const r=report({data:{current:{revenue:0,net_income:-100,opening_equity:-30,equity:-10},prior},balances:null,parameters:{investmentCost:'0',investmentGain:99,costDebt:5,costEquity:10,equityWeight:110,taxRate:20,newCustomers:1.2,acquisitionCost:100}});
 for(const k of ['gross_margin','roa','roe','roi','wacc','eva','bep','cac','inventory_turnover','fixed_asset_turnover'])assert.equal(r.metrics[k],null,k);
 assert.ok(r.signals.some(x=>x.key==='net_profit'));
 assert.equal(report({parameters:null}).metrics.wacc,null);
});
test('MoM bulanan, YTD lintas tahun, dan pemetaan akhir bulan',()=>{
 assert.deepEqual(periodShift('2026-12-01','2026-12-09',-1,{monthly:true}),{from:'2026-11-01',to:'2026-11-09'});
 assert.deepEqual(periodShift('2024-03-01','2024-03-31',-1,{monthly:true}),{from:'2024-02-01',to:'2024-02-29'});
 assert.deepEqual(periodShift('2026-01-01','2026-12-09',-12),{from:'2025-01-01',to:'2025-12-09'});
 assert.equal(periodShift('2026-03-28','2026-04-05',-1),null);
 assert.equal(periodShift('2026-12-01',null,-1),null);
});
test('ekspor menandai skenario, saldo kosong dan grup terpilih tanpa alokasi skenario sebagai aktual',()=>{
 const ex=performanceExport(report(),null,{dimension:'product',rows:[{label:'Barang A',revenue:100,cogs:20,gross_profit:80,gross_margin:80,scenario_profit:4}]},[],{from:'2026-12-01',to:'2026-12-09'},'Uji','Cabang');
 assert.ok(ex.sheets[0].rows.find(x=>x[0]==='ROI')[3].includes('bukan data aktual'));
 assert.equal(ex.sheets.find(x=>x.name==='Segmen terpilih').rows[0][4],80);
});

