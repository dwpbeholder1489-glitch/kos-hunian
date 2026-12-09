import test from 'node:test';
import assert from 'node:assert/strict';
import {buildFinanceIntelligence as intelligence,normalizeIntelligenceSettings,completedMonthlyStatistics} from '../lib/finance-intelligence.mjs';
import {deriveFinance} from '../lib/finance-workspace.mjs';
import {buildPerformance} from '../lib/finance-performance.mjs';
import {buildBudgetForecast} from '../lib/finance-budgeting.mjs';

const from='2026-06-01',to='2026-06-30';
const prior_from='2026-05-01',prior_to='2026-05-31';
const current={revenue:800,cogs:520,gross_profit:280,net_income:4,cash:80,operating_expense:184,coverage:{no_cost_sales:0}};
const prior={revenue:1000,cogs:600,gross_profit:400,net_income:30,cash:100,operating_expense:200,coverage:{no_cost_sales:0}};
const data=()=>({from,to,prior_from,prior_to,branch_id:null,current:deriveFinance(current),prior:deriveFinance(prior),coverage:{no_cost_sales:0}});
const ids=(report,layer)=>report[layer].map(row=>row.id);
const get=(report,id)=>['descriptive','diagnostic','predictive','prescriptive'].flatMap(k=>report[k]).find(r=>r.id===id);

test('calendar-comparable months may have different day counts; reuse actual performance to express points, not relative %',()=>{
  const overview=data();
  const performance=buildPerformance({data:overview,from,to});
  const report=intelligence({overview,performance,from,to});
  assert.equal(report.coverage.comparable,true);
  assert.equal(get(report,'gross-margin-drop').delta,-5);
  assert.equal(get(report,'gross-margin-drop').deltaUnit,'pp');
  assert.equal(get(report,'gross-margin-drop').impact,null);
  assert.equal(get(report,'opex-share-increase').delta,3);
  assert.equal(get(report,'opex-share-increase').impact,null); // actual OPEX fell despite its higher share
  assert.equal(get(report,'revenue-decline').changePct,-20);
  assert.deepEqual(ids(report,'predictive'),[]);
  assert.match(report.coverage.reasons.forecast,/Tidak dilakukan ekstrapolasi/);
});

test('missing HPP suppresses misleading current profit and margins with explicit reason, not zero',()=>{
  const overview=data();
  overview.current.coverage={no_cost_sales:3};
  const report=intelligence({overview,performance:buildPerformance({data:overview,from,to}),from,to});
  assert.equal(report.coverage.profitKnown,false);
  assert.equal(get(report,'missing-hpp').value,3);
  assert.equal(get(report,'gross-margin-drop'),undefined);
  assert.equal(get(report,'posted-net_income'),undefined);
  assert.equal(get(report,'posted-revenue').value,800);
});

test('unknown and dissimilar comparison windows withhold comparative alerts',()=>{
  const overview={...data(),prior_to:'2026-05-03'};
  const report=intelligence({overview,from,to});
  assert.equal(report.coverage.comparable,false);
  assert.equal(get(report,'posted-revenue').prior,null);
  assert.equal(get(report,'revenue-decline'),undefined);
  assert.equal(get(report,'gross-margin-drop'),undefined);
});

test('liquidity uses only the strict working-capital result and rejects stale branch/range input',()=>{
  const overview=data();
  overview.current.current_ratio=.1;
  let report=intelligence({overview,from,to});
  assert.equal(get(report,'liquidity-review'),undefined);
  report=intelligence({overview,from,to,workingCapital:{from,to,branch_id:'wrong',metrics:{current_ratio:.1}}});
  assert.equal(get(report,'liquidity-review'),undefined);
  report=intelligence({overview,from,to,workingCapital:{from,to,branch_id:null,metrics:{current_ratio:.75}}});
  assert.equal(get(report,'liquidity-review').value,.75);
  assert.equal(get(report,'liquidity-review').unit,'ratio');
});

