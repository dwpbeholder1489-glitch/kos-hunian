'use client';
import {useEffect,useId,useState} from 'react';
import Link from 'next/link';
import {Sheet} from '@/components/ui';
import {supabase} from '@/lib/supabase';
import {pathAllowed} from '@/lib/business';
import {bulan,monthEnd,tgl} from '@/lib/format';
import {SRC,srcHref} from '@/lib/journalSource';
import css from './FinanceRevenue.module.css';

const VIEWS=[['product','Produk'],['category','Kategori'],['branch','Cabang']];
const DESC={
  unassigned_receipt:'Termasuk nota dengan diskon, PPN retur, atau nilai sumber yang belum bisa dipadankan tanpa perkiraan.',
  unassigned_other:'Jurnal pendapatan usaha tanpa tautan ke produk.',unknown_category:'Produk belum punya kategori pada master saat ini.',
  unknown_branch:'Jurnal ini tidak punya lokasi asal yang bisa ditelusuri.',correction:'Koreksi tercatat pada tanggal jurnal dan tidak dialokasikan ulang.',
  manual:'Jurnal manual tidak berisi rincian produk, tetapi tetap masuk total aktual.',
};
const rupiah=new Intl.NumberFormat('id-ID',{style:'currency',currency:'IDR',minimumFractionDigits:0,maximumFractionDigits:2});
const currency=value=>value==null||!Number.isFinite(Number(value))?'—':rupiah.format(Number(value));
const qty=value=>Number(value||0).toLocaleString('id-ID');
const num=value=>Number.isFinite(Number(value))?Number(value):0;
const isUuid=value=>typeof value==='string'&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value);

