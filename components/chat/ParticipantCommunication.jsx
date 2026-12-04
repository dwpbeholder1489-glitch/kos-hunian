'use client';
import {useCallback,useEffect,useRef,useState} from 'react';
import {Composer,MessageList,usePendingId} from '@/components/commerce/ChatParts';
import {EducationTabs} from '@/components/Education';
import {supabase} from '@/lib/supabase';
import {errMsg,tglTs} from '@/lib/format';
import styles from './EducationCommunication.module.css';

const rpc=(token,op='list',p={})=>supabase.rpc('edu_comm_portal',{p_token:token,p_op:op,p});
async function fileRequest(token,op,id,file) {
  const payload={token,op,id};
  const form=file?new FormData():null;
  if(form){form.set('request',JSON.stringify(payload));form.set('file',file);}
  const response=await fetch('/api/education-communication',{method:'POST',
    headers:file?undefined:{'Content-Type':'application/json'},body:form||JSON.stringify(payload)});
  const data=await response.json().catch(()=>({}));
  if(!response.ok)throw new Error(data.error||'Lampiran belum tersedia.');
  return data;
}

export default function ParticipantCommunication({token,request}) {
  const [view,setView]=useState('closed');
  const [result,setResult]=useState(null);
  const [messages,setMessages]=useState([]);
  const [announcements,setAnnouncements]=useState(null);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [more,setMore]=useState(false);
  const list=useRef(null);
  const seen=useRef(null);
  const stick=useRef(true);
  const pending=usePendingId();
  useEffect(()=>{if(request?.mode)setView(request.mode);},[request]);
  const load=useCallback(async(before)=>{
    const {data,error}=await rpc(token,'list',before?{before}:{});
    if(error){setResult({error});return;}
    setResult({data});setMore(data.messages.length===40);
    setMessages((prev)=>{
      const byId=new Map(prev.map((m)=>[m.id,m]));
      data.messages.forEach((m)=>byId.set(m.id,m));
      return [...byId.values()].sort((a,b)=>a.created_at.localeCompare(b.created_at)||a.id.localeCompare(b.id));
    });
  },[token]);
  const loadAnnouncements=useCallback(async()=>{
    const result=await supabase.rpc('edu_comm_portal_announcements',{p_token:token});
    setAnnouncements(result);
  },[token]);
  useEffect(()=>{
    load();
    const timer=setInterval(()=>{if(!document.hidden){load();if(view==='announce')loadAnnouncements();}},8000);
    if(view==='announce')loadAnnouncements();
    return ()=>clearInterval(timer);
  },[view,load,loadAnnouncements]);
  useEffect(()=>{
    if(view==='thread'&&stick.current&&list.current)list.current.scrollTop=list.current.scrollHeight;
  },[view,messages.length]);
  useEffect(()=>{
    if(view!=='thread'||document.hidden||!result?.data)return;
    const latest=[...messages].reverse().find((m)=>m.sender==='business'&&!m.read_at);
    if(!latest||seen.current===latest.id)return;
    seen.current=latest.id;
    rpc(token,'read',{id:latest.id}).then(({error})=>{if(error)seen.current=null;else load();});
  },[view,messages,result,token,load]);
  const send=async(text)=>{
    if(busy)return;
    setBusy(true);setError('');
    const p=pending(text);
    const result=await rpc(token,'send',{id:p.id,body:text});
    setBusy(false);
    if(result.error||!result.data?.ok){setError(result.data?.error||errMsg(result.error));return false;}
    p.done();await load();return true;
  };
  const sendFile=async(file)=>{
    if(busy)return;
    if(file.size>3000000){setError('Lampiran maksimal 3 MB.');return;}
    setBusy(true);setError('');
    const p=pending(file.name+':'+file.size);
    try{await fileRequest(token,'send',p.id,file);p.done();await load();}
    catch(e){setError(e.message);}finally{setBusy(false);}
  };
  return <section className="panel stack">
    <h2>Komunikasi</h2>
    {view==='closed'?<div className={styles.actions}>
      <button type="button" onClick={()=>setView('thread')}>Chat Pengelola{result?.data?.unread?' · '+result.data.unread+' baru':''}</button>
      <button type="button" onClick={()=>setView('announce')}>Pengumuman</button>
    </div>:<>
      <EducationTabs tabs={[[ 'thread','Chat Pengelola'],['announce','Pengumuman']]} active={view} onChange={setView}/>
      {view==='thread'&&(result?.error?<p role="alert">Percakapan belum dapat dimuat.</p>:!result?<p>Memuat percakapan…</p>:<>
        <div className={styles.portalMessages} onScrollCapture={()=>{const el=list.current;if(el)stick.current=el.scrollHeight-el.scrollTop-el.clientHeight<80;}}>
          <MessageList messages={messages} side="customer" emptyText="Ketik pesan untuk memulai percakapan." listRef={list}
            older={more} loadOlder={()=>{stick.current=false;load(messages[0]?.id);}} openFile={async(id)=>(await fileRequest(token,'file',id)).url}/>
        </div>
        <Composer prefill={request?.text?request:undefined} onSend={send} onFile={sendFile} busy={busy} disabled={!result.data.enabled} placeholder="Ketik pesan untuk pengelola…"/>
        {!result.data.enabled&&<p className="small muted">Pengiriman chat sedang dinonaktifkan oleh pengelola.</p>}
      </>)}
      {view==='announce'&&(!announcements?<p>Memuat pengumuman…</p>:announcements.error?<p role="alert">Pengumuman belum dapat dimuat.</p>:
        !announcements.data.length?<p>Belum ada pengumuman untuk Anda.</p>:announcements.data.map((a)=><PortalAnnouncement item={a} token={token} key={a.id}/>))}
      {error&&<p role="alert">{error}</p>}
    </>}
  </section>;
}

function PortalAnnouncement({item,token}) {
  const [files,setFiles]=useState(null);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  return <details className={styles.feed}>
    <summary><b>{item.title}</b> · {item.category}</summary>
    <small>{tglTs(item.at)}</small>
    <p className={styles.text}>{item.body}</p>
    {item.files&&<button type="button" disabled={busy} onClick={async()=>{
      setBusy(true);setError('');
      try{setFiles((await fileRequest(token,'announcement',item.id)).items);}catch(e){setError(e.message);}finally{setBusy(false);}
    }}>{busy?'Memuat…':files?'Perbarui Tautan':'Buka Lampiran'}</button>}
    {files?.map((f,i)=>f.url&&<p key={i}><a href={f.url} target="_blank" rel="noreferrer">{f.name}</a></p>)}
    {error&&<p role="alert">{error}</p>}
  </details>;
}
