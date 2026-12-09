'use client';
import { useNavigationState } from '@/components/NavigationBack';
import { BackLink } from '@/components/NavigationBack';
import TransactionWhatsApp from '@/components/TransactionWhatsApp';
// Grosir & B2B: penawaran → pesanan (cek batas kredit) → surat jalan bertahap → faktur (penjualan grosir) → piutang.
// Server: so_save / so_confirm / so_deliver / so_delivery_status / so_cancel, price_list_*, customer_credit, receivable_open.
import { useSearchParams } from 'next/navigation';
import ChatButton from '@/components/chat/ChatButton';
import TrackingControls from '@/components/chat/TrackingControls';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { supabase } from '@/lib/supabase';
import { useKos } from '@/components/KosProvider';
import { useBaru } from '@/lib/useBaru';
import NavIcon from '@/components/NavIcon';
import styles from './grosir.module.css';
import PageHelp from '@/components/PageHelp';
import { DataTable } from '@/components/Page';
import { SheetEmpty } from '@/components/SmartDetailSheet';
import { Sheet, Field, Loading, Empty, toast } from '@/components/ui';
import { rp, angka, parseRp, tgl, today, errMsg, waLink } from '@/lib/format';
import { qtyNum, unitsOf, uid } from '@/lib/retail';
import { canArea, pathAllowed } from '@/lib/business';
import FiturUpgrade from '@/components/FiturUpgrade';
import OnlineChecklist from './OnlineChecklist';
import WholesaleInvoices from './WholesaleInvoices';
import OrderProcurement from './OrderProcurement';

const SO_ST = { penawaran: ['Penawaran', 'gold'], dikonfirmasi: ['Pesanan · belum dikirim', 'info'], sebagian: ['Dikirim sebagian', 'info'], selesai: ['Selesai', 'good'], batal: ['Batal', 'void'] };
const DV_ST = { dikirim: ['Dalam pengiriman', 'gold'], diterima: ['Diterima', 'good'], gagal: ['Gagal kirim', 'bad'] };
const PAY = { kasbon: 'Piutang (tempo)', tunai: 'Tunai', transfer: 'Transfer' };
const PORTAL_PAY = { tunai: 'Tunai saat menerima barang', transfer: 'Transfer Bank', qris: 'QRIS' };
const LI = { background: 'none', border: 0, borderTop: '1px solid var(--line)', borderRadius: 0, textAlign: 'left', width: '100%', font: 'inherit', color: 'inherit' };

export default function Grosir() {
  const { kosId, kos, ver } = useKos();
  if (!kosId || !kos) return <Loading />;
  return <GrosirWorkspace key={kosId} kosId={kosId} kos={kos} ver={ver} />;
}

