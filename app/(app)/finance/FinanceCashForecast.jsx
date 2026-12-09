'use client';
import {useState} from 'react';
import Link from 'next/link';
import {tgl} from '@/lib/format';
import {pathAllowed} from '@/lib/business';
import {capitalMetric,projectedCash,SCENARIOS} from '@/lib/finance-capital.mjs';
import s from './FinanceCashCapital.module.css';
const rp=v=>capitalMetric('cash',v);
const maxDays=30;
const positions=[0,7,14,21,30];
function at(d,days){
 const t=new Date(d+'T00:00:00Z');t.setUTCDate(t.getUTCDate()+days);
 return Number.isNaN(t.getTime())?'':t.toISOString().slice(0,10);
}
export function FinanceCashForecast({data,aging,kos,branch,from,to,onView,onToday}){
 const [input,setInput]=useState({kind:'payment',from:'',to:'',amount:''});
 const [applied,setApplied]=useState(null),[active,setActive]=useState(null),[buffer,setBuffer]=useState('');
 const start=data?.current?.cash;
 const projection=projectedCash(start,to,aging,applied);
 const [min,final]=projection.ready?[projection.minimum,projection.baseline.at(-1)?.closing]:[null,null];
 const plot=projection.ready&&projection.complete;
 const chartSeries=plot?[projection.baseline.map(x=>x.closing),projection.baseline.map(x=>x.withoutCollections),...(projection.changed?[projection.changed.map(x=>x.closing)]:[])]:[];
 const palette=['#168347','#d98233','#6459c7'];
 const all=[0,...chartSeries.flat()],lo=Math.min(...all),hi=Math.max(...all),span=hi-lo||1;
 const x=i=>14+(i/maxDays)*372,y=v=>12+(hi-v)/span*95;
 const activeLine=plot&&active!=null?projection.baseline[active]:null;
 const pickable=projection.ready?projection.options.filter(o=>input.kind==='payment'?o.payment>0:o.receipt>0):[];
 const canSimulate=projection.ready&&(input.kind==='inventory'||pickable.length>0);
 const excluded=aging?.schedule??{};
 const canLink=href=>typeof href==='string'&&href.startsWith('/')&&!href.startsWith('//')&&pathAllowed(kos,href.split('?')[0]);
 function setScenario(e){
  e.preventDefault();if(!canSimulate)return;
  const amount=Number(String(input.amount).trim().replace(',','.'));
  setApplied({...input,amount});
 }
 return <div className={s.stack}>
  <section className={s.panel}><h3>Forecast Arus Kas · 30 hari</h3>
   <p>Saldo jurnal terakhir ditambah jadwal piutang dan dikurangi jadwal utang yang memiliki tanggal. Penerimaan belum pasti; gaji, pajak, pinjaman, dan komitmen lain tidak termasuk kecuali tercatat pada sumber jadwal ini.</p>
   {!projection.ready?<p className={s.notice}>{projection.reason} {onToday&&<button type="button" onClick={onToday}>Pilih tanggal hari ini</button>}</p>:<>
    <div className={s.forecastCards}><div><span>Saldo awal menurut jurnal</span><b>{rp(start)}</b></div>
     <div><span>Saldo terendah proyeksi</span><b>{plot?rp(min):'—'}</b></div><div><span>Saldo pada hari ke-30</span><b>{plot?rp(final):'—'}</b></div></div>
    {!plot&&<p className={s.notice}>Jadwal tersedia sebagian. Saldo proyeksi tidak ditampilkan karena salah satu sisi belum dapat dipastikan.</p>}
    {plot&&<>
     <div className={s.plot} aria-label="Grafik saldo proyeksi">
      <svg viewBox="0 0 400 120" preserveAspectRatio="none" aria-hidden="true">
       {[lo,lo+span/4,lo+span/2,hi-span/4,hi].map((t,i)=><line key={i} x1="14" x2="386" y1={y(t)} y2={y(t)} stroke={t===0?'#a8bdb2':'#e0ece5'}/>)}
       {chartSeries.map((line,i)=><polyline key={i} points={line.map((v,j)=>x(j)+','+y(v)).join(' ')} stroke={palette[i]} fill="none" strokeWidth={i===0?2.4:1.8} strokeDasharray={i===1?'5 3':undefined} vectorEffect="non-scaling-stroke"/>)}
       {activeLine&&<circle cx={x(active)} cy={y(activeLine.closing)} r="4" fill={palette[0]}/>}
      </svg>
      <div className={s.plotButtons}>{positions.map(i=><button type="button" key={i} aria-pressed={active===i} onClick={()=>setActive(i)}>{i===0?'Hari ini':i+' h'}</button>)}</div>
     </div>
     <div className={s.legend} aria-label="Keterangan garis">
      {(projection.changed?['Jadwal tercatat','Jika tak ada pencairan piutang','Skenario']:['Jadwal tercatat','Jika tak ada pencairan piutang']).map((txt,i)=><span key={txt}><i style={{background:palette[i]}}/>{txt}</span>)}
     </div>
     {activeLine&&<p className={s.notice}>{tgl(activeLine.date)} · Penerimaan jatuh tempo {rp(activeLine.inflow)} · Pembayaran {rp(activeLine.outflow)} · Saldo proyeksi {rp(activeLine.closing)}</p>}
     {projection.noCollectionMinimum<0&&<p className={s.note}>Tanpa penerimaan piutang, saldo terendah bisa {rp(projection.noCollectionMinimum)}. Jangan anggap jadwal tagihan sebagai uang yang pasti masuk.</p>}
     <label className={s.buffer}>Patokan saldo minimum (opsional)<input type="number" min="0" step="1" inputMode="numeric" placeholder="Masukkan buffer kas" value={buffer} onChange={e=>setBuffer(e.target.value)}/></label>
     {buffer!==''&&Number(buffer)>=0&&<p className={s.notice}>{min<Number(buffer)?'Proyeksi turun di bawah buffer yang Anda masukkan.':min>Number(buffer)?'Proyeksi di atas buffer yang Anda masukkan. Ini bukan dana bebas; cek komitmen lain sebelum mengalokasikan.':'Saldo terendah sama dengan buffer yang Anda masukkan.'}</p>}
    </>}
    {(Number(excluded.ar_overdue_excluded)>0||Number(excluded.ap_overdue_excluded)>0||Number(excluded.ar_without_due_date)>0||Number(excluded.ap_without_due_date)>0)&&
      <p className={s.note}>Dokumen yang sudah lewat tempo atau tanpa tanggal tidak dimasukkan otomatis. Periksa daftar piutang dan utang untuk menjadwalkannya.</p>}
    <div className={s.actions}><button type="button" onClick={()=>onView('receivable')}>Lihat aging piutang</button><button type="button" onClick={()=>onView('payable')}>Lihat jadwal utang</button></div>
   </>}
  </section>
  <section className={s.panel}><h3>Simulasi kebijakan kas</h3><p>Hanya simulasi di layar. Tidak membuat transaksi, pembayaran, perubahan termin, atau jurnal.</p>
   {!projection.ready?<p className={s.notice}>Pilih saldo dan jadwal terkini untuk menggunakan skenario ini.</p>:<form className={s.edit} onSubmit={setScenario}>
    <label>Skenario<select value={input.kind} onChange={e=>{setInput({...input,kind:e.target.value,from:'',to:''});setApplied(null);}}>{SCENARIOS.map(([k,l])=><option key={k} value={k}>{l}</option>)}</select></label>
    {input.kind!=='inventory'&&<label>{input.kind==='payment'?'Jadwal pembayaran asal':'Jadwal penerimaan asal'}<select value={input.from} required onChange={e=>setInput({...input,from:e.target.value})}><option value="">Pilih jadwal</option>
     {pickable.map(x=><option key={x.date} value={x.date}>{tgl(x.date)} · {rp(input.kind==='payment'?x.payment:x.receipt)}</option>)}</select></label>}
    {!canSimulate&&<p className={s.notice}>Tidak ada jadwal yang dapat dipindah. Pilih skenario pembelian persediaan atau lihat jadwal di sumbernya.</p>}
    <label>Jumlah rupiah<input type="number" inputMode="decimal" min=".01" step=".01" value={input.amount} required onChange={e=>setInput({...input,amount:e.target.value})}/></label>
    <label>Tanggal skenario<input type="date" min={to} max={at(to,input.kind==='inventory'?30:395)} value={input.to} required onChange={e=>setInput({...input,to:e.target.value})}/></label>
    <div className={s.actions}><button type="submit" disabled={!canSimulate}>Hitung simulasi</button>{applied&&<button type="button" onClick={()=>setApplied(null)}>Hapus simulasi</button>}</div>
    {projection.scenarioError&&<p className={s.notice} role="alert">{projection.scenarioError}</p>}
    {projection.changed&&<p className={s.notice}>Dampak pada hari ke-30: <b>{rp(projection.changed.at(-1).closing-final)}</b> dibanding jadwal awal.{projection.complete?'':' Dampak skenario saja; saldo keseluruhan belum tersedia.'}</p>}
   </form>}
   {!branch&&canLink(aging?.receivables?.href)&&<div className={s.actions}><Link href={aging.receivables.href}>Buka sumber penagihan</Link></div>}
  </section>
 </div>;
}