function useRevenueRpc(name,args,key) {
  const [value,setValue]=useState(null);
  useEffect(()=>{
    let active=true;
    const ctrl=new AbortController();
    supabase.rpc(name,args).abortSignal(ctrl.signal).then(({data,error})=>{
      if(active)setValue({key,data,error:error?.message || (!data ? 'Jawaban PRASARA tidak lengkap.' : '')});
    }).catch(()=>{
      if(active)setValue({key,error:'Tidak dapat terhubung ke PRASARA.'});
    });
    return()=>{active=false;ctrl.abort();};
  // key encodes every parameter, including business, scope, group and pagination.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  },[name,key]);
  return value?.key===key?value:null;
}

function RevenueTrend({points,canOpen,onPoint,monthly=false}) {
  const id=useId().replaceAll(':','');
  const [chosen,setChosen]=useState('');
  const series=Array.isArray(points)?points.filter(x=>typeof x.date==='string'&&Number.isFinite(Date.parse(x.date))&&x.amount!=null):[];
  if(!series.length||(!canOpen&&series.length<2))return null;
  const showDate=date=>monthly?bulan(date.slice(0,7)):tgl(date);
  const selected=series.find(x=>x.date===chosen)||series.at(-1);
  const domain=series.map(x=>Date.parse(x.date)),amounts=series.map(x=>num(x.amount));
  const min=Math.min(0,...amounts),max=Math.max(0,...amounts);
  const ts=Math.min(...domain),te=Math.max(...domain), span=Math.max(1,max-min), spanDate=Math.max(1,te-ts);
  const coords=series.map((p,i)=>[11+(domain[i]-ts)/spanDate*298, 66-(num(p.amount)-min)/span*58]);
  const line=coords.map(x=>x.join(',')).join(' '),zero=66-(0-min)/span*58;
  const activeIndex=series.indexOf(selected);
  return <div className={css.trend}>
    <span>Tren pendapatan terposting</span>
    {points.length>1&&<><svg viewBox="0 0 320 72" role="img" aria-label={'Tren pendapatan '+showDate(series[0].date)+' sampai '+showDate(series.at(-1).date)}>
      <defs><linearGradient id={'trend'+id} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#28c985" stopOpacity=".24"/><stop offset="1" stopColor="#28c985" stopOpacity="0"/></linearGradient></defs>
      <line x1="11" y1={zero} x2="309" y2={zero} stroke="#c6e8d7" strokeWidth="1" strokeDasharray="4 4"/>
      <polygon points={coords[0][0]+','+zero+' '+line+' '+coords.at(-1)[0]+','+zero} fill={'url(#trend'+id+')'}/>
      <polyline points={line} fill="none" stroke="#07845a" strokeWidth="2.5" strokeLinejoin="round" vectorEffect="non-scaling-stroke"/>
      <circle cx={coords[activeIndex][0]} cy={coords[activeIndex][1]} r="3.5" fill="#07845a"/>
      {canOpen&&coords.map(([x,y],i)=><circle key={series[i].date} className={css.dotTarget} cx={x} cy={y} r="9" fill="transparent" onClick={()=>setChosen(series[i].date)} />)}
    </svg>
    <small><time>{showDate(series[0].date)}</time><time>{showDate(series.at(-1).date)}</time></small></>}
    {canOpen&&<div className={css.trendActions}>
      <label htmlFor={'revenue-day'+id} className={css.sr}>Periode jurnal pendapatan</label>
      <select id={'revenue-day'+id} value={selected.date} onChange={e=>setChosen(e.target.value)}>
        {series.map(point=><option key={point.date} value={point.date}>{showDate(point.date)} · {currency(point.amount)}</option>)}
      </select>
      <button type="button" className={css.link} onClick={()=>onPoint(selected)}>{monthly?'Jurnal bulan ini':'Jurnal tanggal ini'} ↗</button>
    </div>}
  </div>;
}

function RowIcon({type}) {
  const glyph=type==='branch'?<path d="M3 20h18M5 20V7l7-4 7 4v13m-10 0v-5h6v5M9 10h1m4 0h1"/>:
    type==='category'?<path d="M3 5h7l2 2h9v12H3zM3 9h18"/>:
    <path d="M3 7l9-4 9 4v10l-9 4-9-4zM3 7l9 4 9-4m-9 4v10M7 5l9 4"/>;
  return <span className={css.rowIcon}><svg viewBox="0 0 24 24" aria-hidden="true" width="19" height="19" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" fill="none">{glyph}</svg></span>;
}

export function FinanceRevenue(props) {
  const {kos,kosId,branch,from,to,data,onDetail}=props;
  if(!kosId||!from||!to)return <div className={css.empty} role="status">Pilih periode untuk membuka rincian pendapatan.</div>;
  return <RevenueWorkspace key={[kosId,branch??'',from,to].join(':')} {...{kos,kosId,branch,from,to,data,onDetail}}/>;
}

function RevenueWorkspace({kos,kosId,branch,from,to,data,onDetail}) {
  const [view,setView]=useState('product'),[offset,setOffset]=useState(0),[selected,setSelected]=useState(null),[retry,setRetry]=useState(0);
  const pBranch=branch||data?.branch_id||null;
  const args={p_kos:kosId,p_from:from,p_to:to,p_branch:pBranch,p_group:view};
  const scopeKey=[kosId,pBranch??'',from,to,view,offset,retry].join(':');
  const response=useRevenueRpc('finance_revenue_detail',{...args,p_offset:offset},scopeKey);
  const snapshot=response?.data, rows=Array.isArray(snapshot?.rows)?snapshot.rows:[];
  const activeBranch=snapshot?.branch_id||pBranch;
  const gap=Boolean(activeBranch)&&num(data?.coverage?.income_missing)>0;
  const canShare=!gap&&snapshot?.sharesVerified===true&&num(snapshot.total)>0;
  const scopedBranch=activeBranch ? kos?.locs?.list?.find(l=>l.id===activeBranch)?.name || 'Cabang aktif' : 'Semua cabang';
  const setGroup=tab=>{setView(tab);setOffset(0);setSelected(null);};
  const closeLookup=()=>setSelected(null);
  return <section className={css.workspace} aria-label="Detail Pendapatan">
    <div className={css.heading}>
      <div><span className={css.kicker}>Financial Overview</span><h2>Detail Pendapatan</h2><p>{tgl(from)}{from!==to?' – '+tgl(to):''} · {scopedBranch}</p></div>
      {typeof onDetail==='function'&&<button type="button" className={css.link} onClick={()=>onDetail('revenue')}>Jurnal pendapatan <span aria-hidden="true">↗</span></button>}
    </div>
    <section className={css.summary} aria-label="Total pendapatan">
      <span className={css.totalLabel}>{activeBranch?'Pendapatan yang terpetakan ke cabang':'Pendapatan usaha neto'}</span>
      <strong className={css.amount}>{currency(snapshot?.total??(snapshot&&!gap&&Number(data?.current?.revenue)===0&&data?.current?.revenue!=null?0:null))}</strong>
      <p>Jurnal terposting{snapshot?' · '+qty(snapshot.journalCount)+' jurnal':''}</p>
      <RevenueTrend points={snapshot?.series} canOpen={typeof onDetail==='function'} monthly={snapshot?.grain==='month'}
        onPoint={point=>{
          if(snapshot?.grain!=='month')return onDetail('revenue',point.date,{daily:true,value:point.amount});
          const end=monthEnd(point.date.slice(0,7));
          return onDetail('revenue',point.date,{value:point.amount,range:{from:point.date<from?from:point.date,to:end>to?to:end}});
        }}/>
    </section>
    {gap&&<p className={css.notice}>Ada jurnal bisnis tanpa penanda cabang. Nilai tersebut tidak disertakan di angka cabang ini.</p>}
    <fieldset className={css.views}><legend className={css.sr}>Kelompokkan pendapatan</legend>
      {VIEWS.map(([tab,name])=><button key={tab} type="button" aria-pressed={view===tab} onClick={()=>setGroup(tab)}>{name}</button>)}
    </fieldset>
    {!response&&<div className={css.empty} role="status">Memuat rincian jurnal…</div>}
    {response?.error&&<div className={css.empty} role="alert"><p>{response.error}</p><button type="button" onClick={()=>setRetry(v=>v+1)}>Coba lagi</button></div>}
    {snapshot&&rows.length===0&&<div className={css.empty}>Tidak ada pendapatan usaha atau retur terposting untuk periode dan cakupan ini.</div>}
    {rows.length>0&&<div className={css.card}>
      <div className={css.listHead}><div><h3>Menurut {VIEWS.find(([tab])=>tab===view)?.[1]}</h3><p>{view==='branch'?'Lokasi dari dokumen sumber saat ini, bukan snapshot jurnal.':view==='category'?'Nama kategori mengikuti master produk saat ini.':'Rincian produk yang dapat dicocokkan ke jurnal.'}</p></div><span>{canShare?'Neto / porsi':'Nilai neto'}</span></div>
      <ul>
        {rows.map((r,index)=>{
          const theme=r.attribution!=='attributed'?'muted':['emerald','aqua','gold'][index%3];
          const share=canShare?Math.max(0,Math.min(100,num(r.amount)/num(snapshot.total)*100)):null;
          return <li key={r.key}><button className={css.row} data-tone={theme} type="button" onClick={()=>setSelected(r)} aria-label={'Lihat sumber '+r.label}>
            <RowIcon type={view}/>
            <span className={css.rowMain}><b>{r.label}</b><small>{qty(r.journal_count)} jurnal{r.attribution!=='attributed'?' · perlu ditelusuri':''}</small>
              {share!=null&&<span className={css.track} aria-hidden="true"><span style={{width:share+'%'}}/></span>}
            </span>
            <span className={css.rowEnd}><span className={css.rowValue}>{currency(r.amount)}<span aria-hidden="true">›</span></span>{share!=null&&<small>{new Intl.NumberFormat('id-ID',{maximumFractionDigits:1}).format(share)}% dari total</small>}</span>
          </button></li>;
        })}
      </ul>
      {(offset>0||snapshot.next_offset!=null)&&<div className={css.pagination}>
        <button type="button" disabled={offset===0} onClick={()=>setOffset(n=>Math.max(0,n-30))}>‹ Sebelumnya</button>
        <span>Halaman {Math.floor(offset/30)+1}</span>
        <button type="button" disabled={snapshot.next_offset==null} onClick={()=>setOffset(snapshot.next_offset)}>Berikutnya ›</button>
      </div>}
    </div>}
    {snapshot&&(num(snapshot.unattributedJournals)>0||num(snapshot.adjustmentJournals)>0)&&<div className={css.notice}>
      {num(snapshot.unattributedJournals)>0&&<p><b>Belum teratribusi: {currency(snapshot.unattributed)}</b> · {qty(snapshot.unattributedJournals)} jurnal. Tetap dihitung pada total di atas, tanpa ditebak pembagiannya.</p>}
      {view==='branch'&&num(snapshot.adjustmentJournals)>0&&<p>Koreksi atau jurnal manual dalam cakupan: {currency(snapshot.adjustments)} · {qty(snapshot.adjustmentJournals)} jurnal.</p>}
    </div>}
    <small className={css.note}>Hanya transaksi dari jurnal terposting. Pendapatan lain tidak termasuk. Baris negatif dapat berasal dari retur atau koreksi. {snapshot&&rows.length>0&&!canShare&&'Porsi tidak ditampilkan bila komposisi belum lengkap atau memuat nilai negatif.'}</small>
    {selected&&<RevenueSources key={selected.key} {...{kos,selected,args}} onClose={closeLookup} onAll={typeof onDetail==='function'?()=>{closeLookup();onDetail('revenue');}:null}/>}
  </section>;
}

function RevenueSources({kos,selected,args,onClose,onAll}) {
  const [offset,setOffset]=useState(0),[retry,setRetry]=useState(0);
  const payload={...args,p_key:selected.key,p_offset:offset};
  const response=useRevenueRpc('finance_revenue_source_rows',payload,JSON.stringify([payload,retry]));
  const result=response?.data;
  return <Sheet title={'Sumber pendapatan · '+selected.label} onClose={onClose} wide>
    <div className={css.source}>
      <p><b>{currency(selected.amount)}</b> · {qty(selected.journal_count)} jurnal</p>
      <p className={css.note}>{DESC[selected.attribution]||'Nilai di bawah adalah kontribusi terhadap kelompok ini, bukan selalu total jurnal.'}</p>
      {!response&&<p role="status">Memuat sumber jurnal…</p>}
      {response?.error&&<p role="alert">{response.error} <button type="button" onClick={()=>setRetry(v=>v+1)}>Coba lagi</button></p>}
      {result&&!(result.rows?.length>0)&&<p>Tidak ada jurnal dalam cakupan ini.</p>}
      <ul>{result?.rows?.map(r=>{
        const path=isUuid(r.source_id)?srcHref(r.source_type,r.source_id,kos?.business_type!=='properti'):null;
        return <li key={r.journal_id}>
          <div><b>{r.number}</b><strong>{currency(r.amount)}</strong></div>
          <small>{[tgl(r.entry_date),r.kind==='koreksi'?'Koreksi':r.kind==='manual'?'Manual':SRC[r.source_type]||'Jurnal'].filter(Boolean).join(' · ')}</small>
          {r.description&&<p>{r.description}</p>}
          {num(r.journal_amount)!==num(r.amount)&&<small>Nilai neto seluruh jurnal: {currency(r.journal_amount)}</small>}
          {path&&pathAllowed(kos,path.split('?')[0])&&<Link href={path}>Buka bukti transaksi ↗</Link>}
        </li>;
      })}</ul>
      {result&&(offset>0||result.next_offset!=null)&&<div className={css.pagination}>
        <button type="button" disabled={offset<=0} onClick={()=>setOffset(n=>Math.max(0,n-25))}>‹ Sebelumnya</button>
        <span>Halaman {Math.floor(offset/25)+1}</span>
        <button type="button" disabled={result.next_offset==null} onClick={()=>setOffset(result.next_offset)}>Berikutnya ›</button>
      </div>}
      {onAll&&<button className={css.link} type="button" onClick={onAll}>Lihat semua jurnal pendapatan ↗</button>}
    </div>
  </Sheet>;
}