function GrosirWorkspace({ kosId, kos, ver }) {
  const { bump } = useKos();
  const query = useSearchParams();
  const requestedOrder = query.get('pesanan');
  const requestedFocus = query.get('fokus');
  const requestedProduct = query.get('tambah');
  const requestedUnit = query.get('satuan');
  const sourceChat = query.get('chat');
  const [tab, setTab] = useNavigationState('wholesale.tab', 'jalan');
  useEffect(() => { try { const t = new URLSearchParams(window.location.search).get('tab'); if (['harga', 'portal', 'penawaran'].includes(t)) setTab(t); } catch {} }, []);
  const [d, setD] = useState(null);
  const [err, setErr] = useState(null);
  const [form, setForm] = useState(null); // {order?} untuk baru/ubah
  const [open, setOpen] = useState(null);
  const [shortcut, setShortcut] = useState(null);
  const [detailMode, setDetailMode] = useState(null);
  const [linkedOrder, setLinkedOrder] = useState(undefined);
  const [openedAddition, setOpenedAddition] = useState(null);
  useEffect(() => {
    const id = requestedOrder;
    const linked = id && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id) ? id : null;
    setLinkedOrder(linked);
    setOpen(linked);
    setDetailMode(['supplier','stok','checklist'].includes(requestedFocus) ? requestedFocus : null);
  }, [requestedOrder, requestedFocus]);
  useBaru((value) => setForm({ online: value === 'online' }));
  const load = async () => {
    const [o, l, dv, p, u, c, pl, ro, linked, linkedLines, linkedDeliveries] = await Promise.all([
      supabase.from('so_orders').select('*').eq('kos_id', kosId).order('created_at', { ascending: false }).limit(200),
      supabase.from('so_lines').select('*').eq('kos_id', kosId).order('sort').limit(3000),
      supabase.from('so_deliveries').select('*').eq('kos_id', kosId).order('created_at', { ascending: false }).limit(500),
      supabase.from('products').select('*').eq('kos_id', kosId).eq('active', true).order('name'),
      supabase.from('product_units').select('*').eq('kos_id', kosId),
      supabase.from('contacts').select('*').eq('kos_id', kosId).eq('kind', 'pelanggan').is('archived_at', null).order('name'),
      supabase.from('price_lists').select('*').eq('kos_id', kosId).is('archived_at', null).order('name'),
      supabase.rpc('receivable_open', { p_kos: kosId, p_contact: null }),
      linkedOrder ? supabase.from('so_orders').select('*').eq('kos_id', kosId).eq('id', linkedOrder).maybeSingle() : {},
      linkedOrder ? supabase.from('so_lines').select('*').eq('kos_id', kosId).eq('order_id', linkedOrder).order('sort') : {},
      linkedOrder ? supabase.from('so_deliveries').select('*').eq('kos_id', kosId).eq('order_id', linkedOrder).order('created_at', { ascending: false }) : {},
    ]);
    const e = o.error || l.error || dv.error || p.error || u.error || c.error;
    if (e) return setErr(errMsg(e));
    const orders = linked.data && !o.data.some((row) => row.id === linkedOrder) ? [...o.data, linked.data] : o.data;
    setErr(null);
    setD({ orders, lines: linkedLines.data ? [...l.data.filter((row) => row.order_id !== linkedOrder), ...linkedLines.data] : l.data,
      deliveries: linkedDeliveries.data ? [...dv.data.filter((row) => row.order_id !== linkedOrder), ...linkedDeliveries.data] : dv.data,
      products: p.data, units: u.data, customers: c.data, lists: pl.data || [], recv: ro.error ? null : ro.data || [],
      loadedLinkedOrder: linkedOrder, unavailableLink: Boolean(linkedOrder && (!linked.data || linked.error || linkedLines.error || linkedDeliveries.error)) });
  };
  useEffect(() => { if (linkedOrder !== undefined) load(); }, [kosId, ver, linkedOrder]);
  useEffect(() => {
    const key = [linkedOrder, requestedProduct, requestedUnit].join('|');
    if (!requestedProduct || !linkedOrder || d?.loadedLinkedOrder !== linkedOrder || openedAddition === key) return;
    setOpenedAddition(key);
    const order = d.orders.find((item) => item.id === linkedOrder && ['dikonfirmasi', 'sebagian'].includes(item.status));
    const product = d.products.find((item) => item.id === requestedProduct);
    const unit = product && unitsOf(product, d.units).find((item) => item.name === requestedUnit);
    if (d.unavailableLink || !order || !unit || !canArea(kos, 'sell')) return;
    setOpen(null);
    setForm({ order, prefill: { product_id: product.id, unit: unit.name } });
  }, [d, kos, linkedOrder, openedAddition, requestedProduct, requestedUnit]);
  if (err) return <div className="notice bad">{/so_orders|price_lists/.test(err) ? 'Database sedang diperbarui. Coba lagi beberapa menit lagi.' : err}</div>;
  if (!d) return <Loading />;

  const cust = new Map(d.customers.map((c) => [c.id, c]));
  const t0 = today();
  const running = d.orders.filter((o) => ['dikonfirmasi', 'sebagian'].includes(o.status));
  const quotes = d.orders.filter((o) => o.status === 'penawaran');
  const done = d.orders.filter((o) => ['selesai', 'batal'].includes(o.status));
  const remainOf = (o) => d.lines.filter((l) => l.order_id === o.id).reduce((a, l) => a + (Number(l.qty) - Number(l.qty_sent)) * Number(l.price), 0);
  const overdue = d.recv?.filter((r) => r.due_date < t0).reduce((a, r) => a + Number(r.open_amount), 0);
  const onRoad = d.deliveries.filter((x) => x.status === 'dikirim').length;
  const list = tab === 'jalan' ? running : tab === 'penawaran' ? quotes : done;
  const finance = canArea(kos, 'finance');
  const newPortal = d.orders.filter((o) => o.source === 'portal' && o.status === 'penawaran').length;
  const srcChip = (o) => (o.source === 'portal' ? <span className={'chip ' + (o.status === 'penawaran' ? 'gold' : '')} style={{ marginLeft: 4 }}>{o.status === 'penawaran' ? 'Baru dari portal' : 'Dari portal'}{o.portal_kind === 'penawaran' ? ' · minta penawaran' : ''}</span> : null);

  const canStock = pathAllowed(kos, '/barang');
  const contentTab = !['harga', 'portal'].includes(tab);
  const shortcutOrders = shortcut === 'order' ? quotes : running;
  const selectOrder = (id, mode = null) => {
    setShortcut(null);
    setDetailMode(mode);
    setOpen(id);
  };

  return (
    <div className={styles.page}>
      <section className={styles.hero} aria-label="Wholesale Management Center">
        <div className={styles.heroCopy}>
          <h1>Pesanan Grosir</h1>
          <p>Kelola penawaran, pesanan, surat jalan, faktur, dan penagihan grosir dengan mudah.</p>
          <PageHelp page="grosir" label={<><NavIcon name="/buku-besar" size={17} /> Panduan Pesanan Grosir <NavIcon name="next" size={14} /></>} />
        </div>
        <span className={styles.heroArt}><Image src="/grosir-pesanan.webp" alt="" fill priority sizes="(max-width: 600px) 35vw, 280px" /></span>
      </section>

      <div className={styles.actions}>
        <button className={styles.primary} onClick={() => setForm({})} disabled={!d.products.length}><span aria-hidden="true">+</span> Penawaran</button>
        <button onClick={() => setShortcut('order')}><NavIcon name="/penjualan" />Buat Pesanan</button>
        <button onClick={() => setShortcut('delivery')}><NavIcon name="/grosir" />Buat Surat Jalan</button>
        <Link href="/pesanan-online"><NavIcon name="cart" />Pesanan Online</Link>
        <button onClick={() => setShortcut('more')}><NavIcon name="/beranda" />Lainnya</button>
      </div>

      {open === linkedOrder && d.unavailableLink && <div className="notice bad">Pesanan rujukan tidak bisa dibuka di bisnis aktif.</div>}

      <div className={styles.metrics}>
        <GrosirMetric tone="green" icon="/penjualan" label="Pesanan Berjalan" value={angka(running.length)} note={running.length ? `Sisa kirim ${rp(running.reduce((a, o) => a + remainOf(o), 0))}` : 'Tidak ada'} />
        <GrosirMetric tone="blue" icon="/grosir" label="Dalam Pengiriman" value={angka(onRoad)} note="Surat jalan belum diterima" />
        <GrosirMetric tone="gold" icon="/shift" label="Piutang Lewat Tempo" value={overdue == null ? '—' : rp(overdue)} note={overdue == null ? 'Data belum tersedia' : overdue ? 'Jatuh tempo terlewati' : 'Aman'} badge={overdue === 0} />
      </div>

      <div className={styles.tabs} aria-label="Status pesanan">
        {[
          ['jalan', `Berjalan (${running.length})`, '/penjualan'],
          ['penawaran', `Penawaran (${quotes.length})`, '/promo'],
          ['selesai', 'Selesai', 'done'],
        ].map(([key, label, icon]) => (
          <button key={key} aria-pressed={tab === key} onClick={() => setTab(key)}>
            <NavIcon name={icon} /><span>{label}{key === 'penawaran' && newPortal > 0 && <small className={styles.newPortal}> · {newPortal} baru</small>}</span>
          </button>
        ))}
      </div>

      <div className={styles.quick} aria-label="Menu grosir">
        <button aria-pressed={tab === 'harga'} onClick={() => setTab('harga')}><NavIcon name="/promo" />Daftar Harga</button>
        <button aria-pressed={tab === 'portal'} onClick={() => setTab('portal')}><NavIcon name="/penghuni" />Portal Pelanggan</button>
        <button onClick={() => setShortcut('invoice')}><NavIcon name="/resep" />Faktur Grosir</button>
        {pathAllowed(kos, '/kontak') && <Link href="/kontak"><NavIcon name="/kontak" />Pelanggan Grosir</Link>}
        {pathAllowed(kos, '/laporan-toko') && <Link href="/laporan-toko"><NavIcon name="/laporan" />Laporan Pesanan</Link>}
      </div>

      <div className={styles.orderContent}>
        <div className={styles.orderResults}>
          {tab === 'portal' ? <PortalLinks kos={kos} kosId={kosId} /> : tab === 'harga' ? <PriceLists d={d} kosId={kosId} canEdit={finance} onChanged={load} /> : list.length === 0 ? (
            <section className={styles.empty}>
              <div className={styles.emptyArt}><Image src="/grosir-kosong.webp" alt="" fill sizes="(max-width: 600px) 42vw, 240px" /></div>
              <h2>{tab === 'penawaran' ? 'Belum ada penawaran' : tab === 'jalan' ? 'Tidak ada pesanan berjalan' : 'Belum ada pesanan selesai'}</h2>
              <p>{!d.products.length ? 'Tambahkan barang untuk mulai membuat penawaran grosir.' : tab === 'selesai' ? 'Pesanan yang semua barangnya sudah dikirim atau dibatalkan tampil di sini.' : 'Buat penawaran harga untuk pelanggan grosir/toko, lalu konfirmasi menjadi pesanan saat disetujui.'}</p>
              {d.products.length ? <button className={styles.primary} onClick={() => setForm({})}>＋ Buat Penawaran Sekarang</button> : canStock && <Link className={styles.primary} href="/barang">Buka Barang &amp; Stok</Link>}
            </section>
          ) : (
            <DataTable rows={list} caption="Pesanan grosir" onRow={(o) => selectOrder(o.id)} rowLabel={(o) => `${o.number} ${cust.get(o.contact_id)?.name || ''}`} pageSize={50}
              columns={[
                { key: 'date', label: 'Tanggal', sort: (o) => o.order_date, render: (o) => tgl(o.order_date) },
                { key: 'no', label: 'Nomor', sort: (o) => o.number, render: (o) => <span style={{ whiteSpace: 'nowrap' }}>{o.number}</span> },
                { key: 'cust', label: 'Pelanggan', sort: (o) => (cust.get(o.contact_id)?.name || '').toLowerCase(), render: (o) => <><b>{cust.get(o.contact_id)?.name || '—'}</b>{o.customer_ref && <div className="small muted">{/^po/i.test(o.customer_ref) ? '' : 'PO '}{o.customer_ref}</div>}</> },
                { key: 'need', label: 'Perlu', hide: 'tablet', sort: (o) => o.need_date || '', render: (o) => (o.need_date ? tgl(o.need_date) : <span className="muted">—</span>) },
                { key: 'sj', label: 'Surat jalan', hide: 'tablet', align: 'right', render: (o) => d.deliveries.filter((x) => x.order_id === o.id).length || <span className="muted">—</span> },
                { key: 'st', label: 'Status', render: (o) => <><span className={'chip ' + SO_ST[o.status][1]}>{SO_ST[o.status][0]}</span>{o.status === 'penawaran' && o.valid_until && o.valid_until < t0 && <span className="chip bad" style={{ marginLeft: 4 }}>Lewat masa berlaku</span>}{srcChip(o)}</> },
                { key: 'tot', label: 'Total', align: 'right', sort: (o) => Number(o.total), render: (o) => <><b>{rp(o.total)}</b>{['dikonfirmasi', 'sebagian'].includes(o.status) && <div className="small muted">sisa {rp(remainOf(o))}</div>}</> },
              ]}
              card={(o) => { const dvs = d.deliveries.filter((x) => x.order_id === o.id); const expired = o.status === 'penawaran' && o.valid_until && o.valid_until < t0; return <>
                <div className="dt-row"><div className="stack" style={{ gap: 2 }}><b>{cust.get(o.contact_id)?.name || '—'} <span className={'chip ' + SO_ST[o.status][1]} style={{ marginLeft: 4 }}>{SO_ST[o.status][0]}</span>{expired && <span className="chip bad" style={{ marginLeft: 4 }}>Lewat masa berlaku</span>}{srcChip(o)}</b>
                    <span className="small muted">{o.number} · {tgl(o.order_date)}{o.customer_ref ? ` · ${/^po/i.test(o.customer_ref) ? '' : 'PO '}${o.customer_ref}` : ''}{o.need_date ? ` · perlu ${tgl(o.need_date)}` : ''}{dvs.length ? ` · ${dvs.length} surat jalan` : ''}</span></div><div style={{ textAlign: 'right' }}><b>{rp(o.total)}</b>{['dikonfirmasi', 'sebagian'].includes(o.status) && <div className="small muted">sisa {rp(remainOf(o))}</div>}</div></div>
              </>; }} />
          )}
        </div>
        {contentTab && <section className={styles.workflow}>
          <h2>Alur Pesanan Grosir</h2>
          <WholesaleFlow />
        </section>}
      </div>
      {shortcut === 'more' && <Sheet title="Lainnya" onClose={() => setShortcut(null)}>
        <WholesaleFlow />
        <button onClick={() => { setShortcut(null); setTab('harga'); }}>Daftar Harga</button>
        <button onClick={() => { setShortcut(null); setTab('portal'); }}>Portal Pelanggan</button>
      </Sheet>}
      {['order', 'delivery'].includes(shortcut) && <Sheet title={shortcut === 'order' ? 'Buat Pesanan' : 'Buat Surat Jalan'}
        icon={shortcut === 'order' ? '/penjualan' : '/grosir'} onClose={() => setShortcut(null)}>
        {shortcutOrders.length > 0 ? <>
          <p className="small muted">{shortcut === 'order' ? 'Pilih penawaran yang sudah disetujui pelanggan.' : 'Pilih pesanan yang akan dikirim.'}</p>
          {shortcutOrders.map((order) => <button key={order.id} onClick={() => selectOrder(order.id, shortcut === 'order' ? 'konfirmasi' : 'kirim')}>
            {order.number} · {cust.get(order.contact_id)?.name || 'Pelanggan'}
          </button>)}
        </> : shortcut === 'order' ? <SheetEmpty icon="/penjualan" title="Belum ada penawaran"
          text={d.products.length ? 'Buat penawaran terlebih dahulu, lalu konfirmasi setelah pelanggan menyetujuinya.' : 'Tambahkan barang ke katalog sebelum membuat penawaran.'}>
          {d.products.length > 0 && <button className="primary" onClick={() => { setShortcut(null); setForm({}); }}>Buat penawaran</button>}
          {!d.products.length && pathAllowed(kos, '/barang') && <Link href="/barang">Buka katalog barang</Link>}
        </SheetEmpty> : <SheetEmpty icon="/grosir" title="Belum ada pesanan siap dikirim"
          text="Konfirmasi penawaran menjadi pesanan. Setelah itu, pesanan dapat dipilih untuk dibuatkan surat jalan.">
          <button className="primary" onClick={() => { setShortcut(null); setTab('penawaran'); }}>Lihat penawaran</button>
        </SheetEmpty>}
      </Sheet>}
       {shortcut === 'invoice' && <WholesaleInvoices kosId={kosId} onClose={() => setShortcut(null)}
        canCreate={canArea(kos,'sell')} onCreate={() => setShortcut('delivery')} onChanged={bump} />}
      {form && <OrderForm kosId={kosId} kos={kos} d={d} online={form.online} order={form.order} prefill={form.prefill} returnChat={form.prefill && sourceChat} onClose={() => { if (form.prefill) selectOrder(form.order.id); setForm(null); }} onSaved={(id) => { setForm(null); load(); selectOrder(id); }} />}
      {open && d.orders.find((o) => o.id === open) && <OrderDetail key={open} initialMode={detailMode} reloadKey={ver} kos={kos} d={d} order={d.orders.find((o) => o.id === open)} onClose={() => setOpen(null)} onEdit={(o) => { setOpen(null); setForm({ order: o }); }} onChanged={bump} />}
    </div>
  );
}

