'use client';
import Link, { useLinkStatus } from 'next/link';
import { useRouter } from 'next/navigation';
import { memo, useDeferredValue, useEffect, useId, useMemo, useState, useTransition } from 'react';
import NavIcon from '@/components/NavIcon';
import ReportActions from './ReportActions';
import { ModuleHero } from '@/components/ModulePage';
import { angka, errMsg, rp, tgl } from '@/lib/format';
import { healthOf, number, pctChange, percentage, summarize } from '@/lib/product-intelligence.mjs';
import { Chart as ProductChart, metrics } from './Charts';
import styles from './terminal.module.css';

const Chart = memo(ProductChart);
const PAGE_SIZE = 36;

function OpenIndicator() {
  const { pending } = useLinkStatus();
  return pending ? <span role="status" aria-label="Membuka produk">…</span> : <NavIcon name="next" size={16} />;
}

const TABS = ['Riwayat Harga', 'Analisis Permintaan', 'Supplier', 'Pelanggan', 'Perbandingan Produk'];
const WINDOWS = [[7, '7H'], [30, '30H'], [90, '3B'], [365, '1T']];
const fmt = (value, suffix = '') => value == null ? '—' : angka(Math.round(value * 10) / 10) + suffix;
const money = (value) => value == null ? '—' : rp(value);
const change = (value, suffix = '%') => value == null ? '—' : `${value >= 0 ? '+' : '−'}${fmt(Math.abs(value), suffix)}`;
const diff = (a, b) => a == null || b == null ? null : a - b;
const initialRules = (p) => ({ stock: number(p.min_stock), margin: 30, growth: 10 });

export const productRoute = (id) => '/analisis/product-intelligence/' + encodeURIComponent(id);

export function ProductPhoto({ product, lazy = false }) {
  const [failed, setFailed] = useState(false);
  return <span className={styles.photo}>{product.photo && !failed ? <img src={product.photo} alt="" loading={lazy ? "lazy" : undefined} decoding="async" onError={() => setFailed(true)} /> : <NavIcon name="/barang" size={29} />}</span>;
}

export function ProductIntelligenceHero() {
  return <ModuleHero title="Product Intelligence" art="aktivitas" help="analisis" guideLabel="Panduan Analisis"
    desc="Pantau penjualan, margin, dan kesehatan stok tiap produk." />;
}

export function Catalog({ products }) {
  const [query, setQuery] = useState('');
  const [watchOnly, setWatchOnly] = useState(false);
  const [limit, setLimit] = useState(PAGE_SIZE);
  const term = useDeferredValue(query.trim().toLowerCase());
  const [watchlist, setWatchlist] = useState({});
  useEffect(() => {
    try { setWatchlist(JSON.parse(localStorage.getItem('prasara.product-intelligence.watchlist') || '{}') || {}); } catch {}
  }, []);
  const visible = useMemo(() => products.filter((p) => (!watchOnly || watchlist[p.id]?.watch)
    && (!term || [p.name, p.sku, p.category].some((value) => value?.toLowerCase().includes(term)))), [products, watchOnly, watchlist, term]);
  return <div className={styles.page}>
    <ProductIntelligenceHero />
    <section className={styles.card}>
      <div className={styles.toolbar}><label className={styles.search}><NavIcon name="/pencarian" size={16} /><input aria-label="Cari produk" placeholder="Cari produk, SKU, atau kategori…" value={query} onChange={(event) => { setQuery(event.target.value); setLimit(PAGE_SIZE); }} /></label>
        <button type="button" className={styles.button} aria-pressed={watchOnly} onClick={() => { setWatchOnly(!watchOnly); setLimit(PAGE_SIZE); }}>☆ Watchlist</button></div>
      {!visible.length && <div className={styles.empty}>{watchOnly ? 'Belum ada produk watchlist yang cocok.' : 'Tidak ada produk yang cocok.'}</div>}
      <div className={styles.catalog}>{visible.slice(0, limit).map((p) => <Link key={p.id} href={productRoute(p.id)} prefetch={false}>
        <ProductPhoto key={p.photo} product={p} lazy /><span><b>{p.name}</b><small>{[p.category, p.sku, !p.active && 'Arsip'].filter(Boolean).join(' · ')}</small></span>
        <strong>{money(p.price)}</strong><OpenIndicator />
      </Link>)}</div>
      {visible.length > limit && <button type="button" className={styles.button} onClick={() => setLimit((n) => n + PAGE_SIZE)}>Muat lebih banyak ({Math.min(limit, visible.length)} / {visible.length})</button>}
    </section>
  </div>;
}

