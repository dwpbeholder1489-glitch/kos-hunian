'use client';

import { useId, useState } from 'react';
import NavIcon from '@/components/NavIcon';
import s from './FinanceOverview.module.css';

const KPS = [
  ['revenue','Pendapatan','coins'],
  ['net_income','Laba Bersih','edu-progress'],
  ['ebitda','EBITDA','edu-progress'],
  ['fcf','Free Cash Flow','/layers'],
];
const SERIES = [
  ['revenue','Pendapatan','#188b45'],
  ['ebitda','EBITDA','#1684cc'],
  ['net_income','Laba Bersih','#8345d0'],
];
const BREAKDOWN = [
  ['revenue','Pendapatan'],['gross_profit','Laba Kotor'],['ebitda','EBITDA'],
  ['ebit','EBIT'],['pretax_income','Laba Sebelum Pajak'],['net_income','Laba Bersih'],
];
const MARGINS = [
  ['gross_margin','Gross Margin','/pengaturan','gross_profit'],
  ['ebitda_margin','EBITDA Margin','edu-progress','ebitda'],
  ['net_margin','Net Margin','/layers','net_income'],
];
const SECTIONS = new Set(['overview','statements','accounting','cash','performance','budget','risk','intelligence']);
const nf = new Intl.NumberFormat('id-ID',{maximumFractionDigits:1});
const whole = new Intl.NumberFormat('id-ID',{maximumFractionDigits:0});
const mr = new Intl.DateTimeFormat('id-ID',{month:'short',year:'2-digit',timeZone:'UTC'});
const fullMonth = new Intl.DateTimeFormat('id-ID',{month:'long',year:'numeric',timeZone:'UTC'});

function num(v) { return v === null || v === undefined || (typeof v === 'string' && !v.trim()) || !['string','number'].includes(typeof v) ? null : Number.isFinite(Number(v)) ? Number(v) : null; }
function money(v) {
  const n=num(v);
  return n === null ? '—' : `${n < 0 ? '−' : ''}Rp${whole.format(Math.abs(n))}`;
}
function compact(v,{currency=false}={}) {
  const n=num(v);
  if(n===null)return '—';
  const abs=Math.abs(n), sign=n<0?'−':'', start=currency?'Rp':'';
  if(abs>=1e12)return `${sign}${start}${nf.format(abs/1e12)} T`;
  if(abs>=1e9)return `${sign}${start}${nf.format(abs/1e9)} M`;
  if(abs>=1e6)return `${sign}${start}${nf.format(abs/1e6)} jt`;
  if(abs>=1e3)return `${sign}${start}${nf.format(abs/1e3)} rb`;
  return `${sign}${start}${nf.format(abs)}`;
}
function monthDate(iso) {
  if(typeof iso!=='string'||!/^\d{4}-\d{2}(?:-\d{2})?$/.test(iso))return null;
  const day=new Date(iso.length===7?iso+'-01T00:00:00Z':iso+'T00:00:00Z');
  return Number.isNaN(day.getTime())?null:day;
}
function monthLabel(iso,long=false) {
  const d=monthDate(iso);
  return d?(long?fullMonth:mr).format(d):null;
}
function percent(v) { return v===null?'—':nf.format(v)+'%'; }
function change(current,prior) {
  const a=num(current),b=num(prior);
  if(a===null||b===null||b===0)return null;
  return (a-b)/Math.abs(b)*100;
}
function margin(v,rev) {
  const a=num(v),b=num(rev);
  return a===null||b===null||b<=0?null:a/b*100;
}
function beforeTax(current) {
  const v=num(current.pretax_income);
  if(v!==null)return v;
  const profit=num(current.net_income),tax=num(current.tax);
  return profit!==null&&tax!==null?profit+tax:null;
}
function statusTone(value) {
  const k=String(value||'').toLowerCase();
  if(/^(good|ok|healthy|pass|positive|baik|sehat)$/.test(k))return 'good';
  if(/^(warn|warning|watch|cukup|perhatian|waspada|medium)$/.test(k))return 'warn';
  if(/^(bad|risk|danger|critical|high|kritis|buruk|fail|negative)$/.test(k))return 'bad';
  return 'neutral';
}
function checkStatus(value) {
  const tone=statusTone(value);
  return tone==='good'?'Baik':tone==='warn'?'Cukup':tone==='bad'?'Perlu perhatian':'—';
}
function oneColorPath(pairs) {
  return pairs.reduce((output,point,index)=>point?output+`${index>0&&pairs[index-1]?' L':' M'}${point[0]} ${point[1]}`:output,'');
}
function metricUnit(key) { return KPS.find(([k])=>k===key)?.[1] ?? BREAKDOWN.find(([k])=>k===key)?.[1] ?? key; }
function msgFromMissing(value, fallback = 'Belum ada data untuk periode ini.') { return num(value)===null?fallback:undefined; }