function GrosirMetric({ tone, icon, label, value, note, badge }) {
  return <article className={styles.metric} data-tone={tone}>
    <span className={styles.metricIcon}><NavIcon name={icon} /></span>
    <div><span>{label}</span><strong>{value}</strong>
      {badge ? <small className={styles.safe}><NavIcon name="done" size={13} />{note}</small> : <small>{note}</small>}
    </div>
  </article>;
}

function WholesaleFlow() {
  return <ol className={styles.flow} aria-label="Tahapan pesanan grosir">
    {[['/resep', 'Penawaran'], ['/konfirmasi', 'Konfirmasi Pesanan'], ['/grosir', 'Pengiriman'], ['/pembayaran', 'Pembayaran']].map(([icon, label]) => (
      <li key={label}><NavIcon name={icon} /><span>{label}</span></li>
    ))}
  </ol>;
}

// Ringkasan kredit pelanggan (batas, piutang, terlambat)
function CreditBox({ cr, extra = 0 }) {
  if (!cr) return null;
  const used = Number(cr.balance) + Number(cr.open_orders) + extra;
  const over = cr.limit != null && used > Number(cr.limit);
  return (
    <div className="unitbox small" style={{ gap: 4 }}>
      <span>Piutang sekarang <b>{rp(cr.balance)}</b>{Number(cr.open_orders) > 0 ? <> · pesanan berjalan <b>{rp(cr.open_orders)}</b></> : null}{cr.terms_days != null ? ` · tempo ${cr.terms_days} hari` : ''}</span>
      {cr.limit != null ? <span style={{ color: over ? 'var(--bad)' : undefined }}>Batas kredit {rp(cr.limit)} · {over ? <b>terlewati {rp(used - Number(cr.limit))}</b> : <>sisa {rp(Number(cr.limit) - used)}</>}</span>
        : <span className="muted">Belum ada batas kredit (atur di Pelanggan & supplier › ketuk nama › Syarat pelanggan).</span>}
      {Number(cr.overdue) > 0 && <span style={{ color: 'var(--bad)' }}>Piutang lewat jatuh tempo {rp(cr.overdue)} (terlama {cr.overdue_days} hari)</span>}
      {cr.price_list && <span>Memakai daftar harga <b>{cr.price_list}</b></span>}
    </div>
  );
}

