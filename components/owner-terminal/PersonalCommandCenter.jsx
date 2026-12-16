'use client';
import {useState,useRef} from 'react';
import {dashboardDefaults,overviewLabels,dashboardHref} from '@/lib/owner-terminal-dashboard.mjs';
import s from './personal-command-center.module.css';

const periods=['1D','1W','1M','3M','1Y','ALL'];
const measures={revenue:'Pendapatan',profit:'Laba',cashflow:'Arus kas',equity:'Ekuitas',volume:'Transaksi terposting'};
const widgetNames={overview:'Ringkasan finansial',chart:'Grafik kinerja',kpi:'Indikator utama',quick:'Aksi cepat',pulse:'Business Pulse',movers:'Perubahan terbesar',activity:'Aktivitas terbaru',brief:'Ringkasan harian'};
const empty='Data belum tersedia.';
const valid=n=>typeof n==='number'&&Number.isFinite(n);
const stamp=(v,locale)=>{const d=new Date(v);return v&&Number.isFinite(+d)?d.toLocaleString(locale,{timeZone:'Asia/Jakarta',dateStyle:'medium',timeStyle:'short'}):'—';};
const safeHref=dashboardHref;
const widgetsDefault=Object.keys(widgetNames);
const integer=new Set(['volume','transactions','products','rooms','low_stock','available_rooms']);
const percent=new Set(['occupancy','occupancy_rate']);
function format(n,locale,currency,kind){
 if(!valid(n))return '—';
 if(kind==='percent')return new Intl.NumberFormat(locale,{maximumFractionDigits:1}).format(n)+'%';
 return new Intl.NumberFormat(locale,kind==='count'?{maximumFractionDigits:2}:{style:'currency',currency,maximumFractionDigits:0}).format(n);
}
const kindOf=x=>x.kind==='rate'||x.unit==='percent'||percent.has(x.id)?'percent':x.kind==='count'||x.unit==='count'||integer.has(x.id)?'count':'money';
function Chart({data,query,onQuery,privacy,fmt}){
 const [style,setStyle]=useState('area');
 const [cursor,setCursor]=useState(null);
 const dialog=useRef(null);
 const validPoints=data.filter(x=>x?.date);
 const all=validPoints.flatMap(x=>[x.value,x.previous]).filter(valid);
 const min=Math.min(0,...all),max=Math.max(0,...all);
 const W=840,H=290,L=48,R=814,T=24,B=220;
 const x=i=>validPoints.length===1?(L+R)/2:L+i*(R-L)/Math.max(1,validPoints.length-1);
 const y=v=>B-(v-min)*(B-T)/(max-min||1);
 const lines=(key)=>{let result=[],segment=[];for(const [i,row] of validPoints.entries()){if(valid(row[key]))segment.push([x(i),y(row[key])]);else if(segment.length){result.push(segment);segment=[];}}if(segment.length)result.push(segment);return result;};
 const labelAt=i=>String(validPoints[i]?.date??'').slice(0,16);
 const current=validPoints[cursor];
 const metricKey=Object.hasOwn(measures,query.metric)?query.metric:'revenue';
 const value=n=>fmt(n,metricKey==='volume'?'count':'money');
 function plot(interactive=true){
  if(privacy)return <p className={s.empty}>Nilai grafik disembunyikan oleh mode privasi.</p>;
  if(!all.length)return <p className={s.empty}>{empty}</p>;
  return <div className={s.graph}>
   <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Grafik ${measures[metricKey]}`} tabIndex={interactive?0:undefined}
    onKeyDown={e=>{if(e.key==='ArrowRight'||e.key==='ArrowLeft'){e.preventDefault();setCursor(i=>Math.min(validPoints.length-1,Math.max(0,(i??0)+(e.key==='ArrowRight'?1:-1))));}}}
    onPointerMove={e=>{const b=e.currentTarget.getBoundingClientRect();const n=((e.clientX-b.left)*W/b.width-L)/(R-L);setCursor(Math.min(validPoints.length-1,Math.max(0,Math.round(n*(validPoints.length-1)))));}}
    onPointerDown={e=>{const b=e.currentTarget.getBoundingClientRect();const n=((e.clientX-b.left)*W/b.width-L)/(R-L);setCursor(Math.min(validPoints.length-1,Math.max(0,Math.round(n*(validPoints.length-1)))));}}>
    {[0,1,2,3,4].map(i=>{const gy=T+(B-T)*i/4;return <line key={i} x1={L} x2={R} y1={gy} y2={gy} className={s.gridline}/>;})}
    {['previous','value'].map(k=><g key={k} className={k==='value'?s.series:s.previous}>
     {style==='bar'?validPoints.map((d,i)=>{const n=d[k],z=y(0),w=Math.max(1,Math.min(18,(R-L)/validPoints.length/2));return valid(n)&&<rect key={i} x={x(i)+(k==='value'?0:-w)} y={Math.min(y(n),z)} width={w} height={Math.max(1,Math.abs(y(n)-z))} rx={2} fill="currentColor"/>;}):
      lines(k).map((segment,i)=>{const path=segment.map(([a,b],j)=>`${j?'L':'M'}${a},${b}`).join(' ');return <g key={i}>
       {style==='area'&&k==='value'&&segment.length>1&&<path d={`${path} L${segment.at(-1)[0]},${y(0)} L${segment[0][0]},${y(0)} Z`} fill="currentColor" opacity=".13"/>}
       <path d={path} stroke="currentColor" strokeWidth="2.5" fill="none" vectorEffect="non-scaling-stroke"/>
       {segment.length===1&&<circle cx={segment[0][0]} cy={segment[0][1]} r="4" fill="currentColor"/>}
      </g>;})}
    </g>)}
    {[...new Set([0,Math.floor((validPoints.length-1)/2),validPoints.length-1])].map(i=><text key={i} x={x(i)} y={B+28} textAnchor={i===0?'start':i===validPoints.length-1?'end':'middle'} className={s.axis}>{labelAt(i)}</text>)}
    {current&&<line x1={x(cursor)} x2={x(cursor)} y1={T} y2={B} className={s.crosshair}/>}
   </svg>
   <div className={s.legend}><span>● Periode aktif</span>{validPoints.some(d=>valid(d.previous))&&<span>● Pembanding</span>}</div>
   <div className={s.tooltip} aria-live="polite">{current?<><b>{current.date}</b> · {value(current.value)}{valid(current.previous)&&<> · Pembanding {value(current.previous)}{current.previousDate?' ('+current.previousDate+')':''}</>}</>:'Geser, ketuk, atau gunakan tombol panah untuk melihat titik data.'}</div>
  </div>;
 }
 function update(patch){setCursor(null);onQuery?.({...query,...patch});}
 return <>
 <div className={s.controls}>
 <label>Indikator <select value={metricKey} onChange={e=>update({metric:e.target.value})}>{Object.entries(measures).map(([id,name])=><option key={id} value={id}>{name}</option>)}</select></label>
 <label>Tampilan <select value={style} onChange={e=>setStyle(e.target.value)}><option value="area">Area</option><option value="line">Garis</option><option value="bar">Batang</option></select></label>
 <button type="button" onClick={()=>dialog.current?.showModal()} disabled={privacy||!all.length}>Layar penuh</button>
 </div>
 <div className={s.periods} aria-label="Periode grafik">{periods.map(p=><button key={p} type="button" aria-pressed={query.period===p} onClick={()=>update({period:p})}>{p}</button>)}</div>
 {plot()}
 <dialog ref={dialog} className={s.dialog} aria-label="Grafik layar penuh"><form method="dialog"><button>Tutup</button></form>{plot()}</dialog>
 </>;
}

export default function PersonalCommandCenter({data,loading,refreshing,error,retry,workspace,privacy,locale='id-ID',currency='IDR',prefs,onPrefs,onQuery,query={period:'1M',metric:'revenue'},onQuickAction}){
 const settings=useRef(null);
 const [draft,setDraft]=useState(null);
 const currentWidgets=Array.isArray(prefs?.widgets)?prefs.widgets.filter(x=>Object.hasOwn(widgetNames,x)):widgetsDefault;
 const displayCurrency=data?.currency||currency;
 const fmt=(num,kind)=>format(num,locale,displayCurrency,kind);
 const shown=(num,kind)=>privacy?'••••':fmt(num,kind);
 const detail=(item,label='Lihat rincian')=>safeHref(item.href)&&<button className={s.detail} type='button' onClick={()=>onQuickAction?.(item.href)}>{label}</button>;
 const meta=item=><small>{[item.period,item.source,(item.at||data?.asOf)&&stamp(item.at||data.asOf,locale)].filter(Boolean).join(' · ')}</small>;
 function cards(items){
  if(!Array.isArray(items)||!items.length)return <p className={s.empty}>{empty}</p>;
  return <div className={s.cards}>{items.map((item,i)=>{
   const good=item.polarity==='lower'||item.direction==='lower'||/debt|liabilit|expense|payable|overdue|cost/.test(item.id??'')?-1:1;
   const compare=valid(item.value)&&valid(item.previous),delta=compare?item.value-item.previous:null;
   const rate=compare&&item.previous>0?(delta/item.previous)*100:null;
   return <article className={s.card} key={item.id??i}><h3>{item.label}</h3><strong>{!valid(item.value)?'Data belum tersedia':shown(item.value,kindOf(item))}</strong>
    {!privacy&&compare&&<small className={s.delta} data-good={delta===0||item.polarity==='neutral'?'neutral':delta*good>0?'yes':'no'}>{delta>0?'↑':delta<0?'↓':'→'} {fmt(delta,kindOf(item))}{rate!==null&&kindOf(item)!=='percent'?(' · '+fmt(rate,'percent')):''}{(item.comparisonPeriod||item.comparison)?' · '+(item.comparisonPeriod||item.comparison):''}</small>}
    {!privacy&&Array.isArray(item.sparkline)&&item.sparkline.length>1&&item.sparkline.every(valid)&&<svg className={s.spark} viewBox="0 0 80 20" aria-hidden="true"><polyline points={item.sparkline.map((n,j,a)=>`${j*80/(a.length-1)},${19-(n-Math.min(...a))*18/(Math.max(...a)-Math.min(...a)||1)}`).join(' ')} fill="none" stroke="currentColor"/></svg>}
    {meta(item)}{detail(item)}</article>;
  })}</div>;
 }
 function rows(items,activity=false){
  if(!Array.isArray(items)||!items.length)return <p className={s.empty}>{empty}</p>;
  return <ul className={s.rows}>{items.map((item,i)=><li key={item.id??i}><div><b>{item.label}</b><small>{[activity?stamp(item.at,locale):item.period,item.workspace||item.business,item.status,item.source,!privacy&&item.ref].filter(Boolean).join(' · ')}</small></div>
   <div>{valid(item.value)?<b>{shown(item.value,kindOf(item))}</b>:valid(item.quantity)?<b>{shown(item.quantity,'count')}</b>:null}{detail(item)}</div></li>)}</ul>;
 }
 const selectedOverview=(data?.overview??[]).filter(x=>!prefs?.metrics?.length||prefs.metrics.includes(x.id));
 const content={
  overview:()=>cards(selectedOverview), chart:()=> <Chart data={data?.series??[]} query={query} onQuery={onQuery} privacy={privacy} fmt={fmt}/>,
  kpi:()=>cards(data?.kpis), quick:()=> <div className={s.shortcuts}>{(data?.shortcuts??[]).filter(x=>safeHref(x.href)).map((x,i)=><button key={i} type="button" onClick={()=>onQuickAction?.(x.href)}>{x.label}<span aria-hidden="true">↗</span></button>)}{!data?.shortcuts?.length&&<p className={s.empty}>{empty}</p>}</div>,
  pulse:()=>cards(data?.pulse),movers:()=>rows(data?.movers),activity:()=>rows(data?.activity,true),brief:()=>rows(data?.brief),
 };
 function toggleWidget(key){setDraft(p=>({...p,widgets:p.widgets.includes(key)?p.widgets.filter(x=>x!==key):[...p.widgets,key]}));}
 function moveWidget(index,offset){setDraft(p=>{const next=[...p.widgets],j=index+offset;if(j<0||j>=next.length)return p;[next[index],next[j]]=[next[j],next[index]];return {...p,widgets:next};});}
 const title=workspace?.name??'Workspace aktif';
 return <div className={s.center}>
  <header className={s.header}><div><span className={s.tag}>OWNER TERMINAL · PHASE 02</span><h2>Personal Command Center</h2><p>{title}{data?.asOf?' · Sinkron '+stamp(data.asOf,locale):''}</p></div><button type="button" onClick={()=>{setDraft({...prefs,widgets:[...currentWidgets],metrics:[...(prefs?.metrics??[])],metric:prefs?.metric??query.metric,period:prefs?.period??query.period});settings.current?.showModal();}}>Atur dashboard</button></header>
  {refreshing&&<p className={s.status} role="status">Memperbarui data…</p>}
  {error&&<div className={s.status} role="alert">Data belum berhasil dimuat. <button type="button" onClick={retry}>Coba lagi</button></div>}
  {data?.status&&<p className={s.status}>{data.status}</p>}
  {data?.financeStatus&&<p className={s.status}>{data.financeStatus}</p>}
  {data?.chartStatus&&currentWidgets.includes('chart')&&<p className={s.status}>{data.chartStatus}</p>}
  {data?.operationsStatus&&<p className={s.status}>{data.operationsStatus}</p>}
  {(!data?.status||data?.asOf)&&<div className={s.panels}>{currentWidgets.map(key=><section key={key} className={s.panel} data-widget={key} aria-label={widgetNames[key]}><h2>{widgetNames[key]}</h2>
   {loading&&!data&&key!=='chart'?<div className={s.skeleton} aria-label="Memuat data"/>:content[key]()}
  </section>)}</div>}
  <dialog ref={settings} className={s.dialog} aria-label="Preferensi dashboard">
   {draft&&<form onSubmit={e=>{e.preventDefault();if(!draft.widgets.length)return;onPrefs?.({...draft,metrics:draft.metrics.length?draft.metrics:dashboardDefaults.metrics});onQuery?.({metric:draft.metric,period:draft.period});settings.current?.close();}}><h2>Preferensi dashboard</h2>
    <div className={s.controls}><label>Indikator grafik awal <select value={draft.metric} onChange={e=>setDraft({...draft,metric:e.target.value})}>{Object.entries(measures).map(([id,name])=><option key={id} value={id}>{name}</option>)}</select></label>
    <label>Periode grafik awal <select value={draft.period} onChange={e=>setDraft({...draft,period:e.target.value})}>{periods.map(x=><option key={x}>{x}</option>)}</select></label></div>
    <fieldset><legend>Indikator finansial (kosong berarti semua)</legend>{Object.entries(overviewLabels).map(([id,label])=>({id,label})).map(x=><label key={x.id} className={s.check}><input type="checkbox" checked={draft.metrics.includes(x.id)} onChange={()=>setDraft({...draft,metrics:draft.metrics.includes(x.id)?draft.metrics.filter(i=>i!==x.id):[...draft.metrics,x.id]})}/>{x.label}</label>)}</fieldset>
    <fieldset><legend>Widget</legend>{[...draft.widgets,...widgetsDefault.filter(x=>!draft.widgets.includes(x))].map(key=>{const i=draft.widgets.indexOf(key);return <div className={s.order} key={key}><label className={s.check}><input type="checkbox" checked={i>=0} onChange={()=>toggleWidget(key)}/>{widgetNames[key]}</label>{i>=0&&<><button type="button" disabled={i===0} aria-label={`Naikkan ${widgetNames[key]}`} onClick={()=>moveWidget(i,-1)}>↑</button><button type="button" disabled={i===draft.widgets.length-1} aria-label={`Turunkan ${widgetNames[key]}`} onClick={()=>moveWidget(i,1)}>↓</button></>}</div>;})}</fieldset>
    <div className={s.controls}><button type="submit" disabled={!draft.widgets.length}>Simpan preferensi</button><button type="button" onClick={()=>settings.current?.close()}>Batal</button></div>
   </form>}
  </dialog>
 </div>;
}
