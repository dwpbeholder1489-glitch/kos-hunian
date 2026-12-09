'use client';
import { useNavigationState } from '@/components/NavigationBack';
import { BackLink } from '@/components/NavigationBack';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useKos } from '@/components/KosProvider';
import LokasiBar from '@/components/LokasiBar';
import NavIcon from '@/components/NavIcon';
import PageHelp from '@/components/PageHelp';
import ListThumb, { useThumbs } from '@/components/media/ListThumb';
import { Empty, Loading, toast } from '@/components/ui';
import { canArea, pathAllowed } from '@/lib/business';
import { DEFAULTS, STATUS, WINDOWS, budgetOf, buildOptions, byUrgency, cartTotals, lineResult, planProduct } from '@/lib/buyPlan.mjs';
import { angka, errMsg, rp, tgl, tglTs } from '@/lib/format';
import { supabase } from '@/lib/supabase';
import Budget from './Budget';
import { Cart, Options } from './Plan';
import SuggestionDetail from './SuggestionDetail';
import SupplierOrder from './SupplierOrder';
import { basisLine, lastsLine, lineMoney, packLine, timingLine } from './text';
import styles from './workbench.module.css';

const PAGE_SIZE = 20;
const GROUPS = {
  now: ['Perlu dibeli', (p) => ['habis', 'mendesak', 'minimum', 'pesan', 'lead'].includes(p.status)],
  later: ['Kulakan berikutnya', (p) => p.status === 'nanti'],
  check: ['Belum ada penjualan', (p) => p.status === 'nodata'],
  all: ['Semua', () => true],
};
const prefKey = (kos) => `prasara-saran-belanja-${kos}`;
function readPrefs(kos) {
  try { const v = JSON.parse(localStorage.getItem(prefKey(kos)) || '{}'); return { ...DEFAULTS, ...v, obl: { ...DEFAULTS.obl, ...(v.obl || {}) } }; } catch { return { ...DEFAULTS }; }
}

export default function StockSuggestionsPage() {
  const { kos, kosId, ver, bump } = useKos();
  if (!kosId || !kos) return <Loading />;
  if (kos.business_type !== 'retail' || !canArea(kos, 'stock') || !pathAllowed(kos, '/belanja')) {
    return <Empty title="Saran Belanja" text="Halaman ini tersedia untuk Retail & Grosir dengan akses Pembelian."><BackLink href="/beranda">Kembali ke Beranda</BackLink></Empty>;
  }
  return <Workbench key={`${kosId}:${kos.locs?.current || ''}`} kosId={kosId} version={ver} onOrdered={bump} />;
}