function OrderForm({ kosId, kos, d, online, order, prefill, returnChat, onClose, onSaved }) {
  const old = order ? d.lines.filter((l) => l.order_id === order.id) : [];
  const [contact, setContact] = useState(order?.contact_id || '');
  const [cr, setCr] = useState(null);
  const [plist, setPlist] = useState(null);
  const [lines, setLines] = useState(() => [
    ...old.map((l) => ({ key: l.id, id: l.id, product_id: l.product_id, unit: l.unit, qty: angka(l.qty), price: angka(l.price), sent: Number(l.qty_sent), ...(prefill ? { originalQty: Number(l.qty), originalPrice: Number(l.price) } : {}) })),
    ...(prefill ? [{ ...prefill, key: uid(), qty: '1', price: '', sent: 0, autoPrice: true }] : []),
  ]);
  const [q, setQ] = useNavigationState('wholesale.q', '');
  const [f, setF] = useState({ customer_ref: order?.customer_ref || '', ship_address: order?.ship_address || '', terms_days: order?.terms_days != null ? String(order.terms_days) : '',
    valid_until: order?.valid_until || (prefill ? '' : plusD(today(), 7)), need_date: order?.need_date || '', note: order?.note || '' });
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [id] = useState(() => order?.id || uid());
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }));
  useEffect(() => {
    if (!contact) { setCr(null); setPlist(null); return; }
    supabase.rpc('customer_credit', { p_contact: contact }).then(({ data }) => {
      setCr(data || null);
      if (data && !order) setF((x) => ({ ...x, ship_address: x.ship_address || data.address || '', terms_days: x.terms_days || (data.terms_days != null ? String(data.terms_days) : '') }));
    });
    supabase.rpc('price_list_for_contact', { p_kos: kosId, p_contact: contact }).then(({ data }) => setPlist(data || null));
  }, [contact]);
  const prodById = new Map(d.products.map((p) => [p.id, p]));
  const priceOf = (p, u) => {
    const li = plist?.items?.find((x) => x.product_id === p.id && x.unit === u.name);
    if (li) return [Number(li.price), 'daftar'];
    if (Number(u.price_wholesale) > 0) return [Number(u.price_wholesale), 'grosir'];
    return [Number(u.price_retail), 'eceran'];
  };
  const w = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const found = w.length ? d.products.filter((p) => w.every((x) => (p.name + ' ' + (p.barcode || '')).toLowerCase().includes(x))).slice(0, 6) : [];
  const addProduct = (p) => {
    const us = unitsOf(p, d.units);
    const u = [...us].sort((a, b) => b.qty - a.qty)[0];
    setLines([...lines, { key: uid(), product_id: p.id, unit: u.name, qty: '1', price: angka(priceOf(p, u)[0]), sent: 0 }]);
    setQ('');
  };
  const setL = (key, patch) => setLines(lines.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  const lineQty = (l) => l.originalQty ?? qtyNum(l.qty);
  const linePrice = (l) => {
    if (!l.autoPrice) return l.originalPrice ?? parseRp(l.price);
    const p = prodById.get(l.product_id);
    const u = p && unitsOf(p, d.units).find((item) => item.name === l.unit);
    return u ? priceOf(p, u)[0] : 0;
  };
  const total = lines.reduce((s, l) => s + (lineQty(l) || 0) * linePrice(l), 0);
  const already = order && ['dikonfirmasi', 'sebagian'].includes(order.status);
  const exposure = cr ? Number(cr.balance) + Number(cr.open_orders) + (already ? 0 : total) : 0;
  const over = cr?.limit != null && !already && exposure > Number(cr.limit);
  const owner = canArea(kos, 'settings');

  const save = async (confirm) => {
    if (!contact) return toast('Pilih pelanggan.');
    if (!lines.length) return toast('Tambahkan barang.');
    const bad = lines.find((l) => !(lineQty(l) > 0) || (l.autoPrice ? !(linePrice(l) > 0) : l.price === ''));
    if (bad) return toast(`Isi jumlah dan harga ${prodById.get(bad.product_id)?.name}.`);
    if (confirm && over && owner && reason.trim().length < 3) return toast('Tulis alasan melewati batas kredit.');
    setBusy(true);
    const { data, error } = await supabase.rpc('so_save', { p_id: id, p_kos: kosId, p: { contact_id: contact, confirm, ...(online ? { online: true } : {}),
      override_reason: confirm && over ? reason : null, ...f, terms_days: f.terms_days === '' ? null : f.terms_days,
      lines: lines.map((l) => ({ id: l.id || null, product_id: l.product_id, unit: l.unit, qty: lineQty(l), ...(l.autoPrice ? {} : { price: linePrice(l) }) })) } });
    setBusy(false);
    if (error) return toast(errMsg(error).replace(/^BATAS_KREDIT:\s*/, ''));
    toast(confirm ? `Pesanan ${data.number} dikonfirmasi` : `${order ? 'Disimpan' : 'Penawaran ' + data.number + ' disimpan'}`);
    (data.warnings || []).forEach((m, i) => setTimeout(() => toast(m), 2500 * (i + 1)));
    onSaved(data.id || id);
  };

  return (
    <Sheet title={order ? `Ubah ${order.number}` : online ? 'Buat Pesanan Online' : 'Penawaran / pesanan baru'} onClose={onClose}>
      {returnChat && <BackLink href={'/chat?c=' + encodeURIComponent(returnChat)} className="small">Kembali ke percakapan</BackLink>}
      <Field label="Pelanggan"><select value={contact} onChange={(e) => setContact(e.target.value)} disabled={Boolean(prefill) || (order && order.status !== 'penawaran' && d.deliveries.some((x) => x.order_id === order.id))}>
        <option value="">— pilih pelanggan —</option>{d.customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
      {!d.customers.length && <span className="small muted">Belum ada pelanggan. Tambahkan dulu di <Link href="/kontak?baru=1">Pelanggan & supplier</Link>.</span>}
      <CreditBox cr={cr} extra={already ? 0 : total} />

      <span className="label">Barang</span>
      {lines.map((l) => {
        const p = prodById.get(l.product_id); if (!p) return null;
        const us = unitsOf(p, d.units);
        const u = us.find((x) => x.name === l.unit) || us[0];
        const [ref, src] = priceOf(p, u);
        return (
          <div className="unitbox" key={l.key}>
            <div className="row between" style={{ flexWrap: 'nowrap' }}><b className="small">{p.name}</b>{l.sent > 0 ? <span className="small muted">terkirim {angka(l.sent)}</span> : <button className="sm ghost" onClick={() => setLines(lines.filter((x) => x.key !== l.key))}>Hapus</button>}</div>
            <div className="row">
              <Field label="Jumlah"><input inputMode="decimal" value={l.qty} onChange={(e) => setL(l.key, { qty: e.target.value, originalQty: null })} /></Field>
              <Field label="Satuan"><select value={l.unit} disabled={l.sent > 0} onChange={(e) => { const nu = us.find((x) => x.name === e.target.value); setL(l.key, { unit: e.target.value, price: angka(priceOf(p, nu)[0]), autoPrice: l.autoPrice, originalPrice: null }); }}>{us.map((x) => <option key={x.name} value={x.name}>{x.name}{Number(x.qty) !== 1 ? ` (${angka(x.qty)} ${p.base_unit})` : ''}</option>)}</select></Field>
              <Field label={`Harga per ${l.unit}`}><input inputMode="numeric" value={l.autoPrice ? angka(ref) : l.price} onChange={(e) => setL(l.key, { price: e.target.value, autoPrice: false, originalPrice: null })} /></Field>
            </div>
            <span className="small muted">{rp((lineQty(l) || 0) * linePrice(l))} · harga {src === 'daftar' ? 'daftar pelanggan' : src} {rp(ref)}{linePrice(l) !== ref ? ' (diubah)' : ''} · stok {angka(p.stock)} {p.base_unit}</span>
          </div>
        );
      })}
      <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="+ Cari barang (nama atau barcode)" aria-label="Cari barang" />
      {found.length > 0 && <div className="list">{found.map((p) => <button key={p.id} className="li click" onClick={() => addProduct(p)} style={LI}><span>{p.name}</span><span className="small muted">tambah ›</span></button>)}</div>}
      {w.length > 0 && found.length === 0 && <p className="small muted" style={{ margin: 0 }}>Tidak ditemukan. Tambahkan dulu di <Link href="/barang">Barang & stok</Link>.</p>}
      <div className="row between" style={{ fontSize: 20 }}><b>Total</b><b>{rp(total)}</b></div>

      <div className="row">
        <Field label="No. PO pelanggan (opsional)"><input value={f.customer_ref} maxLength={60} onChange={(e) => set('customer_ref', e.target.value)} /></Field>
        <Field label="Tempo bayar (hari)" hint="kosong = ikut pelanggan"><input inputMode="numeric" value={f.terms_days} onChange={(e) => set('terms_days', e.target.value.replace(/\D/g, ''))} placeholder="mis. 14" /></Field>
      </div>
      <Field label="Alamat kirim"><input value={f.ship_address} maxLength={300} onChange={(e) => set('ship_address', e.target.value)} placeholder="kosong = ambil sendiri" /></Field>
      <div className="row">
        {(!order || order.status === 'penawaran') && <Field label="Penawaran berlaku sampai"><input type="date" value={f.valid_until} onChange={(e) => set('valid_until', e.target.value)} /></Field>}
        <Field label="Dibutuhkan tanggal (opsional)"><input type="date" value={f.need_date} onChange={(e) => set('need_date', e.target.value)} /></Field>
      </div>
      <Field label="Catatan (opsional)"><input value={f.note} maxLength={500} onChange={(e) => set('note', e.target.value)} placeholder="mis. harga belum termasuk ongkir" /></Field>
      {(!order || order.status === 'penawaran') && over && (owner
        ? <Field label="Alasan melewati batas kredit (wajib bila langsung dikonfirmasi)"><input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="mis. pelanggan lama, bayar tiap Jumat" /></Field>
        : <div className="notice small">Pesanan ini melewati batas kredit pelanggan. Simpan sebagai penawaran, lalu minta pemilik/pengelola mengonfirmasi.</div>)}
      {(!order || order.status === 'penawaran') ? (
        <div className="row">
          <button disabled={busy} onClick={() => save(false)}>{busy ? 'Menyimpan…' : 'Simpan penawaran'}</button>
          <button className="primary" disabled={busy || (over && !owner)} onClick={() => save(true)}>Simpan & jadikan pesanan</button>
        </div>
      ) : <button className="cta" disabled={busy} onClick={() => save(false)}>{busy ? 'Menyimpan…' : 'Simpan perubahan'}</button>}
      <span className="small muted">Penawaran & pesanan belum mengubah stok atau uang. Stok berkurang dan faktur terbit saat surat jalan dibuat.</span>
    </Sheet>
  );
}
const plusD = (iso, n) => new Date(new Date(iso + 'T00:00:00Z').getTime() + n * 864e5).toISOString().slice(0, 10);

function OrderDetail({ initialMode, kos, reloadKey, d, order: o, onClose, onEdit, onChanged }) {
  const c = d.customers.find((x) => x.id === o.contact_id);
  const lines = d.lines.filter((l) => l.order_id === o.id);
  const dvs = d.deliveries.filter((x) => x.order_id === o.id);
  const [cr, setCr] = useState(null);
  const [mode, setMode] = useState(initialMode); // kirim | konfirmasi | batal | supplier
  const [procurement, setProcurement] = useState(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { supabase.rpc('customer_credit', { p_contact: o.contact_id }).then(({ data }) => setCr(data || null)); }, [o.id, o.status]);
  const [sc, setSc] = useState(null);
  useEffect(() => {
    if (o.status !== 'penawaran') return;
    const controller = new AbortController();
    supabase.rpc('so_stock_check', { p_order: o.id }).abortSignal(controller.signal).then(({ data }) => {
      if (!controller.signal.aborted) setSc(data);
    });
    return () => controller.abort();
  }, [o.id, o.status, o.updated_at]);
  const short = (sc || []).filter((x) => Number(x.need) > Number(x.available) + 0.0005);
  const remaining = lines.reduce((a, l) => a + (Number(l.qty) - Number(l.qty_sent)) * Number(l.price), 0);
  const owner = canArea(kos, 'settings');
  const over = cr?.limit != null && o.status === 'penawaran' && Number(cr.balance) + Number(cr.open_orders) + Number(o.total) > Number(cr.limit);
  const act = async (fn, args, ok) => {
    setBusy(true);
    const { data, error } = await supabase.rpc(fn, args);
    setBusy(false);
    if (error) { toast(errMsg(error).replace(/^BATAS_KREDIT:\s*/, '')); return null; }
    if (ok) toast(ok);
    (data?.warnings || []).forEach((m, i) => setTimeout(() => toast(m), 2500 * (i + 1)));
    setMode(null); setReason(''); onChanged();
    return data || true;
  };
  const publicQuote = o.portal_kind === 'penawaran' && Boolean(o.portal_guest_hash);
  const [offerMessage, setOfferMessage] = useState('');
  const [publicSlug, setPublicSlug] = useState(null);
  useEffect(() => {
    if (!publicQuote) return;
    supabase.from('public_pages').select('slug').eq('kos_id', o.kos_id).maybeSingle().then(({ data }) => setPublicSlug(data?.slug || null));
  }, [publicQuote, o.kos_id]);
  async function downloadQuote() {
    const { data: session } = await supabase.auth.getSession();
    const response = await fetch(`/api/portal-shop?attachment=${o.id}`, { headers: { Authorization: `Bearer ${session.session?.access_token || ''}` } });
    const result = await response.json().catch(() => ({}));
    if (!result.url) { toast(result.error || 'Gagal membuka lampiran.'); return; }
    window.location.assign(result.url);
  }
  const guestLink = publicSlug ? `${typeof window === 'undefined' ? '' : window.location.origin}/b/${publicSlug}?tampilan=lacak&id=${o.id}` : '';
  const waText = `Halo ${c?.name || ''}, berikut ${o.status === 'penawaran' ? 'penawaran harga' : 'pesanan'} ${o.number} dari ${kos.name}:\n\n` +
    lines.map((l) => `• ${l.name} ${angka(l.qty)} ${l.unit} × ${rp(l.price)} = ${rp(l.line_total)}`).join('\n') +
    `\n\nTotal ${rp(o.total)}${o.terms_days ? `\nPembayaran tempo ${o.terms_days} hari setelah barang dikirim` : ''}${o.status === 'penawaran' && o.valid_until ? `\nBerlaku sampai ${tgl(o.valid_until)}` : ''}${o.note ? `\n${o.note}` : ''}` +
    (publicQuote && o.quote_revision && guestLink
      ? `\n\nTinjau dan setujui penawaran di browser yang dipakai saat mengajukan: ${guestLink}`
      : '\n\nBalas pesan ini untuk konfirmasi. Terima kasih.');
  return (
    <Sheet title={`${o.number} · ${c?.name || ''}`} onClose={onClose}>
      <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}><ChatButton kosId={kos.id} type="so_order" id={o.id} /></div>
      {o.status !== 'batal' && <TrackingControls track={{ type: 'so_order', id: o.id, status: o.status, prepared_at: o.prepared_at, deliveries: dvs }} onChanged={onChanged} />}
      <div className="row" style={{ gap: 6 }}><span className={'chip ' + SO_ST[o.status][1]}>{SO_ST[o.status][0]}</span>{o.source === 'portal' && <span className="chip">{o.portal_guest_hash ? 'Dari portal bisnis publik' : 'Dari portal pelanggan'}{o.portal_kind === 'penawaran' ? ' · minta penawaran' : ''}</span>}{o.customer_ref && <span className="chip">{/^po/i.test(o.customer_ref) ? '' : 'PO '}{o.customer_ref}</span>}</div>
      {o.portal_fulfillment && <div className="unitbox small">
        <b>{o.portal_fulfillment === 'antar' ? 'Kirim ke alamat' : 'Ambil di toko'}</b>
        {o.portal_payment && <span>{PORTAL_PAY[o.portal_payment]} · pilihan pembeli</span>}
      </div>}
      <dl className="kv">
        <dt>Tanggal</dt><dd>{tgl(o.order_date)}</dd>
        {o.status === 'penawaran' && o.valid_until && <><dt>Berlaku sampai</dt><dd>{tgl(o.valid_until)}</dd></>}
        {o.need_date && <><dt>Dibutuhkan</dt><dd>{tgl(o.need_date)}</dd></>}
        <dt>Alamat kirim</dt><dd>{o.ship_address || 'ambil sendiri'}</dd>
        <dt>Tempo bayar</dt><dd>{o.terms_days != null ? `${o.terms_days} hari` : '—'}</dd>
        {o.note && <><dt>Catatan</dt><dd>{o.note}</dd></>}
        {o.quote_counter && <><dt>Negosiasi pelanggan</dt><dd style={{ whiteSpace: 'pre-wrap' }}>{o.quote_counter}</dd></>}
        {o.quote_purpose && <><dt>Tujuan</dt><dd>{o.quote_purpose}</dd></>}
        {o.quote_manual && <><dt>Daftar kebutuhan</dt><dd style={{ whiteSpace: 'pre-wrap' }}>{o.quote_manual}</dd></>}
        {o.quote_filename && <><dt>Lampiran</dt><dd><button type="button" onClick={() => downloadQuote().catch(() => toast('Gagal membuka lampiran.'))}>{o.quote_filename}</button></dd></>}
        {o.quote_accepted_at && <><dt>Persetujuan pelanggan</dt><dd>{tgl(o.quote_accepted_at)}</dd></>}
        {o.credit_check?.override && <><dt>Lewat batas kredit</dt><dd>{o.credit_check.override}</dd></>}
        {o.close_reason && <><dt>Alasan ditutup</dt><dd>{o.close_reason}</dd></>}
      </dl>
      {o.status !== 'selesai' && o.status !== 'batal' && <CreditBox cr={cr} extra={o.status === 'penawaran' ? Number(o.total) : 0} />}
      <section className="panel" style={{ gap: 6 }}><span className="label">Barang</span>
        <div className="list">{lines.map((l) => (
          <div className="li" key={l.id}><div className="main"><b className="small">{l.name}</b><span className="small muted">{angka(l.qty)} {l.unit} × {rp(l.price)}{Number(l.qty_sent) > 0 ? ` · terkirim ${angka(l.qty_sent)}` : ''}{['dikonfirmasi', 'sebagian'].includes(o.status) && Number(l.qty) > Number(l.qty_sent) ? ` · sisa ${angka(Number(l.qty) - Number(l.qty_sent))}` : ''}</span></div><b className="small">{rp(l.line_total)}</b></div>
        ))}</div>
        <div className="row between"><b>Total</b><b>{rp(o.total)}</b></div>
        {['dikonfirmasi', 'sebagian'].includes(o.status) && <span className="small muted">Belum dikirim senilai {rp(remaining)}</span>}
        {o.status === 'penawaran' && sc && (short.length ? <div className="notice small">Bila dikonfirmasi, stok belum cukup untuk: {short.map((x) => `${x.name} (perlu ${angka(Number(x.need) / Number(x.unit_qty))} ${x.unit}, tersedia ${angka(Math.max(0, Number(x.available)) / Number(x.unit_qty))}${Number(x.incoming) > 0 ? `, akan datang ${angka(Number(x.incoming) / Number(x.unit_qty))}` : ''})`).join('; ')}. Pesanan tetap bisa dikonfirmasi & dikirim bertahap.</div>
          : <span className="small" style={{ color: 'var(--good)' }}>Stok tersedia cukup.</span>)}
      </section>

      {(o.source === 'portal' || o.online_manual) && ['dikonfirmasi','sebagian'].includes(o.status) &&
        <OnlineChecklist key={o.updated_at} order={o} lines={lines} progress={procurement} canEdit={canArea(kos,'sell')}
          onChanged={onChanged} focus={mode === 'checklist'} />}
      {mode === 'stok' && <p className="notice small">Reservasi tercatat otomatis setelah konfirmasi. Lihat stok siap, kekurangan, dan pesanan supplier di Pemenuhan pesanan.</p>}
      {o.status !== 'penawaran' && <OrderProcurement order={o} reloadKey={reloadKey} editingPurchase={mode === 'supplier'}
        onEditPurchase={(edit) => setMode(edit ? 'supplier' : null)} onSaved={onChanged} onProgress={setProcurement} />}

      {dvs.length > 0 && <section className="panel" style={{ gap: 6 }}><span className="label">Surat jalan & faktur</span>
        {dvs.map((x) => <DeliveryRow key={x.id} x={x} kos={kos} onChanged={onChanged} />)}</section>}

      {mode === 'kirim' && <DeliverForm o={o} c={c} lines={lines}
        readyLines={procurement?.purchases.length ? procurement.lines : null} onDone={() => { setMode(null); onChanged(); }} />}
      {mode === 'batal' && <div className="unitbox"><Field label={dvs.some((x) => x.status !== 'gagal') ? 'Alasan menutup sisa pesanan' : 'Alasan membatalkan'}><input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="mis. pelanggan tidak jadi, stok habis" /></Field>
        <button className="danger" disabled={busy} onClick={() => act('so_cancel', { p_order: o.id, p_reason: reason }, dvs.some((x) => x.status !== 'gagal') ? 'Sisa pesanan ditutup' : 'Pesanan dibatalkan')}>Ya, {dvs.some((x) => x.status !== 'gagal') ? 'tutup sisa' : 'batalkan'}</button></div>}
      {mode === 'konfirmasi' && <div className="unitbox">
        {over && owner && <Field label="Alasan melewati batas kredit"><input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="mis. pelanggan lama, bayar tiap Jumat" /></Field>}
        {over && !owner && <span className="small" style={{ color: 'var(--bad)' }}>Melewati batas kredit — hanya pemilik/pengelola yang bisa mengonfirmasi.</span>}
        <button className="primary" disabled={busy || (over && !owner)} onClick={() => act('so_confirm', { p_order: o.id, p_override: reason || null }, 'Penawaran dikonfirmasi jadi pesanan')}>Konfirmasi jadi pesanan</button></div>}

      {publicQuote && o.status === 'penawaran' && mode === 'publish' && <div className="unitbox">
        <Field label="Pesan untuk pelanggan (opsional)"><textarea maxLength={500} value={offerMessage} onChange={(event) => setOfferMessage(event.target.value)} /></Field>
        <button className="primary" disabled={busy} onClick={() => act('portal_quote_publish', { p_order: o.id, p_message: offerMessage }, 'Penawaran tersedia untuk ditinjau pelanggan')}>Tampilkan ke pelanggan</button>
      </div>}
      <div className="row" style={{ flexWrap: 'wrap' }}>
        {publicQuote && o.status === 'penawaran' && mode !== 'publish' && <button className="primary" disabled={!lines.length} onClick={() => { setOfferMessage(o.quote_message || ''); setMode('publish'); }}>{o.quote_revision ? 'Kirim ulang penawaran' : 'Kirim penawaran ke portal'}</button>}
        {o.status === 'penawaran' && mode !== 'konfirmasi' && lines.length > 0 && <button className="primary" onClick={() => setMode('konfirmasi')}>{o.source === 'portal' && o.portal_kind !== 'penawaran' ? 'Konfirmasi pesanan pelanggan' : 'Pelanggan setuju → jadikan pesanan'}</button>}
        {['dikonfirmasi', 'sebagian'].includes(o.status) && mode !== 'kirim' && mode !== 'supplier' && <button className="primary" onClick={() => setMode('kirim')}>Buat surat jalan</button>}
        {!['selesai', 'batal'].includes(o.status) && mode !== 'supplier' && <button onClick={() => onEdit(o)}>Ubah</button>}
        <Link href={`/dokumen/grosir/${o.id}`}><button>{o.status === 'penawaran' ? 'Cetak penawaran' : 'Cetak pesanan'}</button></Link>
        {c?.phone && <TransactionWhatsApp kind="order" id={o.id} phone={c.phone} text={waText}>Kirim WA</TransactionWhatsApp>}
        {!['selesai', 'batal'].includes(o.status) && mode !== 'batal' && mode !== 'supplier' && <button className="ghost danger" onClick={() => setMode('batal')}>{dvs.some((x) => x.status !== 'gagal') ? 'Tutup sisa' : 'Batalkan'}</button>}
      </div>
    </Sheet>
  );
}