function Gauge({ health }) {
  const id = useId();
  const tone = health.score == null ? '' : health.score >= 75 ? styles.good : health.score >= 50 ? styles.warn : styles.bad;
  return <div className={styles.gauge}>
    <svg viewBox="0 0 150 83" aria-hidden="true">
      <defs><linearGradient id={id}><stop stopColor="#087749" /><stop offset="100%" stopColor="#72d568" /></linearGradient></defs>
      <path d="M 12,75 A 63,63 0 0,1 138,75" pathLength="100" className={styles.gaugeTrack} />
      {health.score != null && <path d="M 12,75 A 63,63 0 0,1 138,75" pathLength="100" stroke={health.score >= 75 ? `url(#${id})` : health.score >= 50 ? '#d49231' : '#c64746'} strokeDasharray={`${health.score} 100`} />}
    </svg>
    <div><b>{health.score ?? '—'}</b><small>/100</small><strong className={tone}>{health.label}</strong></div>
  </div>;
}

function Table({ columns, rows, empty = 'Belum ada data untuk periode ini.' }) {
  if (!rows.length) return <div className={styles.empty}>{empty}</div>;
  return <div className={styles.tableWrap}><table><thead><tr>{columns.map((column) => <th key={column} scope="col">{column}</th>)}</tr></thead>
    <tbody>{rows.map(({ key, cells }) => <tr key={key}>{cells.map((cell, i) => <td key={i}>{cell}</td>)}</tr>)}</tbody></table></div>;
}

const Details = memo(function Details({ tab, current, data, products, href }) {
  const { product, reports, suppliers } = data;
  if (data.supplementalPending && (tab === 2 || tab === 4)) {
    return <p className={styles.empty} role="status">Memuat {tab === 2 ? 'supplier' : 'perbandingan produk'}…</p>;
  }
  if (tab === 0) {
    const traded = current.days.filter((day) => day.count > 0);
    return <div className={styles.history}>
    <div><h3>Riwayat Harga &amp; Performa</h3><Table columns={['Tanggal', 'HPP/satuan', 'Harga efektif', 'Volume', 'Laba kotor']}
      rows={traded.slice(-6).reverse().map((day) => ({ key: day.date, cells: [tgl(day.date), money(day.unitCost), money(day.price), angka(day.qty), money(day.profit)] }))} />
      <p className={styles.caption}>Harga efektif per {product.base_unit} dari penjualan tercatat, setelah diskon dan sebelum PPN.</p></div>
    <div><h3>Harga Jual &amp; HPP</h3><Chart key="price" rows={current.days} metric="revenue" prices />
      <h3 className={styles.priceHeading}>Perubahan Harga Katalog</h3>
      <Table columns={['Tanggal', 'Jenis', 'Perubahan']} rows={(data.prices ?? []).slice(0, 4).map((entry) => ({
        key: entry.id, cells: [tgl(entry.date), [entry.kind, entry.unit].filter(Boolean).join(' · '), priceChange(entry)],
      }))} empty={data.supplementalPending ? 'Memuat perubahan harga…' : data.prices == null ? 'Riwayat harga katalog belum dapat dimuat.' : 'Tidak ada perubahan harga tercatat pada periode ini.'} /></div>
  </div>;
  }
  if (tab === 1) return <><h3>Volume &amp; Retur</h3><div className={styles.fundamentals}>
    <div>Terjual<b>{fmt(current.sold)} {product.base_unit}</b></div><div>Diretur<b>{fmt(current.sold - current.qty)} {product.base_unit}</b></div><div>Rata-rata terjual per hari<b>{fmt(current.sold / current.days.length)} {product.base_unit}</b></div>
  </div><Chart key="demand" rows={current.days} metric="qty" unit={product.base_unit} /></>;
  if (tab === 2) return <><h3>Supplier Produk</h3><Table columns={['Supplier', 'Satuan beli', 'Harga beli', 'Minimum pesan', 'Waktu pasok']}
    empty={suppliers == null ? 'Daftar supplier tidak tersedia untuk akun ini atau gagal dimuat.' : 'Belum ada supplier yang tercatat untuk produk ini.'}
    rows={(suppliers || []).map((item) => ({ key: item.contact_id + ':' + item.unit, cells: [item.supplier + (item.preferred ? ' · Utama' : ''), item.unit, money(item.price ?? item.last_price), fmt(item.moq), fmt(item.lead_days, ' hari')] }))} /></>;
  if (tab === 3) {
    const known = [...current.buyers.entries()].filter(([id]) => id);
    const repeat = known.filter(([, buyer]) => buyer.receipts.size > 1).length;
    return <><h3>Pola Pembelian</h3><div className={styles.fundamentals}>
      <div>Pelanggan tercatat<b>{known.length}</b></div><div>Melakukan pembelian ulang<b>{repeat}</b></div><div>Volume tanpa pelanggan tercatat<b>{fmt(current.buyers.get(null)?.qty ?? 0)} {product.base_unit}</b></div>
    </div><p className={styles.caption}>Pembelian ulang dihitung dari dua nota selesai atau lebih pada periode terpilih.</p></>;
  }
  if (!reports[0]) return <p className={styles.empty}>Data perbandingan toko belum dapat dimuat.</p>;
  const peers = products.filter((p) => p.id !== product.id && p.active && p.category_id === product.category_id);
  const totals = new Map((reports[0]?.produk || []).map((row) => [row.product_id, row]));
  return <><h3>Produk dalam Kategori yang Sama</h3><Table columns={['Produk', 'Harga eceran', 'Omzet bersih', 'Kontribusi toko']}
    rows={peers.sort((a, b) => number(totals.get(b.id)?.omzet) - number(totals.get(a.id)?.omzet)).map((peer) => {
      const total = number(totals.get(peer.id)?.omzet);
      return { key: peer.id, cells: [<Link key={peer.id} href={href(peer.id)} prefetch={false}>{peer.name}</Link>, money(peer.price), rp(total), fmt(percentage(total, number(reports[0]?.omzet)), '%')] };
    })} empty="Belum ada produk aktif lain dalam kategori ini." /></>;
});

