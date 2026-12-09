import test from 'node:test';
import assert from 'node:assert/strict';
import {accountingExport,collectAccounting} from '../lib/finance-accounting.mjs';
test('accounting export follows paging, does not invent opening cash or unscoped trial totals',async()=>{
 const group={date:'2026-11-30',number:'J-1',category:'adjustment',debit:590,credit:590,source_type:'manual'};
 const f=async(_kind,o)=>({data:{rows:[group],next_offset:o===0?40:null,location_gap:true}});
 const rows=await collectAccounting(f,'journal'); assert.equal(rows.rows.length,2);
 const r=accountingExport({business:'TEST',branch:'Cabang A',from:'2026-11-01',to:'2026-11-30',journal:rows,trial:{rows:[],totals:null}});
 assert.equal(r.sheets[0].rows[0][2],'Penyesuaian');
 assert.deepEqual(r.sheets[1].rows.at(-1).slice(3),[null,null]);
 assert.ok(r.sheets.at(-1).rows.some(row=>row.join(' ').includes('saldo menyeluruh tidak dinyatakan')));
 await assert.rejects(collectAccounting(f,'journal',1),/rentang lebih singkat/);
});
