'use client';

import {useEffect,useState} from 'react';
import Link from 'next/link';
import NavIcon from '@/components/NavIcon';
import {canArea,pathAllowed} from '@/lib/business';
import {rp,tgl} from '@/lib/format';
import {supabase} from '@/lib/supabase';
import {followupView} from '@/lib/followup';
import styles from './FinanceFollowUps.module.css';

const allowedNative = {
  piutang_jatuh_tempo: {area:'finance',source:'/kas?tab=kasbon',label:'Buka piutang'},
  tagihan_telat: {area:'rent',source:'/tagihan',label:'Buka tagihan penghuni'},
  utang_jatuh_tempo: {area:'finance',source:'/kas?tab=utang',label:'Buka utang supplier'},
  stok_menipis: {area:'stock',source:'/barang?kondisi=menipis',label:'Periksa stok'},
  stok_minus: {area:'stock',source:'/barang?kondisi=negatif',label:'Periksa stok minus'},
  pembelian_terlambat: {area:'stock',source:'/belanja',label:'Periksa pembelian'},
  harga_bawah_modal: {area:'stock',source:'/barang',label:'Periksa harga'},
  rekonsiliasi_bank: {area:'finance',source:'/pembukuan?tab=bank',label:'Buka rekonsiliasi'},
};

const insightOptions = {
  income_up: {metric:'net_income',action:'Lihat laba bersih',icon:'/laporan-analisis',recommend:'Tinjau akun yang mendorong kenaikan laba sebelum menambah pengeluaran.'},
  loss: {metric:'net_income',action:'Periksa laba rugi',icon:'/laporan-analisis',recommend:'Mulai dari pendapatan, beban pokok, dan beban operasional. Periksa akun penyumbang rugi terbesar.'},
  fcf_negative: {metric:'fcf',action:'Periksa arus kas',icon:'wallet',recommend:'Pisahkan pengeluaran aset dari kebutuhan kas rutin sebelum mengubah rencana belanja.'},
  cash_gap: {metric:'operating_cash',action:'Telusuri kas operasi',icon:'wallet',recommend:'Periksa piutang yang dapat ditagih dan jadwal pembayaran sebelum menambah komitmen kas.'},
  missing_cogs:{metric:'cogs',action:'Periksa HPP terposting',icon:'info'},
  non_operating_income:{metric:'other_income',action:'Telusuri pendapatan lain',icon:'coins'},
  margin_drop:{metric:'gross_margin',action:'Telusuri margin kotor',icon:'edu-progress',recommend:'Bandingkan pendapatan, retur, dan HPP dengan periode pembanding sebelum mengubah harga.'},
  weak_cash_conversion:{metric:'cash_conversion',action:'Telusuri konversi laba',icon:'wallet',recommend:'Bandingkan laba dan kas operasi; periksa piutang serta pola pembayaran yang belum masuk.'},
  liquidity: {metric:'current_ratio',action:'Periksa likuiditas',icon:'/risiko',recommend:'Bandingkan penerimaan yang realistis dengan kewajiban lancar sebelum menetapkan prioritas pembayaran.'},
  budget_over: {action:'Tinjau anggaran',icon:'/anggaran',recommend:'Buka Anggaran dan tinjau kategori yang melampaui target. Pastikan nilai pembanding berasal dari periode dan cakupan yang sama.'},
};
const sections = new Set(['statements','cash','performance','budget','risk','intelligence','accounting']);
const weight = {high:0,warning:1,info:2};
const nativeRank = {tinggi:'high',sedang:'warning',rendah:'info'};
const ranks = {critical:'high',high:'high',danger:'high',bad:'high',warn:'warning',warning:'warning',medium:'warning'};
const openStatus = new Set(['baru','proses']);
const safePath = (kos,href) => Boolean(kos && href && /^\/[a-z-]+(?:\/[a-z_0-9-]+)?(?:\?.*)?$/i.test(href) && pathAllowed(kos,href.split('?')[0]));

function sourceLink(kos,href,label) {
  return safePath(kos,href)?{href,label}:null;
}