function DeliverForm({ o, c, lines, readyLines, onDone }) {
  const open = lines.filter((l) => Number(l.qty) > Number(l.qty_sent));
  const [qty, setQty] = useState(() => Object.fromEntries(open.map((line) => {
    const initial = readyLines ? readyLines.find((row) => row.id === line.id)?.ready ?? 0 : Number(line.qty) - Number(line.qty_sent);
    return [line.id, String(initial).replace('.', ',')];
  })));
  const [method, setMethod] = useState('kasbon');
  const [driver, setDriver] = useState('');
  const [vehicle, setVehicle] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [id] = useState(uid);
  const total = open.reduce((a, l) => a + (qtyNum(qty[l.id]) || 0) * Number(l.price), 0);
  const go = async () => {
    const rows = open.map((l) => ({ line_id: l.id, qty: qtyNum(qty[l.id]) || 0 })).filter((x) => x.qty > 0);
    if (!rows.length) return toast('Isi jumlah barang yang dikirim.');
    setBusy(true);
    const { data, error } = await supabase.rpc('so_deliver', { p_id: id, p_order: o.id, p: { lines: rows, method, driver, vehicle, note } });
    setBusy(false);
    if (error) return toast(errMsg(error));
    toast(`Surat jalan ${data.number} & faktur ${data.invoice} dibuat · ${rp(data.total)}`);
    onDone();
  };
  const terms = o.terms_days ?? c?.terms_days;
  return (
    <div className="unitbox" style={{ gap: 8 }}>
      <b>Surat jalan baru</b>
      {o.portal_payment && <span className="small muted">Pembeli memilih {PORTAL_PAY[o.portal_payment]}. Catat pembayaran sesuai dana yang sudah diterima.</span>}
      {readyLines && <span className="small muted">Jumlah awal mengikuti stok yang siap diserahkan.</span>}
      {open.map((l) => (
        <div className="row between" key={l.id} style={{ flexWrap: 'nowrap', gap: 8 }}>
          <span className="small" style={{ minWidth: 0 }}>{l.name}<br /><span className="muted">sisa {angka(Number(l.qty) - Number(l.qty_sent))} {l.unit}</span></span>
          <input inputMode="decimal" value={qty[l.id] ?? ''} onChange={(e) => setQty({ ...qty, [l.id]: e.target.value })} style={{ width: 90, flex: 'none' }} aria-label={`Jumlah kirim ${l.name}`} />
        </div>
      ))}
      <span className="small muted">Kurangi jumlahnya bila dikirim bertahap; sisanya tetap di pesanan.</span>
      <div className="seg">{Object.entries(PAY).map(([k, l]) => <button key={k} className={method === k ? 'on' : ''} onClick={() => setMethod(k)}>{k === 'kasbon' && terms != null ? `Piutang ${terms} hari` : l}</button>)}</div>
      <div className="row">
        <Field label="Sopir (opsional)"><input value={driver} maxLength={60} onChange={(e) => setDriver(e.target.value)} /></Field>
        <Field label="No. kendaraan (opsional)"><input value={vehicle} maxLength={30} onChange={(e) => setVehicle(e.target.value)} placeholder="E 1234 AB" /></Field>
      </div>
      <Field label="Catatan (opsional)"><input value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} /></Field>
      <button className="cta" disabled={busy} onClick={go}>{busy ? 'Memproses…' : `Kirim & terbitkan faktur · ${rp(total)}`}</button>
      <span className="small muted">Stok berkurang dan faktur (penjualan grosir) tercatat {method === 'kasbon' ? 'sebagai piutang' : `lunas ${PAY[method].toLowerCase()}`} — sama dengan transaksi Kasir, masuk laporan & pembukuan.</span>
    </div>
  );
}

