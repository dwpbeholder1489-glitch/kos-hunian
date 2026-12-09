'use client';
import {useEffect,useRef,useState} from 'react';
import {supabase} from '@/lib/supabase';
import {today,tgl,tglTs,rp} from '@/lib/format';
import {toast} from '@/components/ui';
import {useNavigationState} from '@/components/NavigationBack';
import s from './FinanceAccountingCenter.module.css';
const PAGE=30;
const stateNames={draft:'Draf',submitted:'Menunggu Persetujuan',returned:'Dikembalikan',posted:'Terposting'};
const filters=[['all','Semua'],['draft','Draf'],['submitted','Menunggu persetujuan'],['posted','Terposting'],['reversed','Pembalik terposting'],['returned','Dikembalikan']];
const kinds={manual:'Manual',adjustment:'Penyesuaian',reversal:'Pembalik'};
const eventTitles={create:'Draf dibuat',save:'Simpan draf',submit:'Diajukan',approve:'Disetujui dan diposting',return:'Dikembalikan',reversal_draft:'Draf pembalik',reschedule:'Tanggal pembalik diubah'};
const line=()=>({account_id:'',debit:'',credit:'',memo:''});
const blank=(kind='manual')=>({id:null,kind,entry_date:today(),description:'',lines:[line(),line()],request_key:globalThis.crypto?.randomUUID?.()});
const err=e=>e?.message||'Permintaan jurnal belum dapat diproses.';
const asCents=(v)=>/^\d{1,12}(?:\.\d{0,2})?$/.test(String(v??''))?Math.round(Number(v)*100):0;

