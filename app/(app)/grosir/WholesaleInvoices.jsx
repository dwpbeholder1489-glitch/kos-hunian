'use client';
import { useNavigationState } from '@/components/NavigationBack';
import TransactionWhatsApp from '@/components/TransactionWhatsApp';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import NavIcon from '@/components/NavIcon';
import { Empty, Field, Loading, Sheet, toast } from '@/components/ui';
import { angka, errMsg, monthEnd, parseRp, rp, tgl, today } from '@/lib/format';
import { uid } from '@/lib/retail';
import { supabase } from '@/lib/supabase';
import { makeXlsx } from '@/lib/xlsx';
import { download } from '@/lib/zip';
import styles from './invoices.module.css';

const PAGE_SIZE = 100;
const STATUS = [['all','Semua','/resep'],['open','Belum Lunas','clock'],['paid','Lunas','done']];
const METHOD = { tunai:'Tunai', transfer:'Transfer', kasbon:'Piutang', campuran:'Campuran', nota:'Nota kredit' };
const stateOf = (due) => Number(due) > 0.009 ? 'open' : 'paid';
const labelOf = (due) => stateOf(due) === 'open' ? 'Belum Lunas' : 'Lunas';

export default function WholesaleInvoices({kosId,onClose,onCreate,onChanged,canCreate}) {
  const month = today().slice(0,7);
  const [range,setRange] = useState({from:month+'-01',to:monthEnd(month)});
  const [period,setPeriod] = useNavigationState('grosir/WholesaleInvoices.period', false);
  const [status,setStatus] = useNavigationState('grosir/WholesaleInvoices.status', 'all');
  const [sort,setSort] = useNavigationState('grosir/WholesaleInvoices.sort', 'new');
  const [query,setQuery] = useNavigationState('grosir/WholesaleInvoices.query', '');
  const [offset,setOffset] = useState(0);
  const [selected,setSelected] = useState(null);
  const [result,setResult] = useState(null);
  const [error,setError] = useState('');
  const [loading,setLoading] = useState(true);
  const [refresh,setRefresh] = useState(0);
  const [exporting,setExporting] = useState(false);
  const request = useCallback((start) => supabase.rpc('so_invoices',{
    p_kos:kosId,p_from:range.from,p_to:range.to,p_status:status,p_query:query,p_sort:sort,p_offset:start,
  }),[kosId,range,status,query,sort]);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');
    const timer = setTimeout(async () => {
      const {data,error} = await request(offset).abortSignal(controller.signal);
      if (controller.signal.aborted) return;
      if (error) setError(errMsg(error)); else setResult(data);
      setLoading(false);
    },query ? 220 : 0);
    return () => {clearTimeout(timer);controller.abort();};
  },[request,offset,refresh]);
  const changeStatus = (value) => {setStatus(value);setOffset(0);};
  async function exportFile() {
    setExporting(true);
    try {
      const rows = [];
      for (let start=0;;start+=PAGE_SIZE) {
        const {data,error} = await request(start);
        if (error) throw error;
        rows.push(...data.rows);
        if (data.rows.length<PAGE_SIZE || start+PAGE_SIZE>=data.total) break;
      }
      const workbook = makeXlsx([{name:'Faktur Grosir',
        cols:['Faktur','Surat jalan','Tanggal','Pelanggan','Nilai faktur','Status','Sisa tagihan','Jatuh tempo'],
        types:['t','t','d','t','r','t','r','d'],
        rows:rows.map((r)=>[r.number,r.shipment,r.sale_date,r.customer,r.total,labelOf(r.due),r.due,r.due_date]),
      }]);
      download(workbook,`Faktur-Grosir-${range.from}-${range.to}.xlsx`);
    } catch (error) {toast(errMsg(error));}
    finally {setExporting(false);}
  }
  function refreshInvoices() {setRefresh((n)=>n+1);onChanged?.();}
  if (selected) return <InvoiceDetail key={selected} kosId={kosId} delivery={selected} onClose={()=>{setSelected(null);setRefresh(n=>n+1);}} onChanged={refreshInvoices} />;
  const stats = result?.summary;
  const validRange = range.from && range.to && range.from<=range.to;
  return <Sheet title="Faktur Grosir" subtitle="Kelola faktur penjualan dan piutang pelanggan grosir." icon="/resep" wide onClose={onClose}
    footer={<div className={styles.footer}>
      <button type="button" disabled={!validRange || loading || exporting || !result?.total} onClick={exportFile}><NavIcon name="upload" size={18} />{exporting?'Mengekspor…':'Ekspor Excel'}</button>
      {canCreate && <button type="button" className="primary" onClick={onCreate}><NavIcon name="plus" size={18} /> Buat Faktur Grosir</button>}
    </div>}>
    {stats && <div className={styles.metrics}>
      {[
        ['Total Faktur',angka(stats.count),null,'all','/resep'],
        ['Nilai Faktur',rp(stats.value),null,'all','cart'],
        ['Belum Lunas',angka(stats.open),`Sisa ${rp(stats.due)}`,'open','clock'],
        ['Lunas',angka(stats.paid),rp(stats.paid_value),'paid','done'],
      ].map(([title,value,note,key,icon],i)=><button type="button" key={title} data-tone={i} onClick={()=>changeStatus(key)}>
        <NavIcon name={icon} /><span>{title}</span><b>{value}</b>{note && <small>{note}</small>}
      </button>)}
    </div>}
    <div className={styles.tabs} role="group" aria-label="Status faktur">
      {STATUS.map(([key,label,icon])=><button type="button" key={key} aria-pressed={status===key} onClick={()=>changeStatus(key)}>
        <NavIcon name={icon} size={16}/><span>{label}{stats ? ` (${angka(stats[key==='all'?'count':key])})` : ''}</span>
      </button>)}
    </div>
    <div className={styles.tools}>
      <input type="search" aria-label="Cari faktur" placeholder="Nomor faktur, pelanggan, atau nilai…" value={query} onChange={(e)=>{setQuery(e.target.value);setOffset(0);}} />
      <button type="button" aria-expanded={period} onClick={()=>setPeriod(!period)}><NavIcon name="filter" size={18}/> Filter</button>
    </div>
    <div className={styles.tools}>
      <select value={sort} aria-label="Urutkan faktur" onChange={(e)=>{setSort(e.target.value);setOffset(0);}}>
        <option value="new">Terbaru</option><option value="old">Terlama</option><option value="value">Nilai tertinggi</option><option value="due">Sisa terbesar</option>
      </select>
      <button type="button" aria-expanded={period} onClick={()=>setPeriod(!period)}><NavIcon name="calendar" size={17}/>{tgl(range.from)} – {tgl(range.to)}</button>
    </div>
    {period && <div className={styles.formGrid}>
      <Field label="Dari tanggal"><input type="date" value={range.from} onChange={(e)=>{setRange({...range,from:e.target.value});setOffset(0);}} /></Field>
      <Field label="Sampai tanggal"><input type="date" value={range.to} onChange={(e)=>{setRange({...range,to:e.target.value});setOffset(0);}} /></Field>
    </div>}
    {error ? <div role="alert" className="notice bad">{error} <button type="button" className="sm" onClick={()=>setRefresh(n=>n+1)}>Coba lagi</button></div> : loading && !result ? <Loading/> : <>
      <div className={styles.list} aria-busy={loading}>
        {result?.rows.map((r)=><button type="button" key={r.id} className={styles.invoice} onClick={()=>setSelected(r.id)}>
          <i><NavIcon name="/resep" /></i>
          <span><b>{r.number}</b><small>{tgl(r.sale_date)}</small><span>{r.customer}</span></span>
          <span className={styles.amount}><b>{rp(r.total)}</b><PaymentBadge due={r.due}/></span>
          <NavIcon name="next" size={16}/>
        </button>)}
        {!result?.rows.length && <Empty title="Tidak ada faktur yang cocok" text="Coba ubah periode, status, atau pencarian."/>}
      </div>
      {result?.total>PAGE_SIZE && <div className={styles.pager}>
        <button type="button" disabled={loading || offset===0} onClick={()=>setOffset(offset-PAGE_SIZE)}>‹ Sebelumnya</button>
        <span>{angka(result.total)} faktur</span>
        <button type="button" disabled={loading || offset+PAGE_SIZE>=result.total} onClick={()=>setOffset(offset+PAGE_SIZE)}>Berikutnya ›</button>
      </div>}
    </>}
  </Sheet>;
}