export function followupRows(kos,data,insights,receivable) {
  const out=[];
  for(const value of Array.isArray(insights)?insights:[]) {
    if(!value || typeof value.title!=='string' || !value.title.trim())continue;
    const option=insightOptions[value.key]??{};
    const level=ranks[value.severity]??'info';
    out.push({id:'report:'+String(value.key??out.length),title:value.title,detail:value.detail,
      level,icon:option.icon??'/laporan-analisis',scope:'Periode laporan',metric:option.metric,
      section:sections.has(value.target)?value.target:'intelligence',label:option.action??'Lihat analisis',
      recommend:option.recommend??value.detail});
  }

  // The native follow-up dashboard aggregates across the business and is current, not
  // historical. Only accept an explicitly identified business-wide snapshot, and never
  // present it as a branch result, even when a saved location was inferred by the server.
  const branch=Boolean(data?.branch_id||kos?.locs?.locked);
  const rental=kos?.business_type==='properti';
  const isRetail=kos?.business_type==='retail';
  const cashLink=rental?sourceLink(kos,'/tagihan','Buka tagihan penghuni'):
    sourceLink(kos,'/kas?tab=kasbon','Buka kasbon pelanggan');
  const nativeAR=(rental&&canArea(kos,'rent')&&receivable?.source==='invoice')||
    (isRetail&&receivable?.source==='kasbon');
  if(!branch&&nativeAR&&canArea(kos,'finance')&&cashLink&&receivable?.available===true&&receivable.scope==='business'
      && /^\d{4}-\d{2}-\d{2}$/.test(receivable.asof||'')) {
    for(const [key,title,level,note] of [
      ['overdue',rental?'Tagihan penghuni menunggak':'Piutang lewat jatuh tempo','high',rental?
        'Periksa sisa tagihan tiap penghuni di Tagihan dan verifikasi pembayaran yang sudah diterima.':
        'Prioritaskan penagihan piutang yang sudah lewat tempo. Catat penerimaan setelah pembayaran diterima.'],
      ['due_soon',rental?'Tagihan penghuni segera jatuh tempo':'Piutang segera jatuh tempo','warning','Cek jadwal penagihan dalam tiga hari ke depan.'],
    ]) {
      const bucket=receivable[key];
      const amount=Number(bucket?.amount), contacts=Number(bucket?.contacts);
      if(!Number.isFinite(amount)||amount<=0||!Number.isInteger(contacts)||contacts<=0)continue;
      out.push({id:'ar:'+key,title,detail:rp(amount)+' · '+contacts.toLocaleString('id-ID')+(rental?' penghuni':' pelanggan'),
        level,icon:rental?'/tagihan':'/kas',scope:'Kondisi terkini · '+tgl(receivable.asof)+' · semua cabang',recommend:note,link:cashLink});
    }
  }
  const native=data?.followups;
  if(data?.branch_id || kos?.locs?.locked || native?.scope!=='business' || !Array.isArray(native.items))
    return out.sort((a,b)=>weight[a.level]-weight[b.level]);
  for(const item of native.items) {
    const map=item&&allowedNative[item.code];
    const n=Number(item?.count);
    if(!map||(['piutang_jatuh_tempo','tagihan_telat'].includes(item.code)&&nativeAR&&receivable?.available===true)||!openStatus.has(item.status)||!Number.isInteger(n)||n<=0||!canArea(kos,map.area))continue;
    // There is no trustworthy financial subtotal if the native aggregate omits it.
    const requiresTotal=['piutang_jatuh_tempo','utang_jatuh_tempo','tagihan_telat'].includes(item.code);
    const total=item.summary?.total;
    const validTotal=(typeof total==='number'||typeof total==='string'&&total.trim())&&Number.isFinite(Number(total))&&Number(total)>=0;
    const v=followupView({...item,items:[]},()=>false);
    const href=sourceLink(kos,map.source,map.label)??sourceLink(kos,'/tindak-lanjut/'+item.code,'Buka tindak lanjut');
    if(!v||!href)continue;
    out.push({id:'native:'+item.code,title:v.title,detail:requiresTotal&&!validTotal?v.detail:v.reason,
      level:nativeRank[item.priority]??'info',icon:v.icon,scope:'Kondisi terkini · semua cabang',
      link:href,recommend:v.rec?.[0]??v.detail});
  }
  return out.sort((a,b)=>weight[a.level]-weight[b.level]);
}

function QuickSources({kos,branch,hasNative,receivableStatus}) {
  const items=[
    canArea(kos,'finance')&&kos?.business_type==='retail'&&sourceLink(kos,'/kas?tab=kasbon','Piutang & jatuh tempo'),
    canArea(kos,'finance')&&canArea(kos,'rent')&&kos?.business_type==='properti'&&sourceLink(kos,'/tagihan','Tagihan penghuni & tunggakan'),
    canArea(kos,'finance')&&kos?.business_type==='retail'&&sourceLink(kos,'/kas?tab=utang','Utang supplier'),
    canArea(kos,'stock')&&sourceLink(kos,'/barang?kondisi=menipis','Stok menipis'),
    sourceLink(kos,'/risiko','Daftar risiko'),
  ].filter(Boolean);
  // These destinations remain independent operational modules, not evidence in the report.
  return <div className={styles.sources}>
    <p>{branch?'Sumber operasional terpisah. Cakupan cabang laporan ini tidak dibawa ke tautan berikut.':
      hasNative?'Buka sumber untuk memeriksa rincian dan menangani kondisi terkini.':
        'Cek kondisi terkini di sumber operasional. Angka stok dan risiko tetap dibaca di modul masing-masing.'}</p>
    {receivableStatus==='loading'&&<p role="status">Memeriksa piutang terkini…</p>}
    {receivableStatus==='error'&&<p role="status">Ringkasan piutang belum dapat dimuat. Buka sumber tagihan atau kasbon untuk memeriksanya.</p>}
    {!!items.length&&<div>{items.map(({href,label})=><Link href={href} key={href}>{label}<NavIcon name="next" size={12}/></Link>)}</div>}
  </div>;
}

