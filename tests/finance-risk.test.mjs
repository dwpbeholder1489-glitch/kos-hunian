import test from 'node:test';
import assert from 'node:assert/strict';
import {DEFAULT_HEALTH_CONFIG,buildRiskHealth,normalizeHealthConfig,riskPriority,stressRisk,financeRiskExport,RISK_VIEWS} from '../lib/finance-risk.mjs';
const from='2026-11-01',to='2026-11-30';
const current={revenue:1000,cogs:500,operating_expense:200,depreciation:20,amortization:0,operating_profit:280,net_income:170,ebit:280,interest:40,assets:1000,liabilities:350,equity:650,operating_cash:150,fcf:100,cash:450,coverage:{no_cost_sales:0}};
const aging={receivables:{status:'available',total:100,buckets:[{key:'overdue_1_7',amount:5},{key:'not_due',amount:95},{key:'undated',amount:0}]},payables:{status:'available',total:200,buckets:[{key:'overdue',amount:25},{key:'next_7',amount:175}]},schedule:{status:'available',days:[{net:-600}]}};
const working={metrics:{current_ratio:2,quick_ratio:1.7,cash_ratio:1.2},balances:{average:{inventory:100}}};
const evidence={coverage:{customer_complete:true},metrics:{financing_debt:150,customer_concentration:40,supplier_concentration:60,dscr:null}};
const input={from,to,data:{current,prior:{revenue:1000,net_income:200,liabilities:250},series:[{...current,from,to,month:'2026-11-01'}]},aging,working,evidence};
test('morning health score has six weighted dimensions and does not call all obligations financing debt',()=>{
 assert.equal(new Set(RISK_VIEWS.map(x=>x[0])).size,10);
 const h=buildRiskHealth(input);assert.equal(h.score,100);
 assert.equal(h.metrics.debt_to_assets,35);assert.equal(h.metrics.debt_to_equity,350/650);
 assert.equal(h.metrics.interest_coverage,7);assert.equal(h.metrics.financing_debt,150);
 assert.equal(h.metrics.dscr,null);assert.match(h.reasons.dscr,/jadwal/i);
 assert.equal(h.metrics.cash_runway,null);assert.equal(h.metrics.inventory_turnover,5);
 assert.equal(h.trend[0].score,100);
});
test('weights normalize, bad thresholds withhold score, not a silent fall-back',()=>{
 const profile=structuredClone(DEFAULT_HEALTH_CONFIG);profile.liquidity={weight:'50',poor:'1',good:'3'};
 const r=buildRiskHealth({...input,config:profile});
 assert.equal(r.components[0].score,50);assert.ok(r.score<100&&r.score>50);
 profile.solvency.good=95;assert.equal(buildRiskHealth({...input,config:profile}).score,null);assert.deepEqual(normalizeHealthConfig(profile).errors,['solvency']);
});
test('aging with unverified due date and non-observed HPP withhold scoring and ROI-like metrics',()=>{
 const h=buildRiskHealth({...input,data:{current:{...current,coverage:{no_cost_sales:1}}},aging:{...aging,schedule:{ar_without_due_date:40,ar_overdue_excluded:0}}});
 assert.equal(h.metrics.overdue_share,null);assert.equal(h.metrics.net_margin,null);assert.equal(h.metrics.inventory_turnover,null);
 assert.equal(h.score,null);assert.equal(h.trend.length,0);
 assert.ok(h.warnings.some(x=>x.key==='missing_cost'));
});
test('alerts separate observed overdue from prospective cash shortage and risk matrix values are user-rated',()=>{
 const h=buildRiskHealth({...input,budget:{totals:{variance:{opex:-99}}},diagnostics:{items:[{key:'duplicate_posting',title:'Posting ganda',severity:'critical',detail:'Periksa jurnal',href:'/pembukuan'}]}});
 assert.equal(h.warnings.find(x=>x.key==='cash_shortfall').basis,'projected');
 assert.equal(h.warnings.find(x=>x.key==='cash_shortfall').impact,150);
 assert.equal(h.warnings.find(x=>x.key==='overdue_payable').basis,'identified');
 assert.equal(h.warnings.find(x=>x.key==='budget_opex').impact,99);
 assert.equal(h.warnings.find(x=>x.key==='duplicate_posting').basis,'identified');
 assert.deepEqual(riskPriority(3,5),{priority:15,label:'Sangat tinggi'});
 assert.equal(riskPriority(2,0).priority,null);
});
test('stress compounds exposure, uses entered collection and opening cash, and cannot infer missing data',()=>{
 const h=buildRiskHealth(input);
 const t=stressRisk({...input,health:h,stress:{revenueDrop:10,loseCustomer:true,downtimeDays:3,costIncrease:10,delayDays:15,delayAmount:100,openingCash:200}});
 assert.equal(Math.round(t.revenue),486);assert.equal(Math.round(t.operating_profit),-21);
 assert.equal(t.delayImpact,50);assert.equal(Math.round(t.fcf),-251);assert.equal(Math.round(t.cash),-51);assert.equal(t.active,true);
 assert.equal(stressRisk({...input,health:h,stress:{delayDays:15}}).fcf,null);
 assert.equal(stressRisk({...input,stress:{loseCustomer:true}}).revenue,null);
 assert.equal(stressRisk({...input,health:h,stress:{downtimeDays:31}}).revenue,null);
 assert.equal(stressRisk({...input,health:h,stress:{}}).active,false);
});
test('export labels stress test and partial inputs, rather than substituting zero or forecast risk',()=>{
 const h=buildRiskHealth({...input,aging:null}); const ex=financeRiskExport(h,{rows:[]},{active:false},{from,to,business:'Uji',branch:''});
 assert.equal(ex.sheets[0].rows.find(x=>x[0].includes('via piutang'))[3],null);
 assert.equal(ex.sheets[4].rows.length,0);
});