function DeliveryRow({ x, kos, onChanged }) {
  const [mode, setMode] = useState(null);
  const [v, setV] = useState('');
  const [busy, setBusy] = useState(false);
  const go = async (status) => {
    setBusy(true);
    const { error } = await supabase.rpc('so_delivery_status', { p_delivery: x.id, p_status: status, p_recipient: status === 'diterima' ? v : null, p_note: status === 'gagal' ? v : null });
    setBusy(false);
    if (error) return toast(errMsg(error));
    toast(status === 'diterima' ? 'Ditandai diterima' : 'Gagal kirim: faktur dibatalkan, stok & piutang kembali');
    setMode(null); onChanged();
  };
  return (
    <div className="li" style={{ display: 'block' }}>
      <div className="row between" style={{ flexWrap: 'nowrap' }}><span className="small"><b>{x.number}</b> · {tgl(x.ship_date)}{x.driver ? ` · ${x.driver}` : ''}{x.recipient ? ` · diterima ${x.recipient}` : ''}</span><span className={'chip ' + DV_ST[x.status][1]}>{DV_ST[x.status][0]}</span></div>
      {x.status === 'gagal' && x.note && <span className="small muted">{x.note}</span>}
      <div className="row" style={{ gap: 6, marginTop: 6, flexWrap: 'wrap' }}>
        <Link href={`/dokumen/grosir/${x.order_id}?sj=${x.id}`}><button className="sm">Surat jalan</button></Link>
        {x.status !== 'gagal' && <Link href={`/dokumen/grosir/${x.order_id}?faktur=${x.id}`}><button className="sm">Faktur</button></Link>}
        {x.status === 'dikirim' && <button className="sm primary" onClick={() => setMode('diterima')}>Sudah diterima</button>}
        {x.status === 'dikirim' && canArea(kos, 'finance') && <button className="sm ghost danger" onClick={() => setMode('gagal')}>Gagal kirim</button>}
      </div>
      {mode && <div className="row" style={{ marginTop: 6, flexWrap: 'nowrap' }}>
        <input value={v} onChange={(e) => setV(e.target.value)} placeholder={mode === 'diterima' ? 'Nama penerima (opsional)' : 'Alasan, mis. toko tutup'} aria-label={mode === 'diterima' ? 'Nama penerima' : 'Alasan gagal kirim'} />
        <button className={'sm ' + (mode === 'diterima' ? 'primary' : 'danger')} disabled={busy} onClick={() => go(mode)}>Simpan</button>
      </div>}
    </div>
  );
}

