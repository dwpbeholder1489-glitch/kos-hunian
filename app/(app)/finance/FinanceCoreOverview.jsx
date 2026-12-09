'use client';

import {useEffect,useState} from 'react';
import NavIcon from '@/components/NavIcon';
import {supabase} from '@/lib/supabase';
import {knownNumber as n,formatFinanceNumber as money} from '@/lib/finance-workspace.mjs';
import {CORE_VIEWS,coreAssetComposition,coreTrialProof} from '@/lib/finance-accounting-core.mjs';
import s from './FinanceCoreOverview.module.css';

const position=[['assets','Aset','#087846'],['liabilities','Liabilitas','#a76d14'],['equity','Ekuitas','#7051aa']];
const fmt=new Intl.NumberFormat('id-ID',{maximumFractionDigits:0});
const exact=v=>n(v)===null?'—':new Intl.NumberFormat('id-ID',{style:'currency',currency:'IDR',minimumFractionDigits:0,maximumFractionDigits:2}).format(n(v));
const pct=new Intl.NumberFormat('id-ID',{style:'percent',maximumFractionDigits:1});
const months=new Intl.DateTimeFormat('id-ID',{month:'short',timeZone:'UTC'});
const ym=v=>typeof v==='string'&&/^\d{4}-(0[1-9]|1[0-2])/.test(v)?new Date(v.slice(0,7)+'-01T00:00:00Z'):null;

function Trend({rows,open}){
 const series=(rows??[]).filter(x=>ym(x.month)).slice(-6);
 const present=series.flatMap(row=>position.map(([key])=>n(row[key]))).filter(x=>x!==null);
 const whole=present.length>0,min=Math.min(0,...present),max=Math.max(1,...present);
 const x=(i)=>40+(i+.5)*320/Math.max(1,series.length);
 const y=(v)=>111-(v-min)*89/(max-min);
 return <section className={s.panel}><h3>Tren Saldo Akun Utama</h3><p>Saldo buku pada akhir bulan, atau hingga tanggal akhir filter.</p>
  {!whole?<p className={s.small}>Riwayat neraca belum tersedia untuk cakupan ini.</p>:<>
  <svg className={s.trend} viewBox="0 0 376 142" role="img" aria-label="Tren aset, liabilitas, dan ekuitas">
   {[min,0,max].filter((v,i,a)=>a.indexOf(v)===i).map(v=><line key={v} x1="36" x2="364" y1={y(v)} y2={y(v)}/>)}
   {series.map((row,i)=><g key={row.month}>{position.map(([key,label,color],j)=>{
    const v=n(row[key]);
    return v===null?null:<rect key={key} x={x(i)-15+j*10} y={Math.min(y(0),y(v))} width="8" height={Math.abs(y(v)-y(0))} rx="2" fill={color}><title>{label}: {money(v,key)}</title></rect>;
   })}<text x={x(i)} y="131" textAnchor="middle">{months.format(ym(row.month))}</text></g>)}
  </svg>
  <div className={s.legend}>{position.map(([key,label,color])=><span key={key}><i style={{background:color}}/>{label}</span>)}</div>
  <details className={s.data}><summary>Lihat dan telusuri angka per bulan</summary>{series.map(row=><div className={s.dataRow} key={row.month}>
    <strong>{row.month.slice(0,7)}</strong>{position.map(([k,title])=><button key={k} disabled={n(row[k])===null} type="button" onClick={()=>open(k,row.month)}>{title} {money(row[k],k)}</button>)}
  </div>)}</details>
  </>}
 </section>;
}

export default function FinanceCoreOverview({data,kosId,from,to,branch,revision,onView,onDetail}){
 const [attempt,retry]=useState(0),[state,setState]=useState(null);
 const request=JSON.stringify([kosId,from,to,branch,revision,attempt]);
 useEffect(()=>{
  const ctrl=new AbortController();
  supabase.rpc('finance_accounting_read',{p_kos:kosId,p_from:from,p_to:to,p_branch:branch||null,p_view:'trial',p_filter:'after',p_code:null,p_offset:0})
   .abortSignal(ctrl.signal).then(({data,error})=>{if(!ctrl.signal.aborted)setState({request,value:coreTrialProof(data),error:Boolean(error)});})
   .catch(()=>{if(!ctrl.signal.aborted)setState({request,error:true});});
  return ()=>ctrl.abort();
 },[request,kosId,from,to,branch]);
 const snap=state?.request===request?state:null;
 const p=snap?.value;
 const d=data?.current??{};
 const composition=coreAssetComposition(data?.statements?.balance??d.statements?.balance,d.assets);
 const pie=composition&&(()=>{let end=0;return composition.map(({color,ratio})=>{const start=end;end+=100*ratio;return color+' '+start+'% '+end+'%';}).join(',');})();
 return <>
  <section className={s.lead}><div><span>MODUL A · ACCOUNTING CORE</span><h2>Pembukuan Inti</h2><p>Lima alat pembukuan dengan satu jurnal terposting.</p></div></section>
  <div className={s.tiles}>{CORE_VIEWS.map(([key,title,icon])=><button type="button" key={key} onClick={()=>onView(key)}><NavIcon name={icon} size={21}/><span>{title}</span></button>)}</div>
  <div className={s.kpis}>
   <button type="button" onClick={()=>onView('journal')}><span>Jurnal terposting</span><strong>{n(d.journal_count)===null?'—':fmt.format(n(d.journal_count))}</strong></button>
   <button type="button" onClick={()=>onView('trial')}><span>Selisih debit − kredit</span><strong className={p?.balanced?s.good:undefined}>{exact(p?.difference)}</strong></button>
   {position.map(([k,title])=><button key={k} type="button" disabled={n(d[k])===null} onClick={()=>onDetail(k)}><span>{title}</span><strong>{money(d[k],k)}</strong></button>)}
  </div>
  <div className={s.grid}>
   <Trend rows={data?.series} open={onDetail}/>
   <section className={s.panel}><h3>Komposisi Aset</h3><p>Saldo akun aset dari Neraca, bukan nilai stok operasional saat ini.</p>
    {composition?<div className={s.composition}><div className={s.donut} style={{background:'conic-gradient('+pie+')'}} aria-hidden="true"><span/></div><ul>{composition.map(x=><li key={x.key}><i style={{background:x.color}}/><span>{x.label}</span><b title={money(x.amount)}>{pct.format(x.ratio)}</b></li>)}</ul></div>:
     <p className={s.small}>Rincian aset belum lengkap atau tidak dapat disajikan dalam diagram proporsi.</p>}
   </section>
  </div>
  <section className={s.panel}><h3>Keseimbangan Buku</h3>
   {!snap?<p role="status">Memeriksa Neraca Saldo…</p>:snap.error?<p role="alert">Neraca saldo tidak dapat diperiksa. <button type="button" onClick={()=>retry(x=>x+1)}>Coba lagi</button></p>:
    !p?<p>Belum dapat diverifikasi untuk cakupan ini.</p>:<><strong className={p.balanced?s.good:s.bad}>{p.balanced?'Debit = Kredit':'Debit tidak sama dengan kredit'}</strong>
     <p>Debit {exact(p.debit)} · Kredit {exact(p.credit)} · Setelah penyesuaian.</p></>}
   <button className={s.link} type="button" onClick={()=>onView('trial')}>Buka Neraca Saldo <NavIcon name="next" size={16}/></button>
  </section>
 </>;
}
