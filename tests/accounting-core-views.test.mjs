import test from 'node:test';
import assert from 'node:assert/strict';
import {ledgerAccountCode,ledgerMovementSummary,postedJournalMatches} from '../lib/accounting-core-views.mjs';

test('link account code is only a bounded string; catalog validation stays server-side',()=>{
 assert.equal(ledgerAccountCode('1-1100'),'1-1100');
 assert.equal(ledgerAccountCode('Akun Khusus 01'),'Akun Khusus 01');
 assert.equal(ledgerAccountCode(' 1-1100'),null);
 assert.equal(ledgerAccountCode('a\u000ab'),null);
 assert.equal(ledgerAccountCode('X'.repeat(129)),null);
 assert.equal(ledgerAccountCode(null),null);
});

test('journal search uses only supplied page, does not invent a category or pending state',()=>{
 const rows=[{number:'JU-112',description:'Pembelian Aset',date:'2025-01-31',category:'automatic'},{number:'JU-113',description:'Perbaikan',date:'2025-01-30',category:'adjustment'},{number:'JU-114',description:'Manual tanpa label',date:'2025-01-30'}];
 assert.deepEqual(postedJournalMatches(rows,' ju-112 '),rows.slice(0,1));
 assert.deepEqual(postedJournalMatches(rows,'ASET'),rows.slice(0,1));
 assert.deepEqual(postedJournalMatches(rows,'penyesuaian'),rows.slice(1,2));
 assert.deepEqual(postedJournalMatches(rows,'2025-01-30'),rows.slice(1));
 assert.deepEqual(postedJournalMatches(rows,'draft'),[]);
 assert.equal(postedJournalMatches(rows,''),rows);
});

test('ledger summaries require an explicitly complete single-page response, preserve sign and decimals',()=>{
 const model={source:'posted_journal',location_gap:false,next_offset:null,account:{code:'1-1100'},accounts:[{code:'1-1100',type:'aset'}],opening:500,closing:'470.03',rows:[{debit:15.02,credit:0},{debit:0.01,credit:'45.00'}]};
 assert.deepEqual(ledgerMovementSummary(model,0),{opening:500,debit:15.03,credit:45,closing:470.03});
 for(const partial of [{next_offset:40},{next_offset:undefined},{location_gap:true},{location_gap:undefined},{closing:null},{closing:471},{accounts:[]},{source:'other'},{rows:[{debit:null,credit:1}]}]){
  assert.equal(ledgerMovementSummary({...model,...partial},0),null);
 }
 assert.equal(ledgerMovementSummary(model,40),null);
 assert.deepEqual(ledgerMovementSummary({...model,accounts:[{code:'1-1100',type:'pendapatan'}],closing:'529.97'},0),{opening:500,debit:15.03,credit:45,closing:529.97});
 assert.deepEqual(ledgerMovementSummary({...model,opening:0,closing:0,rows:[]},0),{opening:0,debit:0,credit:0,closing:0});
});