function Workbench({ kosId, version, onOrdered }) {
  const [settings, setSettings] = useState(() => readPrefs(kosId));
  const [data, setData] = useState(null);
  const [budgetRaw, setBudgetRaw] = useState(null);
  const [refresh, setRefresh] = useState(0);
  const [cart, setCart] = useState(null);          // { [id]: { unit, count, price } } — draf di perangkat, belum mengubah stok/kas
  const [active, setActive] = useState(null);      // pilihan yang terakhir dipakai
  const [edited, setEdited] = useState(false);
  const [group, setGroup] = useState('now');
  const [query, setQuery] = useNavigationState('belanja/saran.query', '');
  const [limit, setLimit] = useNavigationState('belanja/saran.limit', PAGE_SIZE);
  const [detailId, setDetailId] = useState(null);
  const [ordering, setOrdering] = useState(false);
  const [order, setOrder] = useState(null);
  const [saving, setSaving] = useState(false);
  const thumbs = useThumbs(kosId, 'product', version);
  const first = useRef(true);

  useEffect(() => { try { localStorage.setItem(prefKey(kosId), JSON.stringify(settings)); } catch {} }, [kosId, settings]);
  useEffect(() => {
    const c = new AbortController();
    setData(null);
    supabase.rpc('buy_plan_data', { p_kos: kosId, p_days: settings.days }).abortSignal(c.signal).then(({ data: d, error }) => {
      if (c.signal.aborted) return;
      setData(error ? { error: errMsg(error) } : d);
    }, (e) => { if (!c.signal.aborted) setData({ error: errMsg(e) }); });
    return () => c.abort();
  }, [kosId, version, settings.days, refresh]);
  useEffect(() => {
    const c = new AbortController();
    supabase.rpc('buy_budget', { p_kos: kosId, p_days: settings.oblDays }).abortSignal(c.signal).then(({ data: d, error }) => {
      if (!c.signal.aborted) setBudgetRaw(error ? { allowed: false, error: errMsg(error) } : d);
    }, () => { if (!c.signal.aborted) setBudgetRaw({ allowed: false }); });
    return () => c.abort();
  }, [kosId, version, settings.oblDays, refresh]);

  const ctx = useMemo(() => ({ today: data?.today, cover: settings.cover, nextTrip: settings.nextTrip, lead: settings.lead }), [data?.today, settings.cover, settings.nextTrip, settings.lead]);
  const plans = useMemo(() => (data?.rows || []).map((row) => planProduct(row, ctx)).sort(byUrgency), [data, ctx]);
  const planMap = useMemo(() => new Map(plans.map((p) => [p.id, p])), [plans]);
  const budget = useMemo(() => budgetOf(budgetRaw, settings), [budgetRaw, settings]);
  const result = useMemo(() => (data?.rows ? buildOptions(plans, budget, ctx) : { options: [], recommended: null }), [plans, budget, ctx, data]);

  // Pertama kali: daftar tersimpan (bila ada) atau pilihan yang disarankan
  useEffect(() => {
    if (!data?.rows || !budgetRaw || !first.current) return;
    first.current = false;
    const saved = (data.saved?.items || []).filter((x) => planMap.get(x.id)?.units.some((u) => u.name === x.unit));
    if (saved.length) { setCart(Object.fromEntries(saved.map((x) => [x.id, { unit: x.unit, count: Number(x.qty), price: '' }]))); setActive('saved'); return; }
    const rec = result.options.find((o) => o.recommended);
    if (rec) pickOption(rec); else setCart({});
  }, [data, budgetRaw]);

  function pickOption(o) {
    setCart(Object.fromEntries(o.lines.map((l) => [l.id, { unit: l.unit, count: l.count, price: '' }])));
    setActive(o.key); setEdited(false);
  }
  const lines = Object.entries(cart || {}).filter(([id]) => planMap.has(id)).map(([id, line]) => {
    const plan = planMap.get(id);
    return { plan, line, r: lineResult(plan, line.unit, line.count, line.price) };
  }).sort((a, b) => byUrgency(a.plan, b.plan));
  const totals = cartTotals(lines.map((x) => x.r), budget);
  const activeOpt = result.options.find((o) => o.key === active);
  const deferred = (activeOpt?.deferred || []).filter((d) => !(cart || {})[d.id]);
  const change = (id, patch) => { setCart((c) => ({ ...c, [id]: { ...c[id], ...patch } })); setEdited(true); };
  const remove = (id) => { setCart((c) => { const n = { ...c }; delete n[id]; return n; }); setEdited(true); };
  const add = (p) => { setCart((c) => ({ ...c, [p.id]: { unit: p.unit?.name || p.units[0]?.name, count: p.packs || 1, price: '' } })); setEdited(true); };

  const visible = plans.filter((p) => GROUPS[group][1](p) && p.name.toLowerCase().includes(query.trim().toLowerCase()));
  const count = (k) => plans.filter(GROUPS[k][1]).length;
  const noLead = plans.filter((p) => p.status === 'lead').length;

  async function save() {
    setSaving(true);
    const items = lines.filter((x) => x.r.count > 0).map((x) => ({ id: x.plan.id, unit: x.r.unit.name, qty: x.r.count }));
    try {
      const { error } = await supabase.rpc('stock_shopping_save', { p_kos: kosId, p_branch: data.location_id, p_items: items });
      if (error) throw error;
      toast(items.length ? 'Daftar belanja disimpan' : 'Daftar belanja dikosongkan');
    } catch (e) { toast(errMsg(e)); } finally { setSaving(false); }
  }
  const selected = lines.filter((x) => x.r.count > 0).map((x) => ({ item: x.plan, unit: { ...x.r.unit, price: x.r.price }, qty: x.r.count, estimated: x.r.subtotal }));
  function ordered(value, done) {
    const ids = new Set(done.map((l) => l.item.id));
    setCart((c) => Object.fromEntries(Object.entries(c || {}).filter(([id]) => !ids.has(id))));
    setOrdering(false); setOrder(value); onOrdered(); setRefresh((v) => v + 1);
  }
  const setLead = async (id, days) => {
    const { error } = await supabase.rpc('product_set_tracking', { p_product: id, p_track: null, p_lead_days: days });
    if (error) return toast(errMsg(error));
    toast('Waktu kirim disimpan di pengaturan barang'); setRefresh((v) => v + 1);
  };
  const detail = detailId && planMap.get(detailId);

  return <div className={styles.page}>
    <div className={styles.heading}>
      <Link className={styles.back} href="/belanja"><NavIcon name="prev" size={18} /> Pembelian</Link>
      <PageHelp page="belanja" label="? Panduan" />
    </div>
    <header className={styles.hero}>
      <div>
        <h1>Saran Belanja</h1>
        <p>Barang apa yang dipesan, kapan, berapa banyak, dan berapa kas yang tersisa setelah belanja.</p>
        {data?.today && <small>{data.location || 'Lokasi utama'} · Penjualan {tgl(data.from)} – {tgl(data.to)} ({angka(data.days)} hari penuh)</small>}
      </div>
      <span className={styles.heroIcon} aria-hidden="true"><NavIcon name="/grosir" size={34} /></span>
    </header>
    <LokasiBar />
    {order && <div className="notice good" role="status">Pesanan {order.number} tersimpan dengan status Dipesan. Stok bertambah saat barang diterima. <Link href={`/belanja?pesanan=${order.id}`}>Buka pesanan</Link></div>}

    {!data || !budgetRaw ? <Loading rows={4} /> : data.error ? <div className="notice bad" role="alert">{data.error} <button onClick={() => setRefresh((v) => v + 1)}>Coba lagi</button></div> : <>
      <div className={styles.top}>
        <Budget raw={budgetRaw} budget={budget} totals={totals} settings={settings} onChange={setSettings} />
        <Assumptions settings={settings} onChange={setSettings} noLead={noLead} />
      </div>
      <Options result={result} budget={budget} active={edited ? null : active} onPick={pickOption} />
      {active === 'saved' && !edited && <p className={styles.note}>Keranjang dimuat dari daftar belanja tersimpan. Pakai salah satu pilihan untuk menggantinya.</p>}
      <Cart lines={lines} deferred={deferred} totals={totals} onChange={change} onRemove={remove} onDetail={setDetailId} />

      <section className={styles.listPanel} aria-labelledby="stock-product-list">
        <div className={styles.listHeader}>
          <h2 id="stock-product-list">Produk menurut urgensi</h2>
          {data.saved?.updated_at && <small className="muted">Daftar tersimpan {tglTs(data.saved.updated_at)}</small>}
        </div>
        <div className={styles.groupTabs} role="tablist" aria-label="Kelompok produk">{Object.entries(GROUPS).map(([k, [label]]) =>
          <button key={k} role="tab" aria-selected={group === k} onClick={() => { setGroup(k); setLimit(PAGE_SIZE); }}>{label} <small>{angka(count(k))}</small></button>)}</div>
        <label className={styles.search}><span>Cari produk</span><input type="search" placeholder="Nama produk" value={query} onChange={(e) => { setQuery(e.target.value); setLimit(PAGE_SIZE); }} /></label>
        {visible.length ? <div className={styles.rows}>{visible.slice(0, limit).map((p) => (
          <ProductRow key={p.id} p={p} ctx={ctx} thumb={thumbs[p.id]} inCart={Boolean(cart?.[p.id])} onAdd={() => add(p)} onRemove={() => remove(p.id)} onDetail={() => setDetailId(p.id)} />
        ))}</div> : <Empty art={false} title="Tidak ada produk di kelompok ini" text="Pilih kelompok Semua untuk melihat seluruh produk aktif." />}
        {visible.length > limit && <button onClick={() => setLimit((v) => v + PAGE_SIZE)}>Tampilkan lebih banyak</button>}
      </section>

      <section className={styles.selection} aria-label="Tindakan keranjang">
        <div><b>{angka(selected.length)} produk · {rp(totals.total)}{totals.missing ? '*' : ''}</b>
          <small>{totals.sisaAnggaran == null ? 'Anggaran belum ditetapkan' : `Sisa anggaran ${rp(totals.sisaAnggaran)}`}{totals.sisaKas != null ? ` · sisa kas ${rp(totals.sisaKas)}` : ''}</small></div>
        <button disabled={saving} onClick={save}>{saving ? 'Menyimpan…' : 'Simpan daftar'}</button>
        <button className="primary" disabled={!selected.length} onClick={() => setOrdering(true)}>Draf / Buat Pesanan</button>
      </section>
    </>}
    {detail && <SuggestionDetail kosId={kosId} data={data} p={detail} ctx={ctx} cartLine={cart?.[detail.id]} onClose={() => setDetailId(null)}
      onAdd={() => add(detail)} onRemove={() => remove(detail.id)} onLead={(d) => setLead(detail.id, d)} />}
    {ordering && <SupplierOrder kosId={kosId} data={data} selected={selected} onClose={() => setOrdering(false)} onSaved={ordered} />}
  </div>;
}

