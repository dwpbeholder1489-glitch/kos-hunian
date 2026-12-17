'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useKos } from '@/components/KosProvider';
import { hasFeature } from '@/lib/plan';
import { productReportPath } from './report.mjs';
import { errMsg, today } from '@/lib/format';
import { Catalog, ProductIntelligenceHero, Terminal, productRoute } from './Terminal';
import { loadProduct } from './data';
import { useProductCatalog } from './CatalogProvider';

export default function Live({ id, initialPeriod }) {
  const { kos, kosId } = useKos();
  const { state, products, cache, retry } = useProductCatalog();
  const latest = today();
  const [end, setEnd] = useState(initialPeriod?.end ?? latest);
  const [days, setDays] = useState(initialPeriod?.days ?? 30);
  const [attempt, setAttempt] = useState(0);
  const [detail, setDetail] = useState(null);
  const product = state?.rows?.find((item) => item.id === id);
  const selected = products.find((item) => item.id === id);
  const detailKey = `${id}:${end}:${days}:${attempt}`;
  useEffect(() => {
    if (!product) return;
    let active = true;
    const controller = new AbortController();
    loadProduct(kosId, product, end, days, cache, (data) => {
      if (active) setDetail({ key: detailKey, data });
    }, controller.signal).then(
      (data) => { if (active && data) setDetail({ key: detailKey, data }); },
      (error) => { if (active) setDetail({ key: detailKey, error }); },
    );
    return () => { active = false; controller.abort(); };
  }, [product, detailKey, kosId, end, days, cache]);

  if (!kos) return <div className="notice" role="status">Memuat toko aktif…</div>;
  if (kos.business_type !== 'retail') return <div className="notice">Product Intelligence tersedia untuk bisnis Retail &amp; Grosir.</div>;
  if (!state) return <><ProductIntelligenceHero /><div className="notice" role="status">Memuat katalog produk…</div></>;
  if (state.error) return <div className="notice bad" role="alert">{errMsg(state.error)} <button type="button" onClick={retry}>Coba lagi</button></div>;
  if (!id) return <Catalog products={products} />;
  if (!selected) return <div className="empty"><h2>Produk tidak ditemukan di toko aktif</h2><Link href="/analisis/product-intelligence">Buka katalog produk</Link></div>;

  return <Terminal key={id} product={selected} products={products} store={kos.name} href={(productId) => productReportPath(productRoute(productId), end, days)} end={end} days={days}
    kosId={kosId} allowExport={hasFeature(kos, 'ekspor')}
    setEnd={setEnd} setDays={setDays} latest={latest} onRetry={() => setAttempt((n) => n + 1)}
    data={detail?.key === detailKey ? detail.data : null} error={detail?.key === detailKey ? detail.error : null} />;
}
