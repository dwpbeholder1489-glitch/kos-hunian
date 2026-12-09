import test from 'node:test';
import assert from 'node:assert/strict';
import {buildBudgetForecast,budgetOverview,budgetingExport,moveMonth,BUDGET_VIEWS} from '../lib/finance-budgeting.mjs';
const row=(month,other={})=>({month,revenue:1000,cogs:400,operating_expense:200,other_income:0,other_expense:0,interest:20,
 depreciation:30,amortization:0,tax:70,operating_cash:290,capex:40,journal_count:9,...other});
const history=Array.from({length:6},(_,i)=>row(moveMonth('2026-12',i-6)));
const project=(o={})=>buildBudgetForecast({history,anchor:'2026-12',...o});
test('base reconciles EBITDA, net income, FCF and carries no implied opening balance',()=>{
 const {rows,history,scenarioRows}=project();
 assert.equal(new Set(BUDGET_VIEWS.map(x=>x[0])).size,10);
 assert.equal(history.length,6);
 assert.equal(rows[0].ebitda,400);assert.equal(rows[0].net_profit,280);assert.equal(rows[0].fcf,250);
 assert.equal(rows[0].cash,null);assert.equal(rows[0].working_capital,null);assert.equal(rows[0].funding,null);
 assert.equal(scenarioRows.optimistic[0].revenue,1100);assert.equal(scenarioRows.conservative[0].revenue,900);
 assert.equal(scenarioRows.optimistic[0].cogs,440);
 assert.ok(rows[0].low<rows[0].revenue&&rows[0].high>rows[0].revenue);
});
test('price is not quantity; payroll, branch and one-off capex change the correct month',()=>{
 const {rows}=project({assumptions:{pricePct:10,employees:2,salary:10,capex:100,branchOpex:20,branchRevenue:100}});
 assert.equal(rows[0].revenue,1200);
 assert.equal(rows[0].cogs,440);
 assert.equal(rows[0].opex,240);
 assert.equal(rows[0].capex,140);assert.equal(rows[1].capex,40);
 assert.ok(rows[0].fcf<rows[1].fcf);
});
test('credit delta references initial receivables rather than adding the whole receivable balance twice',()=>{
 const {rows}=project({currentCash:100,workingCapital:600,receivables:100,
   assumptions:{creditShare:62,creditDays:10,cashReserve:400}});
 assert.deepEqual([rows[0].credit_receivable,rows[0].working_capital,rows[0].fcf,rows[0].cash,rows[0].funding],[200,700,150,250,150]);
 const without=project({assumptions:{creditShare:62,creditDays:10}});
 assert.equal(without.rows[0].fcf,null);assert.equal(without.rows[0].working_capital,null);
 assert.deepEqual(project({assumptions:{creditShare:50}}).assumptionsErrors,['creditTerms']);
 assert.ok(project({assumptions:{employees:1}}).assumptionsErrors.includes('salary'));
});
test('partial, empty and HPP unavailable are not treated as zero',()=>{
 assert.equal(project({history:history.filter((_,i)=>i!==4)}).rows.length,0);
 const partial=history.map(x=>({...x,from:x.month+'-01',to:x.month+'-09'}));
 assert.equal(project({history:partial}).rows.length,0);
 const uncertain=history.map(r=>({...r,coverage:{no_cost_sales:1}})),r=project({history:uncertain}).rows[0];
 assert.equal(r.revenue,1000);assert.equal(r.cogs,null);assert.equal(r.net_profit,null);assert.equal(r.fcf,null);
 assert.equal(project({history:history.slice(-3)}).rows[0].low,null);
});
test('repeated annual season increases January estimate and cannot fill a missing month',()=>{
 const h=Array.from({length:24},(_,i)=>{let month=moveMonth('2026-01',i-24);return row(month,{revenue:month.endsWith('-01')?1800:1000})});
 const r=buildBudgetForecast({history:h,anchor:'2026-01'});
 assert.ok(r.rows[0].revenue>r.rows[1].revenue);
 assert.match(r.notes.find(x=>x.startsWith('Pola musiman')),/dua tahun/);
});
test('selisih, insight, and export do not invent comparison for partial or unapproved budget',()=>{
 const report=budgetOverview([{key:'opex',kind:'opex',label:'Biaya',planned:100,actual:125,reconciled:false},{key:'revenue',kind:'revenue',label:'Pendapatan',planned:200,actual:160,reconciled:true}]);
 assert.equal(report.rows[0].variance,null);assert.equal(report.rows[1].variance,-40);assert.equal(report.rows[1].percent,-20);
 assert.equal(report.insights.length,1);
 const ex=budgetingExport(report,project(),{from:'2026-12-01',to:'2026-12-09',business:'Uji',branch:''});
 assert.equal(ex.sheets[0].rows[0][4],null);assert.match(ex.sheets[1].name,/Proyeksi/);
});

test('basis manual terpisah dan tetap bisa disimulasikan tanpa menyisipkan riwayat palsu',()=>{
 const model=project({history:[],assumptions:{manualRevenue:1000,manualCogs:400,manualOpex:200,manualDepreciation:30,manualInterest:20,manualTaxRate:20,manualOperatingCash:290,manualCapex:40}});
 assert.equal(model.rows.length,0);assert.equal(model.history.length,0);
 assert.equal(model.manualScenarioRows.moderate[0].ebitda,400);
 assert.equal(model.manualScenarioRows.moderate[0].net_profit,280);
 assert.equal(model.manualScenarioRows.moderate[0].fcf,250);
});
