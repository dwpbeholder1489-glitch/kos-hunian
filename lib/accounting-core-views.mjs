import {knownNumber as number} from './finance-workspace.mjs';

export function ledgerAccountCode(value){
 return typeof value==='string'&&value.length>0&&value.length<=128&&value.trim()===value&&!/[\u0000-\u001f\u007f]/u.test(value)?value:null;
}

export const POSTED_CATEGORIES=Object.freeze({
 automatic:'Otomatis',manual:'Manual',adjustment:'Penyesuaian',reversal:'Koreksi/Pembalik',
});

export function postedJournalMatches(rows,query){
 const term=String(query??'').trim().toLocaleLowerCase('id-ID');
 if(!term)return rows;
 return rows.filter(row=>[row.number,row.description,row.date??row.entry_date,POSTED_CATEGORIES[row.category]]
   .some(value=>String(value??'').toLocaleLowerCase('id-ID').includes(term)));
}

export function ledgerMovementSummary(model,offset){
 if(offset!==0||model?.source!=='posted_journal'||model.location_gap!==false||
    model.next_offset!==null||!Array.isArray(model.rows)||
    number(model.opening)===null||number(model.closing)===null)return null;
 let debit=0,credit=0;
 for(const row of model.rows){
  const dr=number(row.debit),cr=number(row.credit);
  if(dr===null||cr===null||dr<0||cr<0)return null;
  debit+=Math.round(dr*100);credit+=Math.round(cr*100);
  if(!Number.isSafeInteger(debit)||!Number.isSafeInteger(credit))return null;
 }
 const opening=number(model.opening),closing=number(model.closing);
 const account=Array.isArray(model.accounts)?model.accounts.find(row=>row.code===model.account?.code):null;
 if(!account||!['aset','beban','kewajiban','ekuitas','pendapatan'].includes(account.type))return null;
 const sign=['kewajiban','ekuitas','pendapatan'].includes(account.type)?-1:1;
 const openingCents=Math.round(opening*100),closingCents=Math.round(closing*100);
 if(!Number.isSafeInteger(openingCents)||!Number.isSafeInteger(closingCents)||
    openingCents+sign*(debit-credit)!==closingCents)return null;
 return {opening,debit:debit/100,credit:credit/100,closing};
}