// Daftar harga khusus (reseller, toko langganan, dll.) — harga per barang & satuan
function PriceLists({ d, kosId, canEdit, onChanged }) {
  const [open, setOpen] = useState(null);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const usedBy = (id) => d.customers.filter((c) => c.price_list_id === id);
  const add = async () => {
    if (!name.trim()) return toast('Isi nama daftar harga.');
    setBusy(true);
    const { data, error } = await supabase.rpc('price_list_save', { p_kos: kosId, p_id: null, p_name: name, p_note: null });
    setBusy(false);
    if (error) return toast(errMsg(error));
    setName(''); onChanged(); setOpen(data);
  };
  return (
    <div className="stack">
      <p className="small muted" style={{ margin: 0 }}>Harga khusus untuk kelompok pelanggan (mis. <b>Reseller</b>, <b>Toko langganan</b>). Pasangkan ke pelanggan di <Link href="/kontak">Pelanggan & supplier</Link> › ketuk nama › Syarat pelanggan. Berlaku di pesanan grosir dan di Kasir saat pelanggannya dipilih. Barang yang tidak diisi memakai harga grosir (atau eceran bila harga grosir kosong).</p>
      {d.lists.length === 0 ? <Empty title="Belum ada daftar harga" text="Buat daftar harga pertama, lalu isi harga khususnya per barang." /> :
        <section className="panel"><div className="list">{d.lists.map((pl) => (
          <button key={pl.id} className="li click" style={LI} onClick={() => setOpen(pl.id)}><div className="main"><b>{pl.name}{(() => { const t = today(); return pl.valid_to && pl.valid_to < t ? <span className="chip bad" style={{ marginLeft: 6 }}>Berakhir</span> : pl.valid_from && pl.valid_from > t ? <span className="chip" style={{ marginLeft: 6 }}>Mulai {tgl(pl.valid_from)}</span> : pl.valid_to ? <span className="chip good" style={{ marginLeft: 6 }}>s.d. {tgl(pl.valid_to)}</span> : null; })()}</b><span className="small muted">{usedBy(pl.id).length} pelanggan{usedBy(pl.id).length ? `: ${usedBy(pl.id).slice(0, 3).map((c) => c.name).join(', ')}${usedBy(pl.id).length > 3 ? '…' : ''}` : ''}</span></div><span className="small muted" style={{ whiteSpace: 'nowrap', flex: 'none' }}>atur ›</span></button>
        ))}</div></section>}
      {canEdit && <div className="row" style={{ flexWrap: 'nowrap' }}><input value={name} onChange={(e) => setName(e.target.value)} placeholder="Nama daftar harga baru, mis. Reseller" maxLength={60} aria-label="Nama daftar harga" /><button className="primary" disabled={busy} onClick={add}>Buat</button></div>}
      {!canEdit && <span className="small muted">Hanya pemilik/bagian keuangan yang bisa mengubah daftar harga.</span>}
      {open && d.lists.find((x) => x.id === open) && <PriceListEdit pl={d.lists.find((x) => x.id === open)} d={d} canEdit={canEdit} onClose={() => setOpen(null)} onChanged={onChanged} />}
    </div>
  );
}

