'use client';

import {useState} from 'react';
import Link from 'next/link';
import {knownNumber as n,formatFinanceNumber} from '@/lib/finance-workspace.mjs';
import {pathAllowed} from '@/lib/business';
import s from './FinanceIntelligence.module.css';

const menu=[['executive','Executive Insight','crown'],['deep','Analisis Mendalam','pie'],['prediction','Prediksi & Proyeksi','trend'],['opportunities','Peluang & Risiko','alert'],['recommendations','Rekomendasi Strategis','target'],['benchmark','Benchmark & Industri','layers'],['scorecard','Peta Kinerja','grid'],['alerts','Alert & Notifikasi','bell'],['reports','Laporan Cerdas','report']];
const paths={crown:'M2 6l5 5 5-8 5 8 5-5-3 14H5zm3 10h14',pie:'M11 3a9 9 0 1 0 10 10H11zm3-1v8h8a8 8 0 0 0-8-8z',trend:'M2 19l6-7 4 3 8-9m-6 0h6v6',alert:'M12 2l10 19H2zM12 8v6m0 3h.01',target:'M21 11a9 9 0 1 1-7-8m-2 4a5 5 0 1 0 5 5m-5 0 9-9m-5 0h5v5',layers:'M2 8l10-6 10 6-10 6-10-6m0 5l10 6 10-6M2 18l10 5 10-5',grid:'M3 3h7v7H3zm11 0h7v7h-7zM3 14h7v7H3zm11 0h7v7h-7z',bell:'M6 10a6 6 0 0 1 12 0v5l3 3H3l3-3zm4 10a2 2 0 0 0 4 0',report:'M5 3h10l4 4v14H5zm10 0v5h4M8 12h8m-8 4h8'};
const money=v=>n(v)==null?'—':n(v)<0?'('+formatFinanceNumber(-n(v),'')+')':formatFinanceNumber(n(v),'');
const f=new Intl.NumberFormat('id-ID',{maximumFractionDigits:2});
const cp=new Intl.NumberFormat('id-ID',{notation:'compact',maximumFractionDigits:1});
const df=new Intl.DateTimeFormat('id-ID',{month:'short',timeZone:'UTC'});
const num=(v,suffix='')=>n(v)==null?'—':f.format(n(v))+suffix;
const trimMonth=v=>/^\d{4}-(0[1-9]|1[0-2])$/.test(String(v??'').slice(0,7))?String(v).slice(0,7):null;
const month=v=>trimMonth(v)?df.format(new Date(trimMonth(v)+'-01T00:00:00Z')):'—';
const ar=v=>Array.isArray(v)?v:[];
const colors=['#159a42','#238ad0','#e0a715','#8a58c6','#ce614c','#71948a'];
const text=x=>typeof x==='string'&&x.trim()?x:null;
const groups={profit:['Profitabilitas','Pendapatan, laba, dan margin.'],cost:['Biaya','Beban dan tren dari jurnal.'],product:['Produk','Kontribusi dari kelompok yang tercakup.'],customer:['Pelanggan','Kontribusi dari pelanggan yang teridentifikasi.']};
const icon=(k,size=24)=><svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d={paths[k]??paths.trend}/></svg>;
function Panel({title,caption,children}){return <section className={s.panel}><header><h3>{title}</h3>{caption&&<p>{caption}</p>}</header>{children}</section>;}
function Hint({children}){return <p className={s.hint}>{children}</p>;}
function Native({href,kos,children}){
 if(typeof href!=='string'||!/^\/[a-z0-9][^\s]*$/i.test(href)||href.includes('\\')||!kos||!pathAllowed(kos,href.split(/[?#]/)[0]))return null;
 return <Link className={s.action} href={href}>{children}<span aria-hidden="true">›</span></Link>;
}
function Jump({children,onClick,primary=false,disabled=false}){
 return onClick?<button type="button" className={s.action} data-primary={primary||undefined} onClick={onClick} disabled={disabled}>{children}<span aria-hidden="true">›</span></button>:null;
}
function Tabset({items,active,onSelect}){
 return <div className={s.tabs} role="group" aria-label="Tampilan Financial Intelligence">{items.map(([k,t])=><button type="button" key={k} aria-pressed={active===k} onClick={()=>onSelect(k)}>{t}</button>)}</div>;
}
function Row({label,value,details,onClick,ink}){
 const Tag=onClick?'button':'div';
 return <Tag {...(onClick?{type:'button',onClick}:{})} className={s.row}><span>{label}{details&&<small>{details}</small>}</span><strong data-ink={ink}>{value}</strong></Tag>;
}
const sev={action:'Rekomendasi',projected:'Proyeksi',critical:'Kritis',tinggi:'Tinggi',high:'Tinggi',warning:'Waspada',medium:'Sedang',sedang:'Sedang',low:'Rendah',rendah:'Rendah',good:'Peluang',info:'Informasi',success:'Baik'};
const shade=x=>['critical','high','tinggi'].includes(x)?'high':['warning','sedang','medium'].includes(x)?'warm':'quiet';
const drill=(fn,k,opts)=>fn&&k?()=>fn(k,opts?.month??opts?.date):null;
function Cards({items,empty='Belum ada temuan berbasis data untuk cakupan ini.',onDetail,kos,kind='trend',children}){
 const rows=ar(items);
 return rows.length?<div className={s.cards}>{rows.map((r,i)=>{
   const details=text(r.detail??r.description??r.reason);
   const priority=r.severity??r.priority??r.status??(['critical','high','warning','medium','low','risk','opportunity'].includes(r.level)?r.level:null);
   const source=text(r.basis??r.sourceLabel??r.source);
   return <article className={s.finding} key={r.id??r.key??i}>
    <span className={s.icon}>{icon(r.icon??kind,21)}</span><div><strong>{r.title??r.label??'Informasi'}</strong>{details&&<p>{details}</p>}
     {priority&&typeof priority==='string'&&<small className={s.badge} data-tone={shade(priority)}>{sev[priority]??priority}</small>}
     {source&&<small className={s.source}>{source}</small>}
     {n(r.value)!=null&&<p><b>{format(r.value,r.unit)}</b>{n(r.prior)!=null?' · Pembanding '+format(r.prior,r.unit):''}
       {n(r.delta)!=null?' · Perubahan '+format(r.delta,r.deltaUnit??r.unit):''}</p>}
     {n(r.impact)!=null&&<p>{r.impactLabel??'Dampak terukur'}: <b>{money(r.impact)}</b></p>}
     {(text(r.formula)||text(r.confidence)||text(r.coverage)||ar(r.evidence).length>0)&&<details className={s.evidence}><summary>Dasar temuan</summary>
      {text(r.formula)&&<p>Rumus: {r.formula}</p>}{text(r.confidence)&&<p>Kepastian: {({verified:'Terverifikasi',conditional:'Bersyarat',limited:'Terbatas',projected:'Proyeksi'})[r.confidence]??r.confidence}</p>}{text(r.coverage)&&<p>Cakupan: {r.coverage}</p>}
      {ar(r.evidence).map((v,i)=><p key={i}>{v.label}: {format(v.value,v.unit)}</p>)}</details>}
     {drill(onDetail,r.metric,r.options)&&<Jump onClick={drill(onDetail,r.metric,r.options)}>Telusuri data</Jump>}
     {r.href&&<Native href={r.href} kos={kos}>Buka halaman sumber</Native>}
     {children?.(r)}
    </div>
   </article>;
 })}</div>:<Hint>{empty}</Hint>;
}
function Home({onView,model}){
 const lead=model.highlight??ar(model.insights??model.highlights)[0]??ar(model.recommendations)[0];
 return <>
  <div className={s.head}><span className={s.icon}>{icon('crown',25)}</span><div><small>Finance</small><h2>Financial Intelligence</h2><p>Insight, prediksi, dan rekomendasi strategis.</p></div></div>
  <nav className={s.menu} aria-label="Bagian Financial Intelligence">{menu.map(([k,t,i])=><button key={k} type="button" onClick={()=>onView?.(k)}>{icon(i,27)}<strong>{t}</strong></button>)}</nav>
  <button type="button" className={s.lead} onClick={()=>onView?.('executive')}><span className={s.icon}>{icon('crown',20)}</span><span><small>Insight Utama</small><strong>{text(lead?.title??lead?.label??lead)??'Belum ada insight yang didukung data'}</strong>{text(lead?.detail)&&<span>{lead.detail}</span>}</span><i aria-hidden="true">›</i></button>
 </>;
}
function Spark({values}){
 const ys=ar(values).map(n),v=ys.filter(x=>x!=null);
 if(v.length<2)return null;
 const lo=Math.min(...v),hi=Math.max(...v);
 let d='',started=false;
 ys.forEach((z,i)=>{if(z==null){started=false;return;}d+=(started?' L':' M')+(3+i*95/Math.max(ys.length-1,1))+','+(28-(z-lo)*22/(hi-lo||1));started=true;});
 return <svg className={s.spark} viewBox="0 0 100 31" aria-hidden="true"><path d={d} stroke="currentColor" fill="none" strokeWidth="2.3"/></svg>;
}
function Executive({tab,model,data,onView,onDetail,kos}){
 const hero=model.executive??{};
 const score=hero.score??model.score?.value??model.score;
 const grade=text(hero.grade??model.score?.grade);
 const c=data.current??{},p=data.prior??{};
 const change=(k)=>model.coverage?.comparable&&(k!=='net_income'||model.coverage?.profitKnown&&n(p.coverage?.no_cost_sales)===0)&&n(c[k])!=null&&n(p[k])>0?(n(c[k])-n(p[k]))/n(p[k])*100:null;
 const tiles=ar(hero.cards??model.executiveCards);
 const rows=tiles.length?tiles:[{key:'revenue',label:'Pendapatan',display:num(change('revenue'),'%'),detail:data.priorTitle},
  {key:'net_income',label:'Laba Bersih',display:num(change('net_income'),'%'),detail:data.priorTitle},
  {key:'operating_cash',label:'Arus Kas Operasi',display:money(c.operating_cash)}];
 const insights=ar(hero.insights??model.insights??model.highlights);
 return <>
  {tab==='summary'&&<><div className={s.hero}><span className={s.icon}>{icon('crown',30)}</span><span><small>Skor Kinerja Keuangan</small>
   <strong>{grade&&n(score)!=null&&<b>{grade}</b>}{n(score)==null?'Belum dapat dinilai':num(score)+' / 100'}</strong>
   {text(hero.reason??model.score?.reason)&&<span>{hero.reason??model.score?.reason}</span>}</span>
   <Spark values={ar(hero.trend??model.score?.trend).map(r=>typeof r==='object'?r?.score:r)}/></div>
   <div className={s.tiles}>{rows.map((r,i)=>{const action=drill(onDetail,r.metric??r.key),Tag=action?'button':'div';
    return <Tag key={r.key??i} {...(action?{type:'button',onClick:action}:{})}><span>{r.label??r.title}</span><strong>{typeof r.display==='string'?r.display:r.unit==='%'?num(r.value,'%'):money(r.amount??r.value)}</strong>{r.detail&&<small>{r.detail}</small>}</Tag>;})}</div></>}
  {tab!=='priority'&&<Panel title={tab==='summary'?'Highlight Insight':'Insight Lengkap'}><Cards items={tab==='summary'?insights.slice(0,3):insights} {...{onDetail,kos}}/></Panel>}
  {tab==='priority'&&<Panel title="Aksi Prioritas"><Cards items={model.recommendations} {...{onDetail,kos}} kind="target"/></Panel>}
  {tab==='summary'&&<Jump onClick={hero.onFull??(onView?()=>onView('recommendations'):null)} primary>Lihat Rekomendasi Lengkap</Jump>}
 </>;
}
function Chart({rows,keys,labels,bars=[],rightKey,onDetail,drillMap={},caption}){
 const data=ar(rows).map(r=>({...r,month:trimMonth(r.month??r.from)})).filter(r=>r.month).slice(-12);
 const all=data.flatMap(row=>keys.filter(k=>k!==rightKey).map(k=>n(row[k]))).filter(x=>x!=null);
 const right=data.map(r=>n(r[rightKey])).filter(x=>x!=null);
 if(!all.length&&!right.length)return <Hint>Belum ada angka untuk menggambar tren pada cakupan ini.</Hint>;
 const lo=Math.min(0,...all),hi=Math.max(0,...all), rHi=Math.max(0,...right),rLo=Math.min(0,...right);
 const y=(v,k)=>110-94*(v-(k===rightKey?rLo:lo))/((k===rightKey?rHi-rLo:hi-lo)||1);
 const w=(rightKey?282:310)/data.length, x=i=>42+(i+.5)*w;
 return <div className={s.chart}><svg viewBox="0 0 360 121" preserveAspectRatio="none" aria-hidden="true">
     {[16,47,79,110].map((v,i)=><g key={i}><line x1="42" x2={rightKey?324:352} y1={v} y2={v}/>{[0,3].includes(i)&&<><text x="37" textAnchor="end" y={v+4}>{cp.format(i===0?hi:lo)}</text>
     {rightKey&&right.length>0&&<text x="358" textAnchor="end" y={v+4}>{num(i===0?rHi:rLo,'%')}</text>}</>}</g>)}
     {keys.map((k,j)=>{
      if(bars.includes(k))return <g key={k} fill={colors[j]}>{data.map((r,i)=>n(r[k])==null?null:<rect key={i} x={x(i)+w*(-.38+.38*bars.indexOf(k))} y={Math.min(y(n(r[k]),k),y(0,k))}
       width={Math.max(3,w*.34)} height={Math.max(1,Math.abs(y(n(r[k]),k)-y(0,k)))} rx="2"/>)}</g>;
      let p='',start=false;data.forEach((r,i)=>{const v=n(r[k]);if(v==null){start=false;return;}p+=(start?' L':' M')+x(i)+','+y(v,k);start=true;});
      return <g key={k} color={colors[j]}><path d={p}/>{data.map((r,i)=>n(r[k])==null?null:<circle key={i} cx={x(i)} cy={y(n(r[k]),k)} r="3"/>)}</g>;
     })}
  </svg><div className={s.axis} style={{gridTemplateColumns:'repeat('+data.length+',minmax(0,1fr))',marginRight:rightKey?'10%':'2%'}}>
   {data.map((r,i)=>{const action=drill(onDetail,drillMap[keys[0]],{month:r.month}),Tag=action?'button':'span';
    const values=keys.map((k,j)=>labels[j]+' '+(k===rightKey?num(r[k],'%'):money(r[k]))).join(', ');
    return <Tag key={i} {...(action?{type:'button',onClick:action}:{})} aria-label={month(r.month)+', '+values} title={values}>{month(r.month)}</Tag>;})}
  </div><div className={s.legend}>{labels.map((t,i)=><span key={i}><i style={{background:colors[i]}}/>{t}</span>)}</div>{caption&&<Hint>{caption}</Hint>}</div>;
}

function normalize(model={}){
 const levels=['descriptive','diagnostic','predictive','prescriptive'];
 const all=Object.fromEntries(levels.map(k=>[k,ar(model[k]).map(r=>({...r,detail:r.detail??r.summary,sourceLabel:r.sourceLabel??r.source}))]));
 return {...model,...all,insights:[...all.diagnostic,...all.predictive,...all.descriptive],recommendations:all.prescriptive};
}
function Mix({rows,total,complete,onSegmentDetail}){
 const value=n(total);
 const fine=complete&&value>0&&rows.length&&rows.every(r=>n(r.gross_profit)!=null&&n(r.gross_profit)>=0&&!(n(r.unknown_cost)>0))&&Math.abs(rows.reduce((sum,r)=>sum+n(r.gross_profit),0)-value)<.01;
 if(!fine)return <Hint>Persentase tidak ditampilkan jika kelompok belum lengkap, HPP belum diketahui, ada nilai negatif, atau jumlah tidak cocok dengan total.</Hint>;
 const sorted=rows.filter(r=>n(r.gross_profit)>0).slice().sort((a,b)=>n(b.gross_profit)-n(a.gross_profit));
 const split=sorted.slice(0,5);
 if(sorted.length>5)split.push({label:'Lainnya',gross_profit:sorted.slice(5).reduce((sum,r)=>sum+n(r.gross_profit),0)});
 let pos=0;
 const color=split.map((r,i)=>{const a=pos;pos+=n(r.gross_profit)/value*100;return colors[i]+' '+a+'% '+pos+'%';});
 return <div className={s.mix}><div aria-hidden="true" className={s.donut} style={{background:'conic-gradient('+color.join(',')+')'}}><span><strong>{cp.format(value)}</strong><small>Laba Kotor</small></span></div>
  <div>{split.map((r,i)=><Row key={i} label={<><i className={s.dot} style={{background:colors[i]}}/>{r.label}</>} value={num(n(r.gross_profit)*100/value,'%')} onClick={r.key&&onSegmentDetail?()=>onSegmentDetail(r):null}/>)}</div>
 </div>;
}
function Deep({tab,data,model,segments,onDetail,onSegmentDetail,kos}){
 const series=ar(data.series).map(r=>{
  const ready=n(r.coverage?.no_cost_sales)===0;
  return {...r,net_income:ready?r.net_income:null,cogs:ready?r.cogs:null,margin:ready&&n(r.net_margin)!=null?n(r.net_margin)*100:null};
 });
 const modelRows=segments?.[tab]??(segments?.dimension===tab?segments:null);
 const rows=ar(modelRows?.rows).slice().sort((a,b)=>(n(b.gross_profit)??-Infinity)-(n(a.gross_profit)??-Infinity));
 const totals=modelRows?.totals??{};
 const segmentScope=['product','customer'].includes(tab);
 const category=segments?.category??(segments?.dimension==='category'?segments:null);
 return <>
  {!segmentScope&&<Panel title={'Analisis '+groups[tab][0]} caption={groups[tab][1]}>
   <Chart rows={series} keys={tab==='cost'?['cogs','operating_expense']:['revenue','net_income','margin']}
    labels={tab==='cost'?['HPP','Beban Operasional']:['Pendapatan','Laba Bersih','Margin Bersih']}
    bars={tab==='cost'?['cogs','operating_expense']:['revenue','net_income']} rightKey={tab==='profit'?'margin':undefined}
    onDetail={onDetail} drillMap={{revenue:'revenue',cogs:'cogs'}}/>
  </Panel>}
  {tab==='profit'&&<Panel title="Kontribusi Laba Kotor per Kategori">
    <Mix rows={ar(category?.rows)} total={category?.totals?.gross_profit} complete={category?.next_offset===null&&!category?.loading} onSegmentDetail={onSegmentDetail}/>
  </Panel>}
  {segmentScope&&<Panel title={'Kontribusi '+groups[tab][0]} caption="Laba kotor dan pendapatan dari data kelompok tercakup; peringkat hanya mencakup baris yang dimuat.">
   {modelRows?.error&&<p className={s.warning} role="alert">Data kelompok belum dapat dimuat.</p>}
   {modelRows?.loading&&<p className={s.hint} role="status">Memuat kontribusi kelompok…</p>}
   {rows.slice(0,10).map((r,i)=><Row key={r.key??i} label={r.label??'Kelompok'} value={money(r.gross_profit)} details={'Pendapatan '+money(r.revenue)+(n(r.unknown_cost)>0?' · HPP belum lengkap':'')} onClick={r.key&&onSegmentDetail?()=>onSegmentDetail(r):null}/>)}
   {!rows.length&&!modelRows?.loading&&<Hint>Belum ada data kelompok untuk cakupan terpilih.</Hint>}
   {modelRows?.next_offset!=null&&modelRows.onMore&&<Jump onClick={modelRows.onMore}>Muat lebih banyak</Jump>}
   <Native href={tab==='product'?'/finance?m=performance&performance=products':'/finance?m=performance&performance=customers'} kos={kos}>Buka Profitabilitas {groups[tab][0]}</Native>
  </Panel>}
  {tab==='cost'&&<Panel title="Petunjuk Penyebab Perubahan"><Cards items={model.diagnostic.filter(r=>['cogs','operating_expense','opex'].includes(r.metric))} {...{onDetail,kos}}/></Panel>}
 </>;
}
const scenarios=[['optimistic','Optimistis'],['moderate','Moderat'],['conservative','Konservatif']];
function Prediction({forecast,tab,onDetail,model,kos,view,scenario,onScenario,horizon,onHorizon}){
 const [selected,choose]=useState('moderate');
 const chosen=scenario??selected;
 const current=tab==='scenarios'?ar(forecast.scenarioRows?.[chosen]):ar(forecast.rows??forecast.base);
 const end=Object.fromEntries(scenarios.map(([k])=>[k,ar(forecast.scenarioRows?.[k]).at(-1)]));
 const moderate=n(end.moderate?.net_profit);
 return <>
  {onHorizon&&<label className={s.select}>Horizon <select value={horizon??3} onChange={e=>onHorizon(Number(e.target.value))}>{[3,6,12].map(v=><option key={v} value={v}>{v} bulan ke depan</option>)}</select></label>}
  {tab!=='assumptions'&&<Panel title="Proyeksi Pendapatan & Laba" caption="Perkiraan, bukan realisasi.">
    <Chart rows={current} keys={['revenue','net_profit']} labels={['Pendapatan (Proyeksi)','Laba Bersih (Proyeksi)']}/>
  </Panel>}
  {tab!=='assumptions'&&<Panel title="Skenario Dampak" caption="Laba pada bulan terakhir; selisih terhadap Moderat hanya dihitung bila laba Moderat positif.">
    <div className={s.scenarioList} role="group" aria-label="Pilih skenario proyeksi">{scenarios.map(([k,t])=>{
     const v=n(end[k]?.net_profit),diff=moderate>0&&v!=null?(v-moderate)/moderate*100:null;
     return <button key={k} type="button" aria-pressed={chosen===k} onClick={()=>{choose(k);onScenario?.(k);}}><span className={s.icon}>{icon('trend',18)}</span><span><strong>{t}</strong><small>{money(v)}</small></span><b>{num(diff,'%')}</b></button>;
    })}</div>
  </Panel>}
  {tab==='assumptions'&&<Panel title="Asumsi & Ketidakpastian">
    {text(forecast.method)&&<Hint>{forecast.method}</Hint>}{text(forecast.confidence)&&<Hint>Tingkat kepastian: {forecast.confidence}.</Hint>}
    {ar(forecast.notes).filter(text).map((note,i)=><Hint key={i}>{note}</Hint>)}
    <Hint>Perubahan asumsi dilakukan pada modul Budgeting &amp; Forecasting, bukan jurnal.</Hint><Native href="/finance?m=budget&budget=forecast" kos={kos}>Buka Proyeksi & Asumsi</Native>
  </Panel>}
  {model.predictive.length>0&&tab==='overview'&&<Panel title="Insight Proyeksi"><Cards items={model.predictive} {...{onDetail,kos}}/></Panel>}
 </>;
}
function Opportunities({model,onDetail,kos}){
 const all=[...model.diagnostic,...model.predictive];
 const opposite=x=>['risk','warning','high','critical'].includes(x.level)||['risk','warning','high','critical'].includes(x.severity)||['risk','warning','high','critical'].includes(x.kind);
 const good=ar(model.opportunities);
 const bad=ar(model.risks);
 return <><Panel title="Peluang yang Didukung Data"><Cards items={good.length?good:all.filter(x=>x.kind==='opportunity'||x.level==='opportunity'||x.severity==='good')} {...{onDetail,kos}} kind="trend"/></Panel>
   <Panel title="Risiko & Pemeriksaan"><Cards items={bad.length?bad:all.filter(opposite)} {...{onDetail,kos}} kind="alert"/></Panel></>;
}
const actionMetrics={revenue:'Pendapatan',gross_profit:'Laba Kotor',net_income:'Laba Bersih',operating_cash:'Arus Kas Operasi',cash:'Kas & Bank',working_capital:'Modal Kerja',fcf:'Free Cash Flow',operating_expense:'Beban Operasional',opex:'OPEX',operating_margin:'Margin Operasional',net_margin:'Margin Bersih',gross_margin:'Margin Kotor'};
function ActionForm({workflow,seed,onClose}){
 const [draft,set]=useState(()=>({metric:Object.hasOwn(actionMetrics,seed?.metric??'')?seed.metric:'',title:seed?.title??'',goal:'',pic:'',due:''}));
 const [busy,busySet]=useState(false),[status,notice]=useState('');
 const apply=async e=>{
  e.preventDefault();
  if(busy)return;notice('');busySet(true);
  try{
   const x=await workflow.onCreate({...draft,title:draft.title.trim(),goal:draft.goal.trim(),pic:draft.pic||null,due:draft.due||null});
   if(x===false||x?.ok===false||x?.error)throw Error(x?.error?.message??x?.error??'Tindak lanjut belum dibuat.');
   notice('Tindak lanjut dibuat.');
  }catch(err){notice(err?.message??'Tindak lanjut belum dibuat.');}
  finally{busySet(false);}
 };
 const field=(k,v)=>set(d=>({...d,[k]:v}));
 const done=status==='Tindak lanjut dibuat.';
 return <form onSubmit={apply} className={s.form}>
  <div><label>Indikator<select required value={draft.metric} onChange={e=>field('metric',e.target.value)}><option value="">Pilih indikator</option>
   {Object.entries(actionMetrics).map(([k,t])=><option key={k} value={k}>{t}</option>)}</select></label><label>Judul<input required maxLength={120} minLength={3} type="text" value={draft.title} onChange={e=>field('title',e.target.value)}/></label>
   <label>Tujuan<textarea required rows={2} maxLength={500} minLength={3} value={draft.goal} onChange={e=>field('goal',e.target.value)}/></label>
   <label>Penanggung Jawab<select required value={draft.pic} onChange={e=>field('pic',e.target.value)}><option value="">Pilih penanggung jawab</option>
    {ar(workflow.members).map((r,i)=><option key={r.user_id??r.id??i} value={r.user_id??r.id}>{r.label??r.name??r.display_name??'Anggota'}</option>)}</select></label>
   <label>Tenggat<input required type="date" value={draft.due} onChange={e=>field('due',e.target.value)}/></label>
  </div>
  {status&&<p role={done?'status':'alert'} className={done?s.hint:s.warning}>{status}</p>}
  <footer><button type="submit" disabled={busy||done} className={s.primary}>{busy?'Menyimpan…':'Buat Tindak Lanjut'}</button><Jump onClick={onClose}>{done?'Tutup':'Batal'}</Jump></footer>
 </form>;
}
const taskStatus={baru:'Baru',proses:'Dalam Proses',selesai:'Selesai',dibatalkan:'Dibatalkan'};
function Recommendations({model,tab,onDetail,kos,workflow}){
 const [editing,start]=useState(null);
 const canCreate=typeof workflow.onCreate==='function'&&workflow.can_create!==false&&workflow.canWrite!==false&&workflow.manager!==false;
 const rows=ar(workflow.items);
 return <>
  {tab==='actions'?<Panel title="Daftar Tindak Lanjut">
    {workflow.loading&&<p className={s.hint} role="status">Memuat tindak lanjut…</p>}
    {workflow.error&&<p className={s.warning} role="alert">{String(workflow.error?.message??workflow.error)}</p>}
    {rows.length?rows.map((r,i)=>{
     const id=r.id??r.action_id,link=typeof id==='string'&&/^[0-9a-f-]{36}$/i.test(id)?'/tindak-lanjut/keuangan?id='+encodeURIComponent(id):null;
     return <div className={s.task} key={id??i}><Row label={r.title??r.label??'Tindak lanjut'} value={taskStatus[r.status]??r.status??'—'}
      details={[r.goal,r.pic_label,r.due_date??r.due??r.due_on].filter(text).join(' · ')}/><Native href={link??r.href} kos={kos}>Buka Tindak Lanjut</Native></div>;
    }):!workflow.loading&&<Hint>Belum ada tindak lanjut untuk cakupan ini.</Hint>}
  </Panel>:<Panel title={tab==='priorities'?'Prioritas Rekomendasi':'Rekomendasi Strategis'}>
   <Cards kind="target" items={tab==='priorities'?model.recommendations.filter(x=>shade(x.priority??x.severity??x.level)==='high'||x.level==='action'):model.recommendations}
     {...{onDetail,kos}}>{r=>canCreate?<Jump onClick={()=>start(r)}>Siapkan Tindak Lanjut</Jump>:null}</Cards>
  </Panel>}
  {editing&&canCreate&&<Panel title="Buat Tindak Lanjut" caption="Tinjau tujuan, PIC, dan tenggat sebelum menyimpan."><ActionForm key={editing?.id??'custom'} workflow={workflow} seed={editing} onClose={()=>start(null)}/></Panel>}
  {!editing&&canCreate&&<Jump onClick={()=>start({})} primary>Buat Tindak Lanjut</Jump>}
 </>;
}

function format(v,unit){
 if(['Rp','IDR','idr','currency','money'].includes(unit))return money(v);
 if(unit==='%'||unit==='percent'||unit==='pp')return num(v,unit==='pp'?' poin persentase':'%');
 if(unit==='×'||unit==='x'||unit==='ratio')return num(v,'×');
 if(unit==='hari'||unit==='bulan')return num(v,' '+unit);
 return typeof v==='string'&&n(v)==null?(text(v)??'—'):num(v);
}
function Benchmark({model,onDetail,kos}){
 const b=model.benchmark??{};
 const rows=ar(b.rows);
 return <>
  <Panel title="Benchmark Internal" caption="Bandingkan unit dengan periode, cakupan, dan definisi indikator yang dapat disejajarkan.">
   {b.onBranch&&ar(b.choices).length>0&&<label className={s.select}>Cabang pembanding <select value={b.branchId??''} onChange={e=>b.onBranch(e.target.value)}>
    <option value="">Pilih cabang</option>{b.choices.map((r,i)=><option value={r.id??r.value??r[0]} key={r.id??r.value??i}>{r.label??r.name??r[1]}</option>)}
   </select></label>}
   {b.loading&&<p className={s.hint} role="status">Memuat pembanding…</p>}
   {rows.length>0?rows.map((r,i)=><Row key={r.metric??i} label={r.label??r.metric} value={format(r.value,r.unit)}
    details={['Pembanding '+format(r.benchmark,r.unit),text(r.source),text(r.date)].filter(Boolean).join(' · ')} onClick={n(r.value)!=null?drill(onDetail,r.metric):null}/>):
    !b.loading&&<Hint>{b.reason??'Pembanding internal yang setara belum tersedia.'}</Hint>}
  </Panel>
  <Panel title="Benchmark Industri"><Hint>Belum ada sumber eksternal tervalidasi untuk menyajikan tolok ukur industri. Angka bisnis lain tidak digunakan sebagai pengganti.</Hint></Panel>
 </>;
}
const perspectives=['Keuangan','Pelanggan','Proses Internal','Pembelajaran & Pertumbuhan'];
function Scorecard({model,onDetail}){
 const result=ar(model.scorecard?.perspectives??model.scorecard);
 const rows=result.length?result:perspectives.map(label=>({label,items:[]}));
 return <div className={s.scorecards}>{rows.map((r,i)=><Panel key={r.key??i} title={r.label??perspectives[i]??'Perspektif'} caption={r.source}>
  {ar(r.items).length>0?r.items.map((item,j)=>{
   const hasTarget=n(item.target)!=null||text(item.target)!=null;
   return <Row key={item.key??j} label={item.label??item.metric??'Indikator'} value={format(item.value,item.unit)}
    details={[hasTarget?'Target '+format(item.target,item.unit):'Target belum ditetapkan',text(item.source)].filter(Boolean).join(' · ')}
    onClick={drill(onDetail,item.metric)}/>;
  }):<Hint>Indikator terukur untuk perspektif ini belum tersedia.</Hint>}
 </Panel>)}</div>;
}
const settingsLabels={marginDeclinePp:'Penurunan Margin Kotor (poin persentase)',opexShareIncreasePp:'Kenaikan Porsi OPEX (poin persentase)',minLiquidityRatio:'Rasio Lancar Minimum (×)',revenueDeclinePct:'Penurunan Pendapatan (%)',marginDrop:'Penurunan margin (poin persentase)',opexGrowth:'Pertumbuhan biaya operasional (%)',revenueDrop:'Penurunan pendapatan (%)',
 cashRunway:'Daya tahan kas (bulan)',riskThreshold:'Ambang risiko',confidenceThreshold:'Ambang kepastian',overdueShare:'Porsi piutang lewat tempo (%)',
 salesConcentration:'Konsentrasi penjualan (%)',cashMinimum:'Cadangan kas minimum (Rp)',supplierConcentration:'Konsentrasi pemasok (%)',
 negativeCash:'Kas negatif',missingCost:'HPP belum lengkap',netProfitDrop:'Penurunan laba bersih (%)'};
function AlertSettings({settings,onSettings}){
 const [draft,set]=useState(null),[notice,status]=useState('');
 const current=draft??settings??{};
 const numeric=Object.keys(settingsLabels).filter(k=>Object.hasOwn(current,k)&&typeof current[k]!=='boolean');
 const bool=Object.keys(settingsLabels).filter(k=>typeof current[k]==='boolean');
 if(typeof onSettings!=='function'||!numeric.length&&!bool.length)return null;
 return <Panel title="Ambang Alert" caption="Margin, OPEX, dan pendapatan: 0,01–100. Rasio lancar: 0,05–20.">
  <form className={s.form} onSubmit={async e=>{e.preventDefault();try{
   const x=await onSettings(current);if(x===false||x?.error)throw Error(x?.error?.message??x?.error??'Ambang tidak dapat diterapkan.');
   set(null);status('Perubahan diterapkan.');
  }catch(e){status(e.message);}}}>
   <div>{numeric.map(k=><label key={k}>{settingsLabels[k]}<input inputMode="decimal" type="text" value={current[k]??''}
    onChange={e=>set({...current,[k]:e.target.value})}/></label>)}</div>
   {bool.map(k=><label className={s.toggle} key={k}><input type="checkbox" checked={current[k]} onChange={e=>set({...current,[k]:e.target.checked})}/> {settingsLabels[k]}</label>)}
   <button type="submit" className={s.primary}>Terapkan Ambang</button>{notice&&<p className={s.hint} role="status">{notice}</p>}
  </form>
 </Panel>;
}
function ScheduledAlerts({settings,alertsConfig}){
 const [busy,setBusy]=useState(false),[result,setResult]=useState(null);
 if(!alertsConfig)return null;
 const {enabled,schedulerAvailable,loading,error,onSave}=alertsConfig;
 const trigger=async next=>{
  if(busy||!onSave)return;setBusy(true);setResult(null);
  try{
   const r=await onSave(next,settings??{});
   if(r===false||r?.ok===false||r?.error)throw Error(r?.error?.message??r?.error??'Pengaturan tidak tersimpan.');
   setResult({ok:true,text:next?'Pengaturan pemantauan tersimpan.':'Pemantauan mingguan dinonaktifkan.'});
  }catch(e){setResult({ok:false,text:e?.message??'Pengaturan tidak tersimpan.'});}
  finally{setBusy(false);}
 };
 return <Panel title="Peringatan Mingguan di Pusat Notifikasi" caption="Hanya setelah diaktifkan untuk cakupan yang dipilih. Tidak dikirim lewat push atau WhatsApp.">
  <Row label="Pemantauan Mingguan" value={loading?'Memuat…':enabled?(schedulerAvailable?'Aktif':'Tersimpan, penjadwal belum tersedia'):'Tidak Aktif'}/>
  <Hint>Pemantauan membandingkan dua minggu lengkap terakhir. HPP kosong, margin turun, porsi OPEX naik, atau pendapatan turun dapat memicu notifikasi. Ambang rasio lancar hanya berlaku saat laporan dibuka.</Hint>
  {schedulerAvailable===false&&<p className={s.warning} role="status">Penjadwal belum tersedia. Peringatan masih bisa dilihat saat laporan dibuka.</p>}
  {error&&<p className={s.warning} role="alert">{String(error?.message??error)}</p>}
  {result&&<p className={result.ok?s.hint:s.warning} role={result.ok?'status':'alert'}>{result.text}</p>}
  {onSave&&<><Jump onClick={()=>trigger(!enabled)} disabled={busy||loading||(!enabled&&!schedulerAvailable)} primary={!enabled}>{enabled?'Nonaktifkan Pemantauan Mingguan':'Aktifkan Pemantauan Mingguan'}</Jump>
   {enabled&&<Jump onClick={()=>trigger(true)} disabled={busy||loading||!schedulerAvailable}>Simpan Ambang Saat Ini ke Jadwal</Jump>}</>}
 </Panel>;
}
function Alerts({model,tab,settings,onSettings,onDetail,kos,alertsConfig}){
 const fallback=model.diagnostic.filter(x=>['risk','warning','high','critical'].includes(x.kind??x.severity??x.level));
 const alerts=ar(model.alerts);
 return <>
  {tab==='alerts'&&<Panel title="Alert Berbasis Data"><Cards items={alerts.length?alerts:fallback} {...{onDetail,kos}} kind="alert"/></Panel>}
  {tab==='thresholds'&&<><AlertSettings {...{settings,onSettings}}/><ScheduledAlerts {...{settings,alertsConfig}}/></>}
  <Hint>Temuan saat membuka laporan berbeda dari aturan otomatis dan notifikasi terjadwal.</Hint>
  <Native href="/otomatisasi" kos={kos}>Lihat Pengaturan Otomatisasi</Native>
 </>;
}
const periods=[['day','Harian'],['week','Mingguan'],['month','Bulanan'],['quarter','Kuartalan'],['year','Tahunan']];
function Reports({model,data,onExport,exportReady,from,to,onReportPeriod,reportPeriod,onDetail,kos}){
 const c=model.coverage??{};
 return <>
  <Panel title="Siapkan Laporan Cerdas" caption={data.periodTitle??(from&&to?from+' – '+to:undefined)}>
   {onReportPeriod&&<label className={s.select}>Periode laporan <select value={reportPeriod??'month'} onChange={e=>onReportPeriod(e.target.value)}>{periods.map(([k,t])=><option value={k} key={k}>{t}</option>)}</select></label>}
   <Hint>Unduhan mengikuti periode dan lokasi aktif. Proyeksi, asumsi, serta keterbatasan sumber berbeda dari hasil aktual.</Hint>
   <div className={s.export}>
    <Jump onClick={onExport?()=>onExport('pdf'):null} disabled={exportReady===false} primary>Unduh PDF</Jump>
    <Jump onClick={onExport?()=>onExport('xlsx'):null} disabled={exportReady===false}>Unduh Excel</Jump>
   </div>
  </Panel>
  <Panel title="Pratinjau Insight"><Cards items={model.insights.slice(0,5)} onDetail={onDetail} kos={kos}/></Panel>
  <Panel title="Catatan Bukti">
   {[...ar(c.notes),...Object.values(c.reasons??{})].filter(text).map((t,i)=><Hint key={i}>{t}</Hint>)}
   <Hint>Cocokkan angka ke sumber transaksi sebelum menggunakan laporan untuk keputusan resmi.</Hint>
  </Panel>
 </>;
}
const tabs={executive:[['summary','Ringkasan'],['insights','Insight'],['priority','Aksi Prioritas']],deep:[['profit','Profitabilitas'],['cost','Biaya'],['product','Produk'],['customer','Pelanggan']],
 prediction:[['overview','Proyeksi'],['scenarios','Skenario'],['assumptions','Asumsi']],recommendations:[['all','Rekomendasi'],['priorities','Prioritas'],['actions','Tindak Lanjut']],
 alerts:[['alerts','Peringatan'],['thresholds','Ambang']]};
export const INTELLIGENCE_VIEWS=[['home','Ringkasan'],...menu.map(([k,t])=>[k,t])];
export function FinanceIntelligence({view='home',onView,data,model,forecast,segments,workflow,onDetail,onSegmentDetail,onNavigate,onExport,exportReady,settings,onSettings,kos,from,to,branch,plan,onReportPeriod,reportPeriod,alertsConfig}){
 const [selected,set]=useState({});
 const available=tabs[view];
 const tab=selected[view]??available?.[0]?.[0];
 const Comp={home:Home,executive:Executive,deep:Deep,prediction:Prediction,opportunities:Opportunities,recommendations:Recommendations,benchmark:Benchmark,scorecard:Scorecard,alerts:Alerts,reports:Reports}[view];
 if(!Comp)return null;
 return <div className={s.screen}>
  {available&&<Tabset items={available} active={tab} onSelect={x=>{set(v=>({...v,[view]:x}));if(view==='deep'&&['product','customer'].includes(x))segments?.onDimension?.(x);}}/>}
  <Comp {...{tab,view,onView,data:data??{},model:normalize(model??{}),forecast:forecast??plan?.forecast??{},segments,workflow:workflow??{},onDetail,onSegmentDetail,onNavigate,onExport,exportReady,settings,onSettings,kos,from,to,branch,alertsConfig,
    scenario:plan?.scenario,onScenario:plan?.onScenario,horizon:plan?.horizon,onHorizon:plan?.onHorizon,onReportPeriod,reportPeriod}}/>
 </div>;
}
