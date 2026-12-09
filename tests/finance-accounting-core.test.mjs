import test from 'node:test';
import assert from 'node:assert/strict';
import {CORE_VIEWS,coreAssetComposition,coreTrialProof,groupCoreAccounts} from '../lib/finance-accounting-core.mjs';

test('exactly five original Core tools, no adjacent financial module duplication',()=>{
 assert.deepEqual(CORE_VIEWS.map(([id])=>id),['mapping','journal','ledger','subledger','trial']);
});

test('composition ties to statement, nets accumulated depreciation, refuses unknown and negative proportions',()=>{
 const balances=[['kas',520],['piutang',370],['persediaan',475],['aset_tetap',610],['aset_tetap',-267],['aset_lancar_lain',134]].map(([cls,amount])=>({type:'aset',cls,amount}));
 balances.push({type:'kewajiban',cls:'utang_usaha',amount:728});
 const parsed=coreAssetComposition(balances,1842);
 assert.deepEqual(parsed.map(r=>r.amount),[520,370,475,343,134]);
 assert.equal(parsed.reduce((a,r)=>a+r.amount,0),1842);
 assert.ok(Math.abs(parsed.reduce((a,r)=>a+r.ratio,0)-1)<1e-9);
 assert.equal(coreAssetComposition(balances,1800),null);
 assert.equal(coreAssetComposition([{type:'aset',cls:'kas',amount:100},{type:'aset',cls:'aset_tetap',amount:-10}],90),null);
 assert.equal(coreAssetComposition(null,0),null);
});

test('trial reports actual zero, integer cents, and never treats a missing branch proof as balanced',()=>{
 const ok={source:'posted_journal',location_gap:false,totals:{debit:'10.25',credit:'10.25',difference:'0.00'}};
 assert.deepEqual(coreTrialProof(ok),{debit:10.25,credit:10.25,difference:0,balanced:true});
 assert.equal(coreTrialProof({...ok,location_gap:true}),null);
 assert.equal(coreTrialProof({...ok,totals:null}),null);
 assert.equal(coreTrialProof({...ok,totals:{...ok.totals,difference:.01}}),null);
 assert.deepEqual(coreTrialProof({...ok,totals:{debit:10.25,credit:10.24,difference:.01}}),{debit:10.25,credit:10.24,difference:.01,balanced:false});
});

test('COA displays real account types without assigning false parent prefixes',()=>{
 const rows=[{type:'aset',code:'CUSTOM-9',name:'Kas Operasional'},{type:'beban',code:'6-1000',name:'Biaya'},{type:'ekuitas',code:'3-3000',name:'Saldo awal'}];
 assert.equal(groupCoreAccounts(rows,'kas')[0].accounts[0].code,'CUSTOM-9');
 assert.equal(groupCoreAccounts(rows,'','ekuitas')[0].accounts[0].code,'3-3000');
 assert.deepEqual(groupCoreAccounts(rows,'piutang'),[]);
});
