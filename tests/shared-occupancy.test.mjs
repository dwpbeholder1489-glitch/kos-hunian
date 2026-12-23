import test from 'node:test';
import assert from 'node:assert/strict';
import { occupancyMaps, invoicePeople, equalShares, payerAmounts } from '../lib/sharedOccupancy.js';

test('room occupancy counts primary lease and companions without making a second lease',()=>{
  const c=[{id:'c',lease_id:'l',occupant_id:'b',left_on:null},{id:'d',lease_id:'l',occupant_id:'c',left_on:'2026-12-20'},{id:'e',lease_id:'closed',occupant_id:'d',left_on:null}];
  const {activeCompanionByOcc,companionsByLease}=occupancyMaps([{id:'l',status:'aktif'},{id:'closed',status:'selesai'}],c);
  assert.deepEqual([...activeCompanionByOcc.keys()],['b']);
  assert.equal(companionsByLease.get('l').length,2);
});
test('eligible bill members match date overlap, saved allocations survive room moves',()=>{
  const inv={occupant_id:'a',period_start:'2026-12-01',period_end:'2026-12-31'};
  const c=[{occupant_id:'b',joined_on:'2026-12-05',left_on:null},{occupant_id:'c',joined_on:'2027-01-01',left_on:null},{occupant_id:'d',joined_on:'2026-11-01',left_on:'2026-11-30'}];
  assert.deepEqual(invoicePeople(inv,c,[{occupant_id:'e'}]),['a','b','e']);
});
test('equal division maintains exact integer total',()=>{
  const s=equalShares(500001,['a','b']);
  assert.deepEqual(s,[{occupant_id:'a',amount:250001},{occupant_id:'b',amount:250000}]);
});
test('payment attribution preserves legacy main payer and separates pending/verified',()=>{
  const inv={id:'i',occupant_id:'a'};
  const p=[{invoice_id:'i',amount:200000,status:'terverifikasi'},{invoice_id:'i',amount:300000,status:'menunggu',payer_occupant_id:'b'},{invoice_id:'i',amount:10000,status:'batal',payer_occupant_id:'b'}];
  assert.deepEqual([...payerAmounts(p,inv)],[['a',{paid:200000,pending:0}],['b',{paid:0,pending:300000}]]);
});
