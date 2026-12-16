export const chartPeriods=Object.freeze(['1D','1W','1M','3M','1Y','ALL']);
export const chartMetrics=Object.freeze(['revenue','profit','cashflow','equity','volume']);
export const widgetIds=Object.freeze(['overview','chart','kpi','quick','pulse','movers','activity','brief']);
export const overviewIds=Object.freeze(['assets','liabilities','equity','revenue','gross_profit','net_income','cash','receivables','payables']);
export const dashboardDefaults=Object.freeze({widgets:widgetIds,metrics:overviewIds,period:'1M',metric:'revenue'});
const day=86400000;
const localDate=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Jakarta',year:'numeric',month:'2-digit',day:'2-digit'});
const durations={'1D':1,'1W':7,'1M':30,'3M':90,'1Y':365,ALL:365};
const iso=(stamp)=>new Date(stamp).toISOString().slice(0,10);
export const terminalKey=(key)=>typeof key==='string'&&/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(key);
export const numberOrNull=(value)=>typeof value==='number'&&Number.isFinite(value)?value:null;
const subset=(items,allowed)=>Array.isArray(items)&&items.length>0&&items.length<=allowed.length&&new Set(items).size===items.length&&items.every(x=>allowed.includes(x));
export function dashboardPrefs(value) {
  if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).length!==4)return null;
  const {widgets,metrics,period,metric}=value;
  if(!subset(widgets,widgetIds)||!subset(metrics,overviewIds)||!chartPeriods.includes(period)||!chartMetrics.includes(metric))return null;
  return {widgets:[...widgets],metrics:[...metrics],period,metric};
}
export function dateRange(period,now=new Date()) {
  if(!chartPeriods.includes(period))return null;
  const parts=Object.fromEntries(localDate.formatToParts(now).map(({type,value})=>[type,value]));
  const local=Date.UTC(Number(parts.year),Number(parts.month)-1,Number(parts.day));
  const end=period==='1D'||period==='ALL'?local:local-day;
  const size=durations[period];
  return {period,today:iso(local),yesterday:iso(local-day),from:iso(end-(size-1)*day),to:iso(end),
    priorFrom:iso(end-(2*size-1)*day),priorTo:iso(end-size*day),size};
}
function balanceClass(rows,type,cls) {
  const values=Array.isArray(rows)?rows.filter(x=>x.type===type&&x.cls===cls).map(x=>numberOrNull(x.amount)):[];
  return values.length&&values.every(x=>x!==null)?values.reduce((a,b)=>a+b,0):null;
}
function equity(values) {
  const a=numberOrNull(values.assets),l=numberOrNull(values.liabilities),book=numberOrNull(values.equity);
  return a!==null&&l!==null&&book!==null&&Math.abs(a-l-book)<1?a-l:null;
}
const gapFree=(record)=>record?.coverage?.no_cost_sales===0;
const amount=(metric,record,statements)=>{
  if(metric==='equity')return equity(record);
  if(metric==='receivables')return balanceClass(statements?.balance,'aset','piutang');
  if(metric==='payables')return balanceClass(statements?.balance,'kewajiban','utang_usaha');
  if(['gross_profit','net_income'].includes(metric)&&!gapFree(record))return null;
  return numberOrNull(record[metric]);
};
export const overviewLabels={
 assets:'Total aset',liabilities:'Total kewajiban',equity:'Ekuitas bersih',revenue:'Pendapatan',
 gross_profit:'Laba kotor',net_income:'Laba bersih',cash:'Kas dan bank',receivables:'Piutang',payables:'Utang usaha'
};
const snapshotIds=['assets','liabilities','equity','cash','receivables','payables'];
export function financeCards(report,range,asOf) {
  const current=report?.current??{},prior=report?.prior??{};
  const comparison=range.period!=='1D'&&report?.prior_from&&report?.prior_to?`${report.prior_from} – ${report.prior_to}`:null;
  return overviewIds.map(id=>({
    id,label:overviewLabels[id],kind:'currency',polarity:['liabilities','payables','receivables'].includes(id)?'lower':'higher',
    value:amount(id,current,report?.statements),previous:range.period==='1D'?null:amount(id,prior,undefined),
    source:'Jurnal terposting · '+(report?.basis==='akrual_sederhana'?'Akrual sederhana':'pembukuan PRASARA'),
    period:snapshotIds.includes(id)?`Per ${range.to}`:range.from===range.to?range.to:`${range.from} – ${range.to}`,
    comparison,at:asOf,
    href: report?'/finance?m=statements&report='+ (snapshotIds.includes(id)?'balance':'income'):null,
  }));
}
export function financeKpis(cards,report,range) {
  const result=cards.filter(x=>['revenue','net_income','cash'].includes(x.id));
  if(!report)return result;
  const current=report.current??{},prior=report.prior??{};
  function net(x){
    if(x.coverage?.cash_unclassified_count!==0||numberOrNull(x.cash_in)===null||numberOrNull(x.cash_out)===null)return null;
    return x.cash_in-x.cash_out;
  }
  return [...result,{id:'cashflow',label:'Arus kas bersih',kind:'currency',polarity:'neutral',value:net(current),previous:range.period==='1D'?null:net(prior),
    period:range.from+' – '+range.to,comparison:range.period==='1D'?null:report.prior_from+' – '+report.prior_to,source:'Penerimaan dikurangi pengeluaran kas terposting',href:'/finance?m=statements&report=cash'}];
}
export const maskSafeRoutes=Object.freeze(['/finance','/kasir','/penjualan','/belanja','/pembelian','/pembayaran','/pengeluaran','/barang','/inventaris','/tagihan','/kas','/mutasi','/laporan','/laporan-toko','/laporan-jasa','/laporan-kustom','/kamar','/pesanan','/proyek','/pembukuan','/aktivitas','/dana','/kasbon','/stok','/kontak','/supplier','/piutang','/utang','/tutup-hari']);
export function dashboardHref(href) {
  if(typeof href!=='string'||!href.startsWith('/')||href.startsWith('//')||href.includes('\\')||href.includes('#'))return null;
  try {const u=new URL(href,'https://terminal.invalid');return u.origin==='https://terminal.invalid'&&maskSafeRoutes.includes(u.pathname)?u.pathname+u.search:null;}
  catch{return null;}
}
