'use client';

import {useEffect,useState} from 'react';
import {supabase} from '@/lib/supabase';
import {errMsg} from '@/lib/format';
import ParticipantMaterials from '@/components/ParticipantMaterials';
import ParticipantEvaluations from '@/components/ParticipantEvaluations';
import ParticipantCertificates from '@/components/ParticipantCertificates';
import ParticipantBills from '@/components/ParticipantBills';
import ParticipantCommunication from '@/components/chat/ParticipantCommunication';

const localTime=(value)=>new Date(value).toLocaleString('id-ID',{timeZone:'Asia/Jakarta',dateStyle:'medium',timeStyle:'short'});
const validToken=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export default function ParticipantPortal() {
  const [token,setToken]=useState('');
  const [data,setData]=useState(null);
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  const [notice,setNotice]=useState('');
  const [ready,setReady]=useState(false);
  useEffect(()=>{
    const load=()=>{
      const value=window.location.hash.slice(1);
      setToken(validToken.test(value)?value:'');setReady(true);setNotice('');
    };
    load();window.addEventListener('hashchange',load);
    return ()=>window.removeEventListener('hashchange',load);
  },[]);
  useEffect(()=>{
    let current=true;
    setData(null);setError('');
    if(token) supabase.rpc('edu_att_portal',{p_token:token}).then(({data,error})=>{
      if(current){setData(data);setError(error?'Tautan tidak tersedia atau sudah kedaluwarsa. Hubungi pengelola.':'');}
    });
    return ()=>{current=false;};
  },[token]);
  const check=async(id)=>{
    if(busy)return;
    setBusy(true);setError('');
    const {error}=await supabase.rpc('edu_att_portal',{p_token:token,p_session:id});
    if(error){setError(errMsg(error));setBusy(false);return;}
    setNotice('Kehadiran berhasil dicatat.');
    setData((previous)=>({...previous,sessions:previous.sessions.map((s)=>s.id===id?{...s,status:'Hadir',can_checkin:false}:s)}));
    const response=await supabase.rpc('edu_att_portal',{p_token:token});
    if(response.data)setData(response.data);
    setBusy(false);
  };
  return <main className="stack" style={{maxWidth:640,margin:'0 auto',padding:'22px 16px 36px'}}>
    <header className="panel"><span className="small muted">PRASARA · Pendidikan &amp; Pelatihan</span><h1>Portal Peserta</h1>
      {data&&<p>Halo, {data.name}. Lihat kehadiran dan lakukan check-in saat sesi dibuka.</p>}</header>
    {error&&<div className="notice bad" role="alert">{error}</div>}
    {notice&&<div className="notice" role="status">{notice}</div>}
    {!data&&!error&&<p>{ready&&!token?'Buka tautan pribadi atau pindai QR yang diberikan pengelola.':'Memuat kehadiran…'}</p>}
    {data?.enrollment&&<section className="panel"><h2>{data.enrollment.package_name}</h2>
      <p>{data.enrollment.used} sesi terpakai · {data.enrollment.remaining??'—'} sesi tersisa</p>
      {data.enrollment.bill_status&&<small>Status tagihan · {data.enrollment.bill_status}</small>}
    </section>}
    {data&&<><ParticipantCommunication key={'communication-'+token} token={token}/><ParticipantMaterials key={'materials-'+token} token={token}/><ParticipantEvaluations key={'evaluations-'+token} token={token}/><ParticipantCertificates key={'certificates-'+token} token={token}/><ParticipantBills key={'billing-'+token} token={token}/></>}
    {data&&<section className="panel"><h2>Jadwal & Kehadiran</h2>
      {!data.sessions.length&&<p>Belum ada jadwal atau absensi yang tercatat.</p>}
      {[...data.sessions].sort((a,b)=>Number(b.can_checkin)-Number(a.can_checkin)||b.start_at.localeCompare(a.start_at)).map((s)=>
        <div key={s.id} className="li"><div className="main"><b>{s.name}</b><small>{localTime(s.start_at)} WIB · {s.status||s.session_status}</small></div>
          {s.can_checkin&&<button className="primary" type="button" disabled={busy} onClick={()=>check(s.id)}>Check-in</button>}</div>)}
    </section>}
  </main>;
}
