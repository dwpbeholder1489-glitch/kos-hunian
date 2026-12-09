'use client';
import {useEffect,useState} from 'react';
import Link from 'next/link';
import NavIcon from '@/components/NavIcon';
import {pathAllowed} from '@/lib/business';
import {toast} from '@/components/ui';
import {supabase} from '@/lib/supabase';
import {rp,tglTs} from '@/lib/format';
import {FRAMEWORKS,NOTES_FIELDS,REVIEW_LABELS,STATEMENT_VIEWS} from '@/lib/finance-statements.mjs';
import s from './FinanceStatementHub.module.css';

const CHECK_LABELS={pass:'Lolos',fail:'Perlu dicek',warning:'Perlu dicek',unavailable:'Belum dapat diuji'};
const ACTION_LABELS={native_close:'Periode ditutup di Pembukuan',native_reopen:'Periode dibuka kembali di Pembukuan',verify:'Verifikasi internal',needs_adjustment:'Minta penyesuaian',draft:'Kembali ke draft',save_notes:'Simpan catatan'};
const guard=(kos,path)=>pathAllowed(kos,path.split('?')[0]);
const legalNote='Kerangka acuan tidak mengubah cara jurnal dicatat. Verifikasi ini internal, bukan opini audit atau pernyataan kepatuhan terhadap SAK.';
export function useStatementReview({enabled,kosId,from,to,branch,ver}){
 const [seq,refresh]=useState(0),[current,setCurrent]=useState(null);
 const key=enabled&&kosId&&from&&to?[kosId,from,to,branch??'',ver??'',seq].join(':'):null;
 useEffect(()=>{
  if(!key)return;
  const controller=new AbortController();
  const args={p_kos:kosId,p_from:from,p_to:to,p_branch:branch||null};
  (async()=>{
   const r=await supabase.rpc('finance_statement_review',args).abortSignal(controller.signal);
   if(controller.signal.aborted)return;
   if(r.error||!r.data){setCurrent({key,error:r.error?.message||'Status laporan belum tersedia.'});return;}
   if(r.data.validation){setCurrent({key,review:r.data,validation:r.data.validation});return;}
   const x=await supabase.rpc('finance_statement_validation',args).abortSignal(controller.signal);
   if(!controller.signal.aborted)setCurrent({key,review:r.data,validation:x.data,error:x.error?.message});
  })().catch(()=>{if(!controller.signal.aborted)setCurrent({key,error:'Status belum bisa dimuat.'});});
  return()=>controller.abort();
 },[key,kosId,from,to,branch]);
 const active=key&&current?.key===key?current:null;
 return {...(active??{}),loading:Boolean(key&&!active),refresh:()=>refresh(s=>s+1)};
}

