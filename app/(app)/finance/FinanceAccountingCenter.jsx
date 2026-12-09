'use client';
import {useEffect,useRef,useState} from 'react';
import Link from 'next/link';
import NavIcon from '@/components/NavIcon';
import {canArea,pathAllowed} from '@/lib/business';
import {supabase} from '@/lib/supabase';
import {bulan,rp,tgl} from '@/lib/format';
import {FinanceAccountingViews} from './FinanceAccountingViews';
import {FinanceJournalRequests} from './FinanceJournalRequests';
import {FinanceAccountMapping} from './FinanceAccountMapping';
import {useStatementReview} from './FinanceStatementHub';
import s from './FinanceAccountingCenter.module.css';

export const ACCOUNTING_VIEWS=[
 ['journal','Jurnal Umum','/pembukuan'],['ledger','Buku Besar','/buku-besar'],['trial','Neraca Saldo','/neraca-saldo'],
 ['adjustment','Jurnal Penyesuaian','/pengalaman'],['closingjournal','Jurnal Penutup','/tutup-hari'],['bank','Rekonsiliasi Bank','/kas'],
 ['assets','Aset Tetap & Penyusutan','/aset'],['mapping','Mapping Akun (COA)','/alur'],['closing','Tutup Buku','lock'],
];
const readViews=new Set(['journal','ledger','trial']);
const reviewLabel={draft:'Draft',needs_adjustment:'Perlu Penyesuaian',verified:'Terverifikasi',closed:'Ditutup'};
const allowedDiag=new Set(['/pembukuan','/kas','/penjualan','/struk','/barang','/aset','/tindak-lanjut']);
function permitted(kos,href){
 if(typeof href!=='string'||!/^\/[a-z-]+(\/[^?#]+)?(\?[^#]*)?$/.test(href))return false;
 const path=href.split('?')[0],root='/'+path.split('/')[1];
 return allowedDiag.has(root)&&pathAllowed(kos,path);
}
function useAccountingDiagnostics(kosId,from,to,branch,enabled,revision){
 const [state,set]=useState(null);
 const key=enabled&&kosId&&from&&to?[kosId,from,to,branch,revision].join(':'):null;
 useEffect(()=>{
  if(!key)return;
  const controller=new AbortController();
  supabase.rpc('finance_accounting_diagnostics',{p_kos:kosId,p_from:from,p_to:to,p_branch:branch||null}).abortSignal(controller.signal)
   .then(({data,error})=>{if(!controller.signal.aborted)set({key,data,error:error?.message});})
   .catch(()=>{if(!controller.signal.aborted)set({key,error:'Diagnostik belum dapat dimuat.'});});
  return()=>controller.abort();
 },[key,kosId,from,to,branch]);
 return key&&state?.key===key?state:null;
}
function Diagnostics({kos,diagnostic,onView,onDetail}){
 if(!diagnostic)return <p className={s.notice} role="status">Memeriksa jurnal dan rekonsiliasi…</p>;
 if(diagnostic.error)return <p className={s.notice} role="alert">Diagnostik akuntansi belum tersedia untuk cakupan ini.</p>;
 const info=diagnostic.data??{},findings=info.items??[];
 return <section className={s.panel}><header className={s.panelHead}><div><h3>Temuan & Tindak Lanjut</h3><p>Hanya menampilkan pemeriksaan yang didukung data sumber.</p></div></header>
 {!findings.length?<p className={s.notice}>Tidak ada temuan pada pemeriksaan yang tersedia. Ini bukan opini audit.</p>:<ul className={s.findings}>{findings.map(row=><li key={row.key}>
  <span className={s.icon}><NavIcon name="info" size={20}/></span>
  <div><b>{row.label} {row.count!=null?'· '+Number(row.count).toLocaleString('id-ID'):''}</b><p>{row.detail}</p>
   <div className={s.actions}>
    {permitted(kos,row.href)&&(!info.branch_id||!row.href.startsWith('/pembukuan'))?<Link href={row.href}>Buka sumber</Link>:
     <button type="button" onClick={()=>onView?.(row.key==='bank_reconciliation'?'bank':'journal')}>Periksa cakupan ini</button>}
    {(row.anchors??[]).filter(a=>permitted(kos,a.href)&&(!info.branch_id||!a.href.startsWith('/pembukuan'))).slice(0,3).map((a,i)=><Link href={a.href} key={i}>{a.number||'Bukti '+(i+1)}</Link>)}
   </div>
  </div>
 </li>)}</ul>}</section>;
}
function Closing({kos,from,to,branch,reviewState,view,data,onView,onDetail}){
 const {review,validation,loading,error}=reviewState??{};
 const month=to.slice(0,7),route='/pembukuan?tab=periode&bulan='+month;
 const canOpen=!branch&&canArea(kos,'team')&&pathAllowed(kos,'/pembukuan');
 const find=key=>validation?.checks?.find(x=>x.key===key);
 const steps=[
 ['Pemeriksaan Data',find('journal_balance')?.status,()=>onView('journal')],
 ['Jurnal Penyesuaian',find('opening_continuity')?.status==='fail'?'fail':null,()=>onView('adjustment')],
 ['Jurnal Penutup',null,()=>onView('closingjournal')],
 ['Hitung Laba/Rugi',find('equity_rollforward')?.status,()=>onDetail?.('net_income')],
 ['Tutup Periode',review?.finance_closed?'pass':find('close_status')?.status,null],
 ];
 if(view==='closingjournal')return <section className={s.panel}><h3>Jurnal Penutup</h3>
  <p>PRASARA menghitung laba berjalan di ekuitas. Mekanisme Tutup Buku yang tersedia mengunci periode, bukan memposting jurnal penutup otomatis.</p>
  <p>Laba/rugi tercatat: <b>{data?.current?.net_income==null?'—':rp(data.current.net_income)}</b></p>
  <div className={s.actions}><button type="button" onClick={()=>onDetail?.('net_income')}>Lihat jurnal laba/rugi</button><button type="button" onClick={()=>onView('closing')}>Buka alur Tutup Buku</button></div>
 </section>;
 return <section className={s.panel}><h3>Tutup Buku</h3>
  {loading&&<p role="status">Memeriksa kelengkapan…</p>}{error&&<p role="alert">Pemeriksaan periode belum dapat dimuat.</p>}
  <ol className={s.steps}>{steps.map(([title,status,action],i)=><li key={title}>
   <span data-tone={status==='pass'?'good':status==='fail'?'bad':'neutral'}>{i+1}</span><div><b>{title}</b><small>{status==='pass'?'Pemeriksaan lulus':status==='fail'?'Perlu diperiksa':title==='Jurnal Penutup'?'Tidak ada posting penutup otomatis':'Belum selesai atau belum tersedia'}</small></div>
   {action&&<button type="button" onClick={action}>Lihat</button>}
  </li>)}</ol>
  <p><b>Rentang:</b> {tgl(from)} – {tgl(to)} · <b>Status:</b> {reviewLabel[review?.status]??'Belum tersedia'}</p>
  <p>Jika memilih Tutup Buku di Pembukuan, periode native {bulan(month)} akan ditinjau. Pembukaan kembali memerlukan izin pemilik dan alasan yang tercatat.</p>
  {!validation?.ready&&!review?.finance_closed&&<p className={s.notice}>Rentang terpilih belum lulus pemeriksaan final. Tinjau data sebelum mengunci periode.</p>}
  {canOpen&&<div className={s.actions}><Link href={route}>Buka Tutup Buku di Pembukuan</Link><Link href="/finance?m=statements">Buka Financial Statements</Link></div>}
  {branch&&<p className={s.notice}>Tutup buku berlaku untuk seluruh unit bisnis, bukan hanya satu cabang.</p>}
 </section>;
}

export function FinanceAccountingCenter({kos,kosId,branch,from,to,data,revision,view,onView,onDetail,onPosted}){
 const serial=useRef(0),[command,setCommand]=useState(null);
 const review=useStatementReview({enabled:view==='home'||view==='closing'||view==='closingjournal',kosId,from,to,branch,ver:revision});
 const diagnostic=useAccountingDiagnostics(kosId,from,to,branch,view==='home',revision);
 const next=(k)=>{setCommand(null);onView(k);};
 const goAuthor=(type,id)=>{onView('workflow');setCommand({kind:type,id,token:++serial.current});};
 const nativeMonth=to.slice(0,7);
 const advancedView=readViews.has(view);
 return <div className={s.center}>
  <div className={s.quickTabs} role="group" aria-label="Tampilan Accounting Center">
   {view!=='home'&&<button type="button" onClick={()=>next('home')}>‹ Accounting Center</button>}
   {view==='workflow'&&<button type="button" onClick={()=>next('journal')}>Jurnal Umum</button>}
  </div>
  {view==='home'&&<>
   <div className={s.tiles}>{ACCOUNTING_VIEWS.map(([k,name,icon])=><button key={k} type="button" onClick={()=>next(k)}><span className={s.icon}><NavIcon name={icon} size={23}/></span><b>{name}</b></button>)}</div>
   <button type="button" className={s.summary} onClick={()=>next('closing')}><span className={s.icon}><NavIcon name={review.review?.finance_closed?'lock':'info'} size={23}/></span><span>Status Periode <b>{review.loading?'Memeriksa…':reviewLabel[review.review?.status]??'Belum tersedia'}</b></span><NavIcon name="next" size={18}/></button>
   <Diagnostics {...{kos,diagnostic,onView:next,onDetail}}/>
  </>}
  {advancedView&&<FinanceAccountingViews {...{view,data,kos,kosId,branch,from,to,onDetail,revision}} onView={next} onAuthor={()=>goAuthor('new')} onReverse={id=>goAuthor('reverse',id)}/>}
  {(view==='workflow'||view==='adjustment')&&<FinanceJournalRequests {...{kosId,branch,command,onPosted}} ver={revision} adjustment={view==='adjustment'}/>}
  {view==='mapping'&&<FinanceAccountMapping key={kosId} {...{kos,kosId,data,onDetail}}/>}
  {(view==='closing'||view==='closingjournal')&&<Closing {...{kos,from,to,branch,view,data,onDetail}} reviewState={review} onView={next}/>}
  {(view==='bank'||view==='assets')&&<section className={s.panel}>
   <h3>{view==='bank'?'Rekonsiliasi Bank':'Aset Tetap & Penyusutan'}</h3>
   <p>{view==='bank'?'Cocokkan mutasi rekening dengan jurnal dan tinjau selisih di Pembukuan.':'Gunakan register aset yang sama untuk perolehan, penyusutan, dan pelepasan aset.'}</p>
   {branch&&<p className={s.notice}>Halaman sumber memakai pengaturan cakupannya sendiri; periksa cakupan sebelum mengubah data.</p>}
   <div className={s.actions}>{view==='bank'?(pathAllowed(kos,'/pembukuan')&&<Link href={'/pembukuan?tab=bank&bulan='+nativeMonth}>Buka Rekonsiliasi Bank</Link>):
   pathAllowed(kos,'/aset')&&<Link href="/aset">Buka Register Aset</Link>}</div>
  </section>}
 </div>;
}
