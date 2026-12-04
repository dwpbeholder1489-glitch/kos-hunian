'use client';
import {useEffect,useState} from 'react';
import {supabase} from '@/lib/supabase';
import {angka,tgl} from '@/lib/format';

export default function ParticipantEvaluations({token}) {
  const [result,setResult]=useState(null);
  useEffect(()=>{
    let current=true;
    supabase.rpc('edu_eval_portal',{p_token:token}).then((r)=>{if(current)setResult(r);});
    return ()=>{current=false;};
  },[token]);
  if(!result)return null;
  const trend=(result.data||[]).filter((entry)=>entry.score!=null).slice(0,8).reverse();
  return <section className="panel stack">
    <h2>Evaluasi & Progres</h2>
    {trend.length>1&&<figure style={{margin:0}}>
      <figcaption><b>Tren nilai evaluasi</b></figcaption>
      {trend.map((entry)=><label className="row between" key={entry.id} style={{gap:8,flexWrap:'wrap',marginTop:8}}>
        <span>{tgl(entry.date)} · {entry.title}</span>
        <span className="row" style={{gap:8}}><meter min="0" max="100" value={entry.score}/><b>{angka(entry.score)}%</b></span>
      </label>)}
    </figure>}
    {result.error?<p role="alert">Laporan evaluasi belum dapat dimuat.</p>:!result.data.length?<p>Belum ada laporan evaluasi yang diterbitkan.</p>:result.data.map((e)=>
      <details key={e.id} style={{borderBottom:'1px solid var(--line)',padding:'8px 0'}}>
        <summary><b>{e.title}</b> · {angka(e.score)}%</summary>
        <p>{e.program} · {tgl(e.date)} · {e.assessor}</p>
        {e.progress!=null&&<p>Progres kompetensi program · {angka(e.progress)}%</p>}
        <p>Target {angka(e.target)}% · {e.score>=e.target?'Tercapai':'Perlu ditingkatkan'}</p>
        <ul>{e.indicators.map((i)=><li key={i.key}>{i.label} · {angka(i.normalized)}% / target {angka(i.target)}%{i.note&&' · '+i.note}</li>)}</ul>
        {e.strengths&&<p><b>Kelebihan<br/></b>{e.strengths}</p>}
        {e.improvement&&<p><b>Perlu ditingkatkan<br/></b>{e.improvement}</p>}
        {e.recommendation&&<p><b>Rekomendasi<br/></b>{e.recommendation}</p>}
        {e.certificate&&<p><b>Sertifikat</b> · {e.certificate}</p>}
      </details>)}
  </section>;
}