test('anggaran advice uses only verified variance; a draft or partial comparison is not actionable',()=>{
  const overview=data();
  const budget={from,to,branch_id:null,totals:{budget:{opex:150},actual:{opex:184},variance:{opex:-34}},
    coverage:{partial_selection:false,branch_gaps:false},groups:[{category_id:'verified',kind:'opex',label:'Listrik',variance:-27}]};
  const report=intelligence({overview,budget,from,to});
  const card=get(report,'approved-opex-overrun');
  assert.equal(card.delta,-34);
  assert.equal(card.impact,34);
  assert.match(card.summary,/Listrik/);
  assert.doesNotMatch(card.impactLabel,/penghematan/);
  assert.equal(get(intelligence({overview,from,to,budget:{...budget,coverage:{partial_selection:true}}}),'approved-opex-overrun'),undefined);
  assert.equal(get(intelligence({overview,from,to,budget:{...budget,totals:{...budget.totals,variance:{opex:null}}}}),'approved-opex-overrun'),undefined);
});

test('scenario card accepts existing forecast output and never promotes isolated manual rows',()=>{
  const hist=(month,revenue)=>({month,revenue,cogs:revenue/2,operating_expense:120,
    depreciation:0,amortization:0,interest:0,tax:0,capex:0,operating_cash:120,
    other_income:0,other_expense:0,journal_count:2,coverage:{no_cost_sales:0}});
  const forecast=buildBudgetForecast({history:[hist('2026-03',600),hist('2026-04',800),hist('2026-05',900)],anchor:'2026-06'});
  assert.ok(forecast.rows.length);
  const report=intelligence({overview:data(),from,to,forecast});
  assert.equal(get(report,'provided-forecast').value,forecast.rows[0].revenue);
  assert.equal(get(report,'provided-forecast').confidence,'projected');
  assert.deepEqual(ids(intelligence({overview:data(),from,to,forecast:{rows:[{month:'2026-06',revenue:450}],sliding:{historyMonthCount:0},
    manualScenarioRows:{moderate:[{revenue:450}]},method:'Skenario'}}),'predictive'),[]);
  assert.deepEqual(ids(intelligence({overview:data(),from,to,forecast:{ready:true,complete:false,minimum:-300}}),'predictive'),[]);
});

test('only complete attributed rankings identify a gross opportunity; no synthetic net or savings',()=>{
  const segments={dimension:'product',next_offset:null,coverage:{allocation_eligible:true},rows:[
    {key:'product:1',label:'Produk terbukti',gross_profit:100,revenue:200,attribution:'attributed',unknown_cost:false},
    {key:'unassigned',label:'Tidak dikenal',gross_profit:500,revenue:800,attribution:'unassigned',unknown_cost:true},
  ]};
  const report=intelligence({overview:data(),from,to,segments});
  assert.equal(get(report,'verified-gross-opportunity').value,100);
  assert.equal(get(report,'verified-gross-opportunity').impact,null);
  assert.match(get(report,'verified-gross-opportunity').summary,/bukan laba bersih/);
  assert.equal(get(intelligence({overview:data(),from,to,segments:{...segments,next_offset:30}}),'verified-gross-opportunity'),undefined);
});

test('settings use known units, bounded overrides, and do not fill missing source data',()=>{
  assert.deepEqual(normalizeIntelligenceSettings({marginDeclinePp:-1,opexShareIncreasePp:'4',minLiquidityRatio:0,revenueDeclinePct:200}),
    {marginDeclinePp:2,opexShareIncreasePp:4,minLiquidityRatio:1,revenueDeclinePct:10});
  const report=intelligence({overview:data(),from,to,settings:{marginDeclinePp:6,opexShareIncreasePp:4}});
  assert.equal(get(report,'gross-margin-drop'),undefined);
  assert.equal(get(report,'opex-share-increase'),undefined);
  assert.deepEqual(ids(intelligence({from,to,settings:{minLiquidityRatio:5}}),'prescriptive'),[]);
});

test('monthly statistics require complete consecutive months and do not infer cause',()=>{
 const list=[100,105,115,120,130,200].map((revenue,i)=>{
  const from=String(2026)+'-0'+(i+1)+'-01',to=new Date(Date.UTC(2026,i+1,0)).toISOString().slice(0,10);
  return {from,to,journal_count:10,revenue,operating_expense:revenue*2};
 });
 const valid=completedMonthlyStatistics(list,'2026-06-30');
 assert.equal(valid.anomaly.month,'2026-06');assert.equal(valid.correlation.r,1);assert.equal(valid.correlation.samples,5);
 assert.equal(completedMonthlyStatistics(list,'2026-06-29').correlation,null);
 assert.equal(completedMonthlyStatistics(list.filter((_,i)=>i!==3),'2026-06-30').anomaly,null);
 assert.deepEqual(completedMonthlyStatistics([],'2026-06-30'),{});
});
