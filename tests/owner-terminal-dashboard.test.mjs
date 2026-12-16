import test from 'node:test';
import assert from 'node:assert/strict';
import {chartPeriods,dashboardDefaults,dashboardPrefs,dateRange,financeCards,financeKpis,dashboardHref} from '../lib/owner-terminal-dashboard.mjs';

test('WIB dates, six allowed spans and equal previous window',()=>{
  const now=new Date('2026-12-15T18:05:00Z');
  assert.deepEqual(dateRange('1D',now),{period:'1D',today:'2026-12-16',yesterday:'2026-12-15',from:'2026-12-16',to:'2026-12-16',priorFrom:'2026-12-15',priorTo:'2026-12-15',size:1});
  for(const span of chartPeriods) {
    const r=dateRange(span,now);
    assert.equal(Date.parse(r.to)-Date.parse(r.from),Date.parse(r.priorTo)-Date.parse(r.priorFrom));
  }
  assert.equal(dateRange('RAW',now),null);
});
test('personal preferences cannot include invalid widget, duplicate data or account id',()=>{
  assert.deepEqual(dashboardPrefs(dashboardDefaults),dashboardDefaults);
  assert.equal(dashboardPrefs({...dashboardDefaults,widgets:['finance','chart']}),null);
  assert.equal(dashboardPrefs({...dashboardDefaults,widgets:['chart','chart']}),null);
  assert.equal(dashboardPrefs({...dashboardDefaults,owner_id:'different'}),null);
});
test('missing data is honest, incomplete HPP never represented as profit, and cash is independent',()=>{
  const range=dateRange('1D',new Date('2026-12-15T18:05:00Z'));
  const missing=financeCards(null,range,'2026-12-16T02:00:00Z');
  assert.equal(missing.length,9);assert(missing.every(x=>x.value===null));
  const report={basis:'akrual_sederhana',prior_from:range.priorFrom,prior_to:range.priorTo,current:{assets:500,liabilities:300,equity:200,cash:95,revenue:145,net_income:100,gross_profit:123,cash_in:90,cash_out:30,coverage:{no_cost_sales:2,cash_unclassified_count:0}},
    prior:{assets:100,liabilities:4,equity:50,coverage:{no_cost_sales:0}},
    statements:{balance:[{type:'aset',cls:'piutang',amount:77},{type:'kewajiban',cls:'utang_usaha',amount:123}]}};
  const cards=financeCards(report,range,'2026-12-16T02:00:00Z'), find=id=>cards.find(x=>x.id===id);
  assert.equal(find('equity').value,200);assert.equal(find('equity').previous,null);
  assert.equal(find('cash').value,95);assert.equal(find('net_income').value,null);
  assert.equal(find('gross_profit').value,null);assert.equal(find('receivables').value,77);
  assert.equal(find('payables').value,123);assert.equal(find('liabilities').polarity,'lower');
  assert.equal(financeKpis(cards,report,range).find(x=>x.id==='cashflow').value,60);
  assert.equal(find('revenue').href,'/finance?m=statements&report=income');
});
test('drill-down only navigates approved same-origin business routes',()=>{
  assert.equal(dashboardHref('/finance?m=statements&report=balance'),'/finance?m=statements&report=balance');
  for(const x of ['//another.invalid/finance','/other','/\\another.invalid','javascript:foo','/finance#fragment'])assert.equal(dashboardHref(x),null);
});
