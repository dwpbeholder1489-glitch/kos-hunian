import 'server-only';
import { financeCards, financeKpis, numberOrNull } from '@/lib/owner-terminal-dashboard.mjs';
import { ownerOperations } from '@/lib/owner-terminal-operations';

export async function ownerDashboard(db,business,range,metric,uid,view) {
  const membership=await db.rpc('my_finance_businesses');
  const financeAllowed=!membership.error&&Array.isArray(membership.data)&&membership.data.some(x=>x.id===business.id||x.kos_id===business.id);
  const args={p_kos:business.id,p_from:range.from,p_to:range.to};
  const readSeries=()=>financeAllowed?db.rpc('owner_terminal_series',{...args,p_span:range.period,p_metric:metric}):null;
  if(view==='series')return seriesResult(await readSeries(),range.period);
  const [financial,history,ops]=await Promise.all([
    financeAllowed?db.rpc('finance_workspace_overview',{...args,p_branch:null,p_compare_mode:'elapsed'}):null,
    readSeries(),
    ownerOperations(db,business,range,{financeAllowed:financeAllowed&&business.owner_id===uid,fullBusiness:business.owner_id===uid}),
  ]);
  const asOf=new Date().toISOString(),report=financial?.error?null:financial?.data;
  const overview=financeCards(report,range,asOf),kpis=financeKpis(overview,report,range);
  const unsafeProfit=report?.coverage?.no_cost_sales>0;
  const brief=[...ops.brief];
  const revenue=overview.find(x=>x.id==='revenue');
  if(revenue?.value!==null&&revenue?.previous!==null)brief.unshift({...revenue,label:'Pendapatan terhadap periode pembanding'});
  const {series,chartStatus}=seriesResult(history,range.period);
  const sparkId={revenue:'revenue',profit:'net_income',cashflow:'cashflow'}[metric];
  const sparkline=series.slice(-15).map(x=>x.value);
  if(sparkId&&sparkline.length>1&&sparkline.every(x=>x!==null)){const k=kpis.find(x=>x.id===sparkId);if(k)k.sparkline=sparkline;}
  return {...ops,brief,asOf,currency:'IDR',overview,kpis,series,
    financeStatus: membership.error||financial?.error?'Sumber laporan belum tersedia.':!financeAllowed?'Laporan keuangan tidak dapat diakses pada workspace ini.':
    unsafeProfit?'Laba belum ditampilkan: ada penjualan yang belum memiliki modal tercatat.':
    !report?.current?.journal_count?'Belum ada jurnal terposting untuk periode ini.':
    range.period==='ALL'?'Grafik mencakup seluruh riwayat tercatat. Kartu laporan menggunakan 365 hari terakhir.':null,
    chartStatus,
  };
}

function seriesResult(history,period) {
  const series=Array.isArray(history?.data)?history.data.slice(0,400).filter(x=>typeof x.date==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x.date)).map(x=>({
    date:x.date,value:numberOrNull(x.value),previous:period==='1D'?null:numberOrNull(x.previous),previousDate:period!=='1D'&&typeof x.previousDate==='string'?x.previousDate:null,
  })):[];
  return {series,chartStatus:history?.error?'Riwayat grafik belum dapat dimuat.':period==='1D'?'Sumber ini mencatat tanggal pembukuan, bukan jam. Pembanding tidak ditampilkan untuk hari yang masih berjalan.':null};
}
