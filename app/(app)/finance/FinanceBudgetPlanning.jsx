'use client';
import {useState} from 'react';
import Link from 'next/link';
import {knownNumber as n,formatFinanceNumber} from '@/lib/finance-workspace.mjs';
import {pathAllowed} from '@/lib/business';
import s from './FinanceBudgetPlanning.module.css';

const MENU=[['plan','Rencana Anggaran','calendar'],['actual','Realisasi vs Anggaran','bars'],['variance','Analisis Varian','scales'],['forecast','Proyeksi (Forecast)','trend'],['scenarios','Skenario Bisnis','layers'],['simulate','Simulasi Dampak','sliders'],['kpi','Target & KPI Keuangan','target'],['capex','CAPEX (Investasi Aset)','helmet'],['opex','OPEX (Biaya Operasional)','coins']];
const paths={calendar:'M3 6h18v15H3zm4-3v6m10-6v6M3 11h18m-14 4h2m3 0h2m3 0h2',bars:'M3 21h18M5 17V9h3v8m3 0V4h3v13m3 0v-6h3v6',scales:'M12 3v17M4 6h16M5 6l-3 9h6zm14 0-3 9h6zM8 21h8',trend:'M3 19l6-7 4 3 7-9m-6 0h6v6',layers:'M2 8l10-6 10 6-10 6-10-6m0 5l10 6 10-6M2 18l10 5 10-5',sliders:'M3 5h18M3 12h18M3 19h18M8 3v4m8 3v4m-6 3v4',target:'M21 11a9 9 0 1 1-7-8m-2 4a5 5 0 1 0 5 5m-5 0 9-9m-5 0h5v5',helmet:'M3 16h18v4H3zm2 0a7 7 0 0 1 14 0M10 8V5h4v3',coins:'M20 6c0 2-4 4-8 4S4 8 4 6s4-4 8-4 8 2 8 4zm-16 0v5c0 2 4 4 8 4s8-2 8-4V6m-16 5v5c0 2 4 4 8 4s8-2 8-4v-5'};
const P=['#159340','#2585ca','#8155c4','#d48b20','#74998b','#c35155'];
const scenarios=[['optimistic','Optimistis'],['moderate','Moderat'],['conservative','Konservatif']];
const nm=new Intl.NumberFormat('id-ID',{maximumFractionDigits:1});
const cp=new Intl.NumberFormat('id-ID',{notation:'compact',maximumFractionDigits:1});
const mf=new Intl.DateTimeFormat('id-ID',{month:'short',year:'2-digit',timeZone:'UTC'});
const mm=v=>{const x=String(v??'').slice(0,7);return /^\d{4}-(0[1-9]|1[0-2])$/.test(x)?mf.format(new Date(x+'-01T00:00:00Z')):null;};
const rp=v=>n(v)==null?'—':n(v)<0?'('+formatFinanceNumber(-n(v),'')+')':formatFinanceNumber(n(v),'');
const pct=v=>n(v)==null?'—':nm.format(n(v))+'%';
const ar=v=>Array.isArray(v)?v:[];
const sum=(r,k)=>r.length&&r.every(x=>n(x[k])!=null)?r.reduce((a,x)=>a+n(x[k]),0):null;
const delta=(a,b)=>n(a)!=null&&n(b)!=null?n(a)-n(b):null;
const ratio=(a,b)=>n(a)!=null&&n(b)>0?n(a)/n(b)*100:null;
const metrics={revenue:'Pendapatan',costs:'Biaya',ebitda:'EBITDA',net_profit:'Laba Bersih',fcf:'Free Cash Flow',working_capital:'Modal Kerja',cash:'Saldo Kas',funding:'Kebutuhan Pendanaan'};
const viewTitle=k=>MENU.find(x=>x[0]===k)?.[1]??k;
const icon=(type,size=22)=><svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={paths[type]??paths.bars}/></svg>;
function Panel({title,caption,children}){return <section className={s.panel}><header><h3>{title}</h3>{caption&&<p>{caption}</p>}</header>{children}</section>;}
function Hint({children}){return <p className={s.hint}>{children}</p>;}
function Native({href,kos,children}){
 if(typeof href!=='string'||!/^\/[a-z0-9][^\s]*$/i.test(href)||href.includes('\\')||!kos||!pathAllowed(kos,href.split(/[?#]/)[0]))return null;
 return <Link className={s.action} href={href}>{children}<span aria-hidden="true">›</span></Link>;
}
function Jump({onClick,children}){return <button className={s.action} type="button" onClick={onClick}>{children}<span aria-hidden="true">›</span></button>;}
function Row({label,value,detail,onClick,tone,emph}){
 const Tag=onClick?'button':'div';
 return <Tag {...(onClick?{type:'button',onClick}:{})} className={s.row} data-emph={emph||undefined}>
  <span>{label}{detail&&<small>{detail}</small>}</span><strong data-tone={tone??(String(value).startsWith('(')?'bad':undefined)}>{value}</strong>
 </Tag>;
}
function Tiles({items}){return <div className={s.tiles}>{items.map(([label,value,tone])=><div key={label} data-tint={tone}><span>{label}</span><strong>{value}</strong></div>)}</div>;}
function Health({budget,kos}){
 const items=ar(budget.insights);return <Panel title="Rekomendasi Utama">
  {items.length?items.map((x,i)=><div className={s.insight} key={i}><span className={s.icon}>{icon('trend',18)}</span><div><strong>{x.title}</strong><p>{x.detail}</p><Native href={x.href} kos={kos}>Lihat tindak lanjut</Native></div></div>):<Hint>Belum ada rekomendasi yang didukung data pada cakupan ini.</Hint>}
 </Panel>;
}
function Home({budget,kos,onView}){
 return <>
  <div className={s.head}><span className={s.icon}>{icon('calendar',25)}</span><div><small>Finance</small><h2>Budgeting &amp; Forecasting</h2><p>Rencana, anggaran, realisasi, dan proyeksi bisnis.</p></div></div>
  <nav className={s.grid} aria-label="Bagian Budgeting & Forecasting">{MENU.map(([k,title,i])=><button type="button" key={k} onClick={()=>onView?.(k)}>{icon(i,27)}<strong>{title}</strong></button>)}</nav>
  <Health {...{budget,kos}}/>
 </>;
}
const expenseKinds=new Set(['expense','expenses','cost','costs','cogs','hpp','opex','capex','operating_expense','capital','biaya','beban']);
const kind=r=>String(r.kind??r.key??'').toLowerCase();
const isExpense=r=>expenseKinds.has(kind(r));
const isCap=r=>['capex','capital'].includes(kind(r));
const isOp=r=>['opex','operating_expense','expense','expenses','biaya','beban'].includes(kind(r));
const detail=(cb,row,month)=>cb&&(row.metric||row.key)?()=>cb(row.metric??row.key,{month}):undefined;
function Donut({rows,total}){
 const t=n(total), v=ar(rows).filter(r=>n(r.planned)>0).sort((a,b)=>n(b.planned)-n(a.planned));
 const sumShell=sum(rows,'planned');
 if(!v.length||!(t>0)||sumShell==null||Math.abs(sumShell-t)>=.01||ar(rows).some(r=>n(r.planned)<0))return <Hint>Persentase belum tersedia; rincian anggaran harus cocok dengan total rencana.</Hint>;
 let end=0;
 const charts=v.slice(0,5);
 if(v.length>5)charts.push({label:'Lainnya',planned:sum(v.slice(5),'planned')});
 const stops=charts.map((r,i)=>{const a=end;end+=n(r.planned)*100/t;return P[i]+' '+a+'% '+end+'%';});
 return <div className={s.mix}><div className={s.donut} style={{background:'conic-gradient('+stops.join(',')+')'}} aria-hidden="true"><div><strong>{cp.format(t)}</strong><small>Total</small></div></div><div>
   {charts.map((r,i)=><Row key={r.key??i} label={<><i className={s.dot} style={{background:P[i]}}/>{r.label}</>} value={pct(n(r.planned)*100/t)}/>)}
 </div></div>;
}
function Table({cols,rows,title}){
 return <div className={s.scroll}><table aria-label={title}><thead><tr>{cols.map((x,i)=><th scope="col" key={i}>{x}</th>)}</tr></thead><tbody>{rows.map((r,i)=><tr key={r.key??i}>
  <th scope="row">{r.open?<button type="button" onClick={r.open}>{r.cells[0]}</button>:r.cells[0]}</th>
  {r.cells.slice(1).map((x,j)=><td data-tone={r.tones?.[j]} key={j}>{x}</td>)}</tr>)}</tbody></table></div>;
}
function VarianceTable({rows,onDetail}){
 return <Table title="Rincian anggaran dan realisasi" cols={['Kategori','Anggaran','Realisasi','Varian','%']}
   rows={rows.map(r=>{const gap=r.reconciled===false?null:n(r.variance)??delta(r.actual,r.planned),p=ratio(gap,r.planned);return {
    key:r.key,open:detail(onDetail,r),cells:[r.label,rp(r.planned),rp(r.actual),rp(gap),pct(p)],
    tones:[null,null,gap==null||gap===0?null:(isExpense(r)?gap>0:gap<0)?'bad':'good',null]
   };})}/>;
}
function Bars({rows,onDetail}){
 const items=rows.slice(0,8), nums=items.flatMap(r=>[n(r.planned),n(r.actual)]).filter(x=>x!=null);
 if(!nums.length)return <Hint>Belum ada nilai anggaran atau realisasi untuk ditampilkan.</Hint>;
 const low=Math.min(0,...nums),max=Math.max(0,...nums);
 const y=v=>108-(v-low)*95/(max-low||1),w=310/items.length;
 return <div className={s.chart}><svg viewBox="0 0 360 120" preserveAspectRatio="none" aria-hidden="true">
  {[13,45,77,108].map((yy,i)=><g key={yy}><line x1="40" x2="351" y1={yy} y2={yy}/>{[0,3].includes(i)&&<text x="36" y={yy+4} textAnchor="end">{cp.format(i===0?max:low)}</text>}</g>)}
  <line x1="40" y1={y(0)} x2="351" y2={y(0)}/>
  {items.map((r,i)=>[n(r.planned),n(r.actual)].map((v,j)=>v==null?null:<rect key={i+'-'+j} x={41+i*w+w*(j===0?.14:.52)} y={Math.min(y(v),y(0))} width={w*.31} height={Math.max(1,Math.abs(y(v)-y(0)))} rx="2" fill={P[j]}/>))}
 </svg><div className={s.axis} style={{gridTemplateColumns:'repeat('+items.length+',minmax(0,1fr))'}}>
  {items.map((r,i)=>{const fn=detail(onDetail,r),Tag=fn?'button':'span';const label=r.label+'; anggaran '+rp(r.planned)+'; realisasi '+rp(r.actual);return <Tag key={i} title={label} aria-label={label} {...(fn?{type:'button',onClick:fn}:{})}>{r.label}</Tag>;})}</div>
  <div className={s.legend}><span><i style={{background:P[0]}}/> Anggaran</span><span><i style={{background:P[1]}}/> Realisasi</span></div>
 </div>;
}
function Trend({rows,keys,labels,legend=labels,bands=false,onPoint}){
 const samples=ar(rows).filter(r=>mm(r.month));
 const all=samples.flatMap(r=>[...keys,...(bands?['low','high']:[])].map(k=>n(r[k]))).filter(v=>v!=null);
 if(!all.length)return <Hint>Belum ada angka untuk digambar pada cakupan ini.</Hint>;
 const hi=Math.max(0,...all),lo=Math.min(0,...all), x=i=>43+i*304/Math.max(samples.length-1,1),y=v=>108-95*(v-lo)/(hi-lo||1);
 const hasBand=bands&&samples.length>1&&samples.every(r=>n(r.low)!=null&&n(r.high)!=null&&n(r.high)>=n(r.low));
 const band=hasBand?[...samples.map((r,i)=>x(i)+','+y(n(r.high))),...samples.map((r,i)=>x(i)+','+y(n(r.low))).reverse()].join(' '):null;
 return <div className={s.chart}><svg viewBox="0 0 360 120" preserveAspectRatio="none" aria-hidden="true">
   {[13,45,77,108].map((yy,i)=><g key={yy}><line x1="41" x2="351" y1={yy} y2={yy}/>{[0,3].includes(i)&&<text x="37" y={yy+4} textAnchor="end">{cp.format(i===0?hi:lo)}</text>}</g>)}
   {band&&<polygon fill="#daefe0" points={band}/>}
   {keys.map((k,j)=>{let d='',started=false;samples.forEach((r,i)=>{const v=n(r[k]);if(v==null){started=false;return;}d+=(started?' L':' M')+x(i)+','+y(v);started=true;});
    return <g key={k} color={P[j]}><path d={d} className={s.line}/>{samples.map((r,i)=>n(r[k])==null?null:<circle key={i} cx={x(i)} cy={y(n(r[k]))} r="3.2"/>)}</g>;})}
  </svg><div className={s.trendAxis}>
   {samples.map((r,i)=>{const label=mm(r.month)+': '+keys.map((k,j)=>(labels[j]??k)+' '+rp(r[k])).join(', ');
    return onPoint?<button type="button" key={i} aria-label={label} title={label} onClick={()=>onPoint(r)}>{mm(r.month)}</button>:<span key={i} title={label} aria-label={label}>{mm(r.month)}</span>;})}
  </div><div className={s.legend}>{legend.map((v,i)=><span key={i}><i style={{background:P[i]}}/> {v}</span>)}{hasBand&&<span><i style={{background:'#b9dec5'}}/> Rentang perkiraan</span>}</div></div>;
}
const workflowTitle=k=>({draf:'Draf',diajukan:'Menunggu Persetujuan',disetujui:'Disetujui',ditolak:'Ditolak',draft:'Draf',submitted:'Menunggu Persetujuan',approved:'Disetujui',active:'Aktif',rejected:'Ditolak',locked:'Terkunci',superseded:'Diganti',archived:'Diarsipkan'})[k]??'Tidak tersedia';
function Plan({budget,data,kos,tab,onDetail,view}){
 const rows=tab==='categories'&&ar(budget.groups).length?ar(budget.groups):ar(budget.planRows??budget.rows), totals=budget.totals??{}, expense=rows.filter(isExpense);
 const filtered=view==='capex'?rows.filter(isCap):view==='opex'?rows.filter(isOp):rows;
 const total=view==='capex'?totals.capex:view==='opex'?totals.opex:totals.expenses;
 const items=view==='plan'?expense:filtered;
 const detailTitle=view==='plan'?'Rincian Anggaran Biaya':viewTitle(view);
 return <>
  <div className={s.hero}><span className={s.icon}>{icon(view==='capex'?'helmet':view==='opex'?'coins':'layers')}</span><span><small>{view==='plan'?'Total Anggaran Biaya':viewTitle(view)}</small><strong>{rp(total)}</strong></span></div>
  {budget.draftPlan&&<Hint>Rencana draf, belum menjadi pembanding resmi.</Hint>}
  {view==='plan'&&<Tiles items={ [['Pendapatan',rp(totals.revenue)],['Biaya',rp(totals.expenses),'warm'],['Laba Target',rp(totals.profit)]] }/>}
  {tab==='units'?<Panel title="Anggaran per Unit"><Hint>Anggaran per unit hanya ditampilkan bila sumber rencana memang mencatat unit tersebut. Ubah filter cabang untuk melihat cakupan resmi.</Hint><Native href="/anggaran" kos={kos}>Kelola anggaran per lokasi</Native></Panel>:
    <Panel title={detailTitle} caption={data.periodTitle}>{items.length?items.map((r,i)=><Row key={r.key??i} label={r.label} value={rp(r.planned)}
     detail={tab==='categories'?undefined:n(r.actual)==null?undefined:'Realisasi '+rp(r.actual)} onClick={detail(onDetail,r)}/>):<Hint>Belum ada baris anggaran pada cakupan ini.</Hint>}</Panel>}
  {(tab==='summary'||view!=='plan')&&<Panel title="Komposisi Anggaran"><Donut rows={items} total={total}/></Panel>}
  {budget.workflow&&<Panel title="Status & Riwayat Anggaran">
   <Row label="Status" value={workflowTitle(budget.workflow.status)} detail={budget.workflow.locked?'Terkunci di sumber rencana.':undefined}/>
   {n(budget.workflow.revision)!=null&&<Row label="Revisi" value={nm.format(n(budget.workflow.revision))}/>}
   <Native href={budget.workflow.href??'/anggaran'} kos={kos}>Kelola Rencana, Persetujuan & Riwayat</Native>
  </Panel>}
 </>;
}
function Actual({budget,data,tab,onDetail,view}){
 const all=ar(budget.rows), grouped=ar(budget.groups), source=tab==='categories'&&grouped.length?grouped:all;
 const rows=view==='variance'?[...all,...grouped].filter(r=>n(r.variance)!=null).sort((a,b)=>Math.abs(n(b.variance))-Math.abs(n(a.variance))):source;
 const exp=all.filter(isExpense), plan=sum(exp,'planned'), actual=sum(exp,'actual');
 return <>
  <Tiles items={ [['Realisasi Biaya',rp(actual)],['Anggaran Biaya',rp(plan),'violet'],['Pemakaian',pct(exp.every(r=>r.reconciled!==false)?ratio(actual,plan):null)]] }/>
  {view==='actual'&&tab==='summary'&&<Panel title="Realisasi vs Anggaran" caption={data.periodTitle}><Bars rows={rows} onDetail={onDetail}/></Panel>}
  {tab==='trend'&&<Panel title="Tren Anggaran & Realisasi Biaya">
    <Trend rows={ar(budget.history).map(r=>{const costs=ar(r.rows).filter(isExpense);return {month:r.month,planned:sum(costs,'planned'),actual:sum(costs,'actual')};})} keys={['planned','actual']} labels={['Anggaran','Realisasi']}/>
  </Panel>}
  {rows.length?<Panel title={view==='variance'?'Penyimpangan Terbesar':'Tabel Realisasi & Varian'} caption="Varian = realisasi − anggaran. Pada biaya, varian positif berarti biaya lebih besar dari rencana."><VarianceTable rows={rows} onDetail={onDetail}/></Panel>:
    <Panel title="Tabel Realisasi & Varian"><Hint>Belum ada rencana dan realisasi yang bisa dibandingkan.</Hint></Panel>}
 </>;
}

const manualLabels={manualRevenue:'Pendapatan dasar (Rp)',manualCogs:'HPP dasar (Rp)',manualOpex:'OPEX dasar (Rp)',manualDepreciation:'Penyusutan dasar (Rp)',manualInterest:'Bunga dasar (Rp)',manualTaxRate:'Tarif pajak (%)',manualOperatingCash:'Kas operasi dasar (Rp)',manualCapex:'Belanja aset dasar (Rp)'};
const assumptionsLabels={pricePct:'Perubahan Harga (%)',volumePct:'Perubahan Volume (%)',growthPct:'Pertumbuhan Bulanan (%)',cogsPct:'Perubahan HPP per Unit (%)',opexPct:'Perubahan OPEX (%)',employees:'Tambahan Karyawan',salary:'Gaji per Bulan (Rp)',capex:'Belanja Aset (Rp)',branchOpex:'Biaya Cabang per Bulan (Rp)',branchRevenue:'Pendapatan Cabang per Bulan (Rp)',creditShare:'Porsi Penjualan Kredit (%)',creditDays:'Jeda Penagihan (Hari)',openingCash:'Saldo Awal Simulasi (Rp)',openingReceivables:'Piutang Awal Simulasi (Rp)',openingWorkingCapital:'Modal Kerja Awal (Rp)',cashReserve:'Cadangan Kas Minimum (Rp)'};
function Assumptions({assumptions,onAssumptions}){
 const [draft,setDraft]=useState(null);
 if(!onAssumptions)return <Hint>Pengaturan asumsi tidak tersedia untuk tampilan ini.</Hint>;
 const current=draft??assumptions??{};
 const fields=Object.entries(assumptionsLabels);
 return <form className={s.form} onSubmit={e=>{e.preventDefault();onAssumptions({...current});setDraft(null);}}>
   <Hint>Angka di sini adalah asumsi, bukan data aktual dan tidak mengubah jurnal. Kolom kosong memakai metode dasar bila tersedia.</Hint>
   <div>{fields.map(([k,label])=><label key={k}>{label}<input type="text" inputMode={['employees','creditDays'].includes(k)?'numeric':'decimal'} value={current[k]??''}
    onChange={e=>setDraft({...current,[k]:e.target.value})}/></label>)}</div>
   <footer><button type="submit" className={s.primary}>Jalankan Simulasi Baru</button><button type="button" className={s.reset} onClick={()=>{setDraft(null);onAssumptions({...assumptions,...Object.fromEntries(fields.map(([k])=>[k,'']))});}}>Hapus Asumsi</button></footer>
 </form>;
}
function SummaryForecast({rows}){
 const available=ar(rows).filter(r=>mm(r.month));
 const cols=available.map(r=>mm(r.month));
 return available.length?<Table title="Perkiraan finansial per bulan" cols={['Indikator',...cols]} rows={Object.entries(metrics).map(([key,t])=>({key,cells:[t,...available.map(r=>rp(r[key]))]}))}/>:
  <Hint>Belum ada bulan proyeksi untuk ditampilkan.</Hint>;
}
function Forecast({forecast,tab,horizon,onHorizon,onDetail,scenario,kos}){
 const rows=tab==='scenarios'?ar(forecast.scenarioRows?.[scenario]):ar(forecast.rows);
 const actual=ar(forecast.history).slice(-6);
 const blended=actual.concat(rows).sort((a,b)=>String(a.month).localeCompare(String(b.month)));
 const rolled=tab==='rolling'?blended.map(r=>({month:r.month,actualRevenue:actual.includes(r)?r.revenue:null,forecastRevenue:actual.includes(r)?null:r.revenue})):rows;
 const confidence=typeof forecast.confidence==='string'?forecast.confidence:null;
 return <>
  <label className={s.select}>Horizon <select value={horizon??3} onChange={e=>onHorizon?.(Number(e.target.value))} disabled={!onHorizon}><option value={3}>3 Bulan ke Depan</option><option value={6}>6 Bulan ke Depan</option><option value={12}>12 Bulan ke Depan</option></select></label>
  {forecast.loading&&<p className={s.hint} role="status">Memuat proyeksi…</p>}
  <Panel title={tab==='rolling'?'Riwayat & Rolling Forecast':'Proyeksi Pendapatan & Laba'} caption="Perkiraan, bukan hasil aktual.">
   <Trend rows={rolled} keys={tab==='rolling'?['actualRevenue','forecastRevenue']:['revenue','net_profit']}
    labels={tab==='rolling'?['Pendapatan Tercatat','Pendapatan Diproyeksikan']:['Pendapatan (Proyeksi)','Laba Bersih (Proyeksi)']} bands={tab!=='rolling'} onPoint={onDetail?r=>onDetail(r.actualRevenue!=null?'history_revenue':'forecast_revenue',{month:r.month}):undefined}/>
  </Panel>
  <Panel title="Ringkasan Proyeksi"><SummaryForecast rows={rows}/></Panel>
  {forecast.commitments?.schedule?.status!=='unavailable'&&ar(forecast.commitments?.schedule?.days).length>0&&<Panel title="Jatuh Tempo 30 Hari" caption="Waktu bayar sesuai dokumen tercatat, bukan proyeksi bulanan.">
    <Row label="Piutang terjadwal" value={rp(sum(forecast.commitments.schedule.days,'receivable'))}/>
    <Row label="Utang terjadwal" value={rp(sum(forecast.commitments.schedule.days,'payable'))}/>
    <Hint>Jadwal ini tidak ditambahkan lagi ke FCF supaya transaksi yang sudah tercermin dalam tren kas tidak dihitung dua kali.</Hint>
    <Native href="/finance?m=cash&capital=forecast" kos={kos}>Buka Jadwal Kas & Tagihan</Native>
  </Panel>}
  <Panel title="Dasar & Ketidakpastian">
    {forecast.historyError&&<Hint>{forecast.historyError}</Hint>}{typeof forecast.method==='string'&&<Hint>{forecast.method}</Hint>}{confidence&&<Hint>Tingkat kepastian: {confidence}</Hint>}
    {ar(forecast.notes).filter(x=>typeof x==='string').map((t,i)=><Hint key={i}>{t}</Hint>)}
    <Hint>Arus kas, saldo kas, modal kerja, dan kebutuhan pendanaan adalah indikator berbeda. Nilai yang belum didukung data tidak dianggap nol.</Hint>
  </Panel>
 </>;
}
function ManualBaseline({assumptions,onAssumptions}){
 const [draft,setDraft]=useState(null);
 const v=draft??assumptions??{};
 if(!onAssumptions)return null;
 return <details><summary>Masukkan angka dasar sendiri (opsional)</summary>
   <form className={s.form} onSubmit={e=>{e.preventDefault();onAssumptions({...assumptions,...Object.fromEntries(Object.keys(manualLabels).map(k=>[k,v[k]??'']))});setDraft(null);}}>
    <Hint>Untuk bisnis dengan riwayat pendek. Masukkan pendapatan, HPP, dan OPEX per bulan. Indikator lain tetap kosong jika input pendukung belum lengkap.</Hint>
    <div>{Object.entries(manualLabels).map(([k,label])=><label key={k}>{label}<input type="text" inputMode="decimal" value={v[k]??''} onChange={e=>setDraft({...v,[k]:e.target.value})}/></label>)}</div>
    <footer><button type="submit" className={s.primary}>Pakai Basis Manual</button>
    <button type="button" className={s.reset} onClick={()=>{onAssumptions({...assumptions,...Object.fromEntries(Object.keys(manualLabels).map(k=>[k,'']))});setDraft(null);}}>Hapus Basis Manual</button></footer>
   </form></details>;
}
function ScenarioView({forecast,scenario,onScenario,onView,assumptions,onAssumptions,view}){
 const manual=view==='simulate'&&forecast.manualScenarioRows;
 const when=Object.fromEntries(scenarios.map(([k])=>[k,ar((manual||forecast.scenarioRows)?.[k]).at(-1)??{}]));
 const spec=['revenue','net_profit','netMargin','cash','fcf'];
 const cash=scenarios.map(([k,name])=>[k,name,n(when[k].cash)]);
 const max=Math.max(0,...cash.flatMap(([,,v])=>v==null?[]:[Math.abs(v)]));
 const month=mm(when[scenario]?.month??when.moderate?.month);
 const analyses=ar(forecast.sensitivity);
 return <>
   {view==='simulate'&&<Panel title="Asumsi Simulasi Dampak">
   <ManualBaseline {...{assumptions,onAssumptions}}/>
   <Assumptions {...{assumptions,onAssumptions}}/>
   {ar(forecast.assumptionsErrors).length>0&&<p className={s.warning} role="alert">Periksa kembali asumsi: {ar(forecast.assumptionsErrors).map(k=>assumptionsLabels[k]??String(k)).join(', ')}.</p>}
  </Panel>}
  {view==='scenarios'&&<Panel title="Pilih Skenario">
   <div role="radiogroup" aria-label="Skenario bisnis" className={s.radio}>{scenarios.map(([k,name])=><label key={k} data-checked={scenario===k||undefined}>
    <input type="radio" name="business-forecast-scenario" value={k} checked={scenario===k} onChange={()=>onScenario?.(k)} disabled={!onScenario}/><strong>{name}</strong><small>{k==='optimistic'?'+10% volume dasar':k==='conservative'?'−10% volume dasar':'Volume sesuai proyeksi'}</small>
   </label>)}</div><Hint>Pilihan skenario menampilkan estimasi, bukan hasil yang dijamin.</Hint>
  </Panel>}
  <Panel title={month?'Hasil Simulasi · '+month:'Hasil Simulasi'} caption="Perbandingan pada bulan terakhir proyeksi.">
   {manual&&<Hint>Basis manual. Pendapatan dan biaya nonoperasional serta amortisasi diasumsikan nol pada simulasi sederhana ini. Angka ini tidak menjadi riwayat proyeksi.</Hint>}
   <Table title="Perbandingan skenario" cols={['Indikator',...scenarios.map(([,name])=>name)]}
    rows={spec.map(key=>({key,cells:[key==='netMargin'?'Margin Bersih':metrics[key],...scenarios.map(([k])=>key==='netMargin'?pct(ratio(when[k].net_profit,when[k].revenue)):rp(when[k][key]))]}))}/>
  </Panel>
  <Panel title="Saldo Kas Akhir per Skenario">
   {cash.map(([k,name,v],i)=><div className={s.cashRow} key={k}><span>{name}</span><div aria-hidden="true"><i style={{width:(max>0&&v!=null?Math.abs(v)*100/max:0)+'%',background:v<0?'#c23f39':P[i]}}/></div><strong data-tone={v<0?'bad':undefined}>{rp(v)}</strong></div>)}
   <Hint>Panjang batang menunjukkan besarnya saldo, bukan perubahan terhadap skenario dasar.</Hint>
  </Panel>
  {view==='simulate'&&!manual&&analyses.length>0&&<Panel title="Sensitivitas terhadap Asumsi">
    <Table title="Sensitivitas proyeksi" cols={['Asumsi','Laba (−5 pp)','Laba (+5 pp)','FCF (−5 pp)','FCF (+5 pp)']} rows={analyses.map(r=>({cells:[r.label,rp(r.net_profit_low),rp(r.net_profit_high),rp(r.fcf_low),rp(r.fcf_high)]}))}/>
  </Panel>}
  {view==='scenarios'&&onView&&<Jump onClick={()=>onView('simulate')}>Jalankan Simulasi Baru</Jump>}
 </>;
}
function KPI({budget,kos,onDetail}){
 const rows=ar(budget.rows).filter(r=>n(r.planned)!=null);
 return <Panel title="Target & KPI Keuangan" caption="Pencapaian = realisasi ÷ target. Pemakaian biaya yang lebih tinggi bukan otomatis lebih baik.">
   {rows.length?rows.map((r,i)=><Row key={r.key??i} label={r.label} value={pct(r.reconciled===false?null:ratio(r.actual,r.planned))}
    detail={'Realisasi '+rp(r.actual)+' · Target '+rp(r.planned)} onClick={detail(onDetail,r)}/>):<Hint>Belum ada target yang tersimpan untuk periode ini.</Hint>}
   {budget.workflow?.href&&<Native href={budget.workflow.href} kos={kos}>Kelola Target & Anggaran</Native>}
 </Panel>;
}
const tabs={plan:[['summary','Ringkasan'],['categories','Per Kategori'],['units','Per Unit']],actual:[['summary','Ringkasan'],['trend','Tren'],['categories','Kategori']],forecast:[['projection','Proyeksi'],['rolling','Rolling'],['scenarios','Per Skenario']]};
export function FinanceBudgetPlanning({view='home',onView,data,budget,forecast,assumptions,onAssumptions,scenario='moderate',onScenario,horizon,onHorizon,onDetail,from,to,kos,branch}){
 const [selection,setSelection]=useState({});
 const settings=tabs[view];
 const tab=selection[view]??settings?.[0]?.[0]??'summary';
 const shared={view,onView,data:data??{},budget:budget??{},forecast:forecast??{},assumptions,onAssumptions,scenario,onScenario,horizon,onHorizon,onDetail,tab,kos};
 const Component={home:Home,plan:Plan,capex:Plan,opex:Plan,actual:Actual,variance:Actual,forecast:Forecast,scenarios:ScenarioView,simulate:ScenarioView,kpi:KPI}[view];
 if(!Component)return null;
 return <div className={s.screen}>
  {settings&&<div className={s.tabs} role="group" aria-label="Tampilan rencana dan proyeksi">{settings.map(([k,v])=><button type="button" key={k} aria-pressed={tab===k} onClick={()=>setSelection(x=>({...x,[view]:k}))}>{v}</button>)}</div>}
  {['scenarios','simulate'].includes(view)&&onView&&<div className={s.tabs} role="group" aria-label="Tampilan skenario">{[['scenarios','Skenario Bisnis'],['simulate','Simulasi Dampak']].map(([k,v])=><button type="button" key={k} aria-pressed={view===k} onClick={()=>onView(k)}>{v}</button>)}</div>}
  {budget?.coverage?.note&&<Hint>{budget.coverage.note}</Hint>}
  {budget?.error&&<div className={s.warning} role="alert">{typeof budget.error==='string'?budget.error:'Rencana anggaran gagal dimuat.'}{budget.onRetry&&<Jump onClick={budget.onRetry}>Coba lagi</Jump>}</div>}
  {budget?.loading&&<p className={s.hint} role="status">Memuat rencana anggaran…</p>}
  <Component {...shared}/>
 </div>;
}

