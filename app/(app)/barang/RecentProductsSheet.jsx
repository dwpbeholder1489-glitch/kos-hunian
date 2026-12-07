'use client';

import { useEffect, useMemo, useState } from 'react';
import NavIcon from '@/components/NavIcon';
import { SheetEmpty, SheetSegments } from '@/components/SmartDetailSheet';
import { Sheet } from '@/components/ui';
import ListThumb from '@/components/media/ListThumb';
import { angka, rp, today } from '@/lib/format';
import { recentProductPeriods, recentProducts } from '@/lib/recent-products';
import { stockText } from '@/lib/retail';
import { tglJam } from '@/lib/workflow';
import styles from './barang.module.css';

const pageSize = 30;

export default function RecentProductsSheet({ thumbs, products, unitsByProduct, codesByProduct, kitOf, reload, onClose, onOpen }) {
  const [days, setDays] = useState(1);
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(pageSize);
  const businessDate = today();
  const rows = useMemo(() => recentProducts(products, businessDate), [products, businessDate]);

  useEffect(() => {
    const controller = new AbortController();
    let refreshing = false;
    async function refresh() {
      if (document.hidden || refreshing) return;
      refreshing = true;
      try {
        await reload(controller.signal, { background: true });
      } finally {
        refreshing = false;
      }
    }
    refresh();
    const timer = window.setInterval(refresh, 30_000);
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener('online', refresh);
    return () => {
      controller.abort();
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
      window.removeEventListener('online', refresh);
    };
  }, [reload]);

  const term = query.trim().toLowerCase();
  const options = recentProductPeriods.map(({ days: period, label }) => [
    period, `${label} (${angka(rows.filter(({ age }) => age <= period).length)})`,
  ]);
  const shown = rows.filter(({ product, age }) => {
    if (age > days) return false;
    if (!term) return true;
    const units = unitsByProduct.get(product.id) || [];
    const codes = codesByProduct.get(product.id) || [];
    return [product.name, product.sku, ...codes, ...units.map((unit) => unit.barcode)]
      .some((value) => value?.toLowerCase().includes(term));
  });

  return <Sheet title="Produk Baru" icon="/barang" onClose={onClose}>
    <SheetSegments label="Waktu produk ditambahkan" options={options} value={days}
      onChange={(period) => { setDays(period); setLimit(pageSize); }} />
    <input type="search" aria-label="Cari produk baru" placeholder="Cari nama, kode, atau barcode"
      value={query} onChange={(event) => { setQuery(event.target.value); setLimit(pageSize); }} />
    {shown.length === 0 ? <SheetEmpty icon="/barang"
      title={term ? 'Produk tidak ditemukan' : 'Belum ada produk baru'}
      text={term ? 'Coba kata kunci lain atau pilih periode yang lebih panjang.' : 'Belum ada produk yang ditambahkan pada periode ini.'} />
      : <ul className={styles.recentProducts}>
        {shown.slice(0, limit).map(({ product }) => <li key={product.id}>
          <RecentProduct product={product} units={unitsByProduct.get(product.id) || []}
            codes={codesByProduct.get(product.id) || []} thumb={thumbs[product.id]}
            kit={product.is_kit ? kitOf(product.id) : null} onOpen={onOpen} />
        </li>)}
      </ul>}
    {shown.length > limit && <button type="button" onClick={() => setLimit(limit + pageSize)}>Tampilkan lebih banyak</button>}
  </Sheet>;
}

function RecentProduct({ product, units, codes, thumb, kit, onOpen }) {
  const sortedUnits = [...units].sort((a, b) => a.sort - b.sort);
  const retail = sortedUnits.find((unit) => unit.price_retail > 0);
  const wholesale = sortedUnits.find((unit) => unit.price_wholesale > 0);
  const saleUnit = retail || wholesale;
  const salePrice = retail?.price_retail ?? wholesale?.price_wholesale;
  const cost = kit?.cost ?? product.cost;
  const stock = product.is_kit
    ? kit?.avail == null ? '—' : `${angka(kit.avail)} bisa dibuat`
    : product.stock == null ? '—' : stockText(product.stock, units, product.base_unit);
  const missing = [
    !thumb && 'Tanpa foto',
    !codes.length && !units.some((unit) => unit.barcode?.trim()) && 'Tanpa barcode',
    !(cost > 0) && 'Modal belum diisi',
    !saleUnit && 'Harga jual belum diisi',
  ].filter(Boolean);

  return <button type="button" className={styles.recentProduct} onClick={() => onOpen(product)}>
    <span className={styles.recentThumb}>
      {thumb ? <ListThumb path={thumb} size={48} /> : <NavIcon name="/barang" />}
    </span>
    <span className={styles.recentInfo}>
      <strong>{product.name}</strong>
      <time className="small muted" dateTime={product.created_at}>Ditambahkan {tglJam(product.created_at)} WIB</time>
      <span className={styles.recentValues}>
        <span>Stok <b>{stock}</b></span>
        <span>Modal <b>{cost > 0 ? `${rp(cost)}/${product.base_unit}` : '—'}</b></span>
        <span>{retail || !wholesale ? 'Harga jual' : 'Harga grosir'} <b>{saleUnit ? `${rp(salePrice)}/${saleUnit.name}` : '—'}</b></span>
      </span>
      {(missing.length > 0 || !product.active) && <span className={styles.recentFlags}>
        {missing.map((label) => <span key={label} className="chip gold">{label}</span>)}
        {!product.active && <span className="chip">Diarsipkan</span>}
      </span>}
    </span>
    <span className={styles.recentChevron} aria-hidden="true">›</span>
  </button>;
}
