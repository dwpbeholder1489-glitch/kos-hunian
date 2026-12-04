'use client';

import {useEffect,useState} from 'react';
import {supabase} from '@/lib/supabase';
import {errMsg} from '@/lib/format';

const isTask=(item)=>item.kind==='Tugas'||item.kind==='Ujian';
const safeUrl=(value)=>{
  try {const url=new URL(value);return url.protocol==='https:'&&!url.username&&!url.password?url:null;}
  catch {return null;}
};
export function LearningContent({item}) {
  const url=safeUrl(item.resource_url);
  const inline=url&&item.kind==='Video'&&/\.(mp4|webm|ogv)$/i.test(url.pathname);
  return <div className="stack">
    {item.description&&<p>{item.description}</p>}
    {item.body&&<div style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{item.body}</div>}
    {inline&&<video src={url.href} controls preload="none" playsInline style={{width:'100%',maxHeight:360}}/>}
    {url&&<a href={url.href} target="_blank" rel="noreferrer">Buka {item.kind==='Video'?'video':'sumber belajar'}</a>}
    {!item.description&&!item.body&&!url&&<p className="small muted">Lihat lampiran yang tersedia.</p>}
  </div>;
}

export default function ParticipantMaterials({token,examsOnly=null}) {
  const [items,setItems]=useState(null);
  const [error,setError]=useState('');
  const [open,setOpen]=useState(null);
  useEffect(()=>{
    let current=true;
    supabase.rpc('edu_material_portal',{p_token:token}).then(({data,error})=>{
      if(current){setItems(data);setError(error?'Materi saat ini tidak dapat dimuat.':'');}
    });
    return ()=>{current=false;};
  },[token]);
  const update=(item)=>setItems((rows)=>rows.map((i)=>i.id===item.id?item:i));
  const visible=items?.filter((item)=>examsOnly==null||(item.kind==='Ujian')===examsOnly);
  return <section className="panel stack">
    <h2>{examsOnly?'Ujian':'Materi & Tugas'}</h2>
    {error?<p role="alert">{error}</p>:!items?<p>Memuat materi…</p>:!visible.length?<p>{examsOnly?'Belum ada ujian untuk program Anda.':'Belum ada materi yang tersedia untuk program Anda.'}</p>:visible.map((item)=>(
      <div key={item.id}>
        <button type="button" className="row between" aria-expanded={item.id===open} style={{width:'100%',textAlign:'left'}}
          onClick={()=>setOpen(item.id===open?null:item.id)}>
          <span><b>{item.title}</b><br/><small>{[item.program,item.chapter,item.kind].filter(Boolean).join(' · ')}</small></span>
          {item.completed&&<span className="chip good">{isTask(item)?'Terkirim':'Selesai'}</span>}
        </button>
        {item.id===open&&<PortalLesson item={item} token={token} onSaved={update}/>}
      </div>
    ))}
  </section>;
}

function PortalLesson({item,token,onSaved}) {
  const [answer,setAnswer]=useState(item.answer||'');
  const [busy,setBusy]=useState(false);
  const [files,setFiles]=useState(null);
  const [fileError,setFileError]=useState('');
  const [loadingFiles,setLoadingFiles]=useState(false);
  const [message,setMessage]=useState('');
  const [error,setError]=useState('');
  const task=isTask(item);
  const filesLoad=async()=>{
    setLoadingFiles(true);setFileError('');
    try {
      const response=await fetch('/api/materi-peserta',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({token,lesson:item.id})});
      const result=await response.json();
      if(!response.ok)throw new Error(result.error);
      setFiles(result.items || []);
    } catch(error) {setFileError(error.message || 'Lampiran belum dapat dibuka.');} finally {setLoadingFiles(false);}
  };
  return <div className="panel stack">
    <LearningContent item={item}/>
    {item.instructor&&<small>Pengajar · {item.instructor}</small>}
    {item.has_files&&<div className="stack">
      <button type="button" disabled={loadingFiles} onClick={filesLoad}>{loadingFiles?'Memuat lampiran…':files?'Perbarui Tautan Lampiran':'Lihat Lampiran'}</button>
      {fileError&&<p role="alert">{fileError}</p>}
      {files?.map((file,i)=>file.url&&<a key={i} href={file.url} target="_blank" rel="noreferrer">{file.name}</a>)}
    </div>}
    {item.score!=null&&<p><b>Nilai {item.score}/100</b>{item.feedback&&<> · {item.feedback}</>}</p>}
    {(!item.completed||task&&item.score==null)&&<form className="stack" onSubmit={async(e)=>{
      e.preventDefault();if(busy)return;
      setBusy(true);setError('');setMessage('');
      const {error}=await supabase.rpc('edu_material_complete',{p_token:token,p_lesson:item.id,p_answer:task?answer:null});
      setBusy(false);
      if(error)return setError(errMsg(error));
      onSaved({...item,completed:true,answer:task?answer:null});
      setMessage(task?'Jawaban terkirim.':'Materi ditandai selesai.');
    }}>
      {task&&<label>Jawaban<textarea required rows={5} maxLength={10000} value={answer} onChange={(e)=>setAnswer(e.target.value)}/></label>}
      <button className="primary" type="submit" disabled={busy}>{task?(item.completed?'Perbarui Jawaban':'Kirim Jawaban'):'Tandai Selesai'}</button>
    </form>}
    {item.score!=null&&item.answer&&<p style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{item.answer}</p>}
    {error&&<p role="alert">{error}</p>}
    {message&&<p role="status">{message}</p>}
  </div>;
}