function Assumptions({ settings, onChange, noLead }) {
  const set = (k) => (e) => onChange({ ...settings, [k]: k === 'lead' ? e.target.value.replace(/[^\d]/g, '').slice(0, 3) : Number(e.target.value) });
  return <section className={styles.assume} aria-labelledby="assume-title">
    <h2 id="assume-title">Asumsi perhitungan</h2>
    <div className={styles.assumeGrid}>
      <label>Periode penjualan<select value={settings.days} onChange={set('days')}>{WINDOWS.map((d) => <option key={d} value={d}>{d} hari penuh</option>)}</select></label>
      <label>Target stok setelah kiriman tiba<select value={settings.cover} onChange={set('cover')}>{[3, 5, 7, 10, 14, 21, 30].map((d) => <option key={d} value={d}>Cukup {d} hari</option>)}</select></label>
      <label>Kulakan berikutnya<select value={settings.nextTrip} onChange={set('nextTrip')}>{[1, 2, 3, 5, 7, 10, 14, 30].map((d) => <option key={d} value={d}>{d} hari lagi</option>)}</select></label>
      <label>Waktu kirim bila belum diketahui<input inputMode="numeric" placeholder="mis. 2" value={settings.lead} onChange={set('lead')} /></label>
    </div>
    {noLead > 0 && !settings.lead && <p className={styles.warn}>{angka(noLead)} produk belum punya waktu kirim. Isi asumsi di atas (kosong = tidak ditebak) atau simpan waktu kirim per produk.</p>}
    <details className={styles.howto}><summary>Cara hitung</summary><ul className={styles.assumeList}>
      <li>Rata-rata = penjualan selesai − retur, dalam satuan dasar, dibagi hari tercatat. Penjualan batal dan hari ini tidak dihitung.</li>
      <li>Hari stok kosong seharian dikeluarkan dari pembagi. Hari toko tutup belum dicatat PRASARA, jadi tetap dihitung.</li>
      <li>Kurang dari 14 hari tercatat atau kurang dari 4 hari ada penjualan = <b>Perkiraan awal</b>.</li>
      <li>Pesanan pemasok yang belum diterima dihitung pada tanggal perkiraan tibanya; tanpa tanggal atau lewat jadwal tidak dihitung.</li>
      <li>Kebutuhan = rata-rata/hari × target hari (+ stok minimum bila diatur) − stok yang diperkirakan tersisa saat kiriman tiba, lalu dibulatkan ke satuan beli dan minimal pesan pemasok.</li>
    </ul></details>
    {settings.lead !== '' && <p className={styles.note}>Produk tanpa waktu kirim memakai asumsi {settings.lead} hari (ditandai “asumsi”).</p>}
  </section>;
}

