'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import ChatButton from '@/components/chat/ChatButton';
import NavIcon from '@/components/NavIcon';
import PageHelp from '@/components/PageHelp';
import { useKos } from '@/components/KosProvider';
import { Empty, Field, Loading, Sheet } from '@/components/ui';
import { canArea, pathAllowed } from '@/lib/business';
import { angka, errMsg, rp, tgl, tglShort, today } from '@/lib/format';
import { supabase } from '@/lib/supabase';
import styles from './online.module.css';

const PAGE_SIZE = 30;
const STATUS = {
  new: ['Pesanan baru','blue'], processing: ['Diproses','amber'], ready: ['Siap diserahkan','teal'],
  transit: ['Dalam pengiriman','blue'], done: ['Selesai','green'], cancelled: ['Dibatalkan','gray'],
  done_today: ['Selesai hari ini','green'], active:['Pesanan aktif','blue'],
};
const CHANNEL = { business:'Portal Bisnis', customer:'Portal Pelanggan', staff:'Dicatat staf' };
const KIND = { all:'Semua', retail:'Biasa', wholesale:'Grosir' };
const PAYMENT = {
  all:'Semua pembayaran', unpaid:'Belum bayar', partial:'Dibayar sebagian', paid:'Lunas',
  outstanding:'Ada sisa bayar', received:'Ada pembayaran tercatat', none:'Belum berlaku',
};
const base = () => {
  const now = today();
  const start = new Date(now + 'T12:00:00+07:00');
  start.setUTCDate(start.getUTCDate() - 29);
  return {from:start.toISOString().slice(0,10),to:now,kind:'all',payment:'all',status:'all',query:'',offset:0};
};

export default function OnlineOrdersPage() {
  const {kos,kosId,ver} = useKos();
  return kosId && kos ? <Dashboard key={kosId} kos={kos} kosId={kosId} ver={ver} /> : <Loading />;
}

