import {knownNumber,FINANCE_METRICS} from './finance-workspace.mjs';
export const STATEMENT_VIEWS=[
 ['income','Laporan Laba Rugi','Income Statement','edu-progress'],
 ['balance','Neraca','Statement of Financial Position','/layers'],
 ['cash','Arus Kas','Cash Flow Statement','wallet'],
 ['equity','Perubahan Ekuitas','Statement of Changes in Equity','/analisis'],
 ['notes','Catatan atas Laporan Keuangan','Notes to Financial Statements','credit'],
];
export const REVIEW_LABELS={draft:'Draft',needs_adjustment:'Perlu Penyesuaian',verified:'Terverifikasi',closed:'Ditutup'};
export const FRAMEWORKS={
 sak_emkm:{label:'SAK EMKM',source:'https://www.iaiglobal.or.id/v03/files/file_sak/emkm/files/basic-html/page20.html',hint:'Neraca, laba rugi, dan catatan adalah paket minimum. Arus kas dan perubahan ekuitas di PRASARA disajikan sebagai pelengkap.'},
 sak_ep:{label:'SAK Entitas Privat',source:'https://web.iaiglobal.or.id/SAK-IAI/Produk%20SAK%20Entitas%20Privat%20Disahkan',hint:'Untuk entitas yang memenuhi kriteria SAK Entitas Privat. Periksa kelengkapan penyajian dan pengungkapan sebelum penerbitan.'},
 sak_indonesia:{label:'SAK Indonesia',source:'https://web.iaiglobal.or.id/SAK-IAI/Kerangka%20Standar%20Pelaporan%20Keuangan%C2%A0Indonesia',hint:'Tinjau penyajian, kebijakan akuntansi, pengungkapan, dan penghasilan komprehensif lain jika relevan.'},
};
export const NOTES_FIELDS=[['general','Informasi umum'],['accounting_policy','Kebijakan akuntansi'],['disclosures','Rincian dan pengungkapan']];
const n=knownNumber;
const name=k=>FINANCE_METRICS[k]?.[0]??k;
const val=(d,k)=>n(d?.[k]);
const minus=(a,b)=>a!==null&&b!==null?a-b:null;
const fmtState=x=>REVIEW_LABELS[x?.status]??'Status belum tersedia';
const checklist={pass:'Lolos',fail:'Perlu dicek',warning:'Perlu dicek',unavailable:'Belum dapat diuji'};
const cleanStr=(x)=>typeof x==='string'?x.trim():'';
export function statementExport(data,{business,from,to,branch,review,validation}={}){
 const a=data?.current??{},p=data?.prior??{};
 const values=(keys)=>keys.map(k=>[name(k),val(a,k),val(p,k)]);
 const signed=(keys)=>values(keys).map(row=>[row[0],row[1]===null?null:-row[1],row[2]===null?null:-row[2]]);
 const income=[
  ...values(['revenue']),...signed(['cogs']),...values(['gross_profit']),...signed(['operating_expense']),...values(['operating_profit','other_income']),...signed(['other_expense']),
  ...values(['ebitda']),...signed(['depreciation','amortization']),...values(['ebit']),...signed(['interest']),...values(['pretax_income']),...signed(['tax']),...values(['net_income']),
 ];
 const balance=[...values(['assets','current_assets','noncurrent_assets','liabilities','current_liabilities','noncurrent_liabilities','equity']),
  ['Selisih neraca',n(validation?.reconciliation?.balance?.difference),null]];
 const cashRecon=validation?.reconciliation?.cash??{};
 const cash=[
  ['Kas & bank pembukaan',n(cashRecon.opening),null],['Entri saldo awal dalam periode',n(cashRecon.opening_entries),null],
  ...values(['operating_cash','investing_cash','financing_cash','net_cash_change']),['Arus belum terklasifikasi',n(cashRecon.unclassified),null],
  ...values(['cash','capex','fcf']),['Selisih rekonsiliasi kas',n(cashRecon.difference),null],
 ];
 const eq=validation?.reconciliation?.equity??{};
 const moves=Array.isArray(data?.equityMovements)?data.equityMovements:[];
 const equity=moves.length?moves.map(row=>[row.label,n(row.amount),row.key==='opening_equity'?val(p,'opening_equity'):row.key==='net_income'?val(p,'net_income'):row.label==='Ekuitas penutupan'?val(p,'equity'):null]):
  [['Ekuitas pembukaan',n(eq.opening),val(p,'opening_equity')],['Laba bersih periode berjalan',val(a,'net_income'),val(p,'net_income')],['Ekuitas penutupan',val(a,'equity'),val(p,'equity')]];
 equity.push(['Selisih rekonsiliasi ekuitas',n(eq.difference),null]);
 const framework=FRAMEWORKS[review?.profile];
 const caution='Status dan pemeriksaan bersifat internal; bukan opini audit atau pernyataan kepatuhan terhadap SAK.';
 const notes=[
  ['Cakupan',branch||'Seluruh unit bisnis terpilih'],['Status laporan',fmtState(review)],['Kerangka acuan',framework?.label??'Belum ditetapkan'],
  ['Dasar pencatatan PRASARA',data?.basis==='kas'?'Basis kas':data?.basis==='akrual_sederhana'?'Akrual sederhana':'Lihat pembukuan'],
  ['Arti tanda kosong','Angka tidak tersedia atau belum terklasifikasi; bukan nol.'],['Batasan',caution],
  ...NOTES_FIELDS.filter(([k])=>cleanStr(review?.notes?.[k])).map(([k,title])=>[title,cleanStr(review.notes[k])]),
  ...(data?.notes??[]).filter(x=>typeof x==='string').map(x=>['Catatan sistem',x]),
 ];
 const sheet=(name,rows)=>({name,cols:['Uraian','Periode terpilih','Pembanding'],types:['s','r','r'],rows});
 const sheets=[sheet('Laba Rugi',income),sheet('Neraca',balance),sheet('Arus Kas',cash),sheet('Perubahan Ekuitas',equity),
  {name:'Catatan LK',cols:['Bagian','Uraian'],types:['s','s'],rows:notes},
  {name:'Validasi',cols:['Pemeriksaan','Hasil','Selisih','Penjelasan'],types:['s','s','r','s'],rows:(validation?.checks??[]).map(x=>[x.label,checklist[x.status]??'Belum diuji',n(x.difference),x.detail??''])},
 ];
 if(data?.statements?.income?.length||data?.statements?.balance?.length){
  const lines=(rows,group)=>(rows??[]).map(r=>[group,r.code??'',r.name??'',n(r.amount)]);
  sheets.push({name:'Akun Sumber',cols:['Laporan','Kode akun','Nama akun','Nilai'],types:['s','s','s','r'],rows:[...lines(data.statements.income,'Laba Rugi'),...lines(data.statements.balance,'Neraca')]});
 }
 return {title:'Financial Statements · '+business,business,period:from+' s.d. '+to+' · '+(branch||'Semua cabang'),subtitle:fmtState(review)+(review?.stale?' · perlu ditinjau ulang':'')+' · '+(framework?.label??'Kerangka belum ditetapkan'),document:true,sheets};
}
export function statementDerived(m){
 const src=m??{};
 return {...src,noncurrent_assets:minus(val(src,'assets'),val(src,'current_assets')),noncurrent_liabilities:minus(val(src,'liabilities'),val(src,'current_liabilities'))};
}
