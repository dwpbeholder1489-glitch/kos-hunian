'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { useKos } from '@/components/KosProvider';
import { useThumbs } from '@/components/media/ListThumb';
import { mediaUrl } from '@/lib/media';
import { hasFeature } from '@/lib/plan';
import { productReportPath } from './report.mjs';
import { errMsg, today } from '@/lib/format';
import { Catalog, Terminal, productRoute } from './Terminal';
import { catalog, loadProduct } from './data';

export default function Live({ id, initialPeriod }) {
  const { kos, kosId, ver } = useKos();
  const [result, setResult] = useState(null);
  const latest = today();
  const [end, setEnd] = useState(initialPeriod?.end ?? latest);
  const [days, setDays] = useState(initialPeriod?.days ?? 30);
  const [attempt, setAttempt] = useState(0);
  const [detail, setDetail] = useState(null);
  const thumbs = useThumbs(kosId, 'product', ver);
  const key = `${kosId}:${ver}`;

  useEffect(() => {
    if (!kosId || kos?.business_type !== 'retail') return;
    let active = true;
    catalog(kosId).then((products) => { if (active) setResult({ key, products }); },
      (error) => { if (active) setResult({ key, error }); });
    return () => { active = false; };
  }, [key, kosId, kos?.business_type]);

  const catalogResult = result?.key === key ? result : null;
  const products = useMemo(() => (catalogResult?.products || []).map((product) => ({
    ...product, photo: mediaUrl(thumbs[product.id]),
  })), [catalogResult, thumbs]);
  const product = catalogResult?.products?.find((item) => item.id === id);
  const selected = products.find((item) => item.id === id);
  const detailKey = `${key}:${id}:${end}:${days}:${attempt}`;
  useEffect(() => {
    if (!product) return;
    let active = true;
    loadProduct(kosId, product, end, days).then((data) => { if (active) setDetail({ key: detailKey, data }); },
      (error) => { if (active) setDetail({ key: detailKey, error }); });
    return () => { active = false; };
  }, [product, detailKey, kosId, end, days]);

  if (kos?.business_type !== 'retail') return <div className="notice">Product Intelligence tersedia untuk bisnis Retail &amp; Grosir.</div>;
  if (!catalogResult) return <div className="notice" role="status">Memuat katalog produk…</div>;
  if (catalogResult.error) return <div className="notice bad" role="alert">{errMsg(catalogResult.error)}</div>;
  if (!id) return <Catalog products={products} />;
  if (!selected) return <div className="empty"><h2>Produk tidak ditemukan di toko aktif</h2><Link href="/analisis/product-intelligence">Buka katalog produk</Link></div>;

  return <Terminal key={id} product={selected} products={products} store={kos.name} href={(productId) => productReportPath(productRoute(productId), end, days)} end={end} days={days}
    kosId={kosId} allowExport={hasFeature(kos, 'ekspor')}
    setEnd={setEnd} setDays={setDays} latest={latest} onRetry={() => setAttempt((n) => n + 1)}
    data={detail?.key === detailKey ? detail.data : null} error={detail?.key === detailKey ? detail.error : null} />;
}