export function FinanceJournalRequests({kosId,branch,ver,command,adjustment=false,onPosted}){
 const [offset,setOffset]=useState(0),[load,setLoad]=useState(null),[used,setUsed]=useState(0);
 const [statusFilter,setStatusFilter]=useNavigationState(adjustment?'accounting.adjustment.status':'accounting.requests.status','all');
 const [form,setForm]=useState(null),[action,setAction]=useState(null),[busy,setBusy]=useState(false);
 const seenToken=useRef(null);
 const [reason,setReason]=useState(''),[problem,setProblem]=useState('');
 const key=[kosId,branch??'',offset,ver??'',used].join(':');
 const filtered=load?.key===key?load:null;
 useEffect(()=>{
  if(!kosId||branch)return;
  const controller=new AbortController();
  supabase.rpc('finance_journal_requests',{p_kos:kosId,p_offset:offset,p_limit:PAGE}).abortSignal(controller.signal)
   .then(({data,error})=>{if(!controller.signal.aborted)setLoad({key,data,error:error?.message});})
   .catch(()=>{if(!controller.signal.aborted)setLoad({key,error:'Draf jurnal belum bisa dimuat.'});});
  return()=>controller.abort();
 },[kosId,branch,offset,key]);
 useEffect(()=>{
  if(branch||!filtered?.data?.can_create||!command?.token||seenToken.current===command.token)return;
  seenToken.current=command.token;
  if(command.kind==='reverse'){
   setForm(null);setReason('');setProblem('');setAction({type:'reverse',id:command.id,date:today(),request_key:crypto.randomUUID()});
  }else{
   setAction(null);setProblem('');setForm(blank(adjustment?'adjustment':'manual'));
  }
 // Consume UI command once; a list refresh must not reopen a completed draft.
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[command?.token,filtered?.data?.can_create,branch]);
 if(branch)return <p className={s.notice}>Pilih semua cabang untuk mengelola draf manual. Jurnal manual native belum memiliki penanda cabang; draf tidak dipindah atau diatribusikan otomatis.</p>;
 const snapshot=filtered?.data,accountList=snapshot?.accounts??[];
 const rows=(snapshot?.rows??[]).filter(r=>(!adjustment||r.kind==='adjustment')&&(statusFilter==='all'||(statusFilter==='reversed'?r.kind==='reversal'&&r.status==='posted':r.status===statusFilter)));
 const beginEdit=(r)=>{setAction(null);setProblem('');setForm({...r,lines:(r.lines??[]).map(l=>({...l,debit:l.debit||'',credit:l.credit||''}))});};
 const beginNew=()=>{setAction(null);setProblem('');setForm(blank(adjustment?'adjustment':'manual'));};
 const copy=(r)=>{
  setAction(null);setProblem('');
  setForm({...blank(r.kind==='adjustment'?'adjustment':'manual'),description:r.description,lines:(r.lines??[]).map(l=>({...l,debit:l.debit||'',credit:l.credit||''}))});
 };
 const beginAction=(type,r)=>{setForm(null);setAction({type,id:r.id,description:r.description,mode:r.next_approval_mode,updated_at:r.updated_at,date:r.entry_date});setReason('');setProblem('');};
 const sumDebit=(form?.lines??[]).reduce((x,l)=>x+asCents(l.debit),0),sumCredit=(form?.lines??[]).reduce((x,l)=>x+asCents(l.credit),0);
 function update(i,field,value){setForm(prev=>({...prev,lines:prev.lines.map((l,j)=>j===i?{...l,[field]:value}:l)}));}
 const save=async(e)=>{
  e.preventDefault();if(!form||busy||!snapshot?.can_create)return;
  const items=form.lines.filter(l=>l.account_id||l.debit||l.credit||l.memo);
  if(form.description.trim().length<5){setProblem('Keterangan jurnal harus minimal 5 karakter.');return;}
  if(!form.entry_date||form.entry_date>today()){setProblem('Pilih tanggal sampai hari ini.');return;}
  if(items.length<2||items.some(l=>!l.account_id||((asCents(l.debit)>0)===(asCents(l.credit)>0))||(l.debit&&!/^\d{1,12}(?:\.\d{0,2})?$/.test(String(l.debit)))||(l.credit&&!/^\d{1,12}(?:\.\d{0,2})?$/.test(String(l.credit))))||sumDebit!==sumCredit||sumDebit<=0){
   setProblem('Pilih akun; setiap baris harus berisi debit atau kredit, dengan total yang seimbang.');return;
  }
  if(!form.id&&!form.request_key){setProblem('Buka ulang halaman melalui koneksi aman sebelum membuat jurnal.');return;}
  setBusy(true);setProblem('');
  try{
   const {error}=await supabase.rpc('finance_journal_request_save',{
    p_kos:kosId,p_id:form.id??null,p_date:form.entry_date,p_description:form.description.trim(),
    p_lines:items.map(l=>({account_id:l.account_id,debit:asCents(l.debit)/100,credit:asCents(l.credit)/100,memo:l.memo?.trim()||null})),
    p_request_key:form.request_key??null,p_expected_updated_at:form.updated_at??null,p_kind:form.kind,
   });
   if(error)throw error;
   setForm(null);setUsed(x=>x+1);toast('Draf disimpan; belum masuk jurnal.');
  }catch(e){setProblem(err(e));}finally{setBusy(false);}
 };
 const confirm=async(e)=>{
  e.preventDefault();if(!action||busy)return;
  if(['reverse','return'].includes(action.type)&&reason.trim().length<5){setProblem('Tuliskan alasan minimal 5 karakter.');return;}
  setBusy(true);setProblem('');
  try{
   const req=action.type==='reverse'?
    await supabase.rpc('finance_journal_request_reversal',{p_kos:kosId,p_original_id:action.id,p_date:action.date,p_reason:reason.trim(),p_request_key:action.request_key}):
    await supabase.rpc('finance_journal_request_action',{p_kos:kosId,p_id:action.id,p_action:action.type,p_reason:reason.trim()||null,p_expected_updated_at:action.updated_at??null,p_date:action.type==='reschedule'?action.date:null});
   if(req.error)throw req.error;
   if(action.type==='approve')onPosted?.();
   toast(action.type==='approve'?'Jurnal terposting.':action.type==='reverse'?'Draf pembalik dibuat.':'Status draf diperbarui.');
   setAction(null);setUsed(x=>x+1);
  }catch(e){setProblem(err(e));}finally{setBusy(false);}
 };
 return <section className={s.panel} aria-label="Alur persetujuan jurnal"><header className={s.panelHead}><div><h3>{adjustment?'Draf Jurnal Penyesuaian':'Draf & Persetujuan Jurnal'}</h3><p>Draf tidak masuk buku besar sampai disetujui dan diposting.</p></div>
  {snapshot?.can_create&&<button type="button" onClick={beginNew}>+ Buat draf</button>}</header>
  {!filtered&&<p role="status">Memuat draf…</p>}
  {filtered?.error&&<p role="alert">{filtered.error} <button type="button" onClick={()=>setUsed(x=>x+1)}>Coba lagi</button></p>}
  {snapshot&&!snapshot.can_create&&<p className={s.notice}>Pembuatan draf mengikuti peran dan paket Jurnal Manual yang tersedia.</p>}
  {form&&<form className={s.edit} onSubmit={save}>
   <label>Tanggal jurnal<input type="date" required max={today()} value={form.entry_date} onChange={e=>setForm({...form,entry_date:e.target.value})}/></label>
   <label>Jenis<select value={form.kind} disabled={adjustment} onChange={e=>setForm({...form,kind:e.target.value})}><option value="manual">Jurnal manual</option><option value="adjustment">Jurnal penyesuaian</option></select></label>
   <label>Keterangan<input required maxLength={240} value={form.description} onChange={e=>setForm({...form,description:e.target.value})}/></label>
   {form.lines.map((l,i)=><fieldset key={i}><legend>Baris {i+1}</legend>
    <label>Akun<select value={l.account_id} onChange={e=>update(i,'account_id',e.target.value)}><option value="">Pilih akun</option>{accountList.map(a=><option key={a.id} value={a.id}>{a.code} · {a.name}</option>)}</select></label>
    <div className={s.two}><label>Debit<input type="number" min="0" step=".01" inputMode="decimal" value={l.debit} onChange={e=>update(i,'debit',e.target.value)}/></label>
     <label>Kredit<input type="number" min="0" step=".01" inputMode="decimal" value={l.credit} onChange={e=>update(i,'credit',e.target.value)}/></label></div>
    <label>Memo baris<input value={l.memo??''} maxLength={250} onChange={e=>update(i,'memo',e.target.value)}/></label>
    {form.lines.length>2&&<button type="button" onClick={()=>setForm({...form,lines:form.lines.filter((_,j)=>j!==i)})}>Hapus baris {i+1} dari draf</button>}
   </fieldset>)}
   <p>{rp(sumDebit/100)} debit · {rp(sumCredit/100)} kredit {sumDebit!==sumCredit?' · Belum seimbang':''}</p>
   {problem&&<p role="alert">{problem}</p>}
   <div className={s.actions}>{form.lines.length<50&&<button type="button" onClick={()=>setForm({...form,lines:[...form.lines,line()]})}>+ Baris</button>}<button type="submit" disabled={busy}>Simpan draf</button><button type="button" onClick={()=>setForm(null)}>Batal</button></div>
  </form>}
  {action&&<form className={s.edit} onSubmit={confirm}>
   <h4>{action.type==='approve'?'Konfirmasi posting':action.type==='reverse'?'Buat draf pembalik':action.type==='reschedule'?'Ubah tanggal draf pembalik':action.type==='submit'?'Ajukan untuk persetujuan':'Kembalikan draf'}</h4>
   {action.type==='approve'&&<p>Persetujuan akan memposting jurnal ini. Setelah diposting, koreksi hanya melalui jurnal baru. {action.mode==='sole_owner'?'Pengecualian pemilik tunggal akan tercatat.':''}</p>}
   {['reverse','reschedule'].includes(action.type)&&<label>Tanggal jurnal pembalik<input type="date" required max={today()} value={action.date} onChange={e=>setAction({...action,date:e.target.value})}/></label>}
   {['approve','reverse','return'].includes(action.type)&&<label>Alasan {action.type==='approve'?'(opsional)':''}<textarea maxLength={500} value={reason} onChange={e=>setReason(e.target.value)}/></label>}
   {problem&&<p role="alert">{problem}</p>}
   <div className={s.actions}><button type="submit" disabled={busy}>{action.type==='approve'?'Ya, posting jurnal':action.type==='reverse'?'Simpan draf pembalik':'Konfirmasi'}</button><button type="button" onClick={()=>setAction(null)}>Batal</button></div>
  </form>}
  {snapshot&&<div className={s.actions} role="group" aria-label="Status pengajuan pada halaman ini">{filters.filter(([k])=>k!=='reversed'||!adjustment).map(([k,label])=><button type="button" key={k} aria-pressed={statusFilter===k} onClick={()=>setStatusFilter(k)}>{label}</button>)}</div>}
  {snapshot&&(!rows.length?<p className={s.notice}>Tidak ada pengajuan dengan status ini pada halaman yang dimuat.</p>:<ul className={s.journalList}>{rows.map(r=><li key={r.id}><div><b>{r.description}</b><small>{tgl(r.entry_date)} · {kinds[r.kind]??r.kind}{r.posted_number?' · '+r.posted_number:''}</small></div><strong>{r.kind==='reversal'&&r.status==='posted'?'Pembalik terposting':stateNames[r.status]??r.status}</strong>
   <div className={s.actions}>{r.can_reschedule&&<button type="button" onClick={()=>beginAction('reschedule',r)}>Ubah tanggal pembalik</button>}{r.can_edit&&r.kind!=='reversal'&&<button type="button" onClick={()=>beginEdit(r)}>Ubah draf</button>}{r.can_submit&&<button type="button" onClick={()=>beginAction('submit',r)}>Ajukan</button>}{r.can_approve&&<button type="button" onClick={()=>beginAction('approve',r)}>Setujui</button>}{r.can_return&&<button type="button" onClick={()=>beginAction('return',r)}>Kembalikan</button>}
    {snapshot.can_create&&r.kind!=='reversal'&&<button type="button" onClick={()=>copy(r)}>Salin ke draf berikutnya</button>}</div>
   {!!r.history?.length&&<details><summary>Riwayat</summary>{r.history.map((x,i)=><p key={i}>{eventTitles[x.action]??x.action} · {tglTs(x.created_at)}{x.reason?' · '+x.reason:''}</p>)}</details>}
  </li>)}</ul>)}
  {snapshot&&(offset>0||snapshot.next_offset!=null)&&<div className={s.actions}><button type="button" disabled={!offset} onClick={()=>setOffset(Math.max(0,offset-PAGE))}>Sebelumnya</button><button type="button" disabled={snapshot.next_offset==null} onClick={()=>setOffset(snapshot.next_offset)}>Berikutnya</button></div>}
 </section>;
}
