'use client';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useMemo, useState } from 'react';
import NavIcon from '@/components/NavIcon';
import { LogoMark } from '@/components/Logo';
import { Terminal } from './Terminal';
import { DEMO_END, demoProducts, demoSnapshot } from './demo';
import styles from './terminal.module.css';

export default function Demo({ initialId }) {
  const router = useRouter();
  const params = useSearchParams();
  const [days, setDays] = useState(30);
  const [end, setEnd] = useState(DEMO_END);
  const id = params.get('produk') || initialId;
  const product = demoProducts.find((p) => p.id === id) || demoProducts[0];
  const data = useMemo(() => demoSnapshot(product, end, days), [product, end, days]);
  const base = '/demo/product-intelligence';

  return <div className={styles.demo}>
    <aside className={styles.sidebar}>
      <Link className={styles.brand} href={base}><LogoMark size={36} /><span><b>PRASARA</b><small>Business</small></span></Link>
      <div className={styles.sideBody}>
        <div className={styles.sideGroup}><NavIcon name="/analisis" size={19} /> Analisis Bisnis</div>
        <Link href={base} className={styles.sideActive}><span /> Product Intelligence</Link>
        <div className={styles.sideLabel}>PRODUK CONTOH</div>
        {demoProducts.map((p) => <Link key={p.id} href={base + '?produk=' + p.id}
          aria-current={product.id === p.id ? 'page' : undefined} className={styles.sideProduct}>
          <NavIcon name="/barang" size={16} /><span>{p.name}</span>
        </Link>)}
      </div>
      <div className={styles.store}><NavIcon name="/toko" size={20} /><div><b>PRASARA Mart</b><small>Toko contoh</small></div></div>
    </aside>
    <main className={styles.demoMain}>
      <div className={styles.topbar}><span><NavIcon name="/beranda" size={15} /> Analisis Bisnis <i>/</i> <b>Product Intelligence</b></span><span className={styles.avatar} aria-label="Akun demo">PM</span></div>
      <Terminal key={product.id} product={data.product} products={demoProducts} store="PRASARA Mart" demo
        href={(next) => router.push(base + '?produk=' + next, { scroll: false })}
        end={end} days={days} setEnd={setEnd} setDays={setDays} latest={DEMO_END} data={data} />
    </main>
  </div>;
}