function PaymentBadge({due}) {
  return <em className={styles.badge} data-status={stateOf(due)}>{labelOf(due)}</em>;
}

function InvoiceDetail({kosId,delivery,onClose,onChanged}) {
  const [d,setD] = useState(null);
  const [error,setError] = useState('');
  const [pay,setPay] = useState(false);
  const [version,setVersion] = useState(0);
  useEffect(()=>{
    const controller=new AbortController();
    supabase.rpc('so_invoice_detail',{p_kos:kosId,p_delivery:delivery}).abortSignal(controller.signal).then(({data,error})=>{
      if (controller.signal.aborted) return;
      setError(error ? errMsg(error) : data ? '' : 'Faktur tidak ditemukan.');
      setD(data);
    });
    return ()=>controller.abort();
  },[kosId,delivery,version]);
  const document = d && `/dokumen/grosir/${d.order_id}?faktur=${d.id}`;
  return <Sheet title={d?.number || 'Detail Faktur'} subtitle={d?.customer || undefined} icon="/resep" wide onClose={onClose}>
    <button type="button" className="sm ghost" onClick={onClose}>‹ Kembali ke Faktur Grosir</button>
    {error ? <div className="notice bad" role="alert">{error} <button type="button" onClick={()=>setVersion(n=>n+1)}>Coba lagi</button></div> : !d ? <Loading/> : <>
      <div className={styles.documentActions}>
        <Link href={document}>PDF dan Cetak ›</Link>
        <Link href={`/dokumen/grosir/${d.order_id}?sj=${d.id}`}>Surat Jalan {d.shipment} ›</Link>
        {d.phone && <TransactionWhatsApp kind="wholesale" id={d.id} phone={d.phone} text={`Halo ${d.customer}, berikut ringkasan faktur ${d.number} tanggal ${tgl(d.date)}. Nilai faktur ${rp(d.total)}. Sisa tagihan ${rp(d.due)}.${d.due_date ? ' Jatuh tempo '+tgl(d.due_date)+'.' : ''}`}>Bagikan via WhatsApp ›</TransactionWhatsApp>}
      </div>
      <section className={styles.card}><h3>Produk</h3>
        {d.items.map((item,i)=><div className={styles.line} key={i}><span><b>{item.name}</b><small>{angka(item.qty)} {item.unit} × {rp(item.price)}</small></span><b>{rp(item.total)}</b></div>)}
      </section>
      <section className={styles.card}><h3>Pembayaran <PaymentBadge due={d.due}/></h3>
        <Facts rows={[
          ['Tanggal faktur',tgl(d.date)],['Jatuh tempo',tgl(d.due_date)],['Metode awal',METHOD[d.method] || d.method],
          ['Subtotal',rp(d.subtotal)],['Diskon',rp(d.discount)],['Nilai faktur',rp(d.total)],
          ...(d.returns>0 ? [['Retur',rp(d.returns)]] : []),
          ['Nilai diselesaikan',rp(Math.max(0,Number(d.total)-Number(d.returns)-Number(d.due)))],['Sisa tagihan',rp(d.due)],
        ]}/>
        {d.can_pay && stateOf(d.due)==='open' && !pay && <button className="primary" type="button" onClick={()=>setPay(true)}>Catat pembayaran</button>}
        {pay && <InvoicePayment d={d} kosId={kosId} onCancel={()=>setPay(false)} onSaved={()=>{setPay(false);setVersion(n=>n+1);onChanged();}}/>}
        {d.payments?.length>0 && <details><summary>Riwayat penerimaan piutang pelanggan</summary>
          <small>Pembayaran dialokasikan mulai dari faktur tertua (FIFO).</small>
          {d.payments.map((r)=><div className={styles.line} key={r.id}><span>{tgl(r.date)} · {r.account==='bank'?'Bank':'Kas'}</span><b>{rp(r.amount)}</b></div>)}
        </details>}
      </section>
      {d.can_pay && <section className={styles.card}><h3>Jurnal terkait</h3>
        {!d.journals.length && <small>Belum ada jurnal penjualan atau retur yang diposting.</small>}
        {d.journals.map((j)=><details key={j.id}><summary>{j.number} · {tgl(j.date)}</summary>
          <small>{j.description}</small>
          {j.lines.map((l)=><div className={styles.line} key={l.id}><span>{l.name}</span><b>{Number(l.debit)>0?'Debit '+rp(l.debit):'Kredit '+rp(l.credit)}</b></div>)}
        </details>)}
      </section>}
    </>}
  </Sheet>;
}

