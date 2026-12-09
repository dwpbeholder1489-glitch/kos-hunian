'use client';

import {useState} from 'react';
import NavIcon from '@/components/NavIcon';
import {FINANCE_METRICS,formatFinanceNumber,knownNumber} from '@/lib/finance-workspace.mjs';
import {bookChart,bookDelta} from '@/lib/finance-book-overview.mjs';
import s from './FinanceBookOverview.module.css';

const metrics=[['revenue','Pendapatan','coins','green'],['cogs','HPP','/pembelian','red'],['operating_expense','Beban Operasional','credit','blue'],['net_income','Laba Bersih','edu-progress','violet']];
const lines=[['revenue','Pendapatan'],['cogs','HPP'],['net_income','Laba Bersih']];
const balance=[['assets','Aset'],['liabilities','Liabilitas'],['equity','Ekuitas']];
const cash=[['operating_cash','Operasional'],['investing_cash','Investasi'],['financing_cash','Pendanaan']];
const ratios=[['roa','ROA'],['roe','ROE'],['gross_margin','Gross Margin']];
const pct=new Intl.NumberFormat('id-ID',{style:'percent',maximumFractionDigits:1,signDisplay:'exceptZero'});
const month=new Intl.DateTimeFormat('id-ID',{month:'short',timeZone:'UTC'});
const fullMonth=new Intl.DateTimeFormat('id-ID',{month:'long',year:'numeric',timeZone:'UTC'});
const date=(p)=>new Date(p.slice(0,7)+'-01T00:00:00Z');
const format=formatFinanceNumber;
const short=new Intl.NumberFormat('id-ID',{notation:'compact',maximumFractionDigits:1});

function Row({metric,label,value,onDetail}){
 return <button className={s.row} type="button" disabled={knownNumber(value)===null} onClick={()=>onDetail(metric)} title={FINANCE_METRICS[metric]?.[1]}>
  <span>{label}</span><b>{format(value,metric)}</b><NavIcon name="next" size={16}/>
 </button>;
}

function Trend({rows,onDetail}){
 const chart=bookChart(rows);
 return <section className={s.panel}>
  <h3>Kinerja Keuangan</h3>
  <p>Enam bulan terakhir dari jurnal terposting. Bulan akhir sampai tanggal filter.</p>
  {!chart.points.length?<p className={s.unavailable}>Riwayat tidak tersedia untuk cakupan atau paket ini.</p>:<>
   <svg className={s.chart} viewBox="0 0 440 155" aria-label="Tren pendapatan, HPP, dan laba bersih" role="img">
    {chart.ticks.map(({v,y})=><g key={y}><line x1="48" y1={y} x2="430" y2={y}/><text x="44" y={y+3} textAnchor="end">{short.format(v)}</text></g>)}
    {chart.points.map(p=><g key={p.month}><text x={p.x} y="147" textAnchor="middle">{month.format(date(p.month))}</text>
     {p.revenue&&<rect data-series="revenue" {...p.revenue} rx="2"/>}{p.cogs&&<rect data-series="cogs" {...p.cogs} rx="2"/>}
    </g>)}
    <path d={chart.profitLine} data-series="net_income" fill="none" strokeWidth="2.5"/>
    {chart.points.map(p=>p.profitY!=null&&<circle key={p.month} cx={p.x} cy={p.profitY} r="3" data-series="net_income"/>)}
   </svg>
   <div className={s.legend}>{lines.map(([key,label])=><span key={key} data-series={key}>{label}</span>)}</div>
   <details className={s.trendData}><summary>Lihat angka per bulan</summary>
    {chart.points.map(p=><div key={p.month}><strong>{fullMonth.format(date(p.month))}</strong><div className={s.miniActions}>{lines.map(([key,label])=><button key={key} disabled={knownNumber(p.raw[key])===null} type="button" onClick={()=>onDetail(key,p.month)}>{label}: {format(p.raw[key],key)}</button>)}</div></div>)}
   </details>
  </>}
 </section>;
}

export default function FinanceBookOverview({data,onDetail,onStatement}){
 const [flow,setFlow]=useState('operating_cash');
 const {current={},prior={},series=[]}=data??{};
 return <>
  <section className={s.metrics} aria-label="Ringkasan laba rugi">
   {metrics.map(([key,label,icon,tone])=>{
    const delta=bookDelta(current[key],prior[key]);
    return <button type="button" className={s.metric} key={key} data-accent={tone} disabled={knownNumber(current[key])===null} onClick={()=>onDetail(key)} title={FINANCE_METRICS[key]?.[1]}>
     <span className={s.icon}><NavIcon name={icon} size={20}/></span><span>{label}</span><strong>{format(current[key],key)}</strong>
     <small data-tone={delta===null||delta===0?'neutral':(key==='cogs'||key==='operating_expense'?delta<0:delta>0)?'good':'bad'}>{delta===null?'Tidak ada pembanding':pct.format(delta)}{delta!==null&&data?.priorTitle?' · '+data.priorTitle:''}</small>
    </button>;
   })}
  </section>
  <div className={s.duo}>
   <Trend rows={series} onDetail={onDetail}/>
   <section className={s.panel}><header><h3>Posisi Keuangan</h3><button type="button" onClick={()=>onStatement('balance')}>Neraca <NavIcon name="next" size={14}/></button></header>
    <p>Saldo akhir periode, termasuk ekuitas buku yang tercatat.</p>
    {balance.map(([k,label])=><Row key={k} metric={k} label={label} value={current[k]} onDetail={onDetail}/>)}
   </section>
   <section className={s.panel}><header><h3>Arus Kas</h3><label><span className={s.sr}>Aktivitas arus kas</span><select value={flow} onChange={e=>setFlow(e.target.value)}>{cash.map(([k,label])=><option key={k} value={k}>{label}</option>)}</select></label></header>
    <Row metric={flow} label={cash.find(([k])=>k===flow)[1]} value={current[flow]} onDetail={onDetail}/>
    <p>Kas bersih seluruh aktivitas: <b>{format(current.net_cash_change,'net_cash_change')}</b></p>
    <button className={s.panelLink} type="button" onClick={()=>onStatement('cash')}>Buka laporan arus kas <NavIcon name="next" size={14}/></button>
   </section>
   <section className={s.panel}><h3>Rasio Keuangan Utama</h3><p>ROA dan ROE memakai rata-rata saldo awal dan akhir; tidak disetahunkan.</p>
    {ratios.map(([k,label])=><Row key={k} metric={k} label={label} value={current[k]} onDetail={onDetail}/>)}
   </section>
  </div>
 </>;
}
