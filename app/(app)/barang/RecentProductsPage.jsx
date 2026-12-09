'use client';
import { useNavigationState } from '@/components/NavigationBack';
import { BackLink } from '@/components/NavigationBack';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import NavIcon from '@/components/NavIcon';
import { SheetEmpty, SheetSegments } from '@/components/SmartDetailSheet';
import { Field } from '@/components/ui';
import ListThumb from '@/components/media/ListThumb';
import { angka, rp, today } from '@/lib/format';
import { recentProductPeriods, recentProducts } from '@/lib/recent-products';
import { stockText } from '@/lib/retail';
import { tglJam } from '@/lib/workflow';
import styles from './barang.module.css';

const pageSize = 30;
const completeness = [
  ['photo', 'Tanpa foto'],
  ['barcode', 'Tanpa barcode'],
  ['cost', 'Modal belum diisi'],
  ['price', 'Harga jual belum diisi'],
];

export default function RecentProductsPage({ thumbs, products, unitsByProduct, codesByProduct, kitOf, cats, brands, reload, paused, onOpen }) {
  const [days, setDays] = useNavigationState('recent.days', 1);
  const [query, setQuery] = useNavigationState('recent.query', '');
  const [status, setStatus] = useNavigationState('recent.status', 'all');
  const [category, setCategory] = useNavigationState('recent.category', '');
  const [limit, setLimit] = useNavigationState('recent.limit', pageSize);
  const [refreshing, setRefreshing] = useState(false);
  const [refreshFailed, setRefreshFailed] = useState(false);
  const pending = useRef(null);
  const businessDate = today();
  const rows = useMemo(() => recentProducts(products, businessDate), [products, businessDate]);

  const refresh = useCallback(async () => {
    if (paused || document.hidden || pending.current) return;
    const controller = new AbortController();
    pending.current = controller;
    setRefreshing(true);
    try {
      const updated = await reload(controller.signal, { background: true });
      if (!controller.signal.aborted) setRefreshFailed(!updated);
    } catch {
      if (!controller.signal.aborted) setRefreshFailed(true);
    } finally {
      if (pending.current === controller) {
        pending.current = null;
        setRefreshing(false);
      }
    }
  }, [paused, reload]);

  useEffect(() => {
    if (paused) return;
    refresh();
    const timer = window.setInterval(refresh, 30_000);
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener('online', refresh);
    return () => {
      pending.current?.abort();
      pending.current = null;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
      window.removeEventListener('online', refresh);
    };
  }, [paused, refresh]);

  const term = query.trim().toLowerCase();
  const options = recentProductPeriods.map(({ days: period, label }) => [
    period, `${label} (${angka(rows.filter(({ age }) => age <= period).length)})`,
  ]);
  const periodRows = rows.filter(({ age }) => age <= days).map(({ product }) => {
    const units = [...(unitsByProduct.get(product.id) || [])].sort((a, b) => a.sort - b.sort);
    const codes = [...new Set([...(codesByProduct.get(product.id) || []), ...units.map((unit) => unit.barcode)]
      .map((code) => code?.trim()).filter(Boolean))];
    const kit = product.is_kit ? kitOf(product.id) : null;
    const cost = kit?.cost ?? product.cost;
    const missing = {
      photo: !thumbs[product.id],
      barcode: !codes.length,
      cost: !(cost > 0),
      price: !units.some((unit) => unit.price_retail > 0 || unit.price_wholesale > 0),
    };
    return { product, units, codes, kit, cost, missing, complete: !Object.values(missing).some(Boolean) };
  });
  const completeCount = periodRows.filter((row) => row.complete).length;
  const summary = [
    ['all', 'Total produk', periodRows.length],
    ['complete', 'Data lengkap', completeCount],
    ['incomplete', 'Perlu dilengkapi', periodRows.length - completeCount],
  ];
  const categories = new Map(cats.map((item) => [item.id, item.name]));
  const brandNames = new Map(brands.map((item) => [item.id, item.name]));
  const shown = periodRows.filter(({ product, codes, missing, complete }) =>
    (!category || (category === '-' ? !product.category_id : product.category_id === category))
    && (status === 'all' || (status === 'complete' && complete) || (status === 'incomplete' && !complete) || missing[status])
    && (!term || [product.name, product.sku, ...codes].some((value) => value?.toLowerCase().includes(term))));
  const changeStatus = (value) => { setStatus(value); setLimit(pageSize); };
  const hasFilters = Boolean(term || category || status !== 'all');

  return <>
    <section className={`${styles.hero} ${styles.recentHero}`}>
      <BackLink href="/barang">← Kembali ke Barang</BackLink>
      <h1>Produk Baru</h1>
      <p>Periksa produk berdasarkan waktu pertama kali ditambahkan (WIB).</p>
    </section>
    <SheetSegments label="Waktu produk ditambahkan" options={options} value={days}
      onChange={(period) => { setDays(period); setLimit(pageSize); }} />
    <div className={styles.recentSummary} aria-label="Ringkasan kelengkapan">
      {summary.map(([value, label, count]) => <button type="button" key={value} aria-pressed={status === value}
        onClick={() => changeStatus(value)}><strong>{angka(count)}</strong><span>{label}</span></button>)}
    </div>
    <section className={styles.recentFilters} aria-label="Filter produk baru">
      <Field label="Cari produk"><input type="search" placeholder="Nama, kode, atau barcode"
        value={query} onChange={(event) => { setQuery(event.target.value); setLimit(pageSize); }} /></Field>
      <Field label="Kelengkapan"><select value={status} onChange={(event) => changeStatus(event.target.value)}>
        {summary.map(([value, label]) => <option key={value} value={value}>{value === 'all' ? 'Semua produk' : label}</option>)}
        {completeness.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select></Field>
      <Field label="Kategori"><select value={category} onChange={(event) => { setCategory(event.target.value); setLimit(pageSize); }}>
        <option value="">Semua kategori</option>
        <option value="-">Tanpa kategori</option>
        {cats.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
      </select></Field>
    </section>
    <div className={styles.recentResults}>
      <span className="small muted" role="status">{angka(shown.length)} produk · Terbaru dahulu</span>
      <button type="button" className="sm" disabled={refreshing} onClick={refresh}>{refreshing ? 'Memuat…' : 'Muat ulang'}</button>
    </div>
    {refreshFailed && <p className="notice warn" role="status">Daftar belum berhasil diperbarui. Coba muat ulang.</p>}
    {shown.length === 0 ? <SheetEmpty icon="/barang"
      title={hasFilters ? 'Produk tidak ditemukan' : 'Belum ada produk baru'}
      text={hasFilters ? 'Ubah pencarian atau filter untuk melihat produk lain.' : 'Belum ada produk yang ditambahkan pada periode ini.'}>
      {hasFilters && <button type="button" onClick={() => { setQuery(''); setCategory(''); changeStatus('all'); }}>Reset filter</button>}
    </SheetEmpty> : <ul className={styles.recentProducts}>
      {shown.slice(0, limit).map((row) => <li key={row.product.id}>
        <RecentProduct row={row} thumb={thumbs[row.product.id]} category={categories.get(row.product.category_id)}
          brand={brandNames.get(row.product.brand_id)} onOpen={onOpen} />
      </li>)}
    </ul>}
    {shown.length > limit && <button type="button" onClick={() => setLimit(limit + pageSize)}>Tampilkan lebih banyak</button>}
  </>;
}

function RecentProduct({ row, thumb, category, brand, onOpen }) {
  const { product, units, codes, kit, cost, missing, complete } = row;
  const retail = units.find((unit) => unit.price_retail > 0);
  const wholesale = units.find((unit) => unit.price_wholesale > 0);
  const saleUnit = retail || wholesale;
  const salePrice = retail?.price_retail ?? wholesale?.price_wholesale;
  const stock = product.is_kit
    ? kit?.avail == null ? '—' : `${angka(kit.avail)} bisa dibuat`
    : product.stock == null ? '—' : stockText(product.stock, units, product.base_unit);
  const identity = [product.sku, category, brand].filter(Boolean).join(' · ');

  return <article className={styles.recentProduct}>
    <div className={styles.recentProductHead}>
      <span className={styles.recentThumb}>
        {thumb ? <ListThumb path={thumb} size={52} /> : <NavIcon name="/barang" />}
      </span>
      <div className={styles.recentInfo}>
        <h2><button type="button" className={styles.recentName} onClick={() => onOpen(product)}>{product.name}</button></h2>
        {identity && <span className="small muted">{identity}</span>}
        <time className="small muted" dateTime={product.created_at}>Ditambahkan {tglJam(product.created_at)} WIB</time>
      </div>
      <button type="button" className="sm" aria-label={`Ubah ${product.name}`} onClick={() => onOpen(product)}>Ubah</button>
    </div>
    <dl className={styles.recentValues}>
      <div><dt>Stok total</dt><dd>{stock}</dd></div>
      <div><dt>Harga modal</dt><dd>{cost > 0 ? `${rp(cost)}/${product.base_unit}` : '—'}</dd></div>
      <div><dt>{retail || !wholesale ? 'Harga jual' : 'Harga grosir'}</dt><dd>{saleUnit ? `${rp(salePrice)}/${saleUnit.name}` : '—'}</dd></div>
    </dl>
    <div className={styles.recentFlags}>
      {complete && <span className="chip good">Data lengkap</span>}
      {completeness.filter(([key]) => missing[key]).map(([key, label]) => <span key={key} className="chip gold">{label}</span>)}
      {!product.active && <span className="chip">Diarsipkan</span>}
    </div>
    <details className={styles.recentDetails}>
      <summary>Detail satuan & barcode</summary>
      {units.length ? <div className={styles.recentTable}><table>
        <thead><tr><th scope="col">Satuan</th><th scope="col">Eceran</th><th scope="col">Grosir</th></tr></thead>
        <tbody>{units.map((unit) => <tr key={unit.id}>
          <th scope="row">{unit.name}{Number(unit.qty) !== 1 && <small>{angka(unit.qty)} {product.base_unit}</small>}</th>
          <td>{unit.price_retail > 0 ? rp(unit.price_retail) : '—'}</td>
          <td>{unit.price_wholesale > 0 ? rp(unit.price_wholesale) : '—'}</td>
        </tr>)}</tbody>
      </table></div> : <p className="small muted">Belum ada satuan jual.</p>}
      <p className="small"><b>Barcode</b> {codes.length ? codes.join(' · ') : 'Belum diisi'}</p>
    </details>
  </article>;
}
