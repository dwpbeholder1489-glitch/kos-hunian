'use client';
import {useState} from 'react';
import Link from 'next/link';
import {knownNumber as n,formatFinanceNumber} from '@/lib/finance-workspace.mjs';
import {pathAllowed} from '@/lib/business';
import s from './FinanceCapitalViews.module.css';

const num=new Intl.NumberFormat('id-ID',{maximumFractionDigits:2});
const compact=new Intl.NumberFormat('id-ID',{notation:'compact',maximumFractionDigits:1});
const monthFmt=new Intl.DateTimeFormat('id-ID',{month:'short',timeZone:'UTC'});
const dateFmt=new Intl.DateTimeFormat('id-ID',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'});
const unit=(v,suffix)=>n(v)==null?'—':num.format(n(v))+suffix;
const rp=value=>n(value)<0?'('+formatFinanceNumber(-n(value),'')+')':formatFinanceNumber(value,'');
const amount=x=>x==null?'—':rp(x);
const valid=x=>n(x)!=null;
const signed=x=>n(x)<0?'negative':undefined;
const date=v=>{const d=new Date(String(v??'').slice(0,10)+'T00:00:00Z');return Number.isNaN(d.getTime())?'':dateFmt.format(d);};
const sumKnown=rows=>Array.isArray(rows)&&rows.length&&rows.every(x=>valid(x.amount))?rows.reduce((sum,x)=>sum+n(x.amount),0):null;
const tabMap={
 bank:[['overview','Ringkasan'],['accounts','Kas & Bank'],['reconciliation','Rekonsiliasi']],
 receivable:[['overview','Ringkasan'],['source','Daftar'],['aging','Aging'],['analysis','Analisis']],
 payable:[['overview','Ringkasan'],['source','Daftar'],['aging','Jatuh Tempo'],['analysis','Analisis']],
 working:[['overview','Ringkasan'],['components','Komponen'],['cycle','Siklus Kas'],['analysis','Optimasi']]
};
const agingLabels={not_due:'Belum Jatuh Tempo',overdue_1_7:'Terlambat 1–7 Hari',overdue_8_30:'Terlambat 8–30 Hari',overdue_over_30:'Terlambat >30 Hari',undated:'Tanpa Tanggal Tempo',overdue:'Sudah Jatuh Tempo',next_7:'0–7 Hari',next_8_30:'8–30 Hari',over_30:'>30 Hari'};
const colors=['#168a44','#278ac5','#72b8e0','#8c58ca','#d08329','#c64543','#367f72'];
const glyphs={bank:'M4 7h15a2 2 0 0 1 2 2v10H3V8l12-5 2 4m4 4h-6v5h6m-3-2h1',receivable:'M6 6h3m6 0h3v14H6V6m3 1V4h6v3H9m0 5h6m-6 4h6',payable:'M3 6h18v13H3zm0 5h18M7 15h4',working:'M2 8l10-6 10 6-10 6-10-6m0 5l10 6 10-6M2 18l10 5 10-5',cycle:'M20 7a9 9 0 1 0 1 7m-1-11v5h-6m-5 4 3 3 4-5'};
function Icon({type}){return <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={glyphs[type]||glyphs.bank}/></svg>;}
function Panel({title,caption,children}){return <section className={s.card}><header><h3>{title}</h3>{caption&&<p>{caption}</p>}</header>{children}</section>;}
function Note({children,warn=false}){return <p className={warn?s.warning:s.helper}>{children}</p>;}
function Row({title,value,details,onClick,emph,dot}){
 const Tag=onClick?'button':'div';
 return <Tag className={s.row} data-emph={emph||undefined} {...(onClick?{type:'button',onClick}:{})}>
 <span>{dot&&<i aria-hidden="true" style={{background:dot}}/>}{title}{details&&<small>{details}</small>}</span>
 <strong data-sign={typeof value==='string'&&value.startsWith('(')?'negative':undefined}>{value}</strong></Tag>;
}
function Native({kos,href,children}){
 if(typeof href!=='string'||!/^\/[a-z0-9][^\s]*$/i.test(href)||href.startsWith('//')||href.includes('\\')||!kos||!pathAllowed(kos,href.split(/[?#]/)[0]))return null;
 return <Link className={s.action} href={href}>{children}<span aria-hidden="true">›</span></Link>;
}
function Hero({type,title,value,prior,priorTitle,history=[],onClick}){
 const previous=n(prior), current=n(value);
 const change=previous>0&&current!=null?(current-previous)/previous:null;
 const ys=history.map(n);
 const span=ys.filter(x=>x!=null);
 const lo=Math.min(...span),hi=Math.max(...span);
 let path='',started=false;
 ys.forEach((y,i)=>{if(y==null){started=false;return;}path+=(started?' L':' M')+(i*108/Math.max(ys.length-1,1))+','+(29-(y-lo)*23/(hi-lo||1));started=true;});
 const Tag=onClick?'button':'div';
 return <Tag className={s.hero} {...(onClick?{onClick,type:'button'}:{})}>
  <span className={s.icon}><Icon type={type}/></span><span className={s.heroText}><small>{title}</small><strong data-sign={signed(value)}>{amount(value)}</strong>
    {change!=null&&priorTitle&&<span><b data-sign={signed(change)}>{change>0?'↑ +':change<0?'↓ ':''}{num.format(change*100)}%</b> vs {priorTitle}</span>}</span>
  {span.length>1&&<svg viewBox="0 0 110 34" className={s.spark} aria-hidden="true"><path d={path} fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"/></svg>}
 </Tag>;
}
function Trend({title,series=[],metric,read,onDetail,bars=false,caption}){
 const points=series.map(x=>({month:String(x.month??x.from??'').slice(0,7),value:n(read?read(x):x[metric])})).filter(x=>/^\d{4}-(?:0[1-9]|1[0-2])$/.test(x.month)).slice(-6);
 const values=points.map(x=>x.value).filter(x=>x!=null);
 if(!values.length)return <Panel title={title}><Note>Belum ada deret historis dengan cakupan yang sama.</Note></Panel>;
 const low=Math.min(0,...values),top=Math.max(0,...values);
 const y=v=>108-(v-low)*93/(top-low||1),x=i=>42+(i+.5)*310/points.length;
 let path='',started=false;
 points.forEach((p,i)=>{if(p.value==null){started=false;return;}path+=(started?' L':' M')+x(i)+','+y(p.value);started=true;});
 const clickable=Boolean(metric&&onDetail);
 return <Panel title={title} caption={caption}><div className={s.chart}><svg viewBox="0 0 360 118" preserveAspectRatio="none" aria-hidden="true">
   {[15,45,77,108].map((z,i)=><g key={z}><line x1="42" x2="352" y1={z} y2={z}/>{(i===0||i===3)&&<text x="38" y={z+4} textAnchor="end">{compact.format(i===0?top:low)}</text>}</g>)}
   <line className={s.zero} x1="42" x2="352" y1={y(0)} y2={y(0)}/>
   {bars?points.map((p,i)=>p.value==null?null:<rect key={p.month} x={x(i)-17} width="34" y={p.value===0?y(0)-1:Math.min(y(p.value),y(0))} height={Math.max(2,Math.abs(y(p.value)-y(0)))} rx="3" data-sign={signed(p.value)}/>):<>
     <path d={path} className={s.line}/>{points.map((p,i)=>p.value==null?null:<circle key={p.month} cx={x(i)} cy={y(p.value)} r="3.4"/>)}
   </>}
 </svg><div className={s.axis} style={{gridTemplateColumns:'repeat('+points.length+',minmax(0,1fr))'}}>
  {points.map(p=>{const title=p.month+' · '+amount(p.value), text=monthFmt.format(new Date(p.month+'-01T00:00:00Z'));return clickable?
   <button key={p.month} type="button" title={title} aria-label={title} onClick={()=>onDetail(metric,p.month)}>{text}</button>:<span key={p.month} title={title} aria-label={title}>{text}</span>;})}
 </div></div></Panel>;
}
function Mix({title,rows,total,onPick,missing,caption}){
 const set=Array.isArray(rows)?rows.filter(r=>n(r.amount)>0):[];
 const numeric=n(total);
 const positive=set.length>0&&numeric>0;
 let pos=0;
 const stops=positive?set.map((r,i)=>{const pct=n(r.amount)*100/numeric;const a=pos;pos+=pct;return colors[i%colors.length]+' '+a+'% '+pos+'%';}):[];
 return <Panel title={title} caption={caption}>{positive?<div className={s.mix}>
  <div className={s.donut} aria-hidden="true" style={{background:'conic-gradient('+stops.join(',')+')'}}><span><strong>{compact.format(numeric)}</strong><small>Total</small></span></div>
  <div>{set.map((r,i)=><Row key={r.code??r.key??i} title={r.name??r.label} dot={colors[i%colors.length]} value={unit(n(r.amount)*100/numeric,'%')} details={amount(r.amount)} onClick={onPick?()=>onPick(r):undefined}/>)}</div>
 </div>:<Note>{missing||'Komposisi belum tersedia.'}</Note>}</Panel>;
}
export function reconciledCashRows(balance,ending){
 const tall=Array.isArray(balance)?balance.filter(x=>x.cls==='kas'):[];
 const e=n(ending);
 return e!=null&&tall.length>0&&tall.every(r=>n(r.amount)!=null&&n(r.amount)>=0)&&Math.abs(sumKnown(tall)-e)<.01?tall:null;
}
function Bank({data,kos,tab,onDetail,onView}){
 const c=data.current??{}, p=data.prior??{}, series=Array.isArray(data.series)?data.series:[];
 const cashRows=reconciledCashRows(data.statements?.balance,c.cash);
 const open=row=>onDetail?.('statement_account',undefined,{account:String(row.code),accountName:row.name,scope:'balance',value:row.amount});
 return <>
  <Hero type="bank" title="Saldo Kas & Bank" value={c.cash} prior={p.cash} priorTitle={data.priorTitle} history={series.map(x=>x.cash)} onClick={()=>onDetail?.('cash')}/>
  {(tab==='overview'||tab==='accounts')&&<Mix title="Komposisi Saldo" rows={cashRows} total={c.cash} onPick={open}
    missing="Uraian rekening tidak ditampilkan bila saldo per akun tidak tersedia, tidak cocok dengan total jurnal, atau memuat saldo negatif."/>}
  {tab==='overview'&&<><Panel title="Mutasi Kas" caption={data.periodTitle}>
   <Row title="Penerimaan" value={amount(c.cash_in)} onClick={()=>onDetail?.('cash_in')}/>
   <Row title="Pengeluaran" value={amount(valid(c.cash_out)?-n(c.cash_out):null)} onClick={()=>onDetail?.('cash_out')}/>
   <Row title="Perubahan Kas Bersih" value={amount(c.net_cash_change)} onClick={()=>onDetail?.('net_cash_change')} emph/>
   <Note>Mutasi internal antarkas/bank tidak dihitung sebagai arus eksternal.</Note>
  </Panel><Trend title="Tren Perubahan Kas Bersih" metric="net_cash_change" bars {...{series,onDetail}}/></>}
  {tab==='accounts'&&<><Trend title="Tren Saldo Kas & Bank" metric="cash" {...{series,onDetail}}/><Native kos={kos} href="/kas">Buka Kas untuk transfer dan mutasi akun</Native></>}
  {tab==='reconciliation'&&<Panel title="Rekonsiliasi Bank"><Note>Cocokkan saldo buku dan mutasi rekening. Status bank hanya dapat diperiksa pada fitur rekonsiliasi.</Note><button className={s.action} type="button" onClick={()=>onView?.('reconcile')}>Buka Rekonsiliasi Bank</button></Panel>}
  {tab==='overview'&&<div className={s.actions}><Native kos={kos} href="/kas">Kelola Kas</Native>{onView&&<button className={s.action} type="button" onClick={()=>onView('flow')}>Lihat Arus Kas <span aria-hidden="true">›</span></button>}</div>}
 </>;
}

const agingTone={not_due:'#168a44',overdue_1_7:'#c49418',overdue_8_30:'#c76d24',overdue_over_30:'#c23f3e',undated:'#576d64',overdue:'#c23f3e',next_7:'#c76d24',next_8_30:'#b39125',over_30:'#168a44'};
const order={receivable:['not_due','overdue_1_7','overdue_8_30','overdue_over_30','undated'],payable:['overdue','next_7','next_8_30','over_30','undated']};
function grouped(report,type){
 const byKey=new Map((Array.isArray(report?.buckets)?report.buckets:[]).map(x=>[String(x.key),x]));
 return [...order[type].filter(k=>byKey.has(k)),...[...byKey.keys()].filter(k=>!order[type].includes(k))].map(k=>({...byKey.get(k),name:agingLabels[k]??'Kategori lain'}));
}
function AgingTable({type,report,kos,asOf,sourceDate}){
 const rows=grouped(report,type);
 const total=sumKnown(rows);
 const partial=!['ok','ready','available','complete','limited'].includes(String(report?.status??''))||!rows.length;
 const dated=date(asOf)||date(sourceDate);
 return <Panel title={type==='receivable'?'Umur Piutang (Aging)':'Jadwal Jatuh Tempo'} caption={dated?'Posisi '+dated:undefined}>
   {partial?<Note>{({current_snapshot_only:'Aging hanya tersedia untuk posisi terkini, bukan tanggal historis.',branch_allocation_unavailable:'Jadwal dokumen belum dapat dialokasikan dengan andal per cabang.',source_unavailable:'Sumber dokumen belum tersedia untuk jenis bisnis atau hak akses ini.'}[report?.reason])||report?.message||'Dokumen aging yang cocok dengan tanggal dan cakupan ini belum tersedia.'}</Note>:<>
    {rows.map(row=><Row key={row.key} dot={agingTone[row.key]} title={row.name} value={amount(row.amount)}
      details={[valid(row.documents)?num.format(n(row.documents))+' dokumen':null,total>0&&n(row.amount)>=0?unit(n(row.amount)/total*100,'%'):null].filter(Boolean).join(' · ')}/>)}
    <Row title="Total dokumen tercakup" value={amount(total)} emph/>
    {report?.status==='limited'&&<Note warn>Aging mencakup sumber dokumen yang tersedia, bukan seluruh pos jurnal.</Note>}
   </>}
   <Native kos={kos} href={report?.href}>Buka rincian dokumen sumber</Native>
 </Panel>;
}
function scheduleRows(model){return Array.isArray(model?.days)?model.days.filter(d=>valid(d.receivable)||valid(d.payable)):[];}
function Schedule({model,kind,kos,report}){
 const days=scheduleRows(model);
 const column=kind==='receivable'?'receivable':'payable';
 const list=days.filter(x=>n(x[column])>0).sort((a,b)=>String(a.date).localeCompare(String(b.date)));
 return <Panel title={kind==='receivable'?'Jadwal Tagihan':'Jadwal Pembayaran'} caption="Hanya tanggal pada dokumen sumber dengan jadwal yang tersedia.">
  {list.length>0?<><div className={s.tableList}>{list.slice(0,30).map((x,i)=><Row key={(x.date??'')+i} title={date(x.date)||'Tanggal tidak diketahui'} value={amount(x[column])}/>)}</div>
   {list.length>30&&<Note>Menampilkan 30 tanggal pertama. Buka rincian dokumen untuk daftar lainnya.</Note>}
  </>:<Note>Belum ada tanggal transaksi yang cocok dengan cakupan ini.</Note>}
  {n(model?.[column==='receivable'?'ar_without_due_date':'ap_without_due_date'])>0&&<Row title="Tanpa tanggal tempo (tidak dijadwalkan)" value={amount(model[column==='receivable'?'ar_without_due_date':'ap_without_due_date'])}/>}
  {n(model?.[column==='receivable'?'ar_overdue_excluded':'ap_overdue_excluded'])>0&&<Row title="Lewat jatuh tempo (di luar jadwal)" value={amount(model[column==='receivable'?'ar_overdue_excluded':'ap_overdue_excluded'])}/>}
  <Native kos={kos} href={report?.href}>Lihat transaksi sumber</Native>
 </Panel>;
}
function Trade({type,data,aging,metrics,kos,tab,onDetail}){
 const ar=type==='receivable', code=ar?'trade_ar':'trade_ap', report=ar?aging?.receivables:aging?.payables;
 const series=Array.isArray(metrics?.series)?metrics.series:[];
 const read=x=>x[code]??x.balances?.closing?.[code];
 const value=metrics?.balances?.closing?.[code], prior=metrics?.prior?.balances?.closing?.[code];
 const detail=ar?'capital_trade_ar':'capital_trade_ap';
 return <>
  <Hero type={type} title={ar?'Total Piutang Usaha':'Total Utang Usaha'} value={value} prior={prior} priorTitle={data.priorTitle} history={series.map(read)} onClick={()=>onDetail?.(detail)}/>
  {(tab==='overview'||tab==='aging')&&<AgingTable type={type} report={report} kos={kos} asOf={aging?.as_of} sourceDate={aging?.source_date}/>}
  {tab==='source'&&<Schedule model={aging?.schedule} kind={type} kos={kos} report={report}/>}
  {(tab==='analysis'||tab==='overview')&&<Trend title={ar?'Tren Saldo Piutang':'Tren Saldo Utang'} metric={detail} {...{series,read,onDetail}} bars={ar}
    caption="Saldo akun usaha; umur dokumen bergantung pada sumber transaksi."/>}
  {tab==='overview'&&<Native kos={kos} href={report?.href}>{ar?'Tindak Lanjut Penagihan':'Tindak Lanjut Pembayaran'}</Native>}
  {(tab==='overview'||tab==='analysis')&&<Note>Angka jurnal dan total umur dokumen tidak selalu sama: yang satu mencatat saldo akun usaha, yang lain hanya dokumen dalam cakupan sumber.</Note>}
 </>;
}
const ratios=[['current_ratio','Current Ratio','assets'],['quick_ratio','Quick Ratio','assets'],['cash_ratio','Cash Ratio','cash'],['working_capital_turnover','Working Capital Turnover','working_capital']];
const cycles=[
 ['dio','DIO','Hari Persediaan','cogs','Persediaan rata-rata ÷ HPP × hari periode.'],
 ['dso','DSO','Hari Penagihan','revenue','Piutang usaha rata-rata ÷ penjualan kredit bersih × hari periode.'],
 ['dpo','DPO','Hari Pembayaran','current_liabilities','Utang usaha rata-rata ÷ pembelian kredit persediaan bersih × hari periode.']
];
function Cycle({metrics,onDetail,expanded=false}){
 const values=metrics?.metrics??{};
 const reason=metrics?.reasons??{};
 const x=cycles.map(([k])=>n(values[k]));
 const total=x.every(v=>v!=null&&v>=0)?x.reduce((t,v)=>t+v,0):null;
 return <Panel title="Siklus Konversi Kas (CCC)" caption={valid(metrics?.days)?'Periode '+unit(metrics.days,' hari'):undefined}>
  <div className={s.cycleHeadline}><span>{unit(values.ccc,' hari')}</span></div>
  {total>0&&<div className={s.segments} aria-hidden="true">{x.map((n,i)=><i key={i} style={{width:n*100/total+'%',background:colors[i===2?3:i]}}/>)}</div>}
  <div className={s.cycleGrid}>{cycles.map(([k,abbr,title,detail])=><button key={k} type="button" onClick={()=>onDetail?.(k)} title={title}>
    <span>{abbr}</span><strong>{unit(values[k],' hari')}</strong></button>)}</div>
  <Note>{reason.ccc||'CCC = DIO + DSO − DPO. DPO ditampilkan sebagai durasi positif; pengurangan hanya berlaku dalam rumus.'}</Note>
  {expanded&&cycles.map(([k,abbr,title,key,definition])=><Row key={k} title={abbr+' · '+title} value={unit(values[k],' hari')}
    details={reason[k]||definition} onClick={()=>onDetail?.(k)}/>)}
  {expanded&&<><Row title="Penjualan Kredit Bersih" value={amount(metrics?.flows?.net_credit_sales)} onClick={()=>onDetail?.('capital_credit_sales')}/>
    <Row title="Pembelian Kredit Persediaan Bersih" value={amount(metrics?.flows?.net_credit_inventory_purchases)} onClick={()=>onDetail?.('capital_credit_purchases')}/></>}
 </Panel>;
}
function Working({data,metrics,tab,onDetail}){
 const v=metrics?.metrics??{}, closing=metrics?.balances?.closing??{};
 const comps=[['current_assets','Aset Lancar'],['current_liabilities','Liabilitas Lancar'],['working_capital','Modal Kerja']];
 return <>
  <Hero type="working" title="Modal Kerja Bersih" value={v.working_capital} prior={metrics?.prior?.metrics?.working_capital} priorTitle={data.priorTitle} history={[]} onClick={()=>onDetail?.('working_capital')}/>
  {(tab==='overview'||tab==='components')&&<div className={s.summary}>{comps.map(([k,title],i)=><button type="button" data-tint={i===1?'warm':undefined} key={k} onClick={()=>onDetail?.(k==='current_assets'?'capital_assets':k==='current_liabilities'?'capital_liabilities':k)}><span>{title}</span><strong>{amount(k==='working_capital'?v[k]:closing[k])}</strong></button>)}</div>}
  {tab==='components'&&<Panel title="Komponen Modal Kerja" caption="Aset lancar dikurangi liabilitas lancar.">
    {[['inventory','Persediaan','capital_inventory'],['quick_assets','Aset Cepat','capital_quick_assets'],['trade_ar','Piutang Usaha','capital_trade_ar'],['trade_ap','Utang Usaha','capital_trade_ap']].map(([k,title,source])=><Row key={k} title={title} value={amount(closing[k])} onClick={()=>onDetail?.(source)}/>)}
    <Note>Perbandingan memakai klasifikasi akun yang sama; tidak menggunakan rata-rata dari laporan lain.</Note>
  </Panel>}
  {(tab==='overview'||tab==='analysis')&&<Panel title="Rasio Modal Kerja">
    {ratios.map(([k,title,source])=><Row key={k} title={title} value={unit(v[k],'×')} details={metrics?.reasons?.[k]} onClick={()=>onDetail?.(k)}/>)}
    {tab==='analysis'&&<Note>Untuk optimasi, tinjau umur piutang, jatuh tempo utang, dan kecepatan stok bersama-sama. Rasio tidak diberi skor tanpa tolok ukur usaha yang jelas.</Note>}
  </Panel>}
  {(tab==='overview'||tab==='cycle')&&<Cycle {...{metrics,onDetail}} expanded={tab==='cycle'}/>}
 </>;
}
export function FinanceCapitalViews({view,data={},metrics,aging,kos,onDetail,onView}){
 const [tabByView,setTab]=useState({});
 if(view==='cycle')return <div className={s.screen}><Cycle {...{metrics,onDetail}} expanded/></div>;
 const tabs=tabMap[view];
 if(!tabs)return null;
 const tab=tabByView[view]??'overview';
 const shared={data,metrics,aging,kos,onDetail,onView,tab};
 const Component=view==='bank'?Bank:view==='working'?Working:Trade;
 return <div className={s.screen}>
  <div role="group" aria-label="Tampilan laporan" className={s.tabs}>{tabs.map(([key,title])=><button type="button" key={key} aria-pressed={tab===key} onClick={()=>setTab(v=>({...v,[view]:key}))}>{title}</button>)}</div>
  <Component {...shared} type={view}/>
 </div>;
}
