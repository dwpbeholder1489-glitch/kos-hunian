'use client';
import { BackLink } from '@/components/NavigationBack';
import {useEffect,useState} from 'react';
import Link from 'next/link';
import NavIcon from '@/components/NavIcon';
import {pathAllowed} from '@/lib/business';
import {supabase} from '@/lib/supabase';
import {capitalAlerts,capitalMetric,projectedCash} from '@/lib/finance-capital.mjs';
import {FinanceCapitalViews} from './FinanceCapitalViews';
import {FinanceOverviewViews} from './FinanceOverviewViews';
import {FinanceCashForecast} from './FinanceCashForecast';
import {FinanceCreditPolicy} from './FinanceCreditPolicy';
import s from './FinanceCashCapital.module.css';

export const CASH_VIEWS=[
 ['bank','Kas & Bank','wallet'],['receivable','Piutang (AR)','/tagihan'],['payable','Utang (AP)','/pembelian'],
 ['flow','Arus Kas','swap'],['working','Modal Kerja','/layers'],['cycle','Siklus Kas (CCC)','edu-progress'],
 ['reconcile','Rekonsiliasi Bank','/pembukuan'],['forecast','Forecast Arus Kas','calendar'],['credit','Kebijakan Kredit','credit'],
];
const details=new Set(['bank','receivable','payable','working','cycle']);
const val=(v,k)=>capitalMetric(k,v);
export function useCashCapital({enabled,kosId,branch,from,to,priorFrom,priorTo,revision}){
 const [state,setState]=useState(null),[retry,again]=useState(0);
 const key=enabled&&kosId&&from&&to?[kosId,branch??'',from,to,priorFrom,priorTo,revision,retry].join(':'):null;
 useEffect(()=>{
  if(!key)return;
  const ctrl=new AbortController();
  const m={p_kos:kosId,p_from:from,p_to:to,p_branch:branch||null};
  const day={p_kos:kosId,p_as_of:to,p_branch:branch||null};
  const ask=(name,args)=>supabase.rpc(name,args).abortSignal(ctrl.signal).then(r=>({data:r.data??null,error:r.error?.message})).catch(()=>({data:null,error:'Data belum bisa dimuat.'}));
  void Promise.all([ask('finance_working_capital',m),ask('finance_cash_commitments',day),
     priorFrom&&priorTo?ask('finance_working_capital',{...m,p_from:priorFrom,p_to:priorTo}):null]).then(([w,a,p])=>{
    if(!ctrl.signal.aborted)setState({key,working:w.data?{...w.data,prior:p?.data??null}:null,aging:a.data,workingError:w.error,agingError:a.error});
  });
  return()=>ctrl.abort();
 },[key,kosId,branch,from,to,priorFrom,priorTo]);
 const current=key&&state?.key===key?state:null;
 return {...(current??{}),loading:Boolean(key&&!current),refresh:()=>again(c=>c+1)};
}
export function FinanceCashCapital({data,kos,kosId,branch,from,to,view,onView,onDetail,onToday,cashState}){
 const {working,aging,loading,workingError,agingError,refresh}=cashState??{};
 const locked=Boolean(branch||kos?.locs?.locked);
 const projection=projectedCash(data?.current?.cash,to,aging);
 const alerts=capitalAlerts({data,working,aging,projection});
 const bankPath='/pembukuan?tab=bank&bulan='+to.slice(0,7);
 return <div className={s.stack}>
  {view==='home'?<>
   <div className={s.tiles} aria-label="Menu Cash & Working Capital">{CASH_VIEWS.map(([id,label,icon])=><button key={id} type="button" onClick={()=>onView(id)}><span className={s.icon}><NavIcon name={icon} size={23}/></span><b>{label}</b></button>)}</div>
   <section className={s.panel}><header><h3>Perlu Tindak Lanjut {alerts.length>0&&<span className={s.count}>{alerts.length}</span>}</h3><p>Sinyal dari data yang tersedia, bukan dari angka simulasi.</p></header>
    {loading?<p role="status">Memeriksa likuiditas…</p>:alerts.length?<ul className={s.alerts}>{alerts.map(row=><li key={row.key}><button type="button" onClick={()=>onView(row.view)}>
     <NavIcon name="info" size={17}/><span><b>{row.title}</b><small>{row.detail}</small></span>{row.value!=null&&<strong>{val(row.value,'cash')}</strong>}<NavIcon name="next" size={15}/>
    </button></li>)}</ul>:<p className={s.notice}>Belum ada sinyal dari indikator yang dapat dihitung. Jadwal yang belum tersedia bukan berarti tidak ada utang.</p>}
   </section>
  </>:<>
   <div className={s.actions}><BackLink className="btn" href="/finance?m=cash">‹ Kembali</BackLink></div>
   {['receivable','payable'].includes(view)&&!locked&&(aging?.receivables?.reason==='current_snapshot_only'||aging?.payables?.reason==='current_snapshot_only')&&onToday&&
     <div className={s.actions}><button type="button" onClick={onToday}>Lihat posisi hari ini</button></div>}
   {details.has(view)&&<FinanceCapitalViews view={view} data={data} metrics={working} aging={aging} kos={kos} onDetail={onDetail} onView={onView}/>}
   {view==='flow'&&<FinanceOverviewViews view="cash" data={data} onDetail={onDetail} onView={onView}/>}
   {view==='forecast'&&<FinanceCashForecast key={[kosId,from,to,branch].join(':')} {...{data,aging,kos,branch,from,to,onView,onToday}}/>}
   {view==='credit'&&<FinanceCreditPolicy {...{data,aging,kos,kosId,branch,onView}}/>}
   {view==='reconcile'&&<section className={s.panel}><h3>Rekonsiliasi Bank</h3>
    <p>Cocokkan saldo rekening koran dengan jurnal pada periode {to.slice(0,7)} lewat Pembukuan. Hasil tetap berasal dari fitur rekonsiliasi yang sama.</p>
    {locked?<p className={s.notice}>Rekonsiliasi native berlaku untuk seluruh unit bisnis, bukan cabang. Pilih cakupan semua cabang jika hak akses memungkinkan.</p>:
     pathAllowed(kos,'/pembukuan')&&<div className={s.actions}><Link href={bankPath}>Buka Rekonsiliasi Bank</Link></div>}
   </section>}
  </>}
  {(workingError||agingError)&&<p className={s.notice} role="status">Sebagian data modul belum bisa dimuat atau aksesnya tidak tersedia. <button type="button" onClick={refresh}>Coba lagi</button></p>}
 </div>;
}
