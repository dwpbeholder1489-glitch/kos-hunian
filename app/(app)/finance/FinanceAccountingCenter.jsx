'use client';
import {useEffect,useRef,useState} from 'react';
import Link from 'next/link';
import NavIcon from '@/components/NavIcon';
import {canArea,pathAllowed} from '@/lib/business';
import {supabase} from '@/lib/supabase';
import {bulan,monthEnd,rp,tgl} from '@/lib/format';
import {FinanceAccountingViews} from './FinanceAccountingViews';
import {FinanceJournalRequests} from './FinanceJournalRequests';
import {FinanceAccountMapping} from './FinanceAccountMapping';
import {useStatementReview} from './FinanceStatementHub';
import FinanceBookOverview from './FinanceBookOverview';
import FinanceCoreOverview from './FinanceCoreOverview';
import FinanceCoreSubledger from './FinanceCoreSubledger';
import {CORE_VIEWS} from '@/lib/finance-accounting-core.mjs';
import s from './FinanceAccountingCenter.module.css';

export const ACCOUNTING_VIEWS=[
 ['journal','Jurnal Umum','/pembukuan'],['ledger','Buku Besar','/buku-besar'],['trial','Neraca Saldo','/neraca-saldo'],
 ['adjustment','Jurnal Penyesuaian','/pengalaman'],['closingjournal','Jurnal Penutup','/tutup-hari'],['bank','Rekonsiliasi Bank','/kas'],
 ['assets','Aset Tetap & Penyusutan','/aset'],['mapping','Mapping Akun (COA)','/alur'],['closing','Tutup Buku','lock'],
];
const bookTabs=[
 ['home','Overview','/analisis'],['core','Modul A','/alur'],['journal','Jurnal','/pembukuan'],
 ['ledger','Buku Besar','/buku-besar'],['statements','Laporan','/laporan'],['closing','Tutup Buku','lock'],
];
const directory=[
 ['mapping','Chart of Accounts','/alur'],['journal','Jurnal Umum','/pembukuan'],['ledger','Buku Besar','/buku-besar'],
 ['subledger','Buku Pembantu Piutang & Utang','/kontak'],['trial','Neraca Saldo','/neraca-saldo'],['adjustment','Jurnal Penyesuaian','/pengalaman'],
 ['assets','Aset Tetap','/aset'],['inventory','Persediaan & HPP','/barang'],['receivable','Piutang (AR)','/tagihan'],
 ['payable','Utang (AP)','/pembelian'],['cashbank','Kas & Bank','wallet'],['tax','Perpajakan','credit'],
 ['bank','Rekonsiliasi Bank','/kas'],['budget','Anggaran','/anggaran'],['consolidation','Konsolidasi','/layers'],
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
function Diagnostics({kos,diagnostic,onView,onIntelligence,allowNativeMonth}){
 if(!diagnostic)return <p className={s.notice} role="status">Memeriksa jurnal dan rekonsiliasi…</p>;
 if(diagnostic.error)return <p className={s.notice} role="alert">Diagnostik akuntansi belum tersedia untuk cakupan ini.</p>;
 const info=diagnostic.data??{},findings=info.items??[];
 return <section className={s.panel}><header className={s.panelHead}><div><h3>Peringatan & Tindak Lanjut</h3><p>Pemeriksaan berdasarkan bukti jurnal yang tersedia.</p></div><button type="button" onClick={onIntelligence}>Intelligence <NavIcon name="next" size={14}/></button></header>
 {!findings.length?<p className={s.notice}>Tidak ada temuan pada pemeriksaan yang tersedia. Ini bukan opini audit.</p>:<ul className={s.findings}>{findings.map(row=><li key={row.key}>
  <span className={s.icon}><NavIcon name="info" size={20}/></span>
  <div><b>{row.label} {row.count!=null?'· '+Number(row.count).toLocaleString('id-ID'):''}</b><p>{row.detail}</p>
   <div className={s.actions}>
    {permitted(kos,row.href)&&((allowNativeMonth&&!info.branch_id)||!row.href.startsWith('/pembukuan'))?<Link href={row.href}>Buka sumber</Link>:
     <button type="button" onClick={()=>onView?.(row.key==='bank_reconciliation'?'bank':'journal')}>Periksa cakupan ini</button>}
    {(row.anchors??[]).filter(a=>permitted(kos,a.href)&&((allowNativeMonth&&!info.branch_id)||!a.href.startsWith('/pembukuan'))).slice(0,3).map((a,i)=><Link href={a.href} key={i}>{a.number||'Bukti '+(i+1)}</Link>)}
   </div>
  </div>
 </li>)}</ul>}</section>;
}
function Closing({kos,from,to,branch,reviewState,view,data,onView,onDetail,onStatement}){
 const {review,validation,loading,error}=reviewState??{};
 const month=to.slice(0,7),route='/pembukuan?tab=periode&bulan='+month;
 const isMonthly=from===month+'-01'&&to===monthEnd(month);
 const canOpen=isMonthly&&!branch&&canArea(kos,'team')&&pathAllowed(kos,'/pembukuan');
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
  {canOpen&&<div className={s.actions}><Link href={route}>Buka Tutup Buku di Pembukuan</Link><button type="button" onClick={()=>onStatement('home')}>Buka Financial Statements</button></div>}
  {branch&&<p className={s.notice}>Tutup buku berlaku untuk seluruh unit bisnis, bukan hanya satu cabang.</p>}{!isMonthly&&<p className={s.notice}>Pilih rentang satu bulan penuh untuk meninjau penguncian bulan tersebut.</p>}
 </section>;
}

export function FinanceAccountingCenter({kos,kosId,branch,from,to,data,revision,view,onView,onDetail,onPosted,onStatement,onFinanceView,onIntelligence,initialLedgerCode,onOpenLedgerAccount}){
 const serial=useRef(0),[command,setCommand]=useState(null);
 const review=useStatementReview({enabled:view==='home'||view==='closing'||view==='closingjournal',kosId,from,to,branch,ver:revision});
 const diagnostic=useAccountingDiagnostics(kosId,from,to,branch,view==='home'||view==='core',revision);
 const next=(k)=>{setCommand(null);onView(k);};
 const goAuthor=(type,id)=>{onView('workflow');setCommand({kind:type,id,token:++serial.current});};
 const nativeMonth=to.slice(0,7);
 const advancedView=readViews.has(view);
 const allowNativeMonth=!branch&&from===nativeMonth+'-01'&&to===monthEnd(nativeMonth);
 const activeTab=view==='workflow'?'journal':view;
 const menuAction=(k)=>{
  if(k==='statements')return onStatement('home');
  if(k==='budget')return onFinanceView('budget','budget','home');
  if(['receivable','payable','cashbank'].includes(k))
   return onFinanceView('cash','capital',k==='cashbank'?'bank':k);
  next(k);
 };
 const canConsolidate=!branch&&pathAllowed(kos,'/konsolidasi');
 return <div className={s.center}>
  <nav className={s.bookTabs} aria-label="Navigasi Pembukuan">
   {bookTabs.map(([k,label,icon])=><button type="button" key={k} onClick={()=>menuAction(k)} aria-current={activeTab===k?'page':undefined}><NavIcon name={icon} size={17}/><span>{label}</span></button>)}
  </nav>
  {view==='core'&&<>
   <FinanceCoreOverview {...{data,kosId,from,to,branch,revision,onDetail}} onView={next}/>
   <section className={s.panel}><h3>Modul terkait</h3><p>Alur berikut dikelola di modul PRASARA yang sudah ada.</p>
    <div className={s.actions}>{[['inventory','Persediaan & HPP'],['assets','Aset Tetap'],['statements','Laporan Keuangan'],['closing','Tutup Buku']].map(([k,name])=><button type="button" key={k} onClick={()=>menuAction(k)}>{name}</button>)}
     {canConsolidate&&<Link href="/konsolidasi">Konsolidasi entitas (cakupan terpisah)</Link>}
    </div>
   </section>
   <Diagnostics {...{kos,diagnostic,onView:next,onIntelligence,allowNativeMonth}}/>
  </>}
  {CORE_VIEWS.some(([k])=>k===activeTab)&&<nav className={s.quickTabs} aria-label="Lima alat Modul A">
   <button type="button" onClick={()=>next('core')}>Ringkasan Modul A</button>
   {CORE_VIEWS.filter(([k])=>k!==activeTab).map(([k,name])=><button type="button" key={k} onClick={()=>next(k)}>{name}</button>)}
  </nav>}
  {view==='home'&&<>
   <button className={s.summary} type="button" onClick={()=>next('core')}><span className={s.icon}><NavIcon name="/pembukuan" size={23}/></span><span>Modul A <b>Buka Pembukuan Inti</b></span><NavIcon name="next" size={18}/></button>
   <FinanceBookOverview {...{data,onDetail,onStatement}}/>
   <section className={s.panel}><header className={s.panelHead}><div><h3>Modul Pembukuan & Akuntansi</h3><p>Satu buku jurnal terposting. Pintasan menuju modul PRASARA yang sudah ada.</p></div></header>
    <div className={s.tiles}>{directory.filter(([k])=>k!=='consolidation'||canConsolidate).map(([k,name,icon])=>k==='consolidation'
      ?<Link key={k} href="/konsolidasi" title="Konsolidasi memakai cakupan entitas dan periodenya sendiri"><span className={s.icon}><NavIcon name={icon} size={21}/></span><b>{name}</b></Link>
      :<button key={k} type="button" onClick={()=>menuAction(k)}><span className={s.icon}><NavIcon name={icon} size={21}/></span><b>{name}</b></button>)}</div>
   </section>
   <div className={s.homeBottom}>
    <section className={s.panel}><h3>Tutup Buku</h3><p>Periksa status jurnal dan kelengkapan sebelum mengunci periode ini.</p>
     <button type="button" className={s.summary} onClick={()=>next('closing')}><span className={s.icon}><NavIcon name={review.review?.finance_closed?'lock':'info'} size={23}/></span><span>Status Periode <b>{review.loading?'Memeriksa…':reviewLabel[review.review?.status]??'Belum tersedia'}</b></span><NavIcon name="next" size={18}/></button>
    </section>
    <Diagnostics {...{kos,diagnostic,onView:next,onIntelligence,allowNativeMonth}}/>
   </div>
  </>}
  {view==='subledger'&&<FinanceCoreSubledger {...{kosId,branch,to,revision}} open={menuAction}/>}
  {view==='tax'&&<section className={s.panel}><h3>Perpajakan</h3>
   <p>Beban pajak penghasilan yang teridentifikasi di jurnal: <b>{data?.current?.tax==null?'—':rp(data.current.tax)}</b>. Ini bukan perhitungan atau pelaporan pajak lengkap.</p>
   <div className={s.actions}><button type="button" onClick={()=>onDetail('tax')}>Lihat sumber jurnal pajak</button>
    {!branch&&pathAllowed(kos,'/analisis')&&<Link href="/analisis?m=pajak">Buka Analisis Pajak (filter terpisah)</Link>}
   </div>
  </section>}
  {view==='inventory'&&<section className={s.panel}><h3>Persediaan & HPP</h3>
   <p>HPP ditelusuri ke jurnal dalam cakupan terpilih. Nilai persediaan dari modul operasional adalah posisi saat ini, bukan saldo pada tanggal historis.</p>
   <div className={s.actions}><button type="button" onClick={()=>onDetail('cogs')}>Lihat sumber HPP</button>
    <button type="button" onClick={()=>onStatement('balance')}>Saldo persediaan dalam Neraca</button>
    {!branch&&pathAllowed(kos,'/barang')&&<Link href="/barang">Barang & Stok saat ini</Link>}
   </div>
  </section>}
  {advancedView&&<FinanceAccountingViews {...{view,data,kos,kosId,branch,from,to,onDetail,revision}} onView={next} {...{initialLedgerCode,onOpenLedgerAccount}} onOpenDrafts={()=>next('workflow')} onAuthor={()=>goAuthor('new')} onReverse={id=>goAuthor('reverse',id)}/>}
  {(view==='workflow'||view==='adjustment')&&<FinanceJournalRequests {...{kosId,branch,command,onPosted}} ver={revision} adjustment={view==='adjustment'}/>}
  {view==='mapping'&&<FinanceAccountMapping key={kosId} {...{kos,kosId,data,onDetail,onOpenLedgerAccount}}/>}
  {(view==='closing'||view==='closingjournal')&&<Closing {...{kos,from,to,branch,view,data,onDetail,onStatement}} reviewState={review} onView={next}/>}
  {(view==='bank'||view==='assets')&&<section className={s.panel}>
   <h3>{view==='bank'?'Rekonsiliasi Bank':'Aset Tetap & Penyusutan'}</h3>
   <p>{view==='bank'?'Cocokkan mutasi rekening dengan jurnal dan tinjau selisih di Pembukuan.':'Gunakan register aset yang sama untuk perolehan, penyusutan, dan pelepasan aset.'}</p>
   {branch&&<p className={s.notice}>Halaman sumber memakai pengaturan cakupannya sendiri; periksa cakupan sebelum mengubah data.</p>}{view==='bank'&&!allowNativeMonth&&<p className={s.notice}>Rekonsiliasi tersedia pada satu bulan penuh tanpa filter cabang. Sesuaikan filter sebelum membuka halaman sumber.</p>}
   <div className={s.actions}>{view==='bank'?(allowNativeMonth&&pathAllowed(kos,'/pembukuan')&&<Link href={'/pembukuan?tab=bank&bulan='+nativeMonth}>Buka Rekonsiliasi Bank</Link>):
   pathAllowed(kos,'/aset')&&<Link href="/aset">Buka Register Aset</Link>}</div>
  </section>}
 </div>;
}