function ProductRow({ p, ctx, thumb, inCart, onAdd, onRemove, onDetail }) {
  const st = STATUS[p.status];
  const r = p.unit && p.packs > 0 ? lineResult(p, p.unit.name, p.packs) : null;
  return <article className={styles.product} data-tone={st.tone}>
    <div className={styles.productHead}>
      <div className={styles.thumb}><NavIcon name="/barang" size={20} />{thumb && <ListThumb path={thumb} size={44} radius={9} />}</div>
      <button className={styles.productTitle} onClick={onDetail} aria-haspopup="dialog">
        <b>{p.name}</b><small>{[p.category, p.supplier || 'Pemasok belum ditentukan'].filter(Boolean).join(' · ')}</small>
      </button>
      <div className={styles.badges}>
        <span className={styles.priority} data-tone={st.tone}>{st.label}</span>
        {p.demand.early && <small>Perkiraan awal</small>}
        {!p.minSet && <small>Min. belum diatur</small>}
      </div>
    </div>
    <p className={styles.basis}>{basisLine(p)}</p>
    <p className={styles.timing}>{timingLine(p, ctx)}</p>
    {r && <p className={styles.suggest}>Saran: <b>{packLine(r, p.base_unit)}</b> · {lineMoney(r)}{r.lasts != null ? ` · ${lastsLine(r)}` : ''}</p>}
    <div className={styles.productFoot}>
      <button className={styles.reason} onClick={onDetail} aria-haspopup="dialog"><span>Kenapa disarankan?</span><NavIcon name="next" size={15} /></button>
      {p.units.length > 0 && (inCart ? <button className="sm" onClick={onRemove}>Keluarkan dari keranjang</button>
        : <button className="sm primary" onClick={onAdd}>+ Keranjang</button>)}
    </div>
  </article>;
}