export function FinanceFollowUps({kos,data,insights,onView,onNavigate,onDetail}) {
  const [view,setView]=useState('priority');
  const [ar,setAr]=useState(null);
  const branch=Boolean(data?.branch_id||kos?.locs?.locked);
  const nativeAllowed=kos?.business_type==='retail'&&safePath(kos,'/kas')
    ||kos?.business_type==='properti'&&canArea(kos,'rent')&&safePath(kos,'/tagihan');
  const eligible=Boolean(data&&kos?.id&&nativeAllowed&&!branch&&canArea(kos,'finance'));
  const key=eligible?kos.id:null;
  useEffect(()=>{
    if(!key)return undefined;
    const controller=new AbortController();
    setAr({key,status:'loading'});
    supabase.rpc('finance_receivable_followup',{p_kos:key,p_branch:null}).abortSignal(controller.signal)
      .then(({data,error})=>{
        if(!controller.signal.aborted)setAr({key,status:error?'error':data?.available===true?'ready':'unavailable',data:error?null:data});
      },()=>{if(!controller.signal.aborted)setAr({key,status:'error'});});
    return ()=>controller.abort();
  },[key,data]);
  const arData=key&&ar?.key===key?ar.data:null;
  const rows=followupRows(kos,data,insights,arData);
  const priority=rows.filter(row=>row.level!=='info');
  const visible=view==='priority'?priority:rows;
  const lead=priority[0];
  const center=sourceLink(kos,'/tindak-lanjut','Pusat Tindak Lanjut');

  function set(next) {setView(next);onView?.(next);}
  function renderAction(row) {
    if(row.link)return <Link className={styles.action} href={row.link.href}>{row.link.label}<NavIcon name="next" size={13}/></Link>;
    if(row.metric&&onDetail)return <button type="button" className={styles.action} onClick={()=>onDetail(row.metric)}>{row.label}<NavIcon name="next" size={13}/></button>;
    if(row.section&&onNavigate)return <button type="button" className={styles.action} onClick={()=>onNavigate(row.section)}>{row.label}<NavIcon name="next" size={13}/></button>;
    return null;
  }

  return <section className={styles.panel} aria-label="Tindak lanjut keuangan">
    <header className={styles.header}>
      <span className={styles.icon}><NavIcon name="/tindak-lanjut" size={21}/></span>
      <div><h2>Tindak Lanjut</h2><p>Prioritaskan temuan dan periksa sumbernya.</p></div>
      {center&&<Link className={styles.center} href={center.href}>{center.label}<NavIcon name="next" size={13}/></Link>}
    </header>
    <div className={styles.filters} role="group" aria-label="Filter tindak lanjut">
      <button type="button" aria-pressed={view==='priority'} onClick={()=>set('priority')}>Prioritas <span>{priority.length}</span></button>
      <button type="button" aria-pressed={view==='all'} onClick={()=>set('all')}>Semua <span>{rows.length}</span></button>
    </div>
    {visible.length?<ul className={styles.cards}>{visible.map(row=><li className={styles.card} data-tone={row.level} key={row.id}>
      <span className={styles.cardIcon}><NavIcon name={row.icon} size={20}/></span>
      <div className={styles.cardCopy}>
        <small>{row.scope}</small><strong>{row.title}</strong>{row.detail&&<p>{row.detail}</p>}
      </div>
      {renderAction(row)}
    </li>)}</ul>:<p className={styles.empty}>{view==='priority'?'Belum ada temuan prioritas dari data yang tersedia.':'Belum ada temuan dari data yang tersedia.'}</p>}
    {lead?.recommend&&<aside className={styles.recommend}><NavIcon name="info" size={18}/><div><strong>Rekomendasi</strong><p>{lead.recommend}</p></div></aside>}
    <QuickSources kos={kos} branch={branch} hasNative={rows.some(row=>/^(native|ar):/.test(row.id))} receivableStatus={key&&ar?.key===key?ar.status:undefined}/>
  </section>;
}