function PriceListEdit({ pl, d, canEdit, onClose, onChanged }) {
  const [items, setItems] = useState(null);
  const [q, setQ] = useState('');
  const load = () => supabase.from('price_list_items').select('*').eq('list_id', pl.id).then(({ data }) => setItems(data || []));
  useEffect(() => { load(); }, [pl.id]);
  const val = (pid, unit) => items?.find((x) => x.product_id === pid && x.unit === unit);
  // Masa berlaku (server: price_list_dates_set). Kosong = tanpa batas. Di luar masa → pelanggan kembali ke harga biasa.
  const [from, setFrom] = useState(pl.valid_from || '');
  const [to, setTo] = useState(pl.valid_to || '');
  const saveDates = async () => {
    if (from && to && to < from) return toast('Tanggal berakhir harus sama atau sesudah tanggal mulai.');
    const { error } = await supabase.rpc('price_list_dates_set', { p_list: pl.id, p_from: from || null, p_to: to || null });
    if (error) return toast(errMsg(error));
    toast('Masa berlaku disimpan'); onChanged();
  };
  const save = async (p, u, raw) => {
    const v = raw.trim() === '' ? null : parseRp(raw);
    const cur = val(p.id, u.name);
    if ((cur ? Number(cur.price) : null) === v) return;
    const { error } = await supabase.rpc('price_list_item_set', { p_list: pl.id, p_product: p.id, p_unit: u.name, p_price: v });
    if (error) return toast(errMsg(error));
    toast(v == null ? `${p.name} ${u.name}: kembali ke harga biasa` : `${p.name} ${u.name}: ${rp(v)}`); load();
  };
  const archive = async () => {
    if (!window.confirm(`Hapus daftar harga "${pl.name}"? Pelanggan yang memakainya kembali ke harga biasa.`)) return;
    const { error } = await supabase.rpc('price_list_archive', { p_list: pl.id });
    if (error) return toast(errMsg(error));
    onClose(); onChanged();
  };
  const w = q.trim().toLowerCase();
  const prods = d.products.filter((p) => !w || p.name.toLowerCase().includes(w));
  return (
    <Sheet title={`Daftar harga · ${pl.name}`} onClose={onClose}>
      <div className="row">
        <Field label="Berlaku mulai"><input type="date" value={from} onChange={(e) => setFrom(e.target.value)} disabled={!canEdit} /></Field>
        <Field label="Berakhir"><input type="date" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} disabled={!canEdit} /></Field>
      </div>
      {canEdit && <button className="sm" style={{ alignSelf: 'flex-start' }} onClick={saveDates}>Simpan masa berlaku</button>}
      <span className="small muted">Kosongkan tanggal = berlaku terus. Di luar masa berlaku, pelanggan otomatis kembali ke harga biasa di pesanan grosir dan Kasir.</span>
      <span className="small muted">Isi harga khusus lalu ketuk di luar kolom untuk menyimpan. Kosongkan = kembali ke harga biasa. {items ? `${items.length} harga khusus.` : ''}</span>
      <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cari barang" aria-label="Cari barang" />
      {!items ? <Loading /> : <div className="list">{prods.slice(0, 80).map((p) => unitsOf(p, d.units).map((u) => {
        const cur = val(p.id, u.name);
        const base = Number(u.price_wholesale) > 0 ? Number(u.price_wholesale) : Number(u.price_retail);
        return (
          <div className="li" key={p.id + u.name} style={{ gap: 8 }}>
            <div className="main" style={{ minWidth: 0 }}><b className="small">{p.name} · {u.name}</b><span className="small muted">biasa {rp(base)}{Number(u.price_wholesale) > 0 ? ' (grosir)' : ''}</span></div>
            <input key={(cur?.price ?? '') + ''} inputMode="numeric" defaultValue={cur ? angka(cur.price) : ''} placeholder="harga khusus" disabled={!canEdit}
              onBlur={(e) => save(p, u, e.target.value)} style={{ width: 120, flex: 'none' }} aria-label={`Harga khusus ${p.name} ${u.name}`} />
          </div>
        );
      }))}</div>}
      {prods.length > 80 && <span className="small muted">Menampilkan 80 barang pertama — cari untuk menemukan barang lain.</span>}
      {canEdit && <button className="ghost danger" onClick={archive}>Hapus daftar harga ini</button>}
    </Sheet>
  );
}

// Portal pelanggan grosir: link pribadi per pelanggan (/c/<token>) — buat, salin, kirim WA, ganti, matikan. Server: cportal_list/link/off.
function PortalLinks({ kos, kosId }) {
  const [d, setD] = useState(null);
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(null);
  const load = () => supabase.rpc('cportal_list', { p_kos: kosId }).then(({ data, error }) => (error ? toast(errMsg(error)) : setD(data)));
  useEffect(() => { load(); }, [kosId]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!d) return <Loading />;
  const day = (ts) => tgl(new Date(ts).toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' }));
  const url = (t) => `${typeof window !== 'undefined' ? window.location.origin : ''}/c/${t}`;
  const run = async (c, fn, args, ok) => {
    setBusy(c.id);
    const { data, error } = await supabase.rpc(fn, args);
    setBusy(null);
    if (error) { toast(errMsg(error)); return null; }
    if (ok) toast(ok);
    load(); return data;
  };
  const copy = async (t) => { try { await navigator.clipboard.writeText(url(t)); toast('Link disalin'); } catch { window.prompt('Salin link ini:', url(t)); } };
  const waText = (c, t) => `Halo ${c.name}, ini link portal pelanggan ${kos.name}. Anda bisa melihat harga khusus, memesan, memantau pengiriman, dan melihat tagihan kapan saja:\n${url(t)}\n\nLink ini pribadi untuk ${c.name}, mohon tidak dibagikan.`;
  const s = q.trim().toLowerCase();
  const list = d.customers.filter((c) => !s || c.name.toLowerCase().includes(s) || String(c.phone || '').includes(s));
  const active = d.customers.filter((c) => c.token).length;
  return (
    <div className="stack">
      <section className="panel" style={{ gap: 6 }}>
        <h3>Portal pelanggan grosir</h3>
        <p className="small muted" style={{ margin: 0 }}>Setiap pelanggan mendapat link pribadi (tanpa sandi) untuk melihat harga miliknya (daftar harga, harga grosir, harga beli banyak), memesan atau minta penawaran, memantau surat jalan, dan melihat faktur & sisa piutang. Pesanan dari portal masuk ke tab <b>Penawaran</b> dengan tanda “Baru dari portal” — Anda tetap yang mengonfirmasi (cek stok & batas kredit). Angka stok dan harga modal tidak pernah ditampilkan.</p>
        {d.allowed && !d.module && <div className="notice small">Modul Penawaran & pesanan pelanggan sedang mati — pelanggan belum bisa membuka portal. Aktifkan di Pusat konfigurasi.</div>}
        {d.allowed && <span className="small muted">{active} pelanggan punya link aktif.</span>}
      </section>
      {!d.allowed && <FiturUpgrade kosId={kosId} owner={canArea(kos, 'team')} plan="pro" event="PORTAL.PUBLIC_PAGE.REQUESTED" title="Portal pelanggan tersedia di Paket Pro"
        text="Pelanggan grosir memesan sendiri dengan harga khusus mereka, memantau pengiriman, dan melihat tagihan lewat link pribadi." />}
      {d.customers.length === 0 ? <Empty title="Belum ada pelanggan" text="Tambahkan pelanggan di Pelanggan & supplier dulu." /> : <>
        <input type="search" placeholder="Cari pelanggan" value={q} onChange={(e) => setQ(e.target.value)} />
        <section className="panel" style={{ padding: 0 }}><div className="list">{list.map((c) => (
          <div className="li" key={c.id} style={{ flexWrap: 'wrap', gap: 8, padding: '12px 14px' }}>
            <div className="main" style={{ minWidth: 0 }}><b className="small" style={{ overflowWrap: 'anywhere' }}>{c.name}</b>
              <span className="small muted">{c.token ? `Link aktif sejak ${day(c.at)} · ${c.seen ? `terakhir dibuka ${day(c.seen)}` : 'belum pernah dibuka'}${c.orders ? ` · ${c.orders} pesanan portal` : ''}` : 'Belum punya link'}</span></div>
            <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
              {c.token ? <>
                <button className="sm" onClick={() => copy(c.token)}>Salin link</button>
                {c.phone && <a href={waLink(c.phone, waText(c, c.token))} target="_blank" rel="noreferrer"><button className="sm">Kirim WA</button></a>}
                <button className="sm ghost" disabled={busy === c.id} onClick={() => window.confirm(`Ganti link ${c.name}? Link lama langsung tidak berlaku.`) && run(c, 'cportal_link', { p_contact: c.id, p_reset: true }, 'Link diganti — kirim link baru ke pelanggan')}>Ganti link</button>
                <button className="sm ghost danger" disabled={busy === c.id} onClick={() => window.confirm(`Matikan portal ${c.name}?`) && run(c, 'cportal_off', { p_contact: c.id }, 'Portal dimatikan')}>Matikan</button>
              </> : <button className="sm primary" disabled={!d.allowed || busy === c.id} onClick={() => run(c, 'cportal_link', { p_contact: c.id, p_reset: false }, 'Link dibuat')}>Buat link</button>}
            </div>
          </div>
        ))}</div></section>
      </>}
    </div>
  );
}
