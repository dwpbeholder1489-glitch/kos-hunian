'use client';
import {useEffect,useState} from 'react';
import Link from 'next/link';
import {useSearchParams} from 'next/navigation';
import {useKos} from '@/components/KosProvider';
import {Empty,Field,Loading} from '@/components/ui';
import {supabase} from '@/lib/supabase';
import {canArea} from '@/lib/business';
import {rp,tgl} from '@/lib/format';

const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const STATES={baru:'Baru',proses:'Dalam proses',selesai:'Selesai',dibatalkan:'Dibatalkan'};
const fmt=(v,unit,delta=false)=>v==null?'Belum tersedia':unit==='percent'?
  new Intl.NumberFormat('id-ID',{maximumFractionDigits:2,signDisplay:delta?'exceptZero':'auto'}).format(v)+(delta?' poin persentase':'%'):
  rp(v);
const range=(f,t)=>f&&t?`${tgl(f)}–${tgl(t)}`:'—';

export default function FinancialFollowups(){
 const {kos,kosId,user}=useKos();const id=useSearchParams().get('id');
 if(!kos||!kosId)return <Loading/>;
 if(!canArea(kos,'finance'))return <Empty title="Akses keuangan diperlukan"/>;
 return <Workspace key={`${kosId}:${id||''}`} {...{kos,kosId,user,id}}/>;
}
function Workspace({kos,kosId,user,id}){
 const [res,setRes]=useState(null);const [error,setError]=useState('');const [rev,setRev]=useState(0);
 useEffect(()=>{
   const ctrl=new AbortController();
   if(id&&!UUID.test(id)){setError('Tugas tidak ditemukan.');return;}
   supabase.rpc(id?'finance_insight_followup_get':'finance_insight_followup_list',id?{p_kos:kosId,p_id:id}:{p_kos:kosId})
    .abortSignal(ctrl.signal).then(({data,error})=>{
      if(ctrl.signal.aborted)return;
      setError(error?'Tindak lanjut tidak tersedia untuk lingkup ini.':'');setRes(data||null);
    });
   return ()=>ctrl.abort();
 },[id,kosId,rev]);
 return <div className="stack">
   <section className="panel"><h1>Tindak Lanjut Keuangan</h1>
     <p>Tugas yang dibuat secara eksplisit dari insight PRASARA Finance. Penyelesaian tugas tidak menjalankan transaksi.</p>
     <Link href={id?'/tindak-lanjut/keuangan':'/tindak-lanjut'}>{id?'Semua tugas keuangan':'Pusat Tindak Lanjut'}</Link>
   </section>
   {error?<p className="notice bad" role="alert">{error}</p>:!res?<Loading/>:id?
     <Task key={res.id+res.updated_at} task={res} kosId={kosId} mayEdit={canArea(kos,'team')||user?.id===res.pic_user} onSaved={()=>setRev(v=>v+1)}/>:
     res.advanced===false?<Empty title="Laporan Lanjutan diperlukan"/>:!res.items?.length?
     <Empty title="Belum ada tugas keuangan" text="Buat dari insight di PRASARA Finance."/>:
     <div className="stack">{res.items.map(t=><section className="panel" key={t.id}>
       <b><Link href={t.href}>{t.title}</Link></b>
       <p>{STATES[t.status]}{t.overdue?' · Lewat tenggat':''} · {tgl(t.due_date)} · {t.pic_label||'PIC'}</p>
       <p>{t.goal}</p>
     </section>)}</div>}
 </div>;
}
function Task({task,kosId,mayEdit,onSaved}){
 const [status,setStatus]=useState(task.status);
 const [note,setNote]=useState('');const [from,setFrom]=useState('');const [to,setTo]=useState('');
 const [busy,setBusy]=useState(false);const [error,setError]=useState('');
 const done=['selesai','dibatalkan'].includes(task.status);
 const save=async(e)=>{
  e.preventDefault();if(busy)return;
  setBusy(true);setError('');
  try{
   const {error}=await supabase.rpc('finance_insight_followup_update',{
    p_kos:kosId,p_id:task.id,p_status:status,p_note:note.trim(),
    p_from:status==='selesai'&&from?from:null,p_to:status==='selesai'&&to?to:null
   });
   if(error){setError(error.code==='42501'?'Akses tugas berubah.':'Tindakan belum disimpan. Periksa catatan dan periode pembanding.');return;}
   onSaved();
  }finally{setBusy(false);}
 };
 return <div className="stack">
  <section className="panel"><h2>{task.title}</h2><p>{STATES[task.status]} · PIC: {task.pic_label||'—'} · Tenggat {tgl(task.due_date)}</p>
   <p>{task.goal}</p>
   <p>Nilai dasar ({range(task.baseline_from,task.baseline_to)}): <b>{fmt(task.baseline_value,task.unit)}</b></p>
   {task.post_value!=null&&<><p>Pembanding ({range(task.post_from,task.post_to)}): <b>{fmt(task.post_value,task.unit)}</b> · Selisih {fmt(task.delta,task.unit,true)}</p>
     <small>Selisih dua periode, bukan bukti bahwa tugas menyebabkan perubahan.</small></>}
   {task.status==='selesai'&&task.post_value==null&&<p>Tugas ditandai selesai tanpa data pembanding.</p>}
  </section>
  {mayEdit&&task.status!=='dibatalkan'&&<section className="panel"><h3>{done?'Catatan atau pembanding':'Perkembangan tugas'}</h3>
   <form onSubmit={save}>
    {!done&&<Field label="Status"><select value={status} onChange={e=>setStatus(e.target.value)}>{Object.entries(STATES).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></Field>}
    <Field label="Catatan"><textarea required minLength={3} maxLength={500} value={note} onChange={e=>setNote(e.target.value)}/></Field>
    {status==='selesai'&&<><p>Pembanding opsional. Pilih periode setelah nilai dasar dengan jumlah hari yang sama.</p>
     <div className="row"><Field label="Pembanding mulai"><input type="date" value={from} onChange={e=>setFrom(e.target.value)}/></Field>
     <Field label="Pembanding sampai"><input type="date" value={to} onChange={e=>setTo(e.target.value)}/></Field></div></>}
    {error&&<p role="alert" className="notice bad">{error}</p>}
    <button type="submit" className="primary" disabled={busy||Boolean(from)!==Boolean(to)}>{busy?'Menyimpan…':'Simpan catatan'}</button>
   </form>
  </section>}
  <section className="panel"><h3>Riwayat</h3><ul>{[...(task.history||[])].reverse().map((it,i)=><li key={i}>{tgl(String(it.at).slice(0,10))} · {STATES[it.status]}{it.note?` · ${it.note}`:''}{it.post_value!=null?` · Pembanding ${fmt(it.post_value,task.unit)}`:''}</li>)}</ul></section>
 </div>;
}