const priceChange = (entry) => `${money(entry.old_price)} → ${money(entry.new_price)}`;

const movementLabels = { awal: 'Stok awal', beli: 'Penerimaan stok', koreksi: 'Koreksi stok', rusak: 'Barang rusak', kedaluwarsa: 'Barang kedaluwarsa', opname: 'Stok opname', retur_beli: 'Retur ke supplier', batal: 'Pembatalan penjualan', transfer: 'Transfer stok' };

export function Terminal({ product, products, store, href, end, days, setEnd, setDays, data, error, demo, latest, onRetry, kosId, allowExport }) {
  const router = useRouter();
  const [openingProduct, openProduct] = useTransition();
  const productOptions = useMemo(() => products.map((p) => <option key={p.id} value={p.id}>{p.name}{p.sku ? ' · ' + p.sku : ''}</option>), [products]);
  const [metric, setMetric] = useState('revenue');
  const [tab, setTab] = useState(0);
  const [rules, setRules] = useState(() => initialRules(product));
  const [watch, setWatch] = useState(false);
  const [edit, setEdit] = useState(false);
  const [notice, setNotice] = useState('');
  const [more, setMore] = useState(false);
  const storageKey = demo ? 'prasara.product-intelligence.demo' : 'prasara.product-intelligence.watchlist';
  useEffect(() => {
    try {
      const entry = JSON.parse(localStorage.getItem(storageKey) || '{}')?.[product.id];
      if (entry) { setWatch(Boolean(entry.watch)); setRules({ ...initialRules(product), ...entry.rules }); }
    } catch {}
  }, [product, storageKey]);

  function save(nextWatch, nextRules) {
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey) || '{}') || {};
      localStorage.setItem(storageKey, JSON.stringify({ ...saved, [product.id]: { watch: nextWatch, rules: nextRules } }));
      setWatch(nextWatch);
      setRules(nextRules);
      setNotice(nextWatch ? 'Watchlist tersimpan di perangkat ini.' : 'Pengaturan tersimpan di perangkat ini.');
    } catch { setNotice('Pengaturan tidak dapat disimpan di perangkat ini.'); }
  }

  const [current, previous] = useMemo(() => {
    if (!data) return [null, null];
    const priorMoves = data.moves.filter((move) => move.date < data.ranges.current.from);
    return [
      summarize({ ...data, baseline: priorMoves.at(-1)?.stock_after ?? data.baseline }, data.ranges.current, number(data.reports[0]?.omzet)),
      summarize(data, data.ranges.previous, number(data.reports[1]?.omzet)),
    ];
  }, [data]);
  const health = data ? healthOf(product, current, previous, days, rules) : null;
  const list = [
    ['Omzet', '/laporan-toko', money(current?.revenue), pctChange(current?.revenue, previous?.revenue), '%'],
    ['Laba Kotor', 'wallet', money(current?.profit), pctChange(current?.profit, previous?.profit), '%'],
    ['Margin', '/analisis', fmt(current?.margin, '%'), diff(current?.margin, previous?.margin), ' p.p.'],
    ['Volume Terjual', '/barang', current && `${fmt(current.qty)} ${product.base_unit}`, health?.growth, '%'],
    ['Perputaran Stok', 'swap', fmt(current?.turnover, '×'), pctChange(current?.turnover, previous?.turnover), '%'],
    ['Kontribusi Penjualan', '/laporan', fmt(current?.share, '%'), diff(current?.share, previous?.share), ' p.p.'],
  ];
  const activities = useMemo(() => data ? [
    ...data.events.filter((event) => event.date >= data.ranges.current.from),
    ...(data.prices ?? []).map((entry) => ({
      id: entry.id, date: entry.date, at: entry.changed_at, kind: 'Perubahan harga', price: priceChange(entry), unit: entry.unit,
    })),
    ...data.moves.filter((move) => move.date >= data.ranges.current.from && !['jual', 'retur_jual'].includes(move.kind)).map((move) => ({
      id: move.id, date: move.date, at: move.created_at, kind: movementLabels[move.kind] || move.kind, qty: move.delta, stock: true,
    })),
  ].sort((a, b) => b.date.localeCompare(a.date) || String(b.at).localeCompare(String(a.at))) : [], [data]);
  const retailMargin = number(product.cost) > 0 && product.price > 0 ? percentage(product.price - product.cost, product.price) : null;



  return <div className={styles.page}>
    {!demo && <ProductIntelligenceHero />}
    <div className={styles.heading}>
      {demo && <div><h1>Product Intelligence</h1><p>Performa, profitabilitas, dan kesehatan produk dalam satu layar.</p></div>}
      <div className={styles.actions}>
        <button type="button" className={styles.button} aria-pressed={watch} onClick={() => save(!watch, rules)}>{watch ? '★ Di Watchlist' : <>☆ <span className={styles.watchLong}>Tambah ke</span> Watchlist</>}</button>
        <ReportActions key={JSON.stringify([kosId, product.id, end, days])} product={product} store={store}
          end={end} days={days} summary={data?.supplementalPending ? null : current} range={data?.ranges.current} demo={demo} kosId={kosId} allowExport={allowExport} />
      </div>
    </div>
    <div className={styles.toolbar}>
      <div className={styles.scope}><NavIcon name="/toko" size={16} /> <span>{store}</span>{demo ? <b>Data contoh</b> : <Link href="/analisis/product-intelligence">Katalog Produk</Link>}</div>
      <label className={styles.picker}><NavIcon name="/pencarian" size={16} /><select aria-label="Pilih produk" aria-busy={openingProduct} value={product.id} onChange={(event) => {
        const nextProduct = event.target.value;
        if (demo) href(nextProduct);
        else openProduct(() => router.push(href(nextProduct)));
      }}>{productOptions}</select>{openingProduct && <small role="status">Membuka…</small>}</label>
      <label className={styles.date}><span>Akhir periode</span><input aria-label="Akhir periode" type="date" value={end} min={demo ? '2024-01-01' : '2000-01-01'} max={latest} onChange={(event) => {
        if (event.target.value && event.target.validity.valid) setEnd(event.target.value);
      }} /></label>
    </div>
    <section className={`${styles.card} ${styles.hero}`} aria-label="Fundamental produk">
      <div className={styles.identity}><ProductPhoto key={product.photo} product={product} /><div><h2>{product.name}</h2><p>{product.category || 'Tanpa kategori'} · {product.base_unit}</p>
        <div className={styles.tags}><span className={product.active ? styles.active : ''}>{product.active ? 'Aktif' : 'Arsip'}</span><span>SKU {product.sku || '—'}</span></div></div></div>
      <div className={styles.fundamentals}>
        <div>Harga Jual<b>{money(product.price)}</b></div><div>Harga Modal<b>{number(product.cost) > 0 ? rp(product.cost) : '—'}</b></div>
        <div>Margin Harga<b className={retailMargin > 0 ? styles.good : retailMargin < 0 ? styles.bad : ''}>{fmt(retailMargin, '%')}</b></div>
        <div>Stok Saat Ini<b>{product.is_kit ? 'Paket' : `${angka(product.stock)} ${product.base_unit}`}</b></div>
      </div>
      <div className={styles.heroScore}><span>Product Health Score</span><div><b>{health?.score ?? '—'}</b><small>/100</small><strong>{health?.label || '—'}</strong></div></div>
    </section>
    {notice && <p className={styles.notice} role="status">{notice}</p>}
    {error ? <div className={styles.loadState} role="alert">
      <div><b>Transaksi produk gagal dimuat</b><p>{errMsg(error)}</p></div>
      {onRetry && <button type="button" className={styles.button} onClick={onRetry}>Coba lagi</button>}
    </div> : !data && <div className={styles.loadState} role="status">Memuat transaksi produk…</div>}
    <div className={styles.workspace}>
      <section className={`${styles.card} ${styles.performance}`}><div className={styles.panelHeading}><div><h2>Performa Produk</h2><p>{data ? `${tgl(data.ranges.current.from)} – ${tgl(end)}` : 'Riwayat harian produk'}</p></div>
        <div className={styles.segment} aria-label="Rentang periode">{WINDOWS.map(([value, label]) => <button key={value} aria-pressed={days === value} onClick={() => setDays(value)}>{label}</button>)}</div></div>
        <div className={styles.segment} aria-label="Metrik performa">{metrics.map(([value, label]) => <button key={value} aria-pressed={metric === value} onClick={() => setMetric(value)}>{label}</button>)}</div>
        {data && (metric === 'stock' && data.stockUnavailable
          ? <div className={styles.empty}>{data.supplementalPending ? 'Memuat riwayat stok…' : 'Riwayat stok belum dapat dimuat.'}</div>
          : <Chart key={metric + end + days} rows={current.days} metric={metric} unit={product.base_unit} />)}
        {current?.count === 0 && <p className={styles.caption}>Tidak ada penjualan selesai atau retur produk pada periode ini.</p>}
        {current?.missingCost && <p className={styles.notice}>Laba dan margin ditandai kosong jika ada transaksi tanpa HPP.</p>}
      </section>
      {current && <div className={styles.kpis}>{list.map(([name, icon, value, delta, suffix]) => <section className={styles.card} key={name}>
        <div><NavIcon name={icon} size={19} />{name}</div><b>{value ?? '—'}</b><span className={delta == null ? '' : delta >= 0 ? styles.good : styles.bad}>{delta == null ? '—' : (delta >= 0 ? '▲ ' : '▼ ') + change(delta, suffix)}</span>
        <small>vs. {days} hari sebelumnya</small>
      </section>)}</div>}
      <section className={`${styles.card} ${styles.details}`}>
        <div className={styles.tabs} aria-label="Rincian produk">{TABS.map((title, index) => <button key={title} aria-pressed={tab === index} onClick={() => setTab(index)}>{title}</button>)}</div>
        {current && <Details tab={tab} current={current} data={data} products={products} href={demo ? (id) => '/demo/product-intelligence?produk=' + id : href} />}
      </section>
      <aside className={`${styles.stack} ${styles.rail}`}>
        <section className={styles.card}>
          <h2>Product Health Score</h2>
          {health && <div className={styles.health}><Gauge health={health} /><dl>
            <div><dt>Tren Permintaan</dt><dd className={health.growth > 0 ? styles.good : health.growth < 0 ? styles.bad : ''}>{change(health.growth)}</dd></div>
            <div><dt>Tren Margin</dt><dd className={health.marginChange < 0 ? styles.bad : styles.good}>{change(health.marginChange, ' p.p.')}</dd></div>
            <div><dt>Kondisi Stok</dt><dd>{product.is_kit ? 'Paket' : health.lowStock ? 'Berisiko' : 'Aman'}</dd></div>
            <div><dt>Perputaran Stok</dt><dd>{fmt(current.turnover, '×')}</dd></div>
          </dl></div>}
          <details className={styles.method}><summary>Metodologi skor</summary><p>Margin terhadap target berbobot 40, kondisi stok 40, dan perubahan volume bersih 20. Tren permintaan memakai bobot netral saat pembanding belum ada. Skor memadukan margin dan penjualan periode pilihan dengan stok hari ini.</p></details>
        </section>
        <section className={styles.card}>
          <div className={styles.panelHeading}><h2>Watchlist &amp; Peringatan</h2><button className={styles.textButton} aria-expanded={edit} onClick={() => setEdit(!edit)}>{edit ? 'Tutup' : 'Kelola'}</button></div>
          <div className={styles.thresholds}><span className={current && current.margin != null && current.margin < rules.margin ? styles.warn : ''}>Margin &lt; {fmt(rules.margin, '%')}</span>
            <span className={health?.growth != null && health.growth >= rules.growth ? styles.good : ''}>Permintaan ≥ +{fmt(rules.growth, '%')}</span>
            <span className={!product.is_kit && product.stock <= rules.stock ? styles.bad : ''}>Stok ≤ {fmt(rules.stock)}</span></div>
          {edit && <form className={styles.rules} onSubmit={(event) => {
            event.preventDefault();
            const values = new FormData(event.currentTarget);
            save(watch, Object.fromEntries(['margin', 'growth', 'stock'].map((key) => [key, Number(values.get(key))])));
            setEdit(false);
          }}><label>Margin minimum (%)<input name="margin" type="number" min="0" max="100" step=".1" defaultValue={rules.margin} required /></label>
            <label>Kenaikan permintaan (%)<input name="growth" type="number" min="0" step=".1" defaultValue={rules.growth} required /></label>
            <label>Stok minimum<input name="stock" type="number" min="0" step=".001" defaultValue={rules.stock} required /></label>
            <button className={styles.primary}>Simpan</button></form>}
          <div className={styles.insights}><h2>Insight Produk</h2>
            {health && <>
              <Insight icon={health.growth < 0 ? '↓' : '↑'} tone={health.growth < 0 ? 'bad' : 'good'} title={health.growth == null ? 'Pembanding terbatas' : health.growth < 0 ? 'Permintaan Menurun' : health.growth > 0 ? 'Permintaan Meningkat' : 'Permintaan Stabil'}>
                {health.growth == null ? 'Perubahan volume tersedia setelah periode sebelumnya mencatat volume bersih positif.' : `Volume bersih ${change(health.growth)} dibanding ${days} hari sebelumnya.`}</Insight>
              <Insight icon="%" tone={health.marginChange < 0 ? 'warn' : 'good'} title={health.marginChange < 0 ? 'Margin Tertekan' : 'Margin Aktual'}>
                {current.margin == null ? 'Margin memerlukan omzet positif dan HPP yang tercatat.' : `Margin ${fmt(current.margin, '%')}${health.marginChange == null ? '.' : ` (${change(health.marginChange, ' p.p.')} dari periode sebelumnya).`}`}</Insight>
              {!product.is_kit && <Insight icon={health.lowStock ? '!' : '✓'} tone={health.lowStock ? 'bad' : 'good'} title={health.lowStock ? 'Risiko Stok Habis' : 'Persediaan'}>
                {health.coverage == null ? 'Estimasi cakupan stok memerlukan volume penjualan positif.' : `Stok saat ini diperkirakan cukup untuk ${fmt(health.coverage)} hari pada laju penjualan periode ini.`}</Insight>}
            </>}
          </div>
        </section>
        <section className={styles.card}><div className={styles.panelHeading}><h2>Aktivitas Terbaru</h2>
          {activities.length > 4 && <button className={styles.textButton} onClick={() => setMore(!more)} aria-expanded={more}>{more ? 'Ringkas' : 'Lihat Semua'}</button>}</div>
          {!activities.length && <p className={styles.caption}>{!data || data.supplementalPending ? 'Memuat aktivitas…' : 'Belum ada aktivitas pada periode ini.'}</p>}
          <ul className={styles.activities}>{activities.slice(0, more ? undefined : 4).map((item) => <li key={item.id}>
            <span className={styles.activityIcon}><NavIcon name={item.stock ? '/barang' : '/penjualan'} size={16} /></span><div>
              {item.receipt && !demo ? <Link href={`/struk/${item.receipt}`}>{item.kind}</Link> : <b>{item.kind}</b>}
              <small>{tgl(item.date)} · {item.price ? item.unit : fmt(Math.abs(item.qty)) + ' ' + product.base_unit}</small>
            </div><strong className={item.qty < 0 ? styles.bad : styles.good}>{item.price || (item.stock ? change(item.qty, ' ' + product.base_unit) : money(item.revenue))}</strong>
          </li>)}</ul>
        </section>
      </aside>
    </div>
  </div>;
}

function Insight({ icon, tone, title, children }) {
  return <article className={styles.insight}><span className={styles[tone]}>{icon}</span><div><b>{title}</b><p>{children}</p></div></article>;
}