function Dashboard({ kos, kosId, ver }) {
  const [filters,setFilters] = useState(base);
  const [draft,setDraft] = useState(null);
  const [result,setResult] = useState(null);
  const [error,setError] = useState('');
  const [loading,setLoading] = useState(true);
  const [retry,setRetry] = useState(0);
  const [action,setAction] = useState(null);
  const list = useRef(null);
  useEffect(() => {
    const refresh = () => { if (!document.hidden) setRetry((value) => value + 1); };
    const timer = window.setInterval(refresh, 20000);
    window.addEventListener('focus', refresh);
    return () => { window.clearInterval(timer); window.removeEventListener('focus', refresh); };
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');
    const timer = setTimeout(async () => {
      const {data,error} = await supabase.rpc('online_orders_dashboard',{
        p_kos:kosId,p_from:filters.from,p_to:filters.to,p_kind:filters.kind,p_payment:filters.payment,
        p_status:filters.status,p_query:filters.query,p_offset:filters.offset,
      }).abortSignal(controller.signal);
      if (controller.signal.aborted) return;
      if (error) setError(errMsg(error)); else setResult(data);
      setLoading(false);
    }, filters.query ? 230 : 0);
    return () => { clearTimeout(timer); controller.abort(); };
  },[kosId,ver,filters,retry]);
  const patch = (options) => setFilters((prev) => ({...prev,offset:0,...options}));
  const drill = (options) => {
    patch({status:'all',payment:'all',...options});
    list.current?.scrollIntoView({block:'start'});
  };
  const t = result?.today || today();
  const trend = result?.trend || [];
  const totals = result?.payments || {};
  const del = Number(totals.yesterday) > 0 ? 100 * (totals.value - totals.yesterday) / totals.yesterday : null;
  const max = Math.max(1,...trend.map((r) => r.orders));
  const range = filters.from === filters.to ? tgl(filters.to) : tglShort(filters.from) + ' – ' + tgl(filters.to);
  const canSell = canArea(kos,'sell');
  const stock = pathAllowed(kos,'/belanja');
  const active = (result?.rows || []).filter((r) => ['processing','ready','transit'].includes(r.stage));
  const chooseAction = (key) => {
    list.current?.scrollIntoView({block:'start'});
    patch({ ...base(), status:key === 'chat' ? 'all' : 'active' });
    setAction(key);
  };
  return <div className={styles.page}>
    <header className={styles.hero}>
      <span className={styles.heroIcon}><NavIcon name="cart" size={30} /></span>
      <div><h1>Pesanan Online</h1><p>Kelola pesanan dari Portal Bisnis dan Portal Pelanggan.</p></div>
      <div className={styles.heroActions}>
        <PageHelp page="pesanan-online" />
        {canSell && <Link className={styles.create} href="/grosir?baru=online"><NavIcon name="plus" size={17} /> Buat Pesanan</Link>}
      </div>
    </header>

    {error && <div className="notice bad" role="alert">{error} <button type="button" className="sm" onClick={() => setRetry(retry+1)}>Coba lagi</button></div>}
    {!result && loading && <Loading />}
    {result && !error && <>
      <div className={styles.metrics} aria-label="Ringkasan status pesanan">
        {['new','processing','ready','done_today'].map((status,i) => <button key={status} className={styles.metric}
          type="button" data-tone={STATUS[status][1]} aria-pressed={filters.status===status} onClick={() => drill(status === 'done_today' ? {status,from:t,to:t} : {status})}>
          <span>{STATUS[status][0]}</span><strong>{angka(result.counts[status])}</strong>
          <NavIcon name={['cart','/barang','/grosir','done'][i]} size={21} />
        </button>)}
      </div>

      <div className={styles.analytics}>
        <section className={styles.panel}>
          <h2><NavIcon name="coins" /> Pembayaran Pesanan Hari Ini</h2>
          <div className={styles.moneyGrid}>
            <button type="button" onClick={() => drill({from:t,to:t,status:'value'})}>
              <span>Nilai pesanan</span><strong>{rp(totals.value)}</strong>
              <small data-tone={del == null ? undefined : del<0 ? 'negative' : 'positive'}>{del == null ? '— dibanding kemarin' : `${del>0?'+':''}${angka(Math.round(del*10)/10)}% dibanding kemarin`}</small>
            </button>
            <button type="button" onClick={() => drill({from:t,to:t,payment:'outstanding'})}><span>Sisa bayar</span><strong data-tone="negative">{rp(totals.due)}</strong></button>
            <button type="button" onClick={() => drill({from:t,to:t,payment:'received'})}><span>Dibayar tercatat</span><strong data-tone="positive">{rp(totals.paid)}</strong></button>
          </div>
          <p>Untuk pesanan bertanggal hari ini, berdasarkan faktur dan piutang yang tercatat.</p>
        </section>

        <section className={styles.panel} aria-label="Analisis pesanan" id="analisis-pesanan">
          <h2><NavIcon name="/laporan" /> Tren Pesanan 7 Hari</h2>
          <div className={styles.chart}>{trend.map((point) => <button key={point.day} type="button"
            aria-label={`${tgl(point.day)}: ${angka(point.orders)} pesanan, ${rp(point.value)}`}
            onClick={() => drill({from:point.day,to:point.day,status:'value'})}>
            <i aria-hidden="true" style={{'--bar':`${Math.round(point.orders/max*100)}%`}} />
            <span>{tglShort(point.day)}</span>
          </button>)}</div>
          <button className={styles.chartTotal} type="button" onClick={() => trend.length && drill({from:trend[0].day,to:t,status:'value'})}>
            <span><b>{angka(trend.reduce((s,p) => s+Number(p.orders),0))} pesanan</b><small>7 hari terakhir</small></span>
            <strong>{rp(trend.reduce((s,p) => s+Number(p.value),0))} ›</strong>
          </button>
        </section>
      </div>
    </>}

    <nav className={styles.shortcuts} aria-label="Aksi pesanan">
      {canSell && <button type="button" onClick={() => chooseAction('checklist')}><NavIcon name="done" />Checklist Persiapan</button>}
      <button type="button" onClick={() => chooseAction('stok')}><NavIcon name="/barang" />Reservasi Stok</button>
      {stock && canSell && <button type="button" onClick={() => chooseAction('supplier')}><NavIcon name="cart" />Buat PO Supplier</button>}
      {pathAllowed(kos,'/chat') && <button type="button" onClick={() => chooseAction('chat')}><NavIcon name="message" />Chat Pelanggan</button>}
      {result && <a href="#analisis-pesanan"><NavIcon name="/laporan" />Analisis Pesanan</a>}
    </nav>

    <section className={styles.panel} ref={list} aria-label="Daftar Pesanan Online">
      <div className={styles.listHeader}><h2>Daftar Pesanan</h2><small>{range}</small></div>
      <div className={styles.types} role="group" aria-label="Jenis pesanan">
        {Object.entries(KIND).map(([kind,name]) => <button type="button" key={kind} aria-pressed={filters.kind===kind} onClick={() => patch({kind})}>
          {name}{result ? ` (${angka(result.types[kind])})` : ''}
        </button>)}
      </div>
      <div className={styles.search}>
        <input type="search" value={filters.query} onChange={(event) => patch({query:event.target.value})} placeholder="Cari pelanggan, nomor pesanan, atau produk" aria-label="Cari pesanan" />
        <button type="button" onClick={() => setDraft(filters)}><NavIcon name="filter" size={18} /> Filter</button>
      </div>
      {(filters.status !== 'all' || filters.payment !== 'all') && <div className={styles.applied}>
        <span>{[filters.status === 'value' ? 'Nilai pesanan' : STATUS[filters.status]?.[0],filters.payment !== 'all' && PAYMENT[filters.payment]].filter(Boolean).join(' · ')}</span>
        <button type="button" className="sm" onClick={() => patch({status:'all',payment:'all'})}>Hapus saringan</button>
      </div>}
      {result && !error && <>
        <div className={styles.rows} aria-busy={loading}>
          {result.rows.length === 0 && <Empty title="Belum ada pesanan yang cocok" text="Periksa pencarian atau rentang tanggal yang dipilih." />}
          {result.rows.map((row) => <OrderRow key={row.id} row={row} />)}
        </div>
        {result.total > PAGE_SIZE && <div className={styles.pager}>
          <button type="button" disabled={loading || !filters.offset} onClick={() => patch({offset:filters.offset-PAGE_SIZE})}>‹ Sebelumnya</button>
          <span>{angka(result.total)} pesanan</span>
          <button type="button" disabled={loading || filters.offset+PAGE_SIZE>=result.total} onClick={() => patch({offset:filters.offset+PAGE_SIZE})}>Berikutnya ›</button>
        </div>}
      </>}
    </section>

    {draft && <Sheet title="Filter Pesanan Online" onClose={() => setDraft(null)} icon="filter">
      <div className={styles.filterFields}>
        <Field label="Dari tanggal"><input type="date" value={draft.from} onChange={(e) => setDraft({...draft,from:e.target.value})} /></Field>
        <Field label="Sampai tanggal"><input type="date" value={draft.to} onChange={(e) => setDraft({...draft,to:e.target.value})} /></Field>
        <Field label="Jenis pesanan"><select value={draft.kind} onChange={(e) => setDraft({...draft,kind:e.target.value})}>{Object.entries(KIND).map(([key,name]) => <option key={key} value={key}>{name}</option>)}</select></Field>
        <Field label="Status pembayaran"><select value={draft.payment} onChange={(e) => setDraft({...draft,payment:e.target.value})}>{Object.entries(PAYMENT).map(([key,name]) => <option key={key} value={key}>{name}</option>)}</select></Field>
        <Field label="Status pesanan"><select value={draft.status} onChange={(e) => setDraft({...draft,status:e.target.value})}><option value="all">Semua status</option><option value="value">Nilai pesanan</option>{Object.entries(STATUS).map(([key,[name]]) => <option key={key} value={key}>{name}</option>)}</select></Field>
      </div>
      <div className={styles.filterActions}><button type="button" onClick={() => setDraft(base())}>Reset</button>
        <button type="button" className="primary" disabled={!draft.from || !draft.to || draft.from>draft.to} onClick={() => {patch({...draft,offset:0});setDraft(null);}}>Terapkan</button></div>
    </Sheet>}

    {action && <Sheet title={{checklist:'Checklist Persiapan',stok:'Reservasi Stok',supplier:'Buat PO Supplier',chat:'Chat Pelanggan'}[action]} onClose={() => setAction(null)}>
      {action==='chat' && <Link href="/chat">Buka kotak masuk Chat Pelanggan ›</Link>}
      {action==='stok' && <p>Reservasi stok tercatat otomatis saat pesanan dikonfirmasi. Pilih pesanan untuk melihat stok siap dan kebutuhan yang tersisa.</p>}
      {action==='supplier' && <p>Pilih pesanan aktif. PO hanya bisa dibuat dari kekurangan barang yang memenuhi syarat di Pemenuhan pesanan.</p>}
      {loading ? <Loading /> : (action === 'chat' ? result?.rows || [] : active).map((row) => action === 'chat'
        ? <ChatButton key={row.id} kosId={kosId} type="so_order" id={row.id} label={`${row.number} · ${row.customer}`} />
        : <Link key={row.id} href={href(row.id,action)}>{row.number} · {row.customer} ›</Link>)}
      {!loading && !active.length && action !== 'chat' && <p>Belum ada pesanan aktif dalam rentang ini.</p>}
    </Sheet>}
  </div>;
}

const href = (id, focus) => `/grosir?pesanan=${id}${focus ? '&fokus='+focus : ''}`;

function OrderRow({row}) {
  const status = STATUS[row.stage] || STATUS.new;
  const label = row.portal_kind === 'penawaran' && row.stage === 'new' ? 'Minta penawaran' : status[0];
  return <Link className={styles.order} href={href(row.id)}>
    <span className={styles.orderIcon}><NavIcon name="cart" /></span>
    <span className={styles.orderName}><b>{row.number}</b><strong>{row.customer}</strong>
      <small>{angka(row.products)} produk · {angka(row.items)} item</small></span>
    <span className={styles.badges}><span data-tone="violet">{CHANNEL[row.channel]}</span><span data-tone={status[1]}>{label}</span></span>
    <span className={styles.orderValue}><b>{row.counted ? rp(row.total) : row.stage==='cancelled' ? rp(row.total) : '—'}</b>
      <small>{PAYMENT[row.payment]} · {tgl(row.order_date)}</small></span>
    <span aria-hidden="true">›</span>
  </Link>;
}