function Spark({values}) {
  const id=useId().replaceAll(':','');
  const numbers=values.map(num);
  const valid=numbers.filter(n=>n!==null);
  if(valid.length<2)return null;
  const min=Math.min(...valid),max=Math.max(...valid);
  const coords=numbers.map((v,i)=>v===null?null:[i/Math.max(numbers.length-1,1)*86+2,max===min?19:30-(v-min)/(max-min)*24]);
  const pieces=coords.reduce((groups,p)=>{if(!p){if(groups.at(-1)?.length)groups.push([]);}else groups.at(-1).push(p);return groups;},[[]]);
  const areas=pieces.filter(p=>p.length>1).map(p=>oneColorPath(p)+` L${p.at(-1)[0]} 38 L${p[0][0]} 38 Z`);
  return <svg viewBox="0 0 90 39" className={s.spark} aria-hidden="true">
    <defs><linearGradient id={id} x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stopColor="#32ad62" stopOpacity=".33"/><stop offset="100%" stopColor="#32ad62" stopOpacity="0"/></linearGradient></defs>
    {areas.map((d,i)=><path key={i} d={d} fill={'url(#'+id+')'}/>)}
    <path d={oneColorPath(coords)} fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
    {coords.map((p,i)=>p && !coords[i-1] && !coords[i+1] ? <circle key={i} cx={p[0]} cy={p[1]} r="1.5" fill="currentColor" /> : null)}
  </svg>;
}
function Metric({item,current,prior,series,priorLabel,onDetail}) {
  const [key,label,icon]=item;
  const numeric=num(current[key]), pct=change(numeric,prior[key]);
  const text=numeric===null?'Belum ada data':num(prior[key])===0?'Pembanding nol':'Belum bisa dibandingkan';
  const deltaLabel=pct===null?text:pct===0?'0%':(pct>0?'+':'−')+nf.format(Math.abs(pct))+'%';
  return <button className={s.metric} type="button" onClick={()=>onDetail?.(key)} aria-label={label+' '+money(numeric)+', lihat rincian'}>
    <span className={s.metricIcon}><NavIcon name={icon} size={22} /></span>
    <span className={s.metricBody}>
      <span className={s.metricLabel}>{label}</span>
      <strong className={s.metricValue} title={money(numeric)}>{money(numeric)}</strong>
      <span className={s.metricDelta}><b data-tone={pct>0?'good':pct<0?'bad':'neutral'}>{pct>0?'↑ ':pct<0?'↓ ':''}{deltaLabel}</b>
        {pct!==null&&<span>{priorLabel?'vs '+priorLabel:'vs sebelumnya'}</span>}</span>
    </span>
    <Spark values={series.map(p=>p[key])} />
  </button>;
}
function Card({className='', title, subtitle, onAction, children}) {
  return <section className={s.card+' '+className}>
    <header className={s.cardHead}>
      <div><h2>{title}</h2>{subtitle&&<p>{subtitle}</p>}</div>
      {onAction&&<button type="button" className={s.open} aria-label={'Buka '+title} onClick={onAction}><NavIcon name="next" size={18} /></button>}
    </header>
    {children}
  </section>;
}
function niceStep(value) {
  if(value<=0)return 1;
  const magnitude=10**Math.floor(Math.log10(value)); const unit=value/magnitude;
  const usable=[1,2,2.5,4,5,8,10].find(n=>unit<=n)??10;
  return usable*magnitude;
}
function Chart({series,onDetail,onNavigate}) {
  const id=useId().replaceAll(':','');
  const [metric,setMetric]=useState(null);
  const [active,setActive]=useState(null);
  const plottable=series.flatMap(row=>SERIES.map(([key])=>num(row[key]))).filter(n=>n!==null);
  const domainLo=Math.min(0,...plottable), domainHi=Math.max(0,...plottable);
  const step=domainHi===domainLo?1:niceStep((domainHi-domainLo)/5);
  const room=domainHi>0?(domainHi-domainLo)*0.06:0;
  const low=Math.floor(domainLo/step)*step, high=Math.ceil((domainHi+room)/step)*step||step;
  const ticks=Array.from({length:Math.min(16,Math.round((high-low)/step)+1)},(_,i)=>Math.round((high-i*step)*1e7)/1e7);
  const w=600, h=166, x=i=>(i+.5)/Math.max(series.length,1)*w, y=v=>((high-v)/(high-low))*h;
  const activeRow=series.find(row=>row.month===active);
  const activeIndex=series.findIndex(row=>row.month===active);
  const hoverPosition=activeIndex<0?50:(activeIndex+.5)/series.length*100;
  const barWidth=Math.min(70,w/Math.max(series.length,1)*.58);
  const pickMetric=row=> {
    if(metric && num(row[metric])!==null)return metric;
    return SERIES.find(([key])=>num(row[key])!==null)?.[0];
  };
  return <Card className={s.chartCard} title="Kinerja Laba Rugi"
    subtitle="Tren pendapatan, EBITDA, dan laba bersih (6 bulan terakhir)" onAction={()=>onNavigate?.('performance')}>
    {plottable.length ? <>
      <div className={s.legend} aria-label="Pilih metrik untuk melihat rincian">
        {SERIES.map(([key,label,color])=><button type="button" key={key} className={s.legendBtn} aria-pressed={metric===key}
          disabled={!series.some(row=>num(row[key])!==null)} onClick={()=>setMetric(metric===key?null:key)}
          style={{'--series-color':color}}><i aria-hidden="true" />{label}</button>)}
      </div>
      <figure className={s.chart} aria-label="Grafik tren keuangan enam bulan">
        <div className={s.axis} aria-hidden="true">{ticks.map(tick=><span key={tick} style={{top:y(tick)/h*100+'%'}}>{compact(tick)}</span>)}</div>
        <div className={s.plot} style={{'--points':series.length}} onPointerLeave={()=>setActive(null)}>
          <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" className={s.chartSvg} aria-hidden="true">
            <defs><linearGradient id={id} x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#30ac60" stopOpacity=".67"/><stop offset="1" stopColor="#8bdda6" stopOpacity=".25"/></linearGradient></defs>
            {ticks.map(tick=><line key={tick} x1="0" y1={y(tick)} x2={w} y2={y(tick)} className={tick===0?s.baseline:s.chartGrid} vectorEffect="non-scaling-stroke" />)}
            {series.map((row,i)=>{
              const v=num(row.revenue); if(v===null)return null;
              return <rect key={row.month} x={x(i)-barWidth/2} y={Math.min(y(v),y(0))} width={barWidth} height={Math.abs(y(v)-y(0))}
                rx="5" ry="4" fill={'url(#'+id+')'} opacity={metric && metric !== 'revenue' ? .54 : 1} />;
            })}
            {SERIES.slice(1).map(([key,,color])=>{
              const points=series.map((row,i)=>{const v=num(row[key]);return v===null?null:[x(i),y(v)];});
              return <path key={key} d={oneColorPath(points)} fill="none" stroke={color} strokeWidth="2" opacity={metric && metric !== key ? .54 : 1}
                vectorEffect="non-scaling-stroke" strokeLinejoin="round" strokeLinecap="round" />;
            })}
          </svg>
          {SERIES.slice(1).flatMap(([key,,color])=>series.map((row,i)=>{
            const v=num(row[key]); return v===null?null:<span key={key+row.month} aria-hidden="true" className={s.chartDot}
              style={{'--series-color':color,left:x(i)/w*100+'%',top:y(v)/h*100+'%',opacity:metric && metric !== key ? .54 : 1}}/>;
          }))}
          <div className={s.monthButtons}>
            {series.map(row=>{
              const key=pickMetric(row), show=()=>setActive(row.month);
              return <button type="button" key={row.month} disabled={!key} aria-label={(monthLabel(row.month,true)||row.month)+(key?', lihat rincian '+metricUnit(key):', belum ada data')}
                onMouseEnter={show} onFocus={show} onBlur={()=>setActive(null)}
                onClick={()=>key&&onDetail?.(key,row.month)}><span className={s.sr}>{monthLabel(row.month,true)||row.month}</span></button>;
            })}
          </div>
          {activeRow&&<div className={s.chartTooltip} role="status" style={{left:`clamp(0px, calc(${hoverPosition}% - 76px), calc(100% - min(152px, 100%)))`}}>
            <b>{monthLabel(activeRow.month,true)||activeRow.month}</b>
            {SERIES.map(([key,label,color])=><span key={key} style={{'--series-color':color}}><i aria-hidden="true"/>{label}<b>{money(activeRow[key])}</b></span>)}
          </div>}
        </div>
        <div className={s.months} style={{'--points':series.length}} aria-hidden="true">{series.map(row=><span key={row.month}>{monthLabel(row.month)||row.month}</span>)}</div>
      </figure>
    </>:<p className={s.empty}>Belum ada riwayat untuk membuat grafik.</p>}
  </Card>;
}
function Breakdown({current,period,onDetail,onNavigate}) {
  return <Card className={s.breakdown} title="Ringkasan Kinerja" subtitle={period} onAction={()=>onNavigate?.('statements')}>
    <dl className={s.breakdownRows}>
      {BREAKDOWN.map(([key,label])=>{
        const v=key==='pretax_income'?beforeTax(current):num(current[key]);
        return <div key={key} data-total={key==='net_income'}>
          <dt><button type="button" className={s.rowButton} aria-label={'Rincian '+label} onClick={()=>onDetail?.(key)}>{label}</button></dt>
          <dd title={msgFromMissing(v)}>{money(v)}</dd>
        </div>;
      })}
    </dl>
  </Card>;
}
function Ratios({current,onNavigate,onDetail}) {
  return <Card className={s.ratios} title="Rasio Kunci" onAction={()=>onNavigate?.('performance')}>
    <div className={s.ratioRows}>{MARGINS.map(([key,label,icon,numerator])=>{
      const ratio=num(current[key]);
      const v=ratio!==null ? ratio*100 : margin(current[numerator],current.revenue);
      const noRevenue=num(current.revenue)===null||num(current.revenue)<=0;
      const reason=noRevenue?'Perlu pendapatan positif untuk menghitung margin.':'Pembilang belum tersedia untuk periode ini.';
      return <button className={s.ratioRow} type="button" onClick={()=>onDetail?.(key)} key={key} title={v===null?reason:undefined}
        aria-label={label+', '+(v===null?reason:percent(v))}>
        <span className={s.ratioIcon}><NavIcon name={icon} size={21}/></span><span>{label}</span><strong>{percent(v)}</strong>
      </button>;
    })}</div>
  </Card>;
}
function Health({health,onNavigate}) {
  const id=useId().replaceAll(':','');
  const score=num(health?.score), label=health?.label;
  const safeScore=score!==null?Math.max(0,Math.min(100,score)):0;
  const radius=45,circumference=2*Math.PI*radius;
  const checks=(Array.isArray(health?.checks)?health.checks:[]).filter(check=>typeof check?.label==='string').slice(0,8);
  return <Card className={s.health} title="Kesehatan Keuangan" subtitle="Skor kondisi keuangan bisnis secara keseluruhan." onAction={()=>onNavigate?.('risk')}>
    <div className={s.healthInner}>
      <div className={s.gaugeGroup}><div className={s.gauge} role="img" aria-label={score===null?'Skor kesehatan belum tersedia':`Skor ${nf.format(score)} dari 100${label?', '+label:''}`}>
        <svg viewBox="0 0 112 112" aria-hidden="true">
          <defs><linearGradient id={id} x1="0" x2="1" y1="1" y2="0"><stop offset="0" stopColor="#078333"/><stop offset="1" stopColor="#65c47a"/></linearGradient></defs>
          <circle cx="56" cy="56" r={radius} className={s.gaugeTrack} />
          {score!==null&&<circle cx="56" cy="56" r={radius} className={s.gaugeTrack} stroke={'url(#'+id+')'} transform="rotate(-90 56 56)" strokeDasharray={`${safeScore/100*circumference} ${circumference}`} strokeLinecap="round" />}
        </svg>
        <div><strong>{score===null?'—':nf.format(score)}</strong>{score!==null&&<small>/100</small>}</div>
      </div><b className={s.gaugeLabel} aria-hidden="true">{label || (score===null?'Belum dinilai':'Skor')}</b></div>
      {checks.length?<ul className={s.checks}>{checks.map((check,i)=>{
        const tone=statusTone(check.status);
        const status=checkStatus(check.status);
        return <li key={check.key??i} data-tone={tone} title={check.detail||undefined} aria-label={`${check.label}: ${status}${check.detail?', '+check.detail:''}`}>
          <span className={s.checkIcon}><NavIcon name={tone==='good'?'done':'info'} size={15}/></span><span>{check.label}</span><small>{status}</small>
        </li>;
      })}</ul>:<p className={s.empty}>Data belum cukup untuk menilai kesehatan keuangan.</p>}
    </div>
  </Card>;
}
function Budget({budget,period,onNavigate}) {
  const rows=Array.isArray(budget)?budget.filter(row=>typeof row?.label==='string').slice(0,6):[];
  return <Card className={s.budget} title="Realisasi Anggaran" subtitle={period?'Realisasi dibanding anggaran • '+period:'Realisasi dibanding anggaran periode ini.'} onAction={()=>onNavigate?.('budget')}>
    {rows.length?<ul className={s.budgetRows}>{rows.map((row,i)=>{
      const actual=num(row.actual),target=num(row.target);
      const p=actual!==null&&target!==null&&target>0?actual/target*100:null;
      const total=p!==null?Math.min(100,Math.max(0,p)):0;
      const fallback=target===0?'Anggaran nol; persentase tidak berlaku.':'Data realisasi atau anggaran belum lengkap.';
      return <li key={row.key??i}>
        <div className={s.budgetTrack}>
          <div><b>{row.label}</b><strong title={p===null?fallback:undefined}>{percent(p)}</strong></div>
          <div className={s.progress} aria-label={p===null?fallback:percent(p)+' realisasi'}><span style={{width:total+'%'}}/></div>
        </div>
        <small>{compact(actual,{currency:true})} / {compact(target,{currency:true})}</small>
      </li>;
    })}</ul>:<p className={s.empty}>Belum ada anggaran untuk periode ini.</p>}
  </Card>;
}
function Insights({insights,onNavigate,onView}) {
  const rows=Array.isArray(insights)?insights.filter(row=>typeof row?.title==='string').slice(0,4):[];
  return <Card className={s.insights} title="Insight & Rekomendasi" onAction={()=>onView?.('followup')}>
    {rows.length?<ul className={s.insightRows}>{rows.map((row,i)=>{
      const tone=statusTone(row.severity);
      const dest=SECTIONS.has(row.target)?row.target:'intelligence';
      return <li key={row.key??i}><button type="button" data-tone={tone} onClick={()=>onNavigate?.(dest)}>
        <span className={s.insightIcon}><NavIcon name={tone==='good'?'edu-progress':tone==='warn'||tone==='bad'?'info':dest==='cash'?'wallet':'/laporan-analisis'} size={21}/></span>
        <span><b>{row.title}</b>{row.detail&&<small>{row.detail}</small>}</span><NavIcon name="next" size={15}/>
      </button></li>;
    })}</ul>:<p className={s.empty}>Belum ada rekomendasi dari data periode ini.</p>}
  </Card>;
}
export function FinanceOverview({data,insights,health,onDetail,onNavigate,onView}) {
  const current=data?.current ?? {}, prior=data?.prior ?? {};
  const byMonth=new Map((Array.isArray(data?.series)?data.series:[]).filter(row=>monthDate(row?.month)).map(row=>[row.month.slice(0,7),row]));
  const series=[...byMonth.values()].sort((a,b)=>a.month.localeCompare(b.month)).slice(-6);
  const period=data?.periodTitle || monthLabel(data?.period??current.month??series.at(-1)?.month);
  const priorLabel=data?.priorTitle || monthLabel(data?.prior_period??prior.month??series.at(-2)?.month);
  return <div className={s.overview}>
    <section className={s.metrics} aria-label="Indikator keuangan utama">
      {KPS.map(item=><Metric key={item[0]} item={item} current={current} prior={prior} series={series} priorLabel={priorLabel} onDetail={onDetail}/>)}
    </section>
    <div className={s.dashboard}>
      <Chart series={series} onDetail={onDetail} onNavigate={()=>onView?.('compare')} />
      <Breakdown current={current} period={period} onDetail={onDetail} onNavigate={()=>onView?.('summary')}/>
      <Ratios current={current} onNavigate={()=>onView?.('ratios')} onDetail={onDetail} />
      <Health health={health} onNavigate={onNavigate} />
      <Budget budget={data?.budget} period={period} onNavigate={onNavigate} />
      <Insights insights={insights} onNavigate={onNavigate} onView={onView} />
    </div>
  </div>;
}
