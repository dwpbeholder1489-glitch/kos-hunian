import {knownNumber as number} from './finance-workspace.mjs';
export const BUDGET_VIEWS=[
 ['home','Ringkasan'],['plan','Rencana Anggaran'],['actual','Realisasi vs Anggaran'],['variance','Analisis Varian'],
 ['forecast','Proyeksi (Forecast)'],['scenarios','Skenario Bisnis'],['simulate','Simulasi Dampak'],
 ['kpi','Target & KPI Keuangan'],['capex','CAPEX (Investasi Aset)'],['opex','OPEX (Biaya Operasional)']
];
export const SCENARIOS={optimistic:{label:'Optimis',volume:10},moderate:{label:'Moderat',volume:0},conservative:{label:'Konservatif',volume:-10}};
const K=['revenue','cogs','operating_expense','depreciation','amortization','other_income','other_expense','interest','tax','operating_cash','capex'];
const valid=a=>a.every(x=>x!=null&&Number.isFinite(x));
const mean=a=>a.length&&valid(a)?a.reduce((s,n)=>s+n,0)/a.length:null;
const median=a=>{if(!a.length||!valid(a))return null;const b=[...a].sort((a,b)=>a-b),i=b.length>>1;return b.length%2?b[i]:(b[i-1]+b[i])/2};
const add=(...a)=>valid(a)?a.reduce((s,n)=>s+n,0):null;
const mul=(a,b)=>valid([a,b])?a*b:null;
const pct=(a,b)=>valid([a,b])&&b>0?a/b*100:null;
const fmt=new Intl.NumberFormat('id-ID',{maximumFractionDigits:1});
const rp=new Intl.NumberFormat('id-ID',{style:'currency',currency:'IDR',maximumFractionDigits:0});
const bounded=(x,lo,hi)=>Math.max(lo,Math.min(x,hi));
const cycle=/^\d{4}-(0[1-9]|1[0-2])$/;
export function moveMonth(ym,n){
 if(!cycle.test(ym??'')||!Number.isInteger(n))return null;
 const [y,m]=ym.split('-').map(Number);return new Date(Date.UTC(y,m-1+n,1)).toISOString().slice(0,7);
}
const daysIn=ym=>new Date(Date.UTC(Number(ym.slice(0,4)),Number(ym.slice(5,7)),0)).getUTCDate();
const isMissingCost=x=>number(x?.coverage?.no_cost_sales??x?.no_cost_sales)>0;
const validRow=(raw)=>{
 const month=String(raw?.month??'').slice(0,7);
 if(!cycle.test(month)||number(raw.journal_count)===0||raw.from&&raw.from!==month+'-01'||raw.to&&raw.to!==month+'-'+daysIn(month))return null;
 let v=Object.fromEntries(K.map(k=>[k,number(raw[k])]));
 if(isMissingCost(raw))v={...v,cogs:null};
 const profit=valid([v.revenue,v.cogs,v.operating_expense])?v.revenue-v.cogs-v.operating_expense:null;
 const ebitda=v.cogs==null?null:valid([profit,v.other_income,v.other_expense])?profit+v.other_income-v.other_expense:null;
 const taxProfit=valid([ebitda,v.depreciation,v.amortization,v.interest])?ebitda-v.depreciation-v.amortization-v.interest:null;
 return {...v,month,closed:raw.closed===true,ebitda,net_profit:valid([taxProfit,v.tax])?taxProfit-v.tax:null,
  fcf:valid([v.operating_cash,v.capex])?v.operating_cash-v.capex:null};
};
const diff=(a,b)=>valid([a,b])?a-b:null;
const form={
 pricePct:[-95,300],volumePct:[-95,300],cogsPct:[-95,300],opexPct:[-95,300],growthPct:[-50,50],
 employees:[-10000,10000],salary:[0,1e12],capex:[0,1e15],branchOpex:[0,1e15],branchRevenue:[0,1e15],
 creditShare:[0,100],creditDays:[0,365],openingCash:[-1e15,1e15],cashReserve:[0,1e15],openingReceivables:[0,1e15],openingWorkingCapital:[-1e15,1e15],
};
function withDefaults(input){
 const provided=k=>input?.[k]!=null&&String(input[k]).trim()!=='';
 const bad=[];
 const a=Object.fromEntries(Object.entries(form).map(([k,[lo,hi]])=>{
  if(!provided(k))return [k,['growthPct','salary','creditShare','creditDays','openingCash','cashReserve','openingReceivables','openingWorkingCapital'].includes(k)?null:0];
  const x=number(input[k]);
  if(x==null||x<lo||x>hi||k==='employees'&&!Number.isInteger(x)){bad.push(k);return [k,null]}
  return [k,x];
 }));
 if(a.employees!==0&&a.employees!=null&&a.salary==null)bad.push('salary');
 if(provided('creditShare')!==provided('creditDays'))bad.push('creditTerms');
 return {a,bad:[...new Set(bad)]};
}
function modelHistory(raw,anchor){
 const unique=new Map();
 for(const r of raw??[]){const v=validRow(r);if(v&&v.month<anchor)unique.set(v.month,v);}
 const all=[...unique.values()].sort((a,b)=>a.month.localeCompare(b.month));
 const chain=[];let month=moveMonth(anchor,-1);
 while(month&&unique.has(month)&&chain.length<24){chain.unshift(unique.get(month));month=moveMonth(month,-1);}
 const months=Math.min(6,chain.length),recent=chain.slice(-months);
 const tails=recent.slice(-3);
 const baseline=Object.fromEntries(K.map(k=>[k,tails.length>=3?median(tails.map(x=>x[k])):null]));
 const growth=[];
 for(let i=1;i<recent.length;i++){
  const p=recent[i-1].revenue,c=recent[i].revenue;
  if(valid([p,c])&&p>0&&c>=0)growth.push(c/p-1);
 }
 const g=growth.length>=2?bounded(median(growth),-.2,.2):0;
 // Repeatable month-of-year seasonal signal, normalized independently per 12-month block to separate long-term level.
 const seasonal={};let season=false;
 const long=chain.slice(-24);const first=long.slice(0,12),last=long.slice(12);
 if(long.length===24&&valid(long.map(x=>x.revenue))&&long.every(x=>x.revenue>=0)){
   const prev=mean(first.map(r=>r.revenue)),curr=mean(last.map(r=>r.revenue));
   if(prev>0&&curr>0)for(const r of last){
    const k=r.month.slice(5),old=first.find(p=>p.month.slice(5)===k),a=old.revenue/prev,b=r.revenue/curr;
    if(Math.abs(a-b)<=.35){seasonal[k]=bounded((a+b)/2,.6,1.4);season=true;}
   }
 }
 // Walk-forward absolute relative error for one-month estimates from the last three observations.
 const samples=[];
 for(let i=3;i<recent.length;i++){
  const level=median(recent.slice(i-3,i).map(r=>r.revenue)),actual=recent[i].revenue;
  if(valid([level,actual])&&level>0&&actual>=0)samples.push(Math.abs(actual-level)/level);
 }
 const band=samples.length>=3?Math.max(.03,Math.min(1,Math.max(...samples))):null;
 const usable=baseline.revenue!=null&&baseline.revenue>=0;
 return {all,chain,tails,baseline,g,seasonal,season,band,usable,uncertainty:band==null?'Data historis belum cukup untuk kisaran':'Kisaran dari galat historis; bukan peluang statistik'};
}
const monthCost=(val,mult)=>val==null?null:val*mult;
function calculate(h,params,key,start,end,currentCash,workingCapital,receivables){
 const {a,bad}=withDefaults(params),horizon=end,caseVolume=SCENARIOS[key].volume;
 const g=a.growthPct==null?h.g:a.growthPct/100;
 const hist=h.baseline,ratio=hist.revenue>0&&hist.cogs!=null&&hist.cogs>=0?hist.cogs/hist.revenue:null;
 const rateBasis=valid([hist.revenue,hist.cogs,hist.operating_expense,hist.other_income,hist.other_expense,hist.depreciation,hist.amortization,hist.interest,hist.tax])?
   hist.revenue-hist.cogs-hist.operating_expense+hist.other_income-hist.other_expense-hist.depreciation-hist.amortization-hist.interest:null;
 const taxRate=rateBasis>0&&hist.tax>=0&&hist.tax<=rateBasis?hist.tax/rateBasis:null;
 // Unknown terms and missing model parameters do not default to predictable cash.
 const credit=a.creditShare!=null&&a.creditDays!=null;
 const creditUnknown=bad.includes('creditTerms')||bad.includes('creditShare')||bad.includes('creditDays');
 const cashStart=a.openingCash??currentCash;let cash=cashStart;
 const openAr=a.openingReceivables??receivables,openWC=a.openingWorkingCapital??workingCapital;
 let priorAr=openAr;
 const result=[];
 for(let i=0;i<horizon;i++){
  const month=moveMonth(start,i);
  const lead=Math.max(0,(Number(start.slice(0,4))-Number(h.tails.at(-1).month.slice(0,4)))*12+Number(start.slice(5))-Number(h.tails.at(-1).month.slice(5)));
  const factor=(1+g)**(i+lead)*((h.seasonal[month.slice(5)]??1)/(mean(h.tails.map(r=>h.seasonal[r.month.slice(5)]??1))??1));
  const baseRev=mul(hist.revenue,factor);
  const volume=(a.volumePct==null?null:Math.max(.05,1+(a.volumePct+caseVolume)/100));
  const baseOpex=hist.operating_expense;
  const runRevenue=valid([baseRev,a.pricePct,volume,a.branchRevenue])?baseRev*volume*(1+a.pricePct/100)+a.branchRevenue:null;
  // New branch sales use the observed COGS ratio as an explicit scenario proxy; it is not a historical attribution.
  const actualCogs=valid([baseRev,ratio,volume,a.cogsPct,a.branchRevenue])?((baseRev*volume+a.branchRevenue)*ratio)*(1+a.cogsPct/100):null;
  const extraPayroll=a.employees===0?0:valid([a.employees,a.salary])?a.employees*a.salary:null;
  const op=valid([baseOpex,a.opexPct,extraPayroll,a.branchOpex])?Math.max(0,baseOpex*(1+a.opexPct/100)+extraPayroll+a.branchOpex):null;
  const core=valid([runRevenue,actualCogs,op])?runRevenue-actualCogs-op:null;
  const ebitda=add(core,hist.other_income,hist.other_expense==null?null:-hist.other_expense);
  const pbt=valid([ebitda,hist.depreciation,hist.amortization,hist.interest])?ebitda-hist.depreciation-hist.amortization-hist.interest:null;
  const tax=valid([pbt,taxRate])?Math.max(0,pbt)*taxRate:null;
  const net=valid([pbt,tax])?pbt-tax:null;
  const baseGross=valid([hist.revenue,hist.cogs,hist.operating_expense])?hist.revenue-hist.cogs-hist.operating_expense:null;
  const deltaCore=diff(core,baseGross),deltaTax=diff(tax,hist.tax);
  const capex=valid([hist.capex,a.capex])?hist.capex+(i===0?a.capex:0):null;
  const ar=credit&&runRevenue!=null?runRevenue*a.creditShare/100*a.creditDays/daysIn(month):null;
  const deltaAr=credit?diff(ar,priorAr):0;
  if(credit)priorAr=ar;
  const netCash=!creditUnknown&&valid([hist.operating_cash,deltaCore,deltaTax,deltaAr,capex])?
    hist.operating_cash+deltaCore-deltaTax-deltaAr-capex:null;
  cash=valid([cash,netCash])?cash+netCash:null;
  const normalized=valid([baseRev,volume,a.pricePct,a.branchRevenue])?Math.max(0,runRevenue-a.branchRevenue):null;
  const band=h.band==null?null:Math.min(.95,h.band*Math.sqrt(i+1));
  result.push({month,revenue:runRevenue,cogs:actualCogs,opex:op,costs:add(actualCogs,op),ebitda,net_profit:net,capex,fcf:netCash,cash,
    working_capital:valid([openWC,ar,openAr])?openWC+ar-openAr:null,credit_receivable:ar,
    funding:valid([cash,a.cashReserve])?Math.max(0,a.cashReserve-cash):null,
    low:valid([normalized,a.branchRevenue,band])?normalized*(1-band)+a.branchRevenue:null,
    high:valid([normalized,a.branchRevenue,band])?normalized*(1+band)+a.branchRevenue:null});
 }
 return {rows:bad.length?[]:result,bad};
}
export function buildBudgetForecast({history=[],anchor,start=anchor,assumptions={},scenario='moderate',horizon=3,currentCash=null,workingCapital=null,receivables=null,commitments=null}={}){
 const months=[3,6,12].includes(horizon)?horizon:3;
 const model=modelHistory(history,anchor);
 const can=model.usable&&cycle.test(anchor??'')&&cycle.test(start??'')&&start>=anchor;
 const chosen=Object.hasOwn(SCENARIOS,scenario)?scenario:'moderate';
 const map=Object.fromEntries(Object.keys(SCENARIOS).map(k=>[k,can?calculate(model,assumptions,k,start,months,number(currentCash),number(workingCapital),number(receivables)):{rows:[],bad:[]}]));
 const assumptionsErrors=map[chosen].bad;
 const sensitivity=can&&!assumptionsErrors.length?[
  ['Harga jual','pricePct'],['Volume','volumePct'],['HPP per unit','cogsPct'],['Biaya operasional','opexPct'],
 ].map(([label,key])=>{
  const input=number(assumptions?.[key])??0;
  const base=calculate(model,{...assumptions,[key]:bounded(input-5,form[key][0],form[key][1])},chosen,start,months,number(currentCash),number(workingCapital),number(receivables)).rows[0];
  const high=calculate(model,{...assumptions,[key]:bounded(input+5,form[key][0],form[key][1])},chosen,start,months,number(currentCash),number(workingCapital),number(receivables)).rows[0];
  return {label,net_profit_low:base?.net_profit??null,net_profit_high:high?.net_profit??null,fcf_low:base?.fcf??null,fcf_high:high?.fcf??null};
 }):[];
 const notes=[
   'Proyeksi bukan transaksi atau anggaran resmi. Skenario hanya berlaku pada tampilan ini.',
   'Proyeksi memakai median tiga bulan kalender lengkap terakhir dan tren bulan-ke-bulan terbatas ±20% bila tidak diisi manual. Bulan tanpa jurnal tidak diisi nol.',
   'Biaya cabang dan gaji baru adalah tambahan; penjualan cabang memakai rasio HPP historis sebagai perkiraan. Belanja aset tambahan hanya pada bulan pertama.',
   'FCF menggunakan kas operasi historis ditambah perubahan aktivitas operasi, taksiran pajak dan dampak kredit, dikurangi belanja aset. Proyeksi tidak memasukkan pendanaan baru.',
   'Dampak kredit dihitung dari perubahan piutang terhadap saldo awal yang diketahui; saldo piutang skenario memakai persentase penjualan kredit dan hari tagih. Modal kerja memperkirakan perubahan piutang saja; persediaan dan utang tidak diproyeksikan.',
   'Jadwal tagihan nyata ditampilkan terpisah dari FCF bulanan agar jatuh tempo yang sudah tercermin dalam tren kas tidak dihitung dua kali.',
   ...(model.season?['Pola musiman diterapkan hanya jika dua tahun historis menunjukkan pola bulan yang serupa.']:['Pola musiman belum cukup konsisten atau riwayat belum mencapai dua tahun.']),
   ...(model.band!=null?['Kisaran pendapatan memakai galat historis terbesar dari uji satu-bulan dan melebar menurut jarak proyeksi; bukan interval probabilitas.']:[]),
 ];
 const rows=map[chosen].rows;
 const manualKeys=['manualRevenue','manualCogs','manualOpex','manualDepreciation','manualInterest','manualTaxRate','manualOperatingCash','manualCapex'];
 const manualInputs=Object.fromEntries(manualKeys.map(k=>[k,number(assumptions?.[k])]));
 const m=manualInputs;
 const manualAmount=(x)=>x!=null&&x>=0&&x<=1e15?x:null;
 const manualRevenue=manualAmount(m.manualRevenue),manualCogs=manualAmount(m.manualCogs),manualOp=manualAmount(m.manualOpex);
 const manualDep=manualAmount(m.manualDepreciation),manualInterest=manualAmount(m.manualInterest);
 const manualPBT=valid([manualRevenue,manualCogs,manualOp,manualDep,manualInterest])?manualRevenue-manualCogs-manualOp-manualDep-manualInterest:null;
 const taxOK=m.manualTaxRate!=null&&m.manualTaxRate>=0&&m.manualTaxRate<=100;
 const manualCapex=manualAmount(m.manualCapex);
 const manualReady=manualRevenue>0&&valid([manualCogs,manualOp])&&cycle.test(start??'');
 const prev=moveMonth(start,-1);
 const manualModel={g:0,seasonal:{},tails:[{month:prev}],band:null,baseline:{
   revenue:manualRevenue,cogs:manualCogs,operating_expense:manualOp,other_income:0,other_expense:0,
   depreciation:manualDep,amortization:0,interest:manualInterest,
   tax:manualPBT>0&&taxOK?manualPBT*m.manualTaxRate/100:null,
   operating_cash:m.manualOperatingCash!=null&&Math.abs(m.manualOperatingCash)<=1e15?m.manualOperatingCash:null,capex:manualCapex,
 }};
 const manual=manualReady?Object.fromEntries(Object.keys(SCENARIOS).map(k=>[k,calculate(manualModel,assumptions,k,start,months,null,null,null)])):null;
 return {rows,base:map.moderate.rows,scenarioRows:Object.fromEntries(Object.entries(map).map(([k,v])=>[k,v.rows])),
  sliding:{anchor,historyMonthCount:model.chain.length},method:'Median historis + tren terkendali + musim terverifikasi',
  confidence:can?model.uncertainty:'Butuh setidaknya tiga bulan kalender berurutan dengan pendapatan terverifikasi',
  notes,history:model.all,assumptionsErrors:manual?.[chosen]?.bad??assumptionsErrors,sensitivity,commitments,scenario:chosen,manualInputs,manualScenarioRows:manual?Object.fromEntries(Object.entries(manual).map(([key,x])=>[key,x.rows])):null,parameters:Object.fromEntries(Object.entries(withDefaults(assumptions).a).filter(([k,n])=>n!=null&&assumptions?.[k]!=null&&String(assumptions[k]).trim()!==""))};
}
export function budgetOverview(rows=[],data={},forecast={}){
 const arr=(Array.isArray(rows)?rows:[]).map(r=>{
  const planned=number(r.planned),actual=number(r.actual),variance=r.reconciled===false?null:diff(actual,planned),percent=pct(variance,planned);
  const favorable=variance==null?null:['revenue','profit','kpi_revenue','kpi_profit'].includes(r.kind)?variance>=0:variance<=0;
  return {...r,planned,actual,variance,percent,favorable};
 });
 const insights=[];
 for(const r of arr.filter(x=>x.favorable===false&&x.percent!=null).sort((a,b)=>Math.abs(b.percent)-Math.abs(a.percent)).slice(0,4)){
  insights.push({key:r.key,title:r.label+(['revenue','profit'].includes(r.kind)?' di bawah target':' melebihi anggaran'),
   detail:(r.variance>0?'+':'')+rp.format(r.variance)+' ('+(r.percent>0?'+':'')+fmt.format(r.percent)+'%). Telusuri nominal penyumbang sebelum menyimpulkan penyebab.',
   href:'/finance?m=budget&budget=variance',metric:r.metric});
 }
 const due=forecast.commitments?.schedule;
 if(due?.status==='available'&&due.days?.length&&number(data.current?.cash)!=null){
  let cash=Number(data.current.cash),low=cash;
  for(const r of due.days){const n=number(r.net);if(n!=null){cash+=n;low=Math.min(low,cash)}}
  if(low<0)insights.push({key:'due_cash',title:'Jadwal tercatat berpotensi menekan kas',detail:'Proyeksi jatuh tempo tercatat dapat negatif. Lihat tagihan belum jatuh tempo dan saldo kas sebelum menjadwalkan pembayaran.',href:'/finance?m=cash&capital=forecast'});
 }
 const fund=forecast.rows?.find(x=>number(x.funding)>0);
 if(fund)insights.push({key:'forecast_cash',title:'Skenario membutuhkan tambahan kas',detail:rp.format(fund.funding)+' pada '+fund.month+' agar cadangan kas skenario tetap tercukupi.',href:'/finance?m=budget&budget=simulate'});
 const headroom=arr.find(r=>r.kind==='opex'&&r.planned>0&&r.actual>=0&&r.favorable&&r.percent<=-10&&r.reconciled===true);
 if(headroom)insights.push({key:'opex_headroom',title:'Biaya operasional di bawah anggaran',detail:'Periksa apakah hemat atau ada biaya yang belum dicatat sebelum memakai ruang anggaran.',href:'/finance?m=budget&budget=opex'});
 return {rows:arr,insights};
}
export function budgetingExport(budget,forecast,{from,to,business,branch}){
 const source=(budget?.rows??[]).map(r=>[r.label,r.kind,r.planned,r.actual,r.variance,r.percent]);
 const reportRows=(forecast?.rows??[]).map(r=>[r.month,r.revenue,r.costs,r.ebitda,r.net_profit,r.fcf,r.cash,r.funding,r.low,r.high]);
 const sheets=[
  {name:'Anggaran vs Aktual',cols:['Pos','Jenis','Anggaran','Aktual','Varian','Varian %'],types:['s','s','r','r','r','r'],rows:source},
  {name:'Proyeksi dan Skenario',cols:['Bulan','Pendapatan','HPP + OPEX','EBITDA','Laba Bersih','Free Cash Flow','Saldo Kas','Kebutuhan Kas','Kisaran Rendah','Kisaran Tinggi'],types:['s','r','r','r','r','r','r','r','r','r'],rows:reportRows},
  {name:'Metode & Asumsi',cols:['Asumsi atau dasar laporan','Nilai'],types:['s','s'],rows:[['Skenario',SCENARIOS[forecast?.scenario]?.label??'Tidak tersedia'],...Object.entries(forecast?.parameters??{}),...[forecast?.confidence,...(forecast?.notes??[])].filter(Boolean).map(n=>[n,''])]},
 ];
 if(forecast?.manualScenarioRows?.[forecast.scenario]?.length)sheets.push({
  name:'Simulasi Manual',cols:['Bulan','Pendapatan','EBITDA','Laba Bersih','FCF','Dasar'],types:['s','r','r','r','r','s'],
  rows:forecast.manualScenarioRows[forecast.scenario].map(x=>[x.month,x.revenue,x.ebitda,x.net_profit,x.fcf,'Asumsi manual, bukan jurnal atau proyeksi historis']),
 });
 return {title:'PRASARA Finance · Budgeting & Forecasting',business,period:from+' s.d. '+to+' · '+branch,sheets};
}

