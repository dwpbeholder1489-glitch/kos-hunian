import test from 'node:test';
import assert from 'node:assert/strict';
import { financePeriod } from '../lib/finance-overview-period.mjs';
const now='2026-12-09';
const get=(mode,args={})=>financePeriod({mode,today:now,...args});
const span=(v)=>[v.from,v.to,v.compareMode];
test('all six period controls use correct civil dates and cut current week/month at today',()=>{
  assert.deepEqual(span(get('day',{date:'2026-12-01'})),['2026-12-01','2026-12-01','elapsed']);
  assert.deepEqual(span(get('week',{date:'2026-12-09'})),['2026-12-07','2026-12-09','week']);
  assert.deepEqual(span(get('week',{date:'2026-12-01'})),['2026-11-30','2026-12-06','week']);
  assert.deepEqual(span(get('month',{month:'2024-02'})),['2024-02-01','2024-02-29','calendar']);
  assert.deepEqual(span(get('quarter',{month:'2026-11'})),['2026-10-01','2026-11-30','quarter']);
  assert.deepEqual(span(get('year',{month:'2026-12'})),['2026-01-01','2026-12-09','year']);
  assert.deepEqual(span(get('custom',{customFrom:'2026-11-01',customTo:'2026-11-05'})),['2026-11-01','2026-11-05','elapsed']);
});
test('custom dates reject invalid, future and >401-day scopes',()=>{
  for(const [customFrom,customTo] of [['2026-02-30',now],['2026-12-10',now],['2024-01-01',now],[now,'2026-12-10']])assert.ok(get('custom',{customFrom,customTo}).error);
});
