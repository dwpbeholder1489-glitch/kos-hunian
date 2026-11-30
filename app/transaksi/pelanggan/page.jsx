'use client';
import { useEffect, useReducer, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { validTransactionToken } from '@/lib/transactionLinks';
import NavIcon from '@/components/NavIcon';
import styles from './receipt.module.css';
import { angka, METHOD, rp } from '@/lib/format';

const labels = { menunggu:'Menunggu verifikasi', terverifikasi:'Terverifikasi', dibatalkan:'Dibatalkan', ditolak:'Ditolak', draf:'Draf', dipesan:'Dikonfirmasi', proses:'Diproses', dikonfirmasi:'Dikonfirmasi', sebagian:'Dikirim sebagian', siap:'Siap', selesai:'Selesai', terbit:'Terbit', batal:'Dibatalkan' };
const label = (value) => labels[value] || (value || '').replaceAll('_',' ');
const date = (value) => new Intl.DateTimeFormat('id-ID',{dateStyle:'long',timeZone:'Asia/Jakarta'}).format(new Date(value));

const receiptTime = new Intl.DateTimeFormat('id-ID', {dateStyle:'long',timeStyle:'short',timeZone:'Asia/Jakarta'});

function PurchaseReceipt({ detail, refresh }) {
  const payment = detail.status === 'batal' ? 'Dibatalkan' : Number(detail.outstanding) > 0 ? 'Belum lunas' : 'Lunas';
  return <main className={styles.wrap}>
    <header className={styles.hero}>
      <span>PRASARA</span>
      <h1>Struk Pembelian</h1>
      <p>{detail.business}</p>
    </header>
    <section className={styles.receipt} aria-label="Rincian struk">
      <div className={styles.identity}>
        <div><b>{detail.number}</b><small>{detail.sold_at ? receiptTime.format(new Date(detail.sold_at)) : date(detail.date)}</small></div>
        <span className={'chip ' + (payment === 'Lunas' ? 'good' : detail.status === 'batal' ? 'bad' : 'gold')}>{payment}</span>
      </div>
      {detail.lines?.length > 0 && <ul className={styles.lines}>{detail.lines.map((line,index) => <li key={index}>
        <div><b>{line.name}</b><small>{angka(line.qty)} {line.unit} × {rp(line.price)}</small></div>
        <strong>{rp(Number(line.qty)*Number(line.price))}</strong>
      </li>)}</ul>}
      <dl className={styles.summary}>
        {detail.subtotal != null && <div><dt>Subtotal</dt><dd>{rp(detail.subtotal)}</dd></div>}
        {Number(detail.discount) > 0 && <div><dt>Diskon</dt><dd>{rp(-Number(detail.discount))}</dd></div>}
        <div className={styles.total}><dt>Total</dt><dd>{rp(detail.total)}</dd></div>
        {detail.method && <div><dt>Metode pembayaran</dt><dd>{METHOD[detail.method] || label(detail.method)}</dd></div>}
        {detail.status !== 'batal' && Number(detail.outstanding) > 0 && <div><dt>Sisa pembayaran</dt><dd>{rp(detail.outstanding)}</dd></div>}
      </dl>
    </section>
    {detail.portal_slug && <a className={styles.shop} href={`/b/${encodeURIComponent(detail.portal_slug)}?tampilan=katalog`}>
      <NavIcon name="cart" size={21} />Belanja Lagi di {detail.business}
    </a>}
    <button className="ghost" onClick={refresh}>Perbarui struk</button>
    <footer className="small muted">Powered by PRASARA</footer>
  </main>;
}

export default function CustomerTransaction() {
  const [detail,setDetail] = useState(undefined);
  const [error,setError] = useState(false);
  const [revision,refresh] = useReducer(n=>n+1,0);
  useEffect(() => {
    let abort, previousToken;
    const load = () => {
      const token = location.hash.slice(1);
      abort?.abort();
      if (token !== previousToken) {
        previousToken = token;
        setError(false);
        setDetail(undefined);
      }
      if (!validTransactionToken(token)) { setDetail(null); return; }
      const current = new AbortController();
      abort = current;
      supabase.rpc('transaction_link_read',{p_token:token}).abortSignal(current.signal).then(({data,error:problem}) => {
        if (current.signal.aborted) return;
        setError(Boolean(problem));
        setDetail(data || null);
      });
    };
    const visible = () => { if (!document.hidden) load(); };
    load();
    const timer = setInterval(visible,20000);
    document.addEventListener('visibilitychange',visible);
    window.addEventListener('hashchange',load);
    return () => { abort?.abort(); clearInterval(timer); document.removeEventListener('visibilitychange',visible); window.removeEventListener('hashchange',load); };
  },[revision]);
  if (detail?.kind === 'sale') return <PurchaseReceipt detail={detail} refresh={refresh} />;
  return <main className="wrap stack" style={{maxWidth:620,paddingBlock:24,overflowWrap:'anywhere'}}>
    <header className="panel"><span className="small muted">{detail?.business || 'PRASARA'}</span><h1>{detail?.title || 'Detail transaksi'}</h1></header>
    {!detail ? <div className="panel" role="status">{error ? 'Detail belum bisa dimuat. Periksa koneksi Anda.' : detail === null ? 'Tautan tidak valid atau sudah berakhir. Minta tautan baru dari bisnis.' : 'Memuat detail transaksi…'}
      {error && <button onClick={refresh}>Coba lagi</button>}</div> : <>
      <section className="panel stack">
        <div className="row between"><b>{detail.number || detail.description || detail.title}</b><span className="chip">{label(detail.status)}</span></div>
        <dl className="kv">
          {detail.date && <><dt>Tanggal</dt><dd>{date(detail.date)}{detail.period_end && ' – ' + date(detail.period_end)}</dd></>}
          {detail.due && <><dt>{detail.title.includes('Penawaran') ? 'Berlaku hingga' : 'Jatuh tempo'}</dt><dd>{date(detail.due)}</dd></>}
          {detail.total != null && <><dt>Total</dt><dd><b>{rp(detail.total)}</b></dd></>}
          {detail.outstanding != null && <><dt>Sisa</dt><dd>{rp(detail.outstanding)}</dd></>}
          {detail.pickup && <><dt>Penjemputan</dt><dd>{label(detail.pickup)}</dd></>}
          {detail.delivery && <><dt>Pengantaran</dt><dd>{label(detail.delivery)}</dd></>}
          {detail.method && <><dt>Metode</dt><dd>{label(detail.method)}</dd></>}
          {detail.paid != null && <><dt>Dibayar</dt><dd>{rp(detail.paid)}</dd>
            {detail.status !== 'batal' && <><dt>Sisa</dt><dd>{rp(Math.max(0,detail.total-detail.paid))}</dd></>}</>}
        </dl>
      </section>
      {detail.lines?.length > 0 && <section className="panel stack"><h2>Rincian</h2>{detail.lines.map((line,index)=><div key={index} className="row between"><b>{line.name}</b><span>{angka(line.qty)} {line.unit} · {rp(line.price)}</span></div>)}</section>}
      {detail.tracking?.length > 0 && <section className="panel stack"><h2>Pengiriman</h2>{detail.tracking.map(item=><div key={item.number} className="row between"><span>{item.number} · {date(item.date)}{item.courier && ` · ${item.courier}`}{item.tracking_no && ` · Resi ${item.tracking_no}`}</span><b>{label(item.status)}</b></div>)}</section>}
      <button onClick={refresh}>Perbarui detail</button>
    </>}
    <footer className="small muted">Powered by PRASARA</footer>
  </main>;
}
