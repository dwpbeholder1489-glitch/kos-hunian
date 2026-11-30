'use client';
import { useEffect, useReducer, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { validTransactionToken } from '@/lib/transactionLinks';
import NavIcon from '@/components/NavIcon';
import styles from './receipt.module.css';
import { mediaUrl } from '@/lib/media';
import { logoUrl } from '@/lib/logo';
import { SITE_URL } from '@/lib/plan';
import { toast } from '@/components/ui';
import { downloadReceiptPdf } from '@/lib/receipt-pdf';
import { customerTransactionUrl } from '@/lib/transactionLinks';
import { angka, METHOD, rp, waLink } from '@/lib/format';

const labels = { menunggu:'Menunggu verifikasi', terverifikasi:'Terverifikasi', dibatalkan:'Dibatalkan', ditolak:'Ditolak', draf:'Draf', dipesan:'Dikonfirmasi', proses:'Diproses', dikonfirmasi:'Dikonfirmasi', sebagian:'Dikirim sebagian', siap:'Siap', selesai:'Selesai', terbit:'Terbit', batal:'Dibatalkan' };
const label = (value) => labels[value] || (value || '').replaceAll('_',' ');
const date = (value) => new Intl.DateTimeFormat('id-ID',{dateStyle:'long',timeZone:'Asia/Jakarta'}).format(new Date(value));

const receiptTime = new Intl.DateTimeFormat('id-ID', {dateStyle:'long',timeStyle:'short',timeZone:'Asia/Jakarta'});

const PAYMENT_METHOD = { ...METHOD, kasbon:'Kasbon', campuran:'Pembayaran campuran', nota:'Nota kredit' };
const paymentStatus = (detail) => {
  if (['batal','dibatalkan'].includes(detail.status)) return ['Dibatalkan','cancelled'];
  if (detail.kind === 'payment') {
    if (detail.status === 'terverifikasi') return ['Lunas','paid'];
    return [label(detail.status),'unpaid'];
  }
  const balance = detail.outstanding ?? Math.max(0,Number(detail.total)-Number(detail.paid ?? detail.total));
  if (!(balance > 0)) return ['Lunas','paid'];
  return Number(balance) < Number(detail.total) ? ['Bayar sebagian','partial'] : ['Belum bayar','unpaid'];
};

function BusinessHeader({detail,title}) {
  const image = detail.business_logo && (detail.logo_is_cover ? mediaUrl(detail.business_logo) : logoUrl(detail.business_logo));
  const initials = detail.business?.trim().split(/\s+/).slice(0,2).map(word=>word[0]).join('').toUpperCase();
  const accent = /^#[0-9a-f]{6}$/i.test(detail.business_color || '') ? detail.business_color : '#147c58';
  return <header className={styles.hero} style={{'--receipt-accent':accent}}>
    <div className={styles.brand}>
      {image ? <img src={image} alt="" width={56} height={56} /> : <span aria-hidden="true">{initials}</span>}
      <div><strong>{detail.business}</strong>{detail.business_tagline && <p>{detail.business_tagline}</p>}</div>
    </div>
    <h1>{title}</h1>
  </header>;
}

function PurchaseReceipt({ detail, refresh, token }) {
  const [busy,setBusy] = useState(false);
  const [payment,tone] = paymentStatus(detail);
  const title = detail.kind === 'sale' ? 'Struk Pembelian Digital' : detail.kind === 'payment' ? 'Kuitansi Pembayaran' : detail.kind === 'service' ? 'Nota Pesanan' : detail.title;
  const dateLabel = detail.sold_at ? receiptTime.format(new Date(detail.sold_at)) : detail.date ? date(detail.date) : '';
  const method = PAYMENT_METHOD[detail.method] || label(detail.method);
  const shop = detail.portal_slug ? `/b/${encodeURIComponent(detail.portal_slug)}?tampilan=katalog` : null;
  const phone = /^[1-9][0-9]{7,14}$/.test(String(detail.business_phone || '').replace(/\D/g,'').replace(/^0/,'62')) ? detail.business_phone : null;
  const link = customerTransactionUrl(SITE_URL,token);
  async function copy() {
    try { await navigator.clipboard.writeText(link); toast('Link struk disalin'); }
    catch { window.prompt('Salin link struk pribadi',link); }
  }
  async function pdf() {
    setBusy(true);
    const text = [detail.business,title,detail.number,dateLabel,payment,'',
      ...(detail.lines || []).map(line => `${line.name}\n${angka(line.qty)} ${line.unit} x ${rp(line.price)} = ${rp(line.total ?? line.qty*line.price)}`),
      '', detail.subtotal != null ? `Subtotal ${rp(detail.subtotal)}` : '', detail.discount != null ? `Diskon ${rp(detail.discount)}` : '',
      `Total ${rp(detail.total)}`,method, Number(detail.outstanding)>0 ? `Sisa pembayaran ${rp(detail.outstanding)}` : '', 'Powered by PRASARA'].filter(Boolean).join('\n');
    try { await downloadReceiptPdf(text,detail.number,'80',shop ? SITE_URL + shop : null); }
    catch { toast('PDF belum bisa diunduh. Coba lagi.'); }
    finally { setBusy(false); }
  }
  return <main className={styles.wrap}>
    <BusinessHeader detail={detail} title={title} />
    <section className={styles.receipt} aria-label="Rincian struk">
      <div className={styles.identity}>
        <div><b>{detail.number}</b><small>{dateLabel}</small></div>
        <span className={styles.status} data-tone={tone}>{payment}</span>
      </div>
      {detail.lines?.length > 0 && <ul className={styles.lines}>{detail.lines.map((line,index) => <li key={index}>
        {line.photo ? <img src={mediaUrl(line.photo)} width={46} height={46} loading="lazy" alt="" /> : <span className={styles.placeholder}><NavIcon name="/barang" size={20}/></span>}
        <div><b>{line.name}</b><small>{angka(line.qty)} {line.unit} × {rp(line.price)}</small></div>
        <strong>{rp(line.total ?? Number(line.qty)*Number(line.price))}</strong>
      </li>)}</ul>}
      <dl className={styles.summary}>
        {detail.subtotal != null && <div><dt>Subtotal</dt><dd>{rp(detail.subtotal)}</dd></div>}
        {detail.discount != null && <div><dt>Diskon</dt><dd>{rp(Number(detail.discount) ? -Number(detail.discount) : 0)}</dd></div>}
        <div className={styles.total}><dt>Total</dt><dd>{rp(detail.total)}</dd></div>
        {method && <div><dt>Metode pembayaran</dt><dd>{method}</dd></div>}
        {tone !== 'cancelled' && Number(detail.outstanding) > 0 && <div><dt>Sisa pembayaran</dt><dd>{rp(detail.outstanding)}</dd></div>}
        {detail.kind === 'service' && <div><dt>Status pesanan</dt><dd>{label(detail.status)}</dd></div>}
        {detail.pickup && <div><dt>Penjemputan</dt><dd>{label(detail.pickup)}</dd></div>}
        {detail.delivery && <div><dt>Pengantaran</dt><dd>{label(detail.delivery)}</dd></div>}
      </dl>
    </section>
    <nav className={styles.actions} aria-label="Tindakan struk">
      <button disabled={busy} onClick={pdf}><NavIcon name="down" size={21}/>{busy ? 'Menyiapkan PDF' : 'Unduh PDF'}</button>
      <button onClick={() => window.print()}><NavIcon name="print" size={21}/>Cetak</button>
      <a href={waLink('',link)} target="_blank" rel="noreferrer"><NavIcon name="message" size={21}/>Bagikan via WhatsApp</a>
      <button onClick={copy}><NavIcon name="copy" size={21}/>Salin Link</button>
      {phone && <a href={waLink(phone,'Halo, saya ingin menanyakan struk pembelian saya.')} target="_blank" rel="noreferrer"><NavIcon name="message" size={21}/>Hubungi Toko</a>}
      {shop && <a className={styles.shop} href={shop}><NavIcon name="cart" size={21}/>Belanja Lagi</a>}
    </nav>
    <button className={`ghost ${styles.refresh}`} onClick={refresh}>Perbarui struk</button>
    <footer><a href={SITE_URL} className="small muted">Powered by <b>PRASARA</b></a></footer>
  </main>;
}

export default function CustomerTransaction({accessToken}) {
  const [token,setToken] = useState(accessToken || '');
  const [detail,setDetail] = useState(undefined);
  const [error,setError] = useState(false);
  const [revision,refresh] = useReducer(n=>n+1,0);
  useEffect(() => {
    let abort, previousToken;
    const load = () => {
      const token = accessToken || location.hash.slice(1);
      abort?.abort();
      if (token !== previousToken) {
        previousToken = token;
        setToken(token);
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
  },[revision,accessToken]);
  if (['sale','wholesale','service','payment'].includes(detail?.kind)) return <PurchaseReceipt detail={detail} refresh={refresh} token={token} />;
  return <main className="wrap stack" style={{maxWidth:620,paddingBlock:24,overflowWrap:'anywhere'}}>
    {detail ? <BusinessHeader detail={detail} title={detail.title} /> : <header className="panel"><h1>Detail transaksi</h1></header>}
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
    <footer><a className="small muted" href={SITE_URL}>Powered by PRASARA</a></footer>
  </main>;
}
