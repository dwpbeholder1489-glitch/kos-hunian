import {knownNumber as known} from './finance-workspace.mjs';
const DAY=86400000;
const iso=(ms)=>new Date(ms).toISOString().slice(0,10);
const ms=(d)=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d))&&iso(Date.parse(d))===d?Date.parse(d):NaN;
const toCent=(x)=>{const n=known(x);return n===null||Math.abs(n)>=1e13?null:Math.round(n*100)};
const fromCent=(x)=>x/100;
export const CAPITAL_METRICS={
 working_capital:'Modal Kerja Bersih',current_ratio:'Current Ratio',quick_ratio:'Quick Ratio',cash_ratio:'Cash Ratio',
 working_capital_turnover:'Working Capital Turnover',fcf:'Free Cash Flow',dio:'Days Inventory Outstanding (DIO)',
 dso:'Days Sales Outstanding (DSO)',dpo:'Days Payable Outstanding (DPO)',ccc:'Cash Conversion Cycle (CCC)',
};
export const AGING_NAMES={
 overdue_1_7:'Lewat 1–7 hari',overdue_8_30:'Lewat 8–30 hari',overdue_over_30:'Lewat lebih dari 30 hari',not_due:'Belum jatuh tempo',
 undated:'Tanpa tanggal jatuh tempo',overdue:'Lewat jatuh tempo',next_7:'Jatuh tempo 0–7 hari',next_8_30:'Jatuh tempo 8–30 hari',over_30:'Jatuh tempo lebih dari 30 hari',
};
export const SCENARIOS=[['payment','Ubah jadwal pembayaran utang'],['collection','Percepat penerimaan piutang'],['inventory','Pembelian persediaan tunai'],['credit','Simulasi tempo kredit lebih panjang']];
const fmt=(n,d=2)=>n.toLocaleString('id-ID',{maximumFractionDigits:d});
const avail=r=>r?.status==='available'||r?.status==='ready';
export function capitalMetric(key,value){
 const n=known(value);
 if(n===null)return '—';
 if(['dio','dso','dpo','ccc'].includes(key))return fmt(n,1)+' hari';
 if(['current_ratio','quick_ratio','cash_ratio','working_capital_turnover'].includes(key))return fmt(n)+'×';
 return (n<0?'−':'')+'Rp'+fmt(Math.abs(n),0);
}
export const sumBuckets=(bucket,include=()=>true)=>{
 if(!avail(bucket)||!Array.isArray(bucket.buckets))return null;
 const amounts=bucket.buckets.filter(include).map(x=>known(x.amount));
 return amounts.some(x=>x===null)?null:amounts.reduce((a,b)=>a+b,0);
};
export function projectedCash(opening,anchor,commitments,scenario=null){
 const base=toCent(opening), day=ms(anchor);
 if(base===null||!Number.isFinite(day))return {ready:false,reason:'Saldo kas awal belum tersedia.'};
 if(!commitments||commitments.source_date!==anchor||commitments.as_of!==anchor)return {ready:false,reason:'Proyeksi memerlukan saldo jurnal dan jadwal terkini pada tanggal yang sama.'};
 const schedule=commitments.schedule;
 if(!(avail(schedule)||schedule?.status==='partial')||!Array.isArray(schedule.days))return {ready:false,reason:'Jadwal kas yang dapat dipakai belum tersedia pada cakupan ini.'};
 const complete=avail(schedule)&&avail(commitments.receivables)&&avail(commitments.payables);
 const last=day+30*DAY, records=new Map();
 for(let i=0;i<=30;i++)records.set(iso(day+i*DAY),{r:0,p:0});
 for(const p of schedule.days){
   const slot=records.get(p.date);if(!slot)continue;
   const r=toCent(p.receivable),o=toCent(p.payable);
   if(r<0||o<0)return {ready:false,reason:'Tanda nilai pada jadwal jatuh tempo perlu diperiksa.'};
   if((r===null||o===null)&&complete)return {ready:false,reason:'Ada tanggal dengan jumlah penerimaan atau pembayaran yang belum diketahui.'};
   if(r!==null&&r>=0)slot.r+=r;
   if(o!==null&&o>=0)slot.p+=o;
 }
 const cloned=new Map([...records].map(([d,p])=>[d,{...p}]));
 let scenarioError=null;
 if(scenario&&scenario.kind){
   const amount=toCent(scenario.amount), to=ms(scenario.to), from=ms(scenario.from);
   const key=scenario.kind==='payment'?'p':'r';
   if(!SCENARIOS.some(([k])=>k===scenario.kind)||amount===null||amount<=0||!Number.isFinite(to)||to<day||to>last+365*DAY)scenarioError='Isi jumlah positif dan tanggal yang valid.';
   else if(scenario.kind==='inventory'){if(to>last)scenarioError='Tanggal pembelian harus berada di dalam 30 hari.';else cloned.get(scenario.to).p+=amount;}
   else if(!Number.isFinite(from)||!records.has(scenario.from)||amount>records.get(scenario.from)[key])scenarioError='Pilih jadwal asal dan jumlah yang tidak melebihi nilai jadwal.';
   else if((scenario.kind==='collection'&&to>=from)||(scenario.kind==='credit'&&to<=from))scenarioError=scenario.kind==='collection'?'Tanggal penagihan harus lebih awal.':'Tanggal penerimaan baru harus lebih lambat.';
   else{cloned.get(scenario.from)[key]-=amount;if(to<=last)cloned.get(scenario.to)[key]+=amount;}
 }
 const run=map=>{
  let value=base, noPaymentIn=base;
  return [...map].map(([date,{r,p}])=>{
    value+=r-p; noPaymentIn-=p;
    return {date,inflow:fromCent(r),outflow:fromCent(p),closing:fromCent(value),withoutCollections:fromCent(noPaymentIn)};
  });
 };
 const baseline=run(records),changed=scenario&&!scenarioError?run(cloned):null;
 return {ready:true,complete,baseline,changed,scenarioError,minimum:Math.min(fromCent(base),...baseline.map(x=>x.closing)),
   noCollectionMinimum:Math.min(fromCent(base),...baseline.map(x=>x.withoutCollections)),
   options:[...records].map(([date,{r,p}])=>({date,receipt:fromCent(r),payment:fromCent(p)}))};
}
export function capitalAlerts({data,working,aging,projection}){
 const out=[];
 const ar=sumBuckets(aging?.receivables,b=>b.key.startsWith('overdue_'));
 const ap=sumBuckets(aging?.payables,b=>['overdue','next_7'].includes(b.key));
 if(ar>0)out.push({key:'ar',title:'Piutang sudah lewat jatuh tempo',value:ar,view:'receivable',detail:'Cek jadwal tagih. Nilai ini bukan kas yang sudah diterima.'});
 if(ap>0)out.push({key:'ap',title:'Utang lewat tempo atau jatuh tempo dalam 7 hari',value:ap,view:'payable',detail:'Buka jadwal untuk menyiapkan pembayaran atau konfirmasi termin.'});
 const close=working?.balances?.closing??{};const inventory=known(close.inventory),assets=known(close.current_assets),dio=known(working?.metrics?.dio);
 if(inventory!==null&&assets>0&&inventory/assets>=.5&&dio!==null&&dio>=60)
  out.push({key:'stock',title:'Porsi persediaan tinggi',value:inventory,view:'cycle',detail:'Persediaan minimal 50% dari aset lancar dan DIO minimal 60 hari (ambang pantau internal, bukan patokan industri).'});
 const ratio=known(working?.metrics?.current_ratio);
 if(ratio!==null&&ratio<1)out.push({key:'liquid',title:'Aset lancar di bawah kewajiban lancar',value:null,view:'working',detail:'Periksa kewajiban yang paling dekat jatuh tempo dan sumber kas yang dapat dipastikan.'});
 if(projection?.ready&&projection.complete&&projection.minimum<0)out.unshift({key:'gap',title:'Potensi kekurangan kas',value:projection.minimum,view:'forecast',detail:'Saldo proyeksi dari jadwal tercatat dapat negatif. Arus di luar jadwal belum dihitung.'});
 return out;
}
export function capitalExport(data,{business,from,to,branch,working,aging,projection}){
 const actual={...working?.metrics,fcf:data?.current?.fcf,cash_ratio:working?.metrics?.cash_ratio};
 const sheets=[{name:'Modal Kerja dan CCC',cols:['Indikator','Nilai','Keterangan'],types:['s','s','s'],rows:
    Object.entries(CAPITAL_METRICS).map(([k,label])=>[label,capitalMetric(k,actual[k]),working?.reasons?.[k]??''])},
  {name:'Kas dan Bank',cols:['Metrik','Nilai'],types:['s','r'],rows:[
    ['Saldo kas dan bank',known(data?.current?.cash)],['Kas masuk',known(data?.current?.cash_in)],['Kas keluar',known(data?.current?.cash_out)],['Arus kas bersih',known(data?.current?.net_cash_change)]]}];
 const buckets=(record,title)=>avail(record)?({name:title,cols:['Kelompok','Nilai','Dokumen'],types:['s','r','n'],rows:(record.buckets??[]).map(b=>[AGING_NAMES[b.key]??b.key,known(b.amount),known(b.documents)])}):null;
 for(const sheet of [buckets(aging?.receivables,'Umur Piutang'),buckets(aging?.payables,'Jadwal Utang')])if(sheet)sheets.push(sheet);
 if(projection?.ready) sheets.push({name:'Jadwal Kas Tercatat',cols:['Tanggal','Penerimaan jatuh tempo','Pembayaran jatuh tempo','Saldo proyeksi'],types:['d','r','r','r'],rows:projection.baseline.map(x=>[x.date,avail(aging?.receivables)?x.inflow:null,avail(aging?.payables)?x.outflow:null,projection.complete?x.closing:null])});
 sheets.push({name:'Cakupan',cols:['Bagian','Catatan'],types:['s','s'],rows:[
  ['Cakupan',branch],['Tanggal aging',aging?.source_date??'Tidak tersedia'],['Rumus CCC','DIO + DSO − DPO. Tidak tersedia bila salah satu tidak dapat dihitung.'],
  ['Proyeksi','Bukan saldo aktual. Berdasarkan skedul yang teridentifikasi; asumsi lokal dan skenario tidak disertakan.'],['Sel kosong','Tidak diketahui atau tidak berlaku; berbeda dari nol.']]});
 return {title:'Cash & Working Capital · '+business,business,period:from+' s.d. '+to+' · '+branch,sheets};
}

