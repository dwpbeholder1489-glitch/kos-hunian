import {knownNumber} from './finance-workspace.mjs';

export const CORE_VIEWS=[
 ['mapping','Bagan Akun (COA)','/alur'],['journal','Jurnal Umum','/pembukuan'],
 ['ledger','Buku Besar','/buku-besar'],['subledger','Buku Pembantu','/kontak'],
 ['trial','Neraca Saldo','/neraca-saldo'],
];
export const CORE_ASSETS=[
 ['cash','Kas & Bank','#078344'],['receivable','Piutang usaha & lain','#1988b6'],
 ['stock','Persediaan','#ab7512'],['fixed','Aset tetap neto','#6b52a6'],['other','Aset lain','#637c70'],
];
const groups=new Map([['kas','cash'],['piutang','receivable'],['persediaan','stock'],['aset_tetap','fixed']]);

export function coreAssetComposition(rows,total){
 const book=knownNumber(total);
 if(!Array.isArray(rows)||!rows.length||book===null||book<=0)return null;
 const assets=rows.filter(r=>r?.type==='aset');
 if(!assets.length)return null;
 const cents=Object.fromEntries(CORE_ASSETS.map(([k])=>[k,0]));
 for(const r of assets){
  const n=knownNumber(r.amount);
  if(n===null||!Number.isSafeInteger(Math.round(n*100)))return null;
  cents[groups.get(r.cls)??'other']+=Math.round(n*100);
 }
 if(Math.round(book*100)!==Object.values(cents).reduce((a,b)=>a+b,0)||Object.values(cents).some(n=>n<0||!Number.isSafeInteger(n)))return null;
 const den=Math.round(book*100);
 return CORE_ASSETS.map(([key,label,color])=>({key,label,color,amount:cents[key]/100,ratio:cents[key]/den}));
}

export function coreTrialProof(model){
 const t=model?.totals;
 const d=knownNumber(t?.debit),c=knownNumber(t?.credit),diff=knownNumber(t?.difference);
 if(model?.source!=='posted_journal'||model?.complete===false||model?.location_gap!==false||d===null||c===null||diff===null)return null;
 const values=[d,c,diff].map(v=>Math.round(v*100));
 if(!values.every(Number.isSafeInteger)||values[0]-values[1]!==values[2])return null;
 return {debit:d,credit:c,difference:diff,balanced:values[2]===0};
}

export const COA_CLASSES={aset:'Aset',kewajiban:'Liabilitas',ekuitas:'Ekuitas',pendapatan:'Pendapatan',beban:'Beban'};
export function groupCoreAccounts(accounts,query='',type=''){
 const term=query.trim().toLocaleLowerCase('id');
 return Object.entries(COA_CLASSES).map(([key,label])=>({key,label,accounts:accounts.filter(a=>a.type===key&&(!type||key===type)&&(!term||[a.name,a.code,label].some(v=>String(v??'').toLocaleLowerCase('id').includes(term))))})).filter(g=>g.accounts.length);
}