export function FinanceStatementHub({kos,kosId,from,to,branch,month,view,onView,reviewState,report,prepared,onPrepare,onClear,preparing}){
 const {review,validation,error,loading,refresh}=reviewState??{};
 const available=Boolean(review);
 const status=REVIEW_LABELS[review?.status];
 const linkedMonth=(to??month??'').slice(0,7);
 const period=linkedMonth?'/pembukuan?tab=periode&bulan='+linkedMonth:'/pembukuan?tab=periode';
 const journal=linkedMonth?'/pembukuan?tab=jurnal&bulan='+linkedMonth:'/pembukuan?tab=jurnal';
 const consolidation=from&&to?'/konsolidasi?dari='+from+'&sampai='+to:'/konsolidasi';
 const scope=[kosId,from,to,branch??''].join(':');
 return <div className={s.wrap}>
  {view==='home'&&<div className={s.list} aria-label="Pilih laporan">
   {STATEMENT_VIEWS.map(([key,title,en,icon])=><button key={key} type="button" onClick={()=>onView(key)}>
    <span className={s.icon}><NavIcon name={icon} size={22}/></span><span><b>{title}</b><small>{en}</small></span><NavIcon name="next" size={18}/>
   </button>)}
  </div>}
  {view==='home'&&<section className={s.status} data-tone={review?.status??''} aria-label="Status laporan keuangan">
   <header><span className={s.icon}><NavIcon name={review?.status==='closed'?'lock':review?.status==='verified'?'done':'info'} size={22}/></span>
    <div><h3>Status Laporan</h3><p>{loading?'Memeriksa jurnal…':status??'Belum tersedia'}{review?.stale?' · peninjauan kedaluwarsa':''}</p></div>
   </header>
   {review?.status==='closed'&&<p>Periode dikunci di Pembukuan. Penutupan tidak otomatis berarti laporan sudah diverifikasi.</p>}
   {review?.stale&&<p>Jurnal atau catatan berubah sejak verifikasi. Tinjau dan verifikasi ulang sebelum menggunakan versi ini.</p>}
   {error&&<div role="alert"><p>Status atau pemeriksaan belum dapat dimuat.</p><button type="button" onClick={refresh}>Coba lagi</button></div>}
   {validation&&<details open><summary>Pemeriksaan konsistensi</summary><ul className={s.checks}>
    {(validation.checks??[]).map(x=><li key={x.key}><span><b>{x.label}</b><small>{x.detail}</small></span><strong data-check={x.status}>{CHECK_LABELS[x.status]??'Periksa'}{typeof x.difference==='number'&&Math.abs(x.difference)>=.005?' · '+rp(x.difference):''}</strong></li>)}
   </ul></details>}
   {available&&<ReviewControls key={scope} {...{kosId,from,to,branch,review,refresh}}/>}
   <p className={s.note}>{legalNote}</p>
  </section>}
  {view==='notes'&&<NotesEditor key={scope+':'+(review?.updated_at??review?.fingerprint??'')} {...{kosId,from,to,branch,review,refresh,loading,error}}/>}
  {view==='home'&&<div className={s.actions} aria-label="Tindakan laporan">
   {guard(kos,journal)&&<Link href={journal}>Buka jurnal <NavIcon name="next" size={15}/></Link>}
   {guard(kos,period)&&review?.can_edit&&<Link href={period}>{review.finance_closed?'Lihat penguncian':'Tutup buku di Pembukuan'} <NavIcon name="next" size={15}/></Link>}
   {guard(kos,consolidation)&&<Link href={consolidation}>Laporan konsolidasi <NavIcon name="next" size={15}/></Link>}
   <button type="button" onClick={onPrepare} disabled={!report||preparing}>{preparing?'Menyiapkan…':'Siapkan PDF untuk cetak / WhatsApp'}</button>
  </div>}
  {view==='home'&&available&&<details className={s.history}><summary>Riwayat peninjauan</summary>
   {review.history?.length?<ol>{review.history.map((h,i)=><li key={h.id??i}><b>{ACTION_LABELS[h.action]??REVIEW_LABELS[h.status]??'Pembaruan'}</b><span>{[h.period_month?.slice(0,7),h.created_at&&tglTs(h.created_at)].filter(Boolean).join(' · ')}</span>{h.note&&<p>{h.note}</p>}</li>)}</ol>:<p>Belum ada riwayat peninjauan pada cakupan ini.</p>}
   {guard(kos,period)&&<Link href={period}>Lihat riwayat penguncian di Pembukuan</Link>}
  </details>}
  {view==='home'&&prepared&&<ShareControls prepared={prepared} onClear={onClear}/>}
 </div>;
}
function ReviewControls({kosId,from,to,branch,review,refresh}){
 const [note,setNote]=useState(''),[busy,setBusy]=useState(false);
 if(!review.can_edit||review.finance_closed||review.status==='closed')return null;
 async function act(action){
  if(busy)return;
  if(action==='needs_adjustment'&&note.trim().length<5)return toast('Tulis alasan penyesuaian terlebih dahulu.');
  setBusy(true);
  try{
   const {error}=await supabase.rpc('finance_statement_review_save',{p_kos:kosId,p_from:from,p_to:to,p_branch:branch||null,p_action:action,p_note:note.trim()||null,p_expected_fingerprint:review.fingerprint??null});
   if(error)throw error;
   setNote('');refresh();toast('Peninjauan laporan disimpan.');
  }catch(e){toast(e?.message||'Peninjauan gagal disimpan.');}finally{setBusy(false);}
 }
 return <div className={s.review}><label>Catatan pemeriksa<textarea maxLength={1000} rows={2} value={note} onChange={e=>setNote(e.target.value)}/></label>
  <div className={s.actions}>
   <button type="button" disabled={busy||!review.can_verify} onClick={()=>act('verify')}>Verifikasi internal</button>
   <button type="button" disabled={busy||note.trim().length<5} onClick={()=>act('needs_adjustment')}>Perlu Penyesuaian</button>
   {review.status!=='draft'&&<button type="button" disabled={busy} onClick={()=>act('draft')}>Kembali ke Draft</button>}
  </div></div>;
}
function NotesEditor({kosId,from,to,branch,review,refresh,loading,error}){
 const [profile,setProfile]=useState(review?.profile??''),[fields,setFields]=useState(()=>Object.fromEntries(NOTES_FIELDS.map(([k])=>[k,review?.notes?.[k]??'']))),[busy,setBusy]=useState(false);
 const saved=review?.notes??{};
 useEffect(()=>{setProfile(review?.profile??'');setFields(Object.fromEntries(NOTES_FIELDS.map(([k])=>[k,review?.notes?.[k]??''])));},[review]);
 const readOnly=!review?.can_edit||review?.finance_closed||review?.status==='closed', framework=FRAMEWORKS[profile];
 async function save(e){
  e.preventDefault();if(readOnly||busy)return;
  setBusy(true);
  try{
   const {error}=await supabase.rpc('finance_statement_review_save',{p_kos:kosId,p_from:from,p_to:to,p_branch:branch||null,p_action:'save_notes',p_profile:profile||null,p_notes:fields,p_expected_fingerprint:review.fingerprint??null});
   if(error)throw error;
   refresh();toast('Draf catatan laporan tersimpan.');
  }catch(e){toast(e?.message||'Catatan belum bisa disimpan.');}finally{setBusy(false);}
 }
 return <section className={s.notes}><h3>Kerangka & pengungkapan</h3>
  <p>{legalNote}</p>
  {loading?<p role="status">Memuat catatan…</p>:error&&!review?<button type="button" onClick={refresh}>Coba muat catatan lagi</button>:<form onSubmit={save}>
   <label>Kerangka acuan<select value={profile} disabled={readOnly||busy} onChange={e=>setProfile(e.target.value)}><option value="">Belum ditetapkan</option>{Object.entries(FRAMEWORKS).map(([key,f])=><option key={key} value={key}>{f.label}</option>)}</select></label>
   {framework&&<p>{framework.hint} <a href={framework.source} target="_blank" rel="noreferrer">Rujukan IAI</a></p>}
   {NOTES_FIELDS.map(([key,title])=><label key={key}>{title}<textarea maxLength={4000} rows={3} readOnly={readOnly||busy} value={fields[key]} onChange={e=>setFields(prev=>({...prev,[key]:e.target.value}))} placeholder={readOnly&&!saved[key]?'Belum ada catatan':undefined}/></label>)}
   {!readOnly&&<button type="submit" disabled={busy}>{busy?'Menyimpan…':'Simpan draf Catatan'}</button>}
  </form>}
 </section>;
}
function ShareControls({prepared,onClear}){
 const [notice,setNotice]=useState('');
 async function share(){
  const file=new File([prepared.blob],prepared.name,{type:'application/pdf'});
  if(!navigator.share||!navigator.canShare?.({files:[file]})){setNotice('Unduh PDF, lalu lampirkan di WhatsApp.');return;}
  try{await navigator.share({files:[file]});}catch(e){if(e?.name!=='AbortError')setNotice('Tidak bisa berbagi dari browser ini. Unduh PDF, lalu lampirkan di WhatsApp.');}
 }
 return <section className={s.share}><h3>PDF siap</h3><p>Di menu berbagi perangkat, pilih WhatsApp jika tersedia. Periksa penerima sebelum mengirim.</p><div className={s.actions}>
  <a href={prepared.url} target="_blank" rel="noopener noreferrer">Buka PDF untuk cetak</a><button type="button" onClick={share}>Bagikan PDF</button><a href={prepared.url} download={prepared.name}>Unduh PDF</a><button type="button" onClick={onClear}>Tutup</button>
 </div>{notice&&<p role="status">{notice}</p>}</section>;
}