export const CAPITAL_INPUTS={
 capital_inventory:['Persediaan','Saldo akun persediaan pada tanggal akhir. Saldo awal memakai transaksi sebelum tanggal awal.','inventory'],
 capital_trade_ar:['Piutang usaha','Akun piutang usaha yang diposting, bukan sekadar jadwal pembayaran.','trade_ar'],
 capital_trade_ap:['Utang usaha','Akun utang usaha yang diposting, bukan sekadar jadwal jatuh tempo.','trade_ap'],
 capital_quick_assets:['Aset cepat','Akun kas, bank, dan piutang usaha yang teridentifikasi.','quick_assets'],
 capital_assets:['Aset lancar','Akun aset lancar yang terklasifikasi dalam modal kerja.','current_assets'],
 capital_liabilities:['Liabilitas lancar','Akun kewajiban lancar yang terklasifikasi dalam modal kerja.','current_liabilities'],
 capital_credit_sales:['Penjualan kredit bersih','Penjualan dan retur kredit yang mengubah piutang usaha.','net_credit_sales'],
 capital_credit_purchases:['Pembelian kredit persediaan bersih','Pembelian persediaan kredit dan penyesuaian teridentifikasi yang mengubah utang supplier.','net_credit_inventory_purchases'],
};
export const CAPITAL_GROUPS={
 working_capital:['capital_assets','capital_liabilities'],current_ratio:['capital_assets','capital_liabilities'],
 quick_ratio:['capital_quick_assets','capital_liabilities'],cash_ratio:['cash','capital_liabilities'],
 working_capital_turnover:['revenue','capital_assets','capital_liabilities'],
 dio:['capital_inventory','cogs'],dso:['capital_trade_ar','capital_credit_sales'],dpo:['capital_trade_ap','capital_credit_purchases'],
 ccc:['capital_inventory','cogs','capital_trade_ar','capital_credit_sales','capital_trade_ap','capital_credit_purchases'],
};
export function capitalDetailValue(w,key){
 if(Object.hasOwn(CAPITAL_INPUTS,key)){
  const label=CAPITAL_INPUTS[key][2];
  return known(key.startsWith('capital_credit_')?w?.flows?.[label]:w?.balances?.closing?.[label]);
 }
 return known(w?.metrics?.[key]);
}
