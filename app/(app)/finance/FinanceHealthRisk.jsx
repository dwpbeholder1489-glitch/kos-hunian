'use client';

import {useState} from 'react';
import Link from 'next/link';
import {knownNumber as n,formatFinanceNumber} from '@/lib/finance-workspace.mjs';
import {pathAllowed} from '@/lib/business';
import {RISK_METRICS,formatRiskMetric} from '@/lib/finance-risk.mjs';
import {CATEGORIES,STRATEGIES,STATUSES,LIKELIHOOD,IMPACT} from '@/lib/risk';
import s from './FinanceHealthRisk.module.css';

const views=[['health','Health Score','check'],['risk','Risiko Bisnis','alert'],['assets','Kualitas Aset','layers'],['liquidity','Likuiditas','drop'],['solvency','Solvabilitas','scale'],['resilience','Ketahanan Bisnis','shield'],['controls','Kepatuhan & Kontrol','check'],['warnings','Peringatan Dini','alert'],['mitigation','Rencana Mitigasi','target']];
const paths={check:'M8 5H5v16h14V5h-3m-8 2V3h8v4H8m0 7 3 3 5-6',alert:'M12 2l10 19H2zM12 8v6m0 3h.01',layers:'M2 8l10-6 10 6-10 6-10-6m0 5l10 6 10-6M2 18l10 5 10-5',drop:'M12 2C9 8 4 11 4 16a8 8 0 0 0 16 0c0-5-5-8-8-14zm-4 14a4 4 0 0 0 4 4',scale:'M12 3v17M4 6h16M5 6l-3 9h6zm14 0-3 9h6zM8 21h8',shield:'M12 2l8 3v6c0 5-3 8-8 11-5-3-8-6-8-11V5zm-4 10 3 3 5-6',target:'M21 11a9 9 0 1 1-7-8m-2 4a5 5 0 1 0 5 5m-5 0 9-9m-5 0h5v5'};
const limits=[['Sangat Sehat','≥90','#128238'],['Sehat','80–89','#50ae22'],['Waspada','70–79','#d9b319'],['Berisiko','60–69','#d37d1e'],['Kritis','<60','#cc423e']];
const labels={current_ratio:'Rasio Lancar',quick_ratio:'Rasio Cepat',cash_ratio:'Rasio Kas',debt_to_equity:'Kewajiban / Ekuitas',debt_to_assets:'Kewajiban / Aset',interest_coverage:'Cakupan Bunga',dscr:'Cakupan Pembayaran Utang (DSCR)',cash_runway:'Daya Tahan Kas',cash_reserve_months:'Cadangan Kas',overdue_share:'Porsi Piutang Lewat Tempo',inventory_turnover:'Perputaran Persediaan',customer_concentration:'Konsentrasi Pelanggan',supplier_concentration:'Konsentrasi Pemasok'};
const names={liquidity:'Likuiditas',solvency:'Solvabilitas',profitability:'Profitabilitas',efficiency:'Efisiensi',asset_quality:'Kualitas Aset',cashflow:'Arus Kas'};
const sourceKeys=Object.fromEntries(Object.keys(RISK_METRICS).map(k=>[k,k]));
const array=x=>Array.isArray(x)?x:[];
const nf=new Intl.NumberFormat('id-ID',{maximumFractionDigits:2});
const mf=new Intl.DateTimeFormat('id-ID',{month:'short',timeZone:'UTC'});
const df=new Intl.DateTimeFormat('id-ID',{dateStyle:'medium',timeZone:'UTC'});
const number=(v,suffix='')=>n(v)==null?'—':nf.format(n(v))+suffix;
const money=v=>n(v)==null?'—':n(v)<0?'('+formatFinanceNumber(-n(v),'')+')':formatFinanceNumber(n(v),'');
const date=v=>{const d=new Date(String(v??'').slice(0,10)+'T00:00:00Z');return Number.isNaN(d.getTime())?null:df.format(d);};
const clamp=v=>Math.max(0,Math.min(100,n(v)??0));
const normMonth=v=>/^\d{4}-(0[1-9]|1[0-2])$/.test(String(v??'').slice(0,7))?String(v).slice(0,7):null;
const monthLabel=v=>normMonth(v)?mf.format(new Date(normMonth(v)+'-01T00:00:00Z')):'—';
const unit=k=>['overdue_share','customer_concentration','supplier_concentration','debt_to_assets'].includes(k)?'%':['cash_runway','cash_reserve_months'].includes(k)?' bulan':'×';
const open=(onDetail,k,month)=>onDetail&&k?()=>onDetail(k,month?{month}:undefined):undefined;
const icon=(k,size=22)=><svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={paths[k]??paths.shield}/></svg>;
function Panel({title,caption,children}){return <section className={s.panel}><header><h3>{title}</h3>{caption&&<p>{caption}</p>}</header>{children}</section>;}
function Hint({children}){return <p className={s.hint}>{children}</p>;}
function Native({href,kos,children}){
 if(typeof href!=='string'||!/^\/[a-z0-9][^\s]*$/i.test(href)||href.includes('\\')||!kos||!pathAllowed(kos,href.split(/[?#]/)[0]))return null;
 return <Link className={s.action} href={href}>{children}<span aria-hidden="true">›</span></Link>;
}
function Jump({children,onClick}){return <button className={s.action} type="button" onClick={onClick}>{children}<span aria-hidden="true">›</span></button>;}
function Row({label,value,details,onClick,ink}){
 const Tag=onClick?'button':'div';
 return <Tag className={s.row} {...(onClick?{type:'button',onClick}:{})}><span>{label}{details&&<small>{details}</small>}</span><strong data-ink={ink}>{value}</strong></Tag>;
}
function Hero({title,label,score,type,onClick}){
 const Tag=onClick?'button':'div';
 return <Tag className={s.hero} {...(onClick?{type:'button',onClick}:{})}>
  <span className={s.icon}>{icon(type,25)}</span><span><small>{title}</small><strong>{n(score)==null?(label??'Belum dapat dinilai'):number(score)}</strong>
  {label&&n(score)!=null&&<span>{label}</span>}</span>{onClick&&<i aria-hidden="true">›</i>}
 </Tag>;
}
function Home({health,onView}){
 return <>
  <div className={s.head}><span className={s.icon}>{icon('shield',25)}</span><div><small>Finance</small><h2>Financial Health &amp; Risk</h2><p>Kesehatan keuangan, risiko, dan ketahanan bisnis.</p></div></div>
  <nav aria-label="Bagian Financial Health & Risk" className={s.grid}>{views.map(([k,t,i])=><button key={k} type="button" onClick={()=>onView?.(k)}>{icon(i,27)}<strong>{t}</strong></button>)}</nav>
  <Hero type="shield" title="Status Kesehatan Bisnis" label={health.label} score={health.score} onClick={onView?()=>onView('health'):undefined}/>
 </>;
}
function scoreTone(score){const v=n(score);return v==null?'#e3ebe6':v>=90?limits[0][2]:v>=80?limits[1][2]:v>=70?limits[2][2]:v>=60?limits[3][2]:limits[4][2];}
function Gauge({health}){
 const val=n(health.score);
 const band=val==null?null:val>=90?0:val>=80?1:val>=70?2:val>=60?3:4;
 return <div className={s.gaugeLayout}>
  <div className={s.gauge} style={{background:'conic-gradient('+scoreTone(val)+' '+clamp(val)+'%, #e4eee8 0)'}} role="img" aria-label={val==null?'Skor belum tersedia':'Skor '+number(val)+' dari 100'}>
    <div><strong>{number(val)}</strong><small>Skor Kesehatan Bisnis</small></div>
  </div>
  <ul>{limits.map(([t,range,color],i)=><li key={t} data-current={i===band||undefined}><i aria-hidden="true" style={{background:color}}/><span>{t} <small>{range}</small></span></li>)}</ul>
 </div>;
}
function Bars({rows,onDetail,percent=false}){
 return <div className={s.bars}>{array(rows).map((row,i)=>{
  const k=row.metric??sourceKeys[row.key],action=open(onDetail,k),val=n(row.score),Tag=action?'button':'div';
  return <Tag key={row.key??i} className={s.barItem} {...(action?{type:'button',onClick:action}:{})}>
   <span className={s.barIcon}>{icon(['drop','scale','target','check','layers','shield'][i%6],16)}</span>
   <div><strong>{row.label??names[row.key]??row.key}</strong><div className={s.barTrack} aria-hidden="true"><i style={{width:clamp(val)+'%',background:scoreTone(val)}}/></div>
    {row.reason&&val==null&&<small>{row.reason}</small>}</div><b>{number(val,percent?'%':'')}</b>
  </Tag>;
 })}</div>;
}
function Trend({rows,title='Tren Skor',onDetail,keyName='score',metric}){
 const data=array(rows).filter(r=>normMonth(r.month)).slice(-12), vals=data.map(r=>n(r[keyName]));
 if(!vals.some(v=>v!=null))return <Panel title={title}><Hint>Belum ada pengukuran historis dengan basis yang sama.</Hint></Panel>;
 const x=i=>42+i*310/Math.max(vals.length-1,1),y=v=>104-clamp(v)*.91;
 let p='',live=false;
 vals.forEach((v,i)=>{if(v==null){live=false;return;}p+=(live?' L':' M')+x(i)+','+y(v);live=true;});
 return <Panel title={title}><div className={s.chart}><svg viewBox="0 0 360 113" preserveAspectRatio="none" aria-hidden="true">
    {[0,25,50,75,100].map(v=><g key={v}><line x1="42" y1={y(v)} x2="353" y2={y(v)}/>{[0,50,100].includes(v)&&<text x="37" textAnchor="end" y={y(v)+3}>{v}</text>}</g>)}
    <path d={p}/>{vals.map((v,i)=>v==null?null:<circle key={i} cx={x(i)} cy={y(v)} r="3.2"/>)}
   </svg><div className={s.axis}>{data.map((r,i)=>{
    const act=open(onDetail,metric,normMonth(r.month)),Tag=act?'button':'span';
    return <Tag key={i} {...(act?{type:'button',onClick:act}:{})} aria-label={monthLabel(r.month)+': '+number(vals[i])} title={number(vals[i])}>{monthLabel(r.month)}</Tag>;
   })}</div></div></Panel>;
}
function Config({config,onConfig}){
 const [draft,setDraft]=useState(null);
 if(!onConfig)return null;
 const current=draft??config??{};
 return <details className={s.form}><summary>Ubah Bobot &amp; Ambang Internal</summary>
  <form onSubmit={e=>{e.preventDefault();onConfig(current);setDraft(null);}}>
   <Hint>Pengaturan untuk pemantauan internal, bukan rating kredit resmi. Ambang mengikuti satuan indikator pada komponen masing-masing.</Hint>
   {Object.entries(names).map(([k,t])=><fieldset key={k}><legend>{t}</legend><div>{[['weight','Bobot'],['poor','Ambang Lemah'],['good','Ambang Baik']].map(([a,label])=>(
    <label key={a}>{label}<input inputMode="decimal" type="text" value={current[k]?.[a]??''}
     onChange={e=>setDraft({...current,[k]:{...current[k],[a]:e.target.value}})}/></label>))}</div></fieldset>)}
   <button className={s.primary} type="submit">Terapkan Pengaturan</button>
  </form></details>;
}
function Health({health,tab,config,onConfig,onDetail}){
 return <>
  {tab==='summary'&&<Panel title="Health Score"><Gauge health={health}/><Hint>Skor adalah alat pantau internal. Jika bukti penting belum lengkap, nilai keseluruhan tidak ditaksir.</Hint></Panel>}
  {tab!=='trend'&&<Panel title="Skor per Aspek">
    {array(health.components).length?<Bars rows={health.components} onDetail={onDetail}/>:<Hint>Komponen skor belum tersedia.</Hint>}
    {tab==='components'&&array(health.components).map((r,i)=><Row key={r.key??i} label={r.label??names[r.key]} value={number(r.value,r.unit??'')} details={r.reason||(n(r.weight)!=null?'Bobot '+number(r.weight):undefined)} onClick={open(onDetail,r.metric)}/>)}
  </Panel>}
  {tab==='components'&&<Config config={config??health.config} onConfig={onConfig}/>}
  {tab==='components'&&array(health.configErrors).length>0&&<Hint>Skor ditahan sampai ambang dan bobot ini diperbaiki: {health.configErrors.map(k=>names[k]??k).join(', ')}.</Hint>}
  {tab==='trend'&&<Trend rows={health.trend} title="Tren Skor Kesehatan"/>}
 </>;
}

const rating=v=>Number.isInteger(n(v))&&n(v)>=1&&n(v)<=5?n(v):null;
const iOf=r=>rating(r.impact);
const lOf=r=>rating(r.likelihood??r.probability);
const assessed=x=>!['closed','resolved','selesai','ditutup'].includes(String(x.status??'').toLowerCase())&&iOf(x)!=null&&lOf(x)!=null;
const levels=['Sangat Rendah','Rendah','Sedang','Tinggi','Sangat Tinggi'];
const riskColor=p=>p>=20?'#f19393':p>=15?'#fac6ae':p>=9?'#ffd8a8':p>=5?'#f7efa8':'#baebad';
function Matrix({rows,cell,onCell}){
 const cells=rows.filter(assessed); 
 return <>
  <div className={s.matrix}><div className={s.yTitle}>Dampak</div><div className={s.axisY}>{[5,4,3,2,1].map(v=><span key={v} title={levels[v-1]}>{v}</span>)}</div>
   <div role="group" aria-label="Matriks risiko 5 kali 5" className={s.cells}>{[5,4,3,2,1].flatMap(i=>[1,2,3,4,5].map(l=>{
    const count=cells.filter(x=>iOf(x)===i&&lOf(x)===l).length,key=i+':'+l;
    return <button key={key} type="button" style={{background:riskColor(i*l)}} aria-pressed={cell===key}
     aria-label={'Dampak '+i+', kemungkinan '+l+', '+count+' risiko'} onClick={()=>onCell(cell===key?null:key)}>{count>0?<strong>{count}</strong>:<span aria-hidden="true">·</span>}</button>;
   }))}</div><div className={s.axisX}>{[1,2,3,4,5].map(v=><span key={v} title={levels[v-1]}>{v}</span>)}</div><div className={s.xTitle}>Kemungkinan Terjadi</div>
  </div>
  <Hint>Skala 1 sangat rendah hingga 5 sangat tinggi. Kotak berisi jumlah risiko aktif yang diberi kedua nilai secara manual.</Hint>
  {cell&&<Jump onClick={()=>onCell(null)}>Hapus filter kotak {cell.replace(':',' × ')}</Jump>}
 </>;
}
function Rating({label,options,value,onChange,optional=false}){
 return <label>{label}<select value={value??''} onChange={e=>onChange(e.target.value===''?null:Number(e.target.value))} required={!optional}>
  <option value="">{optional?'Tidak diisi':'Pilih nilai'}</option>
  {options.slice(1).map((t,i)=><option key={i} value={i+1}>{i+1} · {t}</option>)}
 </select></label>;
}
function RegisterEditor({row,register,onClose}){
 const [draft,setDraft]=useState(()=>({title:row?.title??row?.label??'',category:row?.category??'operasional',description:row?.description??'',strategy:row?.strategy??'kurangi',mitigation:row?.mitigation??'',
  likelihood:lOf(row??{}),impact:iOf(row??{}),res_likelihood:rating(row?.res_likelihood),res_impact:rating(row?.res_impact),
  owner_user:row?.owner_user??row?.owner_id??null,due_date:row?.due_date??'',review_days:n(row?.review_days)??30,status:row?.status??'terbuka',
  effectiveness:row?.effectiveness??'belum_dinilai',followup_code:row?.followup_code??''}));
 const [busy,setBusy]=useState(false),[error,setError]=useState('');
 const edit=(k,v)=>setDraft(d=>({...d,[k]:v}));
 const save=async e=>{
  e.preventDefault();
  if(busy)return;
  if(draft.title.trim().length<3||draft.likelihood==null||draft.impact==null){setError('Isi judul, kemungkinan, dan dampak.');return;}
  if((draft.res_likelihood==null)!==(draft.res_impact==null)){setError('Isi kedua nilai setelah penanganan, atau kosongkan keduanya.');return;}
  setBusy(true);setError('');
  try{
   const answer=await register.onSave(row?.id??null,{...draft,title:draft.title.trim(),due_date:draft.due_date||null,owner_user:draft.owner_user||null,followup_code:draft.followup_code||null});
   if(answer===false||answer?.ok===false||answer?.error)throw Error(answer?.error?.message??'Risiko tidak dapat disimpan.');
   onClose();
  }catch(error){setError(error?.message??'Risiko tidak dapat disimpan.');}
  finally{setBusy(false);}
 };
 return <form className={s.editor} onSubmit={save}>
   <div className={s.editGrid}>
    <label>Judul Risiko<input type="text" value={draft.title} maxLength={120} onChange={e=>edit('title',e.target.value)} required/></label>
    <label>Kategori<select value={draft.category} onChange={e=>edit('category',e.target.value)}>{Object.entries(CATEGORIES).map(([k,t])=><option key={k} value={k}>{t}</option>)}</select></label>
    <Rating label="Kemungkinan" options={LIKELIHOOD} value={draft.likelihood} onChange={v=>edit('likelihood',v)}/>
    <Rating label="Dampak" options={IMPACT} value={draft.impact} onChange={v=>edit('impact',v)}/>
    <label>Strategi<select value={draft.strategy} onChange={e=>edit('strategy',e.target.value)}>{Object.entries(STRATEGIES).map(([k,t])=><option key={k} value={k}>{t}</option>)}</select></label>
    <label>PIC<select value={draft.owner_user??''} onChange={e=>edit('owner_user',e.target.value||null)}><option value="">Belum ditunjuk</option>
     {array(register.members).map(m=><option key={m.user_id} value={m.user_id}>{m.label}</option>)}
    </select></label>
    <label>Tenggat<input type="date" value={draft.due_date} onChange={e=>edit('due_date',e.target.value)}/></label>
    <label>Interval Tinjauan<select value={draft.review_days} onChange={e=>edit('review_days',Number(e.target.value))}>{[7,14,30,60,90,180,365].map(v=><option key={v} value={v}>{v} hari</option>)}</select></label>
    <label>Penjelasan<textarea rows={2} value={draft.description} maxLength={1000} onChange={e=>edit('description',e.target.value)}/></label>
    <label>Rencana Mitigasi<textarea rows={2} value={draft.mitigation} maxLength={1000} onChange={e=>edit('mitigation',e.target.value)}/></label>
    <Rating label="Kemungkinan Setelah Mitigasi" options={LIKELIHOOD} value={draft.res_likelihood} onChange={v=>edit('res_likelihood',v)} optional/>
    <Rating label="Dampak Setelah Mitigasi" options={IMPACT} value={draft.res_impact} onChange={v=>edit('res_impact',v)} optional/>
    <label>Efektivitas<select value={draft.effectiveness} onChange={e=>edit('effectiveness',e.target.value)}>{Object.entries(effectiveness).map(([k,t])=><option key={k} value={k}>{t}</option>)}</select></label>
    <label>Tautkan Tindak Lanjut<select value={draft.followup_code} onChange={e=>edit('followup_code',e.target.value)}><option value="">Tidak ditautkan</option>{Object.entries(followups).map(([k,t])=><option key={k} value={k}>{t}</option>)}</select></label>
   </div>
   {error&&<p role="alert" className={s.warning}>{error}</p>}
   <div className={s.editFoot}><button type="submit" disabled={busy} className={s.primary}>{busy?'Menyimpan…':'Simpan Risiko'}</button><Jump onClick={()=>!busy&&onClose()}>Batal</Jump></div>
 </form>;
}
const effectiveness={belum_dinilai:'Belum dinilai',efektif:'Efektif',sebagian:'Efektif sebagian',tidak_efektif:'Tidak efektif'};
const followups={piutang_jatuh_tempo:'Piutang jatuh tempo',utang_jatuh_tempo:'Utang jatuh tempo',rekonsiliasi_bank:'Rekonsiliasi bank',offline_cek:'Pemeriksaan operasional'};
function History({row}){
 const h=array(row.history??row.log);
 return h.length?<details className={s.history}><summary>Riwayat Perubahan ({h.length})</summary>
   <ul>{h.slice().reverse().map((x,i)=><li key={i}><strong>{x.title??x.label??({save:'Disimpan',progress:'Perkembangan',review:'Ditinjau'})[x.ev]??'Pembaruan'}</strong>
   {date(x.at??x.date)?' · '+date(x.at??x.date):''}{x.by?' · '+x.by:''}{x.status?' · '+statusName(x.status):''}{x.catatan||x.note?<p>{x.catatan??x.note}</p>:null}</li>)}</ul>
 </details>:null;
}
function RiskActions({row,register,kos}){
 const [mode,setMode]=useState(null),[status,setStatus]=useState(row.status??'terbuka'),[note,setNote]=useState(''),[likelihood,l]=useState(lOf(row)),[impact,i]=useState(iOf(row));
 const [busy,setBusy]=useState(false),[error,setError]=useState('');
 const done=()=>{setMode(null);setNote('');setError('');};
 const submit=async e=>{
  e.preventDefault();
  if(busy)return;
  setBusy(true);setError('');
  try{
   const answer=mode==='review'?await register.onReview(row.id,{likelihood,impact,note}):await register.onProgress(row.id,status,note);
   if(answer===false||answer?.ok===false||answer?.error)throw Error(answer?.error?.message??'Perubahan belum dapat disimpan.');
   done();
  }catch(error){setError(error?.message??'Perubahan belum dapat disimpan.');}
  finally{setBusy(false);}
 };
 if(mode==='edit')return <RegisterEditor {...{row,register}} onClose={done}/>;
 if(!mode)return <><div className={s.editFoot}>
   {register.manager&&register.onSave&&<Jump onClick={()=>setMode('edit')}>Ubah Risiko</Jump>}
   {register.manager&&register.onReview&&row.status!=='ditutup'&&<Jump onClick={()=>setMode('review')}>Tinjau Ulang</Jump>}
   {register.manager&&register.onProgress&&<Jump onClick={()=>setMode('progress')}>Catat Perkembangan</Jump>}
  </div><Native href={row.followup_href??row.href??register.href} kos={kos}>Buka Tindak Lanjut</Native></>;
 return <form className={s.editor} onSubmit={submit}>
  <div className={s.editGrid}>
   {mode==='review'?<>
    <Rating label="Kemungkinan" options={LIKELIHOOD} value={likelihood} onChange={l}/><Rating label="Dampak" options={IMPACT} value={impact} onChange={i}/>
   </>:<label>Status<select value={status} onChange={e=>setStatus(e.target.value)}>{Object.entries(STATUSES).filter(([k])=>register.manager||k!=='ditutup').map(([k,t])=><option key={k} value={k}>{t}</option>)}</select></label>}
   <label>Catatan<textarea value={note} maxLength={500} rows={2} onChange={e=>setNote(e.target.value)}/></label>
  </div>
  {error&&<p role="alert" className={s.warning}>{error}</p>}
  <div className={s.editFoot}><button type="submit" disabled={busy||(mode!=='review'&&status===row.status&&note.trim().length<3)} className={s.primary}>Simpan {mode==='review'?'Tinjauan':'Perkembangan'}</button><Jump onClick={()=>!busy&&done()}>Batal</Jump></div>
 </form>;
}
function RegisterRows({rows,register,kos,mitigation=false}){
 return <div className={s.risks}>{rows.map((r,i)=>{
  const score=assessed(r)?iOf(r)*lOf(r):null;
  const deadline=date(r.due_date??r.due_on??r.deadline);
  const name=r.title??r.name??'Risiko';
  const plan=r.mitigation??r.plan??r.action;
  const owner=r.owner_name??r.owner_label??r.owner??r.assignee;
  return <details key={r.id??r.key??i} className={s.risk}><summary><span className={s.riskNumber}>{i+1}</span>
    <span><strong>{name}</strong>{r.status&&<small>{statusName(r.status)}</small>}</span><b data-tone={score==null?'unknown':score>=15?'high':score>=10?'high':score>=5?'medium':'low'}>{score==null?'Belum dinilai':score+' / 25'}</b>
   </summary><div>
    {r.description&&<Hint>{r.description}</Hint>}
    {score!=null&&<Row label="Dampak × Kemungkinan" value={iOf(r)+' × '+lOf(r)}/>}
    {(plan||mitigation)&&<Row label="Rencana Mitigasi" value={plan?'Tercatat':'Belum tercatat'} details={typeof plan==='string'?plan:undefined}/>}
    {owner&&typeof owner==='string'&&<Row label="Penanggung Jawab" value={owner}/>}
    {deadline&&<Row label="Tenggat" value={deadline}/>}
    {r.next_review&&date(r.next_review)&&<Row label="Tinjauan Berikutnya" value={date(r.next_review)}/>}
    {r.effectiveness&&<Row label="Efektivitas" value={effectiveness[r.effectiveness]??r.effectiveness}/>}
    {rating(r.res_likelihood)!=null&&rating(r.res_impact)!=null&&<Row label="Skor Setelah Mitigasi" value={number(rating(r.res_likelihood)*rating(r.res_impact))+' / 25'}/>}
    <RiskActions row={r} {...{register,kos}}/><History row={r}/>
   </div></details>;
 })}</div>;
}
const statusName=v=>STATUSES[v]??({open:'Terbuka',closed:'Ditutup',resolved:'Selesai',menangani:'Sedang Ditangani',in_progress:'Sedang Ditangani',monitoring:'Dipantau',draft:'Draf',active:'Aktif'})[v]??v;
function Risk({register,kos,tab,health}){
 const rows=array(register.rows??register.items);
 const [cell,choose]=useState(null),[adding,add]=useState(false);
 const rated=rows.filter(assessed);
 const priority=rated.slice().sort((a,b)=>iOf(b)*lOf(b)-iOf(a)*lOf(a));
 const selected=cell?priority.filter(r=>iOf(r)+':'+lOf(r)===cell):priority.slice(0,5);
 return <>
  {tab==='matrix'&&<Panel title="Peta Risiko (Dampak × Kemungkinan)"><Matrix rows={rows} cell={cell} onCell={choose}/></Panel>}
  {tab==='analysis'&&<Panel title="Cakupan Penilaian">
    <Row label="Sudah diberi nilai" value={number(rated.length)}/>
    <Row label="Belum diberi nilai" value={number(rows.filter(r=>iOf(r)==null||lOf(r)==null).length)}/>
    <Hint>Risiko tanpa nilai manual dan peringatan otomatis tidak ditempatkan dalam matriks.</Hint>
  </Panel>}
  {tab!=='analysis'&&<Panel title={tab==='matrix'?(cell?'Risiko dalam Kotak Terpilih':'Risiko Prioritas'):'Daftar Risiko'}>
   {register.loading&&<p className={s.hint} role="status">Memuat daftar risiko…</p>}
   {register.error&&<p className={s.warning} role="alert">{typeof register.error==='string'?register.error:'Daftar risiko belum bisa dimuat.'}</p>}
   {(tab==='list'?rows:selected).length>0?<RegisterRows rows={tab==='list'?rows:selected} {...{register,kos}}/>:<Hint>{cell?'Tidak ada risiko aktif di kotak tersebut.':'Belum ada risiko yang tercatat atau diberi penilaian pada cakupan ini.'}</Hint>}
   {tab==='list'&&register.manager&&register.onSave&&(adding?<RegisterEditor {...{register}} onClose={()=>add(false)}/>:<Jump onClick={()=>add(true)}>Tambah Risiko</Jump>)}
   <Native href={register.href} kos={kos}>Kelola Daftar Risiko</Native>
  </Panel>}
  {tab==='analysis'&&<Evidence title="Peringatan Berbasis Data" items={health.warnings} kos={kos}/>}
 </>;
}
const agingNames={not_due:'Belum jatuh tempo',overdue_1_7:'Terlambat 1–7 hari',overdue_8_30:'Terlambat 8–30 hari',overdue_over_30:'Terlambat >30 hari',undated:'Tanpa tanggal tempo',overdue:'Sudah jatuh tempo',next_7:'0–7 hari',next_8_30:'8–30 hari',over_30:'>30 hari'};
function Aging({model,kos,title,asOf}){
 const items=array(model?.buckets);
 const total=n(model?.total)??(items.length&&items.every(x=>n(x.amount)!=null)?items.reduce((acc,x)=>acc+n(x.amount),0):null);
 return <Panel title={title} caption={date(asOf)?'Posisi '+date(asOf):undefined}>
  {items.length?items.map((r,i)=>{
   const share=n(r.amount)!=null&&total>0?n(r.amount)*100/total:null;
   return <div key={r.key??i} className={s.age}><Row label={agingNames[r.key]??r.label??'Kelompok lain'} value={money(r.amount)}
    details={[share!=null?number(share,'%'):null,n(r.documents)!=null?number(r.documents)+' dokumen':null].filter(Boolean).join(' · ')}/>
    {share!=null&&<div className={s.barTrack} aria-hidden="true"><i style={{width:clamp(share)+'%',background:['#129343','#68ad35','#e4b122','#c6493b','#83958d'][i%5]}}/></div>}
   </div>;
  }):<Hint>{model?.reason??'Rincian umur dokumen untuk cakupan ini belum tersedia.'}</Hint>}
  <Native href={model?.href} kos={kos}>Buka Dokumen Sumber</Native>
 </Panel>;
}
function Assets({health,tab,kos,onDetail}){
 const component=array(health.components).find(r=>r.key==='asset_quality');
 const val=health.metrics??{},why=health.reasons??{};
 return <>
  {tab==='summary'&&<Hero title="Kualitas Aset" score={component?.score} label={component?.reason} type="layers"/>}
  {tab!=='aging'&&<Panel title="Indikator Kualitas Aset">
   {['overdue_share','inventory_turnover','slow_inventory'].map(k=><Row key={k} label={labels[k]??RISK_METRICS[k]?.[0]} value={formatRiskMetric(val[k],k)} details={why[k]} onClick={open(onDetail,sourceKeys[k])}/>)}
   <Hint>Nilai cadangan risiko kerugian tidak diasumsikan dari usia piutang. Gunakan nilai yang benar-benar dicatat bila tersedia.</Hint>
  </Panel>}
  {tab!=='detail'&&<Aging model={health.aging?.receivables} title="Umur Piutang (Aging)" asOf={health.aging?.as_of??health.asOf} kos={kos}/>}
  {tab==='aging'&&<Aging model={health.aging?.payables} title="Umur Utang (Aging)" asOf={health.aging?.as_of??health.asOf} kos={kos}/>}
  {tab==='summary'&&<Trend rows={health.trend} title="Tren Kualitas Aset" keyName="asset_quality"/>}
 </>;
}
function Metrics({view,health,onDetail,kos}){
 const keys=view==='liquidity'?['current_ratio','quick_ratio','cash_ratio','cash_runway','cash_reserve_months','overdue_share']:
 ['debt_to_equity','debt_to_assets','financing_debt','interest_coverage','dscr'];
 const component=array(health.components).find(r=>r.key===view);
 return <>
  <Hero title={names[view]??view} score={component?.score} label={component?.reason} type={view==='liquidity'?'drop':'scale'}/>
  <Panel title={'Indikator '+(names[view]??view)}>
   {keys.map(k=><Row key={k} label={labels[k]??RISK_METRICS[k]?.[0]} value={formatRiskMetric(health.metrics?.[k],k)} details={health.reasons?.[k]} onClick={open(onDetail,sourceKeys[k])}/>)}
   <Hint>{view==='liquidity'?'Saldo dan umur dokumen mengikuti periode serta lokasi terpilih.':'Utang dan ekuitas mengikuti jurnal; rasio tidak dihitung tanpa penyebut yang didukung data.'}</Hint>
   {view==='liquidity'&&<Native href="/kas" kos={kos}>Lihat Kas & Kewajiban</Native>}
  </Panel>
 </>;
}
const stressLabels={revenueDrop:'Penurunan Pendapatan (%)',costIncrease:'Kenaikan Biaya (%)',delayDays:'Keterlambatan Penagihan (Hari)',delayAmount:'Penerimaan yang Tertunda (Rp)',downtimeDays:'Hari Operasi Terhenti',openingCash:'Saldo Awal Uji Tekanan (Rp)'};
function Stress({stress,onStress,results}){
 const [draft,setDraft]=useState(null);
 const current=draft??stress??{};
 return <>
  {onStress&&<Panel title="Asumsi Uji Tekanan"><form className={s.stress} onSubmit={e=>{e.preventDefault();onStress(current);setDraft(null);}}>
   <div>{Object.entries(stressLabels).map(([k,t])=><label key={k}>{t}<input type="text" inputMode={['delayDays','downtimeDays'].includes(k)?'numeric':'decimal'}
    value={current[k]??''} onChange={e=>setDraft({...current,[k]:e.target.value})}/></label>)}</div>
   <label className={s.toggle}><input type="checkbox" checked={current.loseCustomer===true||current.loseCustomer==='true'} onChange={e=>setDraft({...current,loseCustomer:e.target.checked?'true':'false'})}/> Simulasikan kehilangan pelanggan utama</label>
   <button type="submit" className={s.primary}>Jalankan Uji Tekanan</button>
  </form></Panel>}
  <Panel title="Hasil Simulasi" caption={n(results.periodDays)>0?'Untuk '+number(results.periodDays,' hari')+' · perkiraan, bukan realisasi.':'Perkiraan, bukan realisasi.'}>
   {array(results.invalid).length>0&&<p className={s.warning} role="alert">Periksa asumsi: {array(results.invalid).map(k=>stressLabels[k]??k).join(', ')}.</p>}
   {[['revenue','Pendapatan'],['operating_profit','Laba Operasional'],['fcf','Free Cash Flow'],['cash','Saldo Kas akhir'],['loss','Dampak kerugian']].map(([k,t])=><Row key={k} label={t} value={money(results.active?results[k]:null)}/>)}
   {array(results.notes).map((t,i)=>typeof t==='string'&&<Hint key={i}>{t}</Hint>)}
   <Hint>Simulasi tidak mengubah jurnal dan tidak menggantikan penilaian risiko resmi.</Hint>
  </Panel>
 </>;
}
function Resilience({tab,health,onDetail,onView,stress,onStress,results,kos}){
 const r=health.resilience??{};
 return <>
  {tab==='simulation'?<Stress {...{stress,onStress,results}}/>:<>
  <Hero title="Ketahanan Bisnis" score={r.score} label={r.label} type="shield"/>
  {tab==='summary'&&<Panel title="Indikator Ketahanan Bisnis">
   {array(r.components).length?<Bars rows={r.components} onDetail={onDetail} percent/>:<Hint>Belum cukup bukti untuk menghitung indikator ketahanan.</Hint>}
  </Panel>}
  {tab==='plan'&&<Evidence title="Rekomendasi Ketahanan" items={r.recommendations??health.warnings} kos={kos} onDetail={onDetail}/>}
  {onView&&<Jump onClick={()=>onView('mitigation')}>Buka Rencana Mitigasi</Jump>}
  </>}
 </>;
}
function Evidence({title,items,kos,onDetail}){
 const rows=array(items);
 return <Panel title={title}>{rows.length?rows.map((x,i)=><div className={s.evidence} key={x.key??i}>
  <span className={s.icon}>{icon('alert',17)}</span><div><strong>{x.title??x.label}</strong>
   {x.detail&&<p>{x.detail}</p>}
   {x.severity&&<small data-risk={x.severity}>{severityName(x.severity)}</small>}
   {x.basis&&typeof x.basis==='string'&&<small>{x.basis==='projected'?'Potensi / simulasi':x.basis==='identified'?'Teridentifikasi dari data':x.basis}</small>}
   {n(x.impact)!=null?<p>Besaran terukur: {money(x.impact)}</p>:typeof x.impact==='string'?<p>{x.impact}</p>:null}
   {x.href&&<Native href={x.href} kos={kos}>Buka tindak lanjut</Native>}
   {x.metric&&onDetail&&<Jump onClick={open(onDetail,x.metric)}>Telusuri Data Sumber</Jump>}
  </div></div>):<Hint>Belum ada temuan berbasis data untuk cakupan ini.</Hint>}</Panel>;
}
const severityName=v=>({high:'Tinggi',critical:'Kritis',medium:'Sedang',warning:'Waspada',low:'Rendah',info:'Informasi',ok:'Normal'})[v]??v;
function Controls({health,kos,onDetail}){return <Evidence title="Kepatuhan & Kontrol" items={health.controls} {...{kos,onDetail}}/>;}
function Warnings({health,kos,onDetail}){return <Evidence title="Peringatan Dini" items={health.warnings} {...{kos,onDetail}}/>;}
function Mitigation({register,kos,onView}){
 const rows=array(register.rows??register.items);
 return <Panel title="Rencana Mitigasi" caption="Rencana, penanggung jawab, dan tenggat berasal dari daftar risiko.">
   {rows.length?<RegisterRows {...{rows,register,kos}} mitigation/>:<Hint>Belum ada risiko yang bisa ditindaklanjuti.</Hint>}
   {onView&&<Jump onClick={()=>onView('risk')}>Lihat Risiko Bisnis</Jump>}
   <Native href={register.href} kos={kos}>Kelola Risiko & Tindak Lanjut</Native>
 </Panel>;
}
const tabs={
 health:[['summary','Ringkasan'],['components','Komponen'],['trend','Tren']],
 risk:[['matrix','Peta Risiko'],['list','Daftar Risiko'],['analysis','Analisis']],
 assets:[['summary','Ringkasan'],['aging','Aging'],['detail','Detail']],
 resilience:[['summary','Skor Ketahanan'],['simulation','Simulasi'],['plan','Rencana']]
};
export function FinanceHealthRisk({view='home',onView,data,health,register,config,onConfig,stress,onStress,results,onDetail,from,to,kos,branch}){
 const [sel,set]=useState({});
 const available=tabs[view];
 const tab=sel[view]??available?.[0]?.[0];
 const Comp={home:Home,health:Health,risk:Risk,assets:Assets,liquidity:Metrics,solvency:Metrics,resilience:Resilience,controls:Controls,warnings:Warnings,mitigation:Mitigation}[view];
 if(!Comp)return null;
 return <div className={s.screen}>
  {available&&<div className={s.tabs} role="group" aria-label="Tampilan kesehatan dan risiko">{available.map(([k,label])=><button key={k} type="button" aria-pressed={tab===k} onClick={()=>set(v=>({...v,[view]:k}))}>{label}</button>)}</div>}
  {health?.loading&&<p className={s.hint} role="status">Memuat indikator kesehatan…</p>}
  <Comp {...{view,tab,onView,data,health:health??{},register:register??{},config,onConfig,stress,onStress,results:results??{},onDetail,from,to,kos,branch}}/>
 </div>;
}