function Facts({ rows }) {
  return <dl className={styles.facts}>{rows.map(([name,value])=><div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}</dl>;
}

function InvoicePayment({d,kosId,onSaved,onCancel}) {
  const [amount,setAmount] = useState('');
  const [account,setAccount] = useState('kas');
  const [date,setDate] = useState(today());
  const [busy,setBusy] = useState(false);
  const [id] = useState(uid);
  const lock = useRef(false);
  async function save(event) {
    event.preventDefault();
    if (lock.current) return;
    const a = parseRp(amount);
    if (!(a>0) || a>Number(d.due)+0.009) return toast('Isi jumlah positif hingga sebesar sisa tagihan.');
    lock.current=true;setBusy(true);
    try {
      const {error} = await supabase.rpc('debt_pay',{p_id:id,p_kos:kosId,p_contact:d.customer_id,
        p_amount:a,p_account:account,p_date:date,p_note:`Penerimaan dari Faktur Grosir ${d.number}`});
      if (error) return toast(errMsg(error));
      toast('Pembayaran pelanggan tercatat.');
      onSaved();
    } finally {lock.current=false;setBusy(false);}
  }
  return <form className={styles.card} onSubmit={save}>
    <small>Pembayaran masuk ke saldo piutang pelanggan dan melunasi faktur tertua lebih dulu.</small>
    <div className={styles.formGrid}>
      <Field label="Jumlah (Rp)"><input required inputMode="numeric" value={amount} onChange={(e)=>setAmount(e.target.value)}/></Field>
      <Field label="Tanggal bayar"><input required type="date" max={today()} value={date} onChange={(e)=>setDate(e.target.value)}/></Field>
      <Field label="Masuk ke"><select value={account} onChange={(e)=>setAccount(e.target.value)}><option value="kas">Kas</option><option value="bank">Bank</option></select></Field>
    </div>
    <div className={styles.footer}><button type="button" disabled={busy} onClick={onCancel}>Batal</button><button className="primary" disabled={busy}>{busy?'Menyimpan…':'Simpan pembayaran'}</button></div>
  </form>;
}
