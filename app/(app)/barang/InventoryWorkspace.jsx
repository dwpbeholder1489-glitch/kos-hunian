'use client';
import { useBackLayer, useNavigationState } from '@/components/NavigationBack';
import { BackLink } from '@/components/NavigationBack';
import { createRevisitCache } from '@/lib/navigation-revisit.mjs';
import IsianTambahan from '@/components/IsianTambahan';
import { useBaru } from '@/lib/useBaru';
import { withApproval } from '@/lib/approval';
import Link from 'next/link';
import { useRouter,useSearchParams } from 'next/navigation';
import { purchasePath,readPurchasePrefill } from '../belanja/purchase-data';
import Image from 'next/image';
import NavIcon from '@/components/NavIcon';
import styles from './barang.module.css';
import formStyles from './product-form.module.css';
import ProductDraftPhotos from './ProductDraftPhotos';
import RecentProductsPage from './RecentProductsPage';
import { ScanButton } from '@/components/BarcodeScan';
import ProductPhotoButton from '@/components/ProductPhotoScan';
import { moduleOn, multiLoc, canArea, roleOf, pathAllowed } from '@/lib/business';
import { Suspense, useEffect, useState, useCallback, useMemo, useRef } from 'react';
import { supabase } from '@/lib/supabase';
import { useKos } from '@/components/KosProvider';
import PageHelp from '@/components/PageHelp';
import { DataTable, FilterToolbar } from '@/components/Page';
import LokasiBar from '@/components/LokasiBar';
import EntityPhotos from '@/components/media/EntityPhotos';
import ListThumb, { useThumbs } from '@/components/media/ListThumb';
import { Sheet, Field, Loading, Empty, run, toast } from '@/components/ui';
import { rp, angka, parseRp, errMsg, tgl } from '@/lib/format';
import { qtyNum, unitsOf, stockText, isLow, MOVE, uid } from '@/lib/retail';
import { isiNum, isiText, measure, toBase, resolveUnit, contentOf, contentChoices, presetsFor, crossDim, unitProblem, BASE_PRESETS } from '@/lib/units';
import Kedaluwarsa from '@/components/Kedaluwarsa';
import StokSehat, { availLine } from '@/components/StokSehat';
import { CategoryBar, CategorySheet, VariantForm, PriceBreakSheet, OutletPriceSheet, PriceHistorySheet, groupOf } from '@/components/TokoLanjut';
import { BrandSheet, BarcodeSheet, KitSheet, SerialSheet, SupplierPriceSheet } from '@/components/KatalogLanjut';
import StockMinusList, { useStockMinus } from '@/components/StockMinus';
import LocationStockCard from './LocationStockCard';
import { marginTarget, packageMargin, productPrice } from '@/lib/product-margin';

async function readCatalog(makeQuery, signal) {
  const rows = [];
  for (let start = 0; ; start += 500) {
    const { data, error } = await makeQuery().range(start, start + 499).abortSignal(signal);
    if (error) return { error };
    rows.push(...data);
    if (data.length < 500) return { data: rows };
  }
}

// Muat barang + satuan untuk bisnis aktif
const catalogRevisit = createRevisitCache(15000);
function useProducts(kosId, ver, multi) {
  const { user } = useKos();
  const cacheKey = user?.id ? [user.id, kosId, ver, !!multi].join(':') : null;
  const [d, setD] = useState(() => catalogRevisit.read(cacheKey));
  const [err, setErr] = useState(null);
  const load = useCallback(async (signal = new AbortController().signal, { background = false } = {}) => {
    const [p, u, l, c, g, b, av, br, bc, kt] = await Promise.all([
      readCatalog(() => supabase.from('products').select('*').eq('kos_id', kosId).order('name').order('id'), signal),
      readCatalog(() => supabase.from('product_units').select('*').eq('kos_id', kosId).order('product_id').order('name'), signal),
      multi ? supabase.rpc('stock_levels_list', { p_kos: kosId }) : Promise.resolve({ data: [] }),
      supabase.from('product_categories').select('*').eq('kos_id', kosId).order('sort').order('name'),
      supabase.from('product_variant_groups').select('*').eq('kos_id', kosId),
      supabase.from('price_breaks').select('*').eq('kos_id', kosId),
      supabase.rpc('stock_avail', { p_kos: kosId }),
      supabase.from('product_brands').select('*').eq('kos_id', kosId).order('name'),
      readCatalog(() => supabase.from('product_barcodes').select('product_id, unit, code').eq('kos_id', kosId).order('code'), signal),
      supabase.rpc('kit_overview', { p_kos: kosId }),
    ]);
    if (signal.aborted) return;
    if (p.error || u.error) {
      if (!background) setErr(errMsg(p.error || u.error));
      return false;
    }
    setErr(null);
    const data = { products: p.data, units: u.data, levels: l.data || [], cats: c.data || [], groups: g.data || [], breaks: b.data || [], avail: av.data || { products: [], levels: [] },
      brands: br.data || [], codes: bc.data || [], kits: kt.error ? [] : kt.data || [] };
    catalogRevisit.write(cacheKey, data);
    setD(data);
    return true;
  }, [kosId, multi, cacheKey]);
  useEffect(() => { const controller = new AbortController(); load(controller.signal); return () => controller.abort(); }, [load, ver]);
  return { d, err, reload: load };
}

export default function InventoryWorkspace({ recent = false }) {
  const { kosId, ver, kos } = useKos();
  if (!kosId || !kos) return <Loading />;
  if (recent && kos.business_type === 'jasa') return <Empty title="Produk Baru tidak tersedia untuk Bahan & Stok">
    <BackLink href="/barang">Kembali ke Bahan & Stok</BackLink>
  </Empty>;
  return <Inventory key={kosId} kosId={kosId} kos={kos} ver={ver} recent={recent} />;
}

function Inventory({ kosId, ver, kos, recent }) {
  const router = useRouter();
  const params = useSearchParams();
  const purchaseDraft = recent ? null : params.get('belanja');
  const returnToPurchase = editId => {
    const destination = purchasePath({ draft:purchaseDraft, month:params.get('bulan') });
    router.replace(destination + (editId ? '&barang=' + encodeURIComponent(editId) : ''));
  };
  const multi = multiLoc(kos);
  const { d, err, reload } = useProducts(kosId, ver, multi);
  const [stockVersion, setStockVersion] = useState(0);
  const retail = kos?.business_type === 'retail';
  const negative = useStockMinus(retail ? kosId : null, `${ver}:${stockVersion}`);
  const [q, setQ] = useNavigationState('inventory.q', '');
  const [f, setF] = useNavigationState('inventory.f', 'aktif');
  const [layout, setLayout] = useNavigationState('inventory.layout', 'list');
  const [showSummary, setShowSummary] = useNavigationState('inventory.showSummary', true);
  const [extra, setExtra] = useState(null);
  useEffect(() => {
    try {
      const u = new URLSearchParams(window.location.search);
      const t = u.get('tab');
      if (['kedaluwarsa', 'kesehatan'].includes(t)) setF(t);
      // dari Pencarian Bisnis: ?kondisi=kosong|menipis|negatif (filter stok) dan ?cari=<nama/kode barang>
      const k = u.get('kondisi');
      if (['kosong', 'menipis', 'negatif'].includes(k)) { setF(k); setShowSummary(false); }
      const c = u.get('cari');
      if (c) { setQ(c.slice(0, 80)); setShowSummary(false); }
    } catch {}
  }, []);
  const [edit, setEdit] = useState(null);   // null | 'new' | product
  useBaru(() => setEdit('new'));
  const [adj, setAdj] = useState(null);
  const [cat, setCat] = useNavigationState('inventory.cat', '');
  const [catSheet, setCatSheet] = useState(false);
  const [variant, setVariant] = useState(null);   // null | 'new' | grup (tambah varian)
  const [breakAfterCreate, setBreakAfterCreate] = useState(null);
  const [brk, setBrk] = useState(null);   // barang yang harga beli banyaknya diatur
  const [opr, setOpr] = useState(null);   // harga per outlet
  const [hist, setHist] = useState(null); // riwayat harga
  const [brandSheet, setBrandSheet] = useState(false);
  const [brandF, setBrandF] = useNavigationState('inventory.brandF', '');
  const [bcs, setBcs] = useState(null);    // barcode tambahan
  const [kit, setKit] = useState(null);    // 'new' | barang (isi paket)
  const [ser, setSer] = useState(null);    // nomor seri
  const [sup, setSup] = useState(null);    // harga supplier
  const editing = Boolean(edit);
  const photoVersion = useMemo(() => ({ products: d?.products, ver, editing }), [d?.products, ver, editing]);
  const thumbs = useThumbs(kosId, 'product', photoVersion);
  const stockSource = params.get('stok');
  const productSource = params.get('produk');
  const supplierSource = params.get('pasokan');
  const sourceId = stockSource || productSource || supplierSource;
  const sourceType = stockSource ? 'stock' : productSource ? 'product' : 'supplier';
  const [openedSource, setOpenedSource] = useState('');
  useEffect(() => {
    if (!sourceId) { setOpenedSource(''); return; }
    const key = sourceType + ':' + sourceId;
    if (!d || openedSource === key) return;
    const product = d.products.find((item) => item.id === sourceId);
    if (!product) return;
    setOpenedSource(key);
    if (sourceType === 'stock') setAdj(product);
    if (sourceType === 'product') setEdit(product);
    if (sourceType === 'supplier' && moduleOn(kos, 'r_belanja')) setSup(product);
  }, [d, kos, sourceId, sourceType, openedSource]);
  if (err) return <div className="notice bad">{err.includes('products') ? 'Database sedang diperbarui. Coba lagi beberapa menit lagi.' : err}</div>;
  if (!d) return <Loading />;

  const purchaseEntry = edit === 'new' && purchaseDraft && readPurchasePrefill(kosId,purchaseDraft)?.resume;
  const bahan = kos?.business_type === 'jasa'; // bisnis jasa: menu ini untuk bahan operasional (tanpa harga jual)
  const locs = multi ? kos.locs.list : [];
  const locName = (id) => locs.find((b) => b.id === id)?.name || 'lokasi lain';
  const here = (p) => Number(d.levels.find((l) => l.product_id === p.id && l.branch_id === kos.locs?.current)?.qty || 0);
  const perLoc = (p) => d.levels.filter((l) => l.product_id === p.id);
  const active = d.products.filter((p) => p.active);
  const physical = active.filter((p) => !p.is_kit && p.stock != null);
  const low = physical.filter((p) => Number(p.stock) > 0 && isLow(p));
  const empty = physical.filter((p) => Number(p.stock) === 0);
  const minus = physical.filter((p) => Number(p.stock) < 0);
  const locationMinus = negative.rows?.length ?? 0;
  const knownStock = active.every((p) => p.is_kit || p.stock != null);
  const priceProduct = brk || (breakAfterCreate && d.products.find((item) => item.id === breakAfterCreate));
  const closePrices = () => { setBrk(null); setBreakAfterCreate(null); };
  const catalogView = !['kedaluwarsa', 'kesehatan'].includes(f);
  const issues = [
    low.length > 0 && `${angka(low.length)} menipis`,
    empty.length > 0 && `${angka(empty.length)} kosong`,
    minus.length > 0 && `${angka(minus.length)} negatif secara total`,
    locationMinus > 0 && `${angka(locationMinus)} catatan stok minus per lokasi`,
  ].filter(Boolean);
  const insight = issues.length
    ? issues.join(' · ') + '.'
    : !active.length ? 'Belum ada barang aktif.'
      : !knownStock || (retail && !negative.rows) ? 'Belum ada masalah pada stok yang berhasil diperiksa.'
        : 'Tidak ada stok kosong, menipis, atau negatif pada barang aktif.';
  const value = active.reduce((s, p) => s + Math.max(0, Number(p.stock) || 0) * (Number(p.cost) || 0), 0);
  const term = q.trim().toLowerCase();
  const catCount = (f === 'arsip' ? d.products.filter((p) => !p.active) : active).reduce((m, p) => { const k = p.category_id || '-'; m[k] = (m[k] || 0) + 1; return m; }, {});
  const catName = (id) => d.cats.find((c) => c.id === id)?.name;
  const brandName = (id) => d.brands.find((x) => x.id === id)?.name;
  const kitOf = (id) => d.kits.find((k) => k.product_id === id);
  const unitsByProduct = new Map();
  const codesByProduct = new Map();
  for (const unit of d.units) {
    if (!unitsByProduct.has(unit.product_id)) unitsByProduct.set(unit.product_id, []);
    unitsByProduct.get(unit.product_id).push(unit);
  }
  for (const code of d.codes) {
    if (!codesByProduct.has(code.product_id)) codesByProduct.set(code.product_id, []);
    codesByProduct.get(code.product_id).push(code.code);
  }
  const hasBarcode = (p, code) => (unitsByProduct.get(p.id) || []).some((unit) => (unit.barcode || '').toLowerCase() === code)
    || (codesByProduct.get(p.id) || []).some((item) => item.toLowerCase() === code);
  const shown = d.products.filter((p) => (f === 'arsip' ? !p.active : p.active)
    && (f !== 'menipis' || (!p.is_kit && Number(p.stock) > 0 && isLow(p)))
    && (f !== 'kosong' || (!p.is_kit && p.stock != null && Number(p.stock) === 0))
    && (f !== 'negatif' || (!p.is_kit && Number(p.stock) < 0))
    && (!cat || (cat === '-' ? !p.category_id : p.category_id === cat))
    && (!brandF || (brandF === '-' ? !p.brand_id : p.brand_id === brandF))
    && (!term || term.split(/\s+/).every((word) => (p.name + ' ' + (brandName(p.brand_id) || '')).toLowerCase().includes(word))
      || (p.sku || '').toLowerCase() === term || hasBarcode(p, term)));
  const scan = (code) => {
    const key = code.trim().toLowerCase();
    if (!d.products.some((p) => hasBarcode(p, key) || (p.sku || '').toLowerCase() === key)) {
      toast('Barcode belum terdaftar di persediaan.');
      return false;
    }
    const existing = d.products.find((p) => p.active && (hasBarcode(p, key) || (p.sku || '').toLowerCase() === key));
    setF(existing ? 'aktif' : 'arsip');
    setCat('');
    setBrandF('');
    setQ(code);
    return true;
  };
  const stockTone = (p, qty) => {
    if (p.is_kit || qty == null) return null;
    if (Number(qty) < 0) return ['Negatif', 'bad'];
    if (qty != null && Number(qty) === 0) return ['Kosong', 'bad'];
    return isLow({ ...p, stock: qty }) ? ['Menipis', 'gold'] : null;
  };


  // Satu sumber isi baris barang: dipakai kartu HP dan kolom tabel laptop (Unified Design System §11)
  const info = (p, us, tbl) => {
    const tone = stockTone(p, multi ? here(p) : p.stock);
    return <>
                <b>{retail && pathAllowed(kos, '/analisis/product-intelligence')
                  ? <Link href={`/analisis/product-intelligence/${p.id}`} title="Buka Product Intelligence">{p.name}</Link>
                  : p.name} {tone && <span className={`chip ${tone[1]}`}>{tone[0]}</span>}{p.is_kit && <span className="chip gold" style={{ marginLeft: 4 }}>Paket</span>}{p.track_expiry && <span className="chip" style={{ marginLeft: 4 }}>Exp</span>}{p.track_serial && <span className="chip" style={{ marginLeft: 4 }}>No. seri</span>}</b>
                {(p.sku || p.category_id || p.variant_group_id || p.brand_id) && <span className="small muted">{[p.variant_group_id && 'Varian', brandName(p.brand_id), p.category_id && catName(p.category_id), p.sku && `Kode ${p.sku}`].filter(Boolean).join(' · ')}</span>}
                {p.is_kit && kitOf(p.id) && <span className="small">Isi: {kitOf(p.id).components.map((c) => `${angka(c.qty)} ${c.unit} ${c.name}`).join(' + ')} · <b>bisa dibuat {angka(kitOf(p.id).avail)}</b>{kitOf(p.id).cost != null ? ` · modal ${rp(kitOf(p.id).cost)}` : ''}</span>}
                {!tbl && !p.is_kit && <span className="small">{multi ? <>Di sini <b>{stockText(here(p), us, p.base_unit)}</b> · total {stockText(p.stock, us, p.base_unit)}</> : <>Stok <b>{stockText(p.stock, us, p.base_unit)}</b></>} · modal {p.cost > 0 ? `${rp(p.cost)}/${p.base_unit}` : <span style={{ color: 'var(--warn)' }}>belum diisi</span>}</span>}
                {availLine(d.avail, p, multi ? kos.locs?.current : null)}
                {us.some((u, k) => k > 0 && unitProblem(u, p.base_unit)) && <span className="small" style={{ color: 'var(--bad)' }}>Periksa satuan: {us.filter((u, k) => k > 0 && unitProblem(u, p.base_unit)).map((u) => unitProblem(u, p.base_unit)).join(' ')} Buka Ubah untuk memperbaiki.</span>}
                {!bahan && d.breaks.some((x) => x.product_id === p.id) && <span className="small" style={{ color: 'var(--good)' }}>Beli banyak: {d.breaks.filter((x) => x.product_id === p.id).sort((a, b) => Number(a.min_qty) - Number(b.min_qty)).slice(0, 3).map((x) => `≥${angka(x.min_qty)} ${x.unit} ${rp(x.price)}${x.tier !== 'semua' ? ` (${x.tier === 'grosir' ? 'grosir' : 'ecer'})` : ''}`).join(' · ')}</span>}
                <span className="small muted">{us.map((u) => bahan ? `${u.name}${Number(u.qty) !== 1 ? ` (${angka(u.qty)} ${p.base_unit})` : ''}` : `${u.name}${Number(u.qty) !== 1 ? ` (${angka(u.qty)} ${p.base_unit})` : ''} ${u.price_retail > 0 ? rp(u.price_retail) : 'harga belum diisi'}${u.price_wholesale > 0 ? ` · grosir ${rp(u.price_wholesale)}` : ''}`).join(' · ')}</span>
    </>;
  };
  const acts = (p) => (<div className="row" style={{ flexWrap: 'nowrap', justifyContent: 'flex-end' }}>
                {p.active && <button className="sm ghost" aria-pressed={!!p.favorite} title={p.favorite ? 'Hapus dari tombol cepat Kasir' : 'Jadikan tombol cepat di Kasir'} aria-label={p.favorite ? `Hapus ${p.name} dari tombol cepat` : `Jadikan ${p.name} tombol cepat`}
                  onClick={async () => { if (await run(() => supabase.rpc('product_set_favorite', { p_product: p.id, p_on: !p.favorite }), p.favorite ? 'Dihapus dari tombol cepat' : 'Jadi tombol cepat di Kasir', errMsg)) reload(); }}
                  style={{ fontSize: 18, color: p.favorite ? 'var(--att)' : 'var(--muted)' }}>{p.favorite ? '★' : '☆'}</button>}
                {!bahan && kos?.profile?.tax?.aktif && <button className="sm ghost" aria-pressed={!!p.tax_exempt} title="Tandai barang yang tidak dikenai PPN"
                  onClick={async () => { if (await run(() => supabase.rpc('product_set_tax', { p_product: p.id, p_exempt: !p.tax_exempt }), p.tax_exempt ? 'Barang dikenai PPN lagi' : 'Barang ditandai bebas PPN', errMsg)) reload(); }}>{p.tax_exempt ? 'Bebas PPN' : 'Kena PPN'}</button>}
                {p.is_kit ? <button className="sm" onClick={() => setKit(p)}>Isi paket</button> : <button className="sm" onClick={() => setAdj(p)}>Stok</button>}
                <button className="sm ghost" onClick={() => setEdit(p)}>Ubah</button>
  </div>);
  const filterOptions = <>
    <Field label="Kondisi stok"><select value={f} onChange={(event) => setF(event.target.value)}>
      <option value="aktif">Barang aktif</option><option value="menipis">Stok menipis</option>
      <option value="kosong">Stok kosong</option><option value="negatif">Stok negatif</option><option value="arsip">Diarsipkan</option>
    </select></Field>
    {!bahan && d.brands.length > 0 && <Field label="Merek"><select value={brandF} onChange={(event) => setBrandF(event.target.value)}>
      <option value="">Semua merek</option>{d.brands.map((brand) => <option key={brand.id} value={brand.id}>{brand.name}</option>)}<option value="-">Tanpa merek</option>
    </select></Field>}
  </>;

  return (
    <div className={styles.page}>
      {recent ? <RecentProductsPage thumbs={thumbs} products={d.products} unitsByProduct={unitsByProduct}
        codesByProduct={codesByProduct} kitOf={kitOf} cats={d.cats} brands={d.brands} reload={reload}
        paused={Boolean(edit || adj || bcs || sup || ser || kit || priceProduct || opr || hist || variant)}
        onOpen={setEdit} />
      : edit !== 'new' && <>
      <section className={styles.hero} aria-label="Inventory Management Center">
        <div className={styles.heroCopy}>
          <h1>{bahan ? 'Bahan & Stok' : 'Barang (Produk)'}</h1>
          <p>{bahan ? 'Kelola bahan operasional, stok, dan biaya pemakaian.' : 'Kelola barang, satuan & harga, persediaan, dan pergerakan stok.'}</p>
          <PageHelp page={bahan ? 'bahan' : 'barang'} label={<><NavIcon name="/buku-besar" size={17} />{bahan ? 'Panduan Bahan' : 'Panduan Barang'}<NavIcon name="next" size={14} /></>} />
        </div>
        <span className={styles.heroArt}><Image src="/barang-persediaan.webp" alt="" fill sizes="(max-width: 600px) 35vw, 290px" priority /></span>
      </section>
      <div className={styles.actions}>
        <button className={styles.primary} onClick={() => setEdit('new')}><NavIcon name="plus" />{bahan ? 'Tambah Bahan' : 'Tambah Barang'}</button>
        {moduleOn(kos, 'r_label') && <Link href="/label"><NavIcon name="print" />Cetak Label</Link>}
        {!bahan && <button onClick={() => setVariant('new')}><NavIcon name="/layers" />＋ Varian</button>}
        {!bahan && <button onClick={() => setKit('new')}><NavIcon name="/barang" />＋ Paket</button>}
        <button onClick={() => setExtra('more')}><NavIcon name="more" />Lainnya</button>
      </div>
      <LokasiBar note="Hitung ulang, rusak, dan koreksi stok dicatat di lokasi ini. Pindahkan barang antar lokasi lewat menu Mutasi stok." />
      {retail && <Suspense fallback={null}><LocationStockCard kosId={kosId} version={ver} /></Suspense>}
      <div className={styles.tabs} aria-label="Menu persediaan">
        <button aria-pressed={catalogView && showSummary && f !== 'arsip'} onClick={() => { setShowSummary(true); setF('aktif'); }}>Ringkasan</button>
        <button aria-pressed={catalogView && !showSummary && f !== 'arsip'} onClick={() => { setShowSummary(false); setF('aktif'); }}>Daftar Barang</button>
        {moduleOn(kos, 'r_batch') && <button aria-pressed={f === 'kedaluwarsa'} onClick={() => setF('kedaluwarsa')}>Kedaluwarsa</button>}
        <button aria-pressed={f === 'kesehatan'} onClick={() => setF('kesehatan')}>Kesehatan Stok</button>
        <button aria-pressed={f === 'arsip'} onClick={() => { setShowSummary(false); setF('arsip'); }}>Diarsipkan</button>
      </div>
      {catalogView && showSummary && f !== 'arsip' && <div className={styles.metrics}>
        <InventoryMetric icon="/barang" label={bahan ? 'Bahan Aktif' : 'Barang Aktif'} value={angka(active.length)} note="SKU / varian aktif" />
        <InventoryMetric icon="coins" label="Nilai Stok (Harga Modal)" value={rp(value)} note={active.some((p) => !(p.cost > 0)) ? 'Ada barang tanpa harga modal' : 'Total persediaan menurut catatan'} />
        <InventoryMetric icon="info" label="Stok Menipis" value={angka(low.length)} note="Stok positif pada atau di bawah minimum" />
        <InventoryMetric icon="return" label="Stok Kosong / Negatif" value={`${angka(empty.length)} / ${angka(minus.length)}`} note={multi ? 'Berdasarkan total semua lokasi' : 'Jenis barang aktif'} />
      </div>}
      {catalogView && <div className={styles.catalogTools}>
        <div className={styles.searchRow}>
          <FilterToolbar q={q} onQ={setQ} placeholder="Cari nama, kode, atau barcode" />
          <div className={styles.scans}>
            <ScanButton className={styles.scanButton} icon={<NavIcon name="barcode" />} label="Pindai barcode" codes="product" onCode={scan} />
            {retail && active.some((p) => p.kos_id === kosId) && <ProductPhotoButton key={kosId} className={styles.scanButton} icon={<NavIcon name="photo" />}
              products={active.filter((p) => p.kos_id === kosId).map((p) => ({ ...p, brand: brandName(p.brand_id) }))}
              thumbs={thumbs} onPick={(product) => setEdit(product)} />}
          </div>
        </div>
        <div className={styles.categoryRow}>
          <button className={styles.scanButton} onClick={() => setExtra('filters')}><NavIcon name="filter" size={17} />Filter</button>
          <CategoryBar cats={d.cats} value={cat} onChange={setCat} counts={catCount} onManage={() => setCatSheet(true)} />
          <div className={styles.view} aria-label="Tampilan barang">
            <button aria-label="Tampilan daftar" aria-pressed={layout === 'list'} onClick={() => setLayout('list')}><NavIcon name="/layanan" size={18} /></button>
            <button aria-label="Tampilan grid" aria-pressed={layout === 'grid'} onClick={() => setLayout('grid')}><NavIcon name="/beranda" size={18} /></button>
          </div>
        </div>
      </div>}
      {f === 'kedaluwarsa' ? <Kedaluwarsa kosId={kosId} ver={ver} multi={multi} tracked={active.some((p) => p.track_expiry)} onChanged={reload} /> : f === 'kesehatan' ? <StokSehat kosId={kosId} ver={ver} kos={kos} multi={multi} onChanged={reload} /> : d.products.length === 0 ? (
        <Empty title={bahan ? 'Belum ada bahan' : 'Belum ada barang'} text={bahan ? 'Catat bahan operasional (deterjen, pewangi, plastik, hanger) agar stok dan biaya bahan terpantau. Pemakaian dicatat lewat tombol Stok › Pemakaian bahan.' : 'Tambahkan barang yang dijual. Satu barang bisa punya beberapa satuan, misalnya pcs dan dus isi 40, masing-masing dengan harga eceran dan grosir.'}>
          <button className="primary" onClick={() => setEdit('new')}>+ Tambah barang pertama</button>
        </Empty>
      ) : shown.length === 0 ? <Empty title="Tidak ada yang cocok" /> : (
        <div className={styles.products} data-layout={layout}><DataTable rows={shown} layout={layout} caption={bahan ? 'Daftar bahan' : 'Daftar barang'} pageSize={50}
          columns={[
            { key: 'name', label: bahan ? 'Bahan' : 'Barang', sort: (p) => p.name.toLowerCase(), render: (p) => <div className="row" style={{ flexWrap: 'nowrap', gap: 10, alignItems: 'flex-start', minWidth: 220 }}>{!bahan && <InventoryThumb path={thumbs[p.id]} size={40} />}<div className="main" style={{ minWidth: 0 }}>{info(p, unitsOf(p, d.units), true)}</div></div> },
            { key: 'stock', label: 'Stok', align: 'right', sort: (p) => Number(p.stock) || 0, render: (p) => <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end' }}><b style={{ color: stockTone(p, multi ? here(p) : p.stock)?.[1] === 'bad' ? 'var(--bad)' : undefined }}>{stockText(multi ? here(p) : p.stock, unitsOf(p, d.units), p.base_unit)}</b>{multi && <span className="small muted">total {stockText(p.stock, unitsOf(p, d.units), p.base_unit)}</span>}</div> },
            { key: 'cost', label: 'Modal', align: 'right', hide: 'tablet', sort: (p) => Number(p.cost) || 0, render: (p) => (p.cost > 0 ? `${rp(p.cost)}/${p.base_unit}` : <span style={{ color: 'var(--warn)' }}>belum diisi</span>) },
            { key: 'act', label: <span className="vh">Aksi</span>, align: 'right', render: (p) => acts(p) },
          ]}
          card={(p) => <div className="row" style={{ alignItems: 'flex-start', flexWrap: 'wrap', rowGap: 8 }}>
            <div className="row" style={{ flexWrap: 'nowrap', gap: 10, alignItems: 'flex-start', flex: '1 1 220px', minWidth: 0 }}>{!bahan && <InventoryThumb path={thumbs[p.id]} size={48} />}<div className="main" style={{ minWidth: 0, display: 'flex', flexDirection: 'column' }}>{info(p, unitsOf(p, d.units))}</div></div>
            <div style={{ marginLeft: 'auto' }}>{acts(p)}</div>
          </div>} /></div>
      )}
      {catalogView && <aside className={styles.insight} data-attention={issues.length > 0}>
        <NavIcon name="info" /><p><b>Insight Stok.</b> {insight}{retail && negative.failed && ' Pemeriksaan stok minus per lokasi gagal dimuat.'}</p>
        {locationMinus > 0 && <a href="#stok-minus">Lihat stok minus</a>}
      </aside>}
      {retail && (negative.failed || locationMinus > 0) && <div id="stok-minus" className="panel">
        <StockMinusList key={kosId} rows={negative.rows || []} failed={negative.failed} />
      </div>}
      </>}
      {extra === 'filters' && <Sheet title="Filter Persediaan" onClose={() => setExtra(null)}>
        {filterOptions}
        {!bahan && <button onClick={() => { setExtra(null); setBrandSheet(true); }}>{d.brands.length ? 'Atur merek' : '＋ Merek'}</button>}
        <button className="primary" onClick={() => setExtra(null)}>Tampilkan Hasil</button>
      </Sheet>}
      {extra === 'more' && <Sheet title="Lainnya" onClose={() => setExtra(null)}>
        {multi && <Link href="/mutasi">Mutasi Stok</Link>}
        <button onClick={() => { setExtra(null); setCatSheet(true); }}>Atur Kategori</button>
        {!bahan && <button onClick={() => { setExtra(null); setBrandSheet(true); }}>Atur Merek</button>}
        {!bahan && <Link className="btn" href="/barang/produk-baru" onClick={() => setExtra(null)}>Produk Baru</Link>}
      </Sheet>}
      {brandSheet && <BrandSheet kosId={kosId} brands={d.brands} products={d.products} onClose={() => setBrandSheet(false)} onChanged={reload} />}
      {bcs && <BarcodeSheet p={bcs} units={unitsOf(bcs, d.units)} onClose={() => { setBcs(null); reload(); }} />}
      {kit && <KitSheet kosId={kosId} p={kit === 'new' ? null : kit} products={d.products} units={d.units} finance={canArea(kos, 'finance')} onClose={() => setKit(null)} onSaved={() => { setKit(null); reload(); }} />}
      {ser && <SerialSheet kosId={kosId} p={ser} onClose={() => setSer(null)} onChanged={async () => { await reload(); }} />}
      {sup && <SupplierPriceSheet kosId={kosId} p={sup} units={unitsOf(sup, d.units)} onClose={() => setSup(null)} />}
      {catSheet && <CategorySheet kosId={kosId} cats={d.cats} products={d.products} onClose={() => setCatSheet(false)} onChanged={reload} />}
      {variant && <VariantForm kosId={kosId} cats={d.cats} group={variant === 'new' ? null : variant} onClose={() => setVariant(null)} onSaved={(r) => { setVariant(null); toast(`${r.made.length} varian ${r.name} tersimpan`); reload(); }} />}
      {opr && <OutletPriceSheet p={opr} units={unitsOf(opr, d.units)} locs={kos.locs?.list} kosId={kosId} onClose={() => setOpr(null)} />}
      {hist && <PriceHistorySheet p={hist} kosId={kosId} onClose={() => setHist(null)} />}
      {priceProduct && <PriceBreakSheet p={priceProduct} units={unitsOf(priceProduct, d.units)} breaks={d.breaks} onClose={closePrices} onSaved={() => { closePrices(); reload(); }} />}
      {edit && <ProductForm retail={retail} kitCost={edit.is_kit ? kitOf(edit.id)?.cost : null} canSetMargin={roleOf(kos) === 'pemilik'} defaultMargin={kos?.profile?.price_policy?.min_margin} multi={multi} taxEnabled={Boolean(kos?.profile?.tax?.aktif)}
        canPromo={moduleOn(kos, 'r_promo')} onCategoryAdded={reload} onCreateVariant={!bahan ? () => setVariant('new') : null} canCreateBreaks={!bahan && canArea(kos, 'finance')} brands={d.brands} onBarcodes={!bahan ? (x) => { setEdit(null); setBcs(x); } : null} onSupplier={moduleOn(kos, 'r_belanja') ? (x) => { setEdit(null); setSup(x); } : null}
        onSerial={!bahan && kos?.business_type === 'retail' ? (x) => { setEdit(null); setSer(x); } : null} onKit={!bahan && kos?.business_type === 'retail' ? (x) => { setEdit(null); setKit(x); } : null} onBreaks={!bahan && canArea(kos, 'finance') ? (x) => { setEdit(null); setBrk(x); } : null} onOutlet={!bahan && multi && canArea(kos, 'finance') ? (x) => { setEdit(null); setOpr(x); } : null} onHistory={!bahan && canArea(kos, 'finance') ? (x) => { setEdit(null); setHist(x); } : null} cats={d.cats} group={edit !== 'new' && edit.variant_group_id ? groupOf(edit, d.products, d.units, d.groups) : null} onAddVariant={(g) => { setEdit(null); setVariant(g); }} bahan={bahan} batch={moduleOn(kos, 'r_batch')} catalogOnly={Boolean(purchaseEntry)} kosId={kosId} p={edit === 'new' ? null : edit} units={edit === 'new' ? [] : unitsOf(edit, d.units)} onClose={() => purchaseEntry ? returnToPurchase() : setEdit(null)} onSaved={(id, next) => { if (purchaseEntry) return returnToPurchase(id); setEdit(null); if (next === 'prices') setBreakAfterCreate(id); if (!recent) reload(); }} />}
      {adj && <StockSheet canCorrect={canArea(kos, 'team')} bahan={bahan} p={adj} units={unitsOf(adj, d.units)} loc={multi ? { here: here(adj), name: locName(kos.locs.current), rows: perLoc(adj).map((l) => [locName(l.branch_id), l.qty]), names: locName } : null} onClose={() => setAdj(null)} onSaved={() => { setAdj(null); setStockVersion((value) => value + 1); reload(); }} />}
    </div>
  );
}

function InventoryMetric({ icon, label, value, note }) {
  return <article className={styles.metric}><span><NavIcon name={icon} /></span><div><b>{label}</b><strong>{value}</strong><small>{note}</small></div></article>;
}

function InventoryThumb({ path, size }) {
  return path ? <ListThumb path={path} size={size} /> : <span className={styles.thumb} style={{ width: size, height: size }}><NavIcon name="/barang" /></span>;
}

const automaticSku = () => `BRG-${uid().replaceAll('-', '').slice(0, 10).toUpperCase()}`;
const blankUnit = () => ({ name: '', content_qty: '', content_unit: '', price_retail: '', price_wholesale: '', barcode: '' });
const money = (v) => (Number(v) > 0 ? angka(v) : '');
const kgText = (v) => (Number(v) > 0 ? String(Number(v)).replace('.', ',') : '');

function ProductForm({ kosId, p, units, kitCost, canSetMargin, defaultMargin, catalogOnly, bahan, retail, batch, multi, taxEnabled, canPromo, onCategoryAdded, onCreateVariant, canCreateBreaks, cats = [], brands = [], group, onAddVariant, onBreaks, onOutlet, onHistory, onBarcodes, onSupplier, onSerial, onKit, onClose, onSaved }) {
  const [stage, setStage] = useState(0);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [customUnit, setCustomUnit] = useState(false);
  const [newCategory, setNewCategory] = useState(null);
  const [addedCategories, setAddedCategories] = useState([]);
  const [categoryBusy, setCategoryBusy] = useState(false);
  const [photoIds, setPhotoIds] = useState([]);
  const [taxExempt, setTaxExempt] = useState(false);
  const [locationBusy, setLocationBusy] = useState(false);
  const sections = useRef([]);
  const formRef = useRef(null);
  const saveLock = useRef(false);
  const closeScreen = useBackLayer(onClose, !p);
  const [catId, setCatId] = useState(p?.category_id || '');
  const [brandId, setBrandId] = useState(p?.brand_id || '');
  const [name, setName] = useState(p?.name || '');
  const [packaging, setPackaging] = useState((p?.packaging_aliases || []).join('\n'));
  const [description, setDescription] = useState(p?.portal_description || '');
  const [composition, setComposition] = useState(p?.portal_composition || '');
  const [base, setBaseRaw] = useState(p?.base_unit || '');
  const [cost, setCost] = useState(money(p?.cost));
  const [targetText, setTargetText] = useState(() => String(marginTarget(defaultMargin) ?? 20).replace('.', ','));
  const target = marginTarget(targetText);
  const [min, setMin] = useState(p && Number(p.min_stock) > 0 ? String(Number(p.min_stock)) : '');
  const [max, setMax] = useState(p && Number(p.max_stock) > 0 ? String(Number(p.max_stock)) : '');
  const [stock, setStock] = useState('');
  const [density, setDensity] = useState(kgText(p?.density));
  const [rows, setRows] = useState(units.length
    ? units.map((u, i) => ({ name: u.name, ...(i === 0 ? { content_qty: '', content_unit: '' } : contentOf(u, p.base_unit)), price_retail: money(u.price_retail), price_wholesale: money(u.price_wholesale), barcode: u.barcode || '' }))
    : [blankUnit()]);
  const [sku, setSku] = useState(() => p?.sku || (!p && !bahan ? automaticSku() : ''));
  const [track, setTrack] = useState(Boolean(p?.track_expiry));
  const [lead, setLead] = useState(p?.lead_days != null ? String(p.lead_days) : '');
  const [busy, setBusy] = useState(false);
  const b = base.trim();
  const baseLocked = Boolean(p) && Number(p.stock) !== 0;
  const densN = isiNum(density) > 0 ? isiNum(density) : null;
  const set = (i, patch) => setRows(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  // satuan utama berganti (barang baru): isi yang ditulis dalam satuan utama lama ikut pindah
  const setBase = (v) => { const old = b.toLowerCase(); setBaseRaw(v); setRows(rows.map((r) => (r.content_unit && r.content_unit.toLowerCase() === old ? { ...r, content_unit: '' } : r))); };
  // nama berupa ukuran ("Kemasan 250 gram", "½ kg") → isi terisi otomatis
  const setUnitName = (i, v) => { const m = measure(v); const r = rows[i]; set(i, { name: v, ...(m && (r.auto || !String(r.content_qty).trim()) ? { content_qty: isiText(m.n), content_unit: m.unit.toLowerCase() === b.toLowerCase() ? '' : m.unit, auto: true } : {}) }); };
  const addPreset = (nm, q, u) => setRows([...rows, { ...blankUnit(), name: nm, content_qty: q == null ? '' : isiText(q), content_unit: String(u).toLowerCase() === b.toLowerCase() ? '' : u, auto: true }]);
  const readPrice = p ? productPrice : parseRp;
  const costN = readPrice(cost);
  const marginCost = p?.is_kit ? kitCost : costN;
  const unitWord = /^(pcs|kg|gram|gr|g|liter|ltr|l|ml|ons|bungkus|dus|pak|renteng|botol|sachet|karung|lusin)$/i.test(sku.trim());

  // hitung isi tiap baris persis seperti server (baris sebelumnya bisa dipakai sebagai satuan isi)
  const calc = [];
  rows.forEach((r, i) => {
    if (i === 0) return calc.push({ qty: 1 });
    if (!String(r.name).trim() && !String(r.content_qty).trim()) return calc.push({ empty: true });
    calc.push(resolveUnit({ ...r, content_unit: r.content_unit || b }, b, densN, rows.slice(0, i).map((x, j) => ({ name: j === 0 ? b : x.name, _qty: calc[j]?.qty }))));
  });
  const needDensity = calc.some((c) => c.needDensity) || densN != null || rows.some((r, i) => i > 0 && crossDim(r.content_unit || b, b));

  useEffect(() => {
    if (p) return;
    window.scrollTo(0, 0);
    const viewport = window.visualViewport;
    const form = formRef.current;
    if (!viewport || !form) return;
    function adjustForKeyboard() {
      // iOS shrinks the visual viewport while keeping the layout viewport height.
      const inset = Math.max(0, Math.round(window.innerHeight - viewport.height));
      form.style.setProperty('--keyboard-space', viewport.scale === 1 && inset > 100 ? `${inset}px` : '0px');
    }
    viewport.addEventListener('resize', adjustForKeyboard);
    return () => viewport.removeEventListener('resize', adjustForKeyboard);
  }, [p]);

  useEffect(() => {
    if (p) return;
    function escape(event) {
      if (event.key === 'Escape' && !busy && !categoryBusy && !locationBusy && !document.querySelector('[aria-modal="true"], dialog[open]')) closeScreen();
    }
    window.addEventListener('keydown', escape);
    return () => window.removeEventListener('keydown', escape);
  }, [p, busy, categoryBusy, locationBusy, onClose]);

  function openStage(index) {
    setStage(index);
    if (index === 2) setAdvancedOpen(true);
    const section = sections.current[index];
    section?.focus({ preventScroll: true });
    section?.scrollIntoView({ block: 'start' });
  }

  async function addCategory(event) {
    event.preventDefault();
    if (categoryBusy || !newCategory?.trim()) return;
    const name = newCategory.trim();
    setCategoryBusy(true);
    let id;
    const ok = await run(async () => {
      const result = await supabase.rpc('category_save', { p_kos: kosId, p_id: null, p_name: name });
      id = result.data;
      return result;
    }, 'Kategori ditambahkan', errMsg);
    setCategoryBusy(false);
    if (ok && id) {
      setAddedCategories((current) => [...current, { id, name }]);
      setCatId(id);
      setNewCategory(null);
      onCategoryAdded();
    }
  }

  const save = async (next) => {
    if (saveLock.current || categoryBusy || locationBusy) return;
    if (!name.trim() || !b) {
      if (!p) openStage(0);
      return toast(!name.trim() ? 'Isi nama barang.' : 'Pilih atau tulis satuan utama (mis. pcs, kg, liter).');
    }
    const bad = calc.find((c, i) => i > 0 && c.error);
    if (bad) {
      if (!p) {
        setStage(0);
        const conversion = sections.current[0]?.querySelector('[data-conversion]');
        conversion?.focus({ preventScroll: true });
        conversion?.scrollIntoView({ block: 'start' });
      }
      return toast(bad.error);
    }
    if (p && [costN, ...rows.flatMap((r) => bahan ? [] : [readPrice(r.price_retail), readPrice(r.price_wholesale)])]
      .some((value) => !Number.isFinite(value) || value < 0)) {
      return toast('Harga harus berupa angka dengan format seperti 1.000 atau 855,25.');
    }
    if (p && lead.trim() && Number(lead) > 120) return toast('Waktu tunggu harus antara 0 dan 120 hari.');
    const us = rows.map((r, i) => (i === 0
      ? { name: b, price_retail: readPrice(r.price_retail), price_wholesale: readPrice(r.price_wholesale), barcode: (r.barcode || '').trim() || null }
      : { name: r.name.trim(), content_qty: isiNum(r.content_qty), content_unit: (r.content_unit || b).trim(), price_retail: readPrice(r.price_retail), price_wholesale: readPrice(r.price_wholesale), barcode: (r.barcode || '').trim() || null }))
      .filter((u, i) => i === 0 || !calc[i].empty);
    const st = stock.trim() ? qtyNum(stock) : 0;
    if (!p && !(st >= 0)) { openStage(1); return toast('Stok awal tidak valid.'); }
    const aliases = [...new Set(packaging.split('\n').map((value) => value.trim()).filter(Boolean))];
    if (retail && (aliases.length > 10 || aliases.some((alias) => alias.length > 100))) return toast('Maksimal 10 nama kemasan, hingga 100 karakter per nama.');
    saveLock.current = true;
    setBusy(true);
    let pid = p?.id || null;
    const args = { p_kos: kosId, p_id: p?.id || null, p_name: name, p_base: b, p_cost: p && costN === Number(p.cost) ? null : costN, p_min: min.trim() ? qtyNum(min) || 0 : 0, p_units: us, p_initial_stock: p || catalogOnly ? 0 : st, p_sku: sku.trim() || null, p_density: densN };
    const hasPackaging = retail && (aliases.length > 0 || p?.packaging_aliases?.length > 0);
    const hasPortalDetails = retail && (description.trim() || composition.trim() || p?.portal_description || p?.portal_composition);
    const ok = await run(async () => {
      const result = hasPortalDetails
        ? await supabase.rpc('product_save_for_portal', { ...args, p_packaging_aliases: aliases, p_description: description, p_composition: composition })
        : hasPackaging
        ? await supabase.rpc('product_save_with_packaging', { ...args, p_packaging_aliases: aliases })
        : await supabase.rpc('product_save', args);
      if (result.data) pid = result.data;
      return result;
    }, p ? 'Barang diperbarui' : 'Barang ditambahkan', errMsg);
    const leadN = lead.trim() === '' ? null : parseInt(lead, 10);
    const maxN = max.trim() ? qtyNum(max) : null;
    if (ok && pid && (maxN || null) !== (Number(p?.max_stock) || null)) await run(() => supabase.rpc('product_set_max', { p_product: pid, p_max: maxN || null }), null, errMsg);
    if (ok && pid && (brandId || null) !== (p?.brand_id || null)) await run(() => supabase.rpc('product_set_brand', { p_products: [pid], p_brand: brandId || null }), null, errMsg);
    if (ok && pid && (catId || null) !== (p?.category_id || null)) await run(() => supabase.rpc('product_set_category', { p_products: [pid], p_category: catId || null }), null, errMsg);
    if (ok && pid && (track !== Boolean(p?.track_expiry) || leadN !== (p?.lead_days ?? null))) {
      await run(() => supabase.rpc('product_set_tracking', { p_product: pid, p_track: track, p_lead_days: Number.isFinite(leadN) ? leadN : null }), track && !p?.track_expiry ? 'Tanggal kedaluwarsa dicatat mulai sekarang' : null, errMsg);
    }
    if (ok && pid && !p && taxEnabled && taxExempt) {
      await run(() => supabase.rpc('product_set_tax', { p_product: pid, p_exempt: true }), null, errMsg);
    }
    if (ok && pid && !p) {
      let hasMain = false;
      for (const id of photoIds) {
        const linked = await run(() => supabase.rpc('media_link', {
          p_media: id, p_entity: 'product', p_entity_id: pid, p_main: !hasMain,
        }), null, errMsg);
        hasMain ||= linked;
        if (!linked) {
          toast('Produk tersimpan. Foto yang gagal ditautkan bisa ditambahkan dari Pustaka media lewat Ubah barang.');
          break;
        }
      }
    }
    saveLock.current = false;
    setBusy(false);
    if (ok) onSaved(pid, next);
  };
  const archive = async () => {
    if (await run(() => supabase.rpc('product_set_active', { p_product: p.id, p_active: !p.active }), p.active ? 'Barang diarsipkan' : 'Barang aktif lagi', errMsg)) onSaved();
  };
  const unitPresets = presetsFor(b);
  if (!p && b.toLowerCase() === 'kg') unitPresets.unshift(['200 gram', 200, 'gram']);
  const presets = unitPresets.filter(([nm]) => !rows.some((r, i) => i > 0 && String(r.name).trim().toLowerCase() === nm.toLowerCase()));

  const conversionFields = <>
      {p && <><span className="label">{bahan ? 'Satuan beli / pakai lain' : 'Satuan jual lain'}</span>
        <p className="small muted" style={{ margin: 0 }}>Tulis nama dan isinya saja — sistem menghitung sendiri ke {b || 'satuan utama'}. Contoh: Kemasan 250 gram, Dus isi 24 botol, Karton isi 2 Dus.</p></>}
      {rows.map((r, i) => {
        if (i === 0) return null;
        const c = calc[i];
        const qn = c.qty || 0;
        const pr = readPrice(r.price_retail);
        const modal = costN * qn;
        const nm = String(r.name).trim() || 'satuan ini';
        return (
          <div className={`unitbox ${formStyles.extraUnit}`} key={i}>
            <Field label="Nama satuan / kemasan"><input value={r.name} maxLength={20} onChange={(e) => setUnitName(i, e.target.value)} placeholder="mis. Dus, Kemasan 250 gram" /></Field>
            <div className="row" style={{ flexWrap: 'nowrap' }}>
              <Field label={`Isi 1 ${nm}`}><input inputMode="decimal" value={r.content_qty} onChange={(e) => set(i, { content_qty: e.target.value, auto: false })} placeholder="mis. 24" /></Field>
              <Field label="Satuan isi"><select value={r.content_unit || ''} onChange={(e) => set(i, { content_unit: e.target.value, auto: false })}>
                {contentChoices(b, rows, i).map((x, k) => <option key={x} value={k === 0 ? '' : x}>{x}{k === 0 ? ' (utama)' : ''}</option>)}
                {r.content_unit && !contentChoices(b, rows, i).some((x) => x.toLowerCase() === r.content_unit.toLowerCase()) && <option value={r.content_unit}>{r.content_unit}</option>}
              </select></Field>
            </div>
            {c.error ? <p className="small" style={{ margin: 0, color: 'var(--bad)' }}>{c.error}</p>
              : qn > 0 ? <p className="small" style={{ margin: 0 }}>Hasil: <b>1 {nm} = {angka(qn)} {b}</b>{!p && !bahan && costN > 0 ? <span className="muted"> · modal {rp(modal)}</span> : null}{!p && !bahan && costN > 0 && pr > 0 ? <span style={{ color: pr >= modal ? 'var(--good)' : 'var(--bad)' }}> · {pr >= modal ? 'untung' : 'RUGI'} {rp(Math.abs(pr - modal))}</span> : null}</p> : null}
            {!bahan && <div className="row">
              <Field label="Harga eceran"><input inputMode={p ? "decimal" : "numeric"} value={r.price_retail} onChange={(e) => set(i, { price_retail: e.target.value })} /></Field>
              <Field label="Harga grosir"><input inputMode={p ? "decimal" : "numeric"} value={r.price_wholesale} onChange={(e) => set(i, { price_wholesale: e.target.value })} placeholder="boleh kosong" /></Field>
            </div>}
            {p && !bahan && qn > 0 && <MarginSummary label={nm} cost={marginCost == null ? null : marginCost * qn} retail={pr}
              wholesale={readPrice(r.price_wholesale)} target={target} onApply={(tier, value) => set(i, { [tier]: String(value) })} />}
            {!bahan && <div className="row" style={{ alignItems: 'flex-end' }}>
              <Field label={`Barcode ${nm} (opsional)`}><input inputMode="numeric" value={r.barcode || ''} maxLength={40} onChange={(e) => set(i, { barcode: e.target.value })} onKeyDown={(e) => { if (e.key === 'Enter') e.preventDefault(); }} placeholder="scan / ketik angka" /></Field>
              <ScanButton productUnit={nm} onCode={(code) => set(i, { barcode: code })} />
            </div>}
            <button type="button" className="sm ghost danger" disabled={busy}
              aria-label={`Hapus satuan ${r.name.trim() || 'tambahan ' + i}`}
              onClick={() => setRows((current) => current.filter((_, j) => j !== i))}>Hapus satuan ini</button>
          </div>
        );
      })}
      {needDensity && <div className="unitbox" style={{ gap: 6 }}>
        <Field label="Berat 1 liter barang ini (kg)" hint="hanya untuk mengubah liter ↔ kg; mis. minyak goreng ± 0,9"><input inputMode="decimal" value={density} onChange={(e) => setDensity(e.target.value)} placeholder="kosong = tidak dikonversi" /></Field>
        <span className="small muted">Berat dan volume tidak pernah dikonversi otomatis. Isi angka ini hanya bila Anda tahu berat 1 liternya (timbang sendiri).</span>
      </div>}
      {p && rows.length < 8 && b && <div className="stack" style={{ gap: 6 }}>
        <div className="row" style={{ flexWrap: 'wrap', gap: 6 }}>
          {presets.slice(0, 8).map(([nm, q, u]) => <button key={nm} className="sm" onClick={() => addPreset(nm, q, u)}>+ {nm}</button>)}
          <button className="sm primary" onClick={() => setRows([...rows, blankUnit()])}>+ Satuan lain</button>
        </div>
      </div>}

  </>;
  const leadField = <Field label="Waktu tunggu dari supplier (hari, opsional)" hint="Untuk saran belanja. Kosong = 3 hari."><input inputMode="numeric" value={lead} onChange={(e) => setLead(e.target.value.replace(/\D/g, ''))} placeholder="3" /></Field>;
  const expiryFields = <>
      {batch && <div className="unitbox" style={{ gap: 6 }}>
        <label className="row small" style={{ flexWrap: 'nowrap', fontWeight: 700 }}><input type="checkbox" style={{ width: 22, minHeight: 22, flex: 'none' }} checked={track} onChange={(e) => setTrack(e.target.checked)} />Catat tanggal kedaluwarsa (susu, roti, obat, makanan…)</label>
        {track && <span className="small muted">Tanggal diisi saat belanja/terima barang. Stok keluar otomatis dari yang paling cepat kedaluwarsa; daftarnya di Barang › Kedaluwarsa.{p && !p.track_expiry && Number(p.stock) > 0 ? ' Stok yang ada sekarang dicatat sebagai "tanggal belum diisi" — isi tanggalnya di tab Kedaluwarsa.' : ''}</span>}
        {leadField}
      </div>}
  </>;

  if (!p) {
    const title = bahan ? 'Tambah Bahan' : 'Tambah Produk';
    const categories = [...cats, ...addedCategories.filter((entry) => !cats.some(({ id }) => id === entry.id))];
    const unitOptions = [...new Set([...BASE_PRESETS, ...(b ? [b] : [])])];
    const submitting = busy || categoryBusy || locationBusy;
    return <section className={formStyles.productForm} ref={formRef} aria-label={title} data-no-field-help>
      <header className={formStyles.heading}>
        <button type="button" aria-label="Kembali ke daftar barang" onClick={closeScreen} disabled={busy}>←</button>
        <div><h1>{title}</h1><p>{bahan ? 'Catat bahan operasional dan persediaannya.' : 'Tambahkan produk baru ke katalog dan persediaan.'}</p></div>
        <PageHelp page={bahan ? 'bahan' : 'barang'} />
      </header>
      <nav className={formStyles.steps} aria-label="Bagian formulir">
        {[bahan ? 'Data Bahan' : 'Data Produk', 'Harga & Stok', 'Pengaturan'].map((label, index) =>
          <button type="button" key={label} aria-current={stage === index ? 'step' : undefined} onClick={() => openStage(index)}>
            <span aria-hidden="true">{index + 1}</span>{label}
          </button>
        )}
      </nav>

      <div className={formStyles.section} tabIndex={-1} ref={(node) => { sections.current[0] = node; }} aria-label="Data produk">
        {!bahan && <ProductDraftPhotos kosId={kosId} ids={photoIds} setIds={setPhotoIds} disabled={busy} />}
        <div className={formStyles.card}>
          <div className={formStyles.fields}>
            <div className={formStyles.full}><Field label={bahan ? 'Nama Bahan *' : 'Nama Produk *'}>
              <input required value={name} onChange={(event) => setName(event.target.value)} placeholder={bahan ? 'Contoh: Deterjen cair' : 'Contoh: Minyak Goreng 1 L'} />
            </Field></div>
            <div className={formStyles.barcode}>
              <Field label="SKU / Kode Produk"><input value={sku} maxLength={40} autoCapitalize="characters" onChange={(event) => setSku(event.target.value)} placeholder="Contoh: MG-001" /></Field>
              <button type="button" className={formStyles.scan} onClick={() => setSku(automaticSku())}>Buat SKU otomatis</button>
            </div>
            {!bahan && <div className={formStyles.barcode}>
              <Field label="Barcode"><input inputMode="numeric" maxLength={40} value={rows[0].barcode} onChange={(event) => set(0, { barcode: event.target.value })} placeholder="Ketik barcode" /></Field>
              <ScanButton label="Scan Barcode" icon={<NavIcon name="barcode" size={17} />} className={formStyles.scan} productUnit={b || 'utama'} onCode={(barcode) => set(0, { barcode })} />
            </div>}
            {!bahan && <div className={formStyles.inlineField}>
              <Field label="Kategori"><select aria-label="Kategori" value={catId} onChange={(event) => setCatId(event.target.value)}>
                <option value="">Pilih</option>{categories.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
              </select></Field>
              <button type="button" className={formStyles.inlineAction} aria-label="Tambah kategori" aria-expanded={newCategory !== null}
                onClick={() => setNewCategory(newCategory === null ? '' : null)}>+</button>
            </div>}
            <div className={formStyles.inlineField}>
              {customUnit ? <Field label="Satuan Utama *"><input required maxLength={20} value={base} onChange={(event) => setBase(event.target.value)} placeholder="Nama satuan" autoFocus /></Field>
                : <Field label="Satuan Utama *"><select aria-label="Satuan Utama" required value={b} onChange={(event) => setBase(event.target.value)}>
                  <option value="">Pilih satuan</option>{unitOptions.map((unit) => <option key={unit}>{unit}</option>)}
                </select></Field>}
              <button type="button" className={formStyles.inlineAction} aria-label={customUnit ? 'Pilih dari satuan umum' : 'Ketik satuan utama sendiri'}
                aria-pressed={customUnit} onClick={() => setCustomUnit(!customUnit)}>{customUnit ? '−' : '+'}</button>
            </div>
            {unitWord && <p className={formStyles.full}>Kode barang berisi “{sku.trim()}”. Gunakan kolom Satuan bila itu satuan stok.</p>}
            {newCategory !== null && <form className={`${formStyles.inlineField} ${formStyles.full}`} onSubmit={addCategory}>
              <Field label="Nama kategori baru"><input required maxLength={40} value={newCategory} onChange={(event) => setNewCategory(event.target.value)} autoFocus /></Field>
              <button className={formStyles.inlineAction} disabled={categoryBusy}>{categoryBusy ? 'Menyimpan…' : 'Tambahkan'}</button>
            </form>}
          </div>
          <section className={formStyles.extraUnits} data-conversion tabIndex={-1} aria-label="Satuan Tambahan">
            <div className={formStyles.unitHeading}>
              <h2>Satuan Tambahan</h2>
              <button type="button" disabled={!b || rows.length >= 8 || busy} onClick={() => setRows((current) => [...current, blankUnit()])}>
                + Tambah Satuan
              </button>
            </div>
            <small>{!b ? 'Pilih satuan utama dulu.' : b.toLowerCase() === 'kg'
              ? 'Contoh: 200 gram (⅕ kg). Stok tetap dihitung dalam kg.'
              : 'Contoh: 1 dus isi 12 pcs. Isi dus mengikuti kemasan barang Anda.'}</small>
            {rows.length < 8 && presets.length > 0 && <details className={formStyles.unitPresets}>
              <summary>Pilihan satuan umum</summary>
              <div>{presets.slice(0, 8).map(([nm, q, u]) =>
                <button type="button" key={nm} className="sm" disabled={busy} onClick={() => addPreset(nm, q, u)}>+ {nm}</button>
              )}</div>
            </details>}
            {conversionFields}
            {rows.length >= 8 && <small>Batas 7 satuan tambahan sudah tercapai.</small>}
          </section>
        </div>
      </div>

      <div className={`${formStyles.section} ${formStyles.card}`} tabIndex={-1} ref={(node) => { sections.current[1] = node; }} aria-label="Harga dan stok">
        <div className={formStyles.fields}>
          <Field label="Harga Beli"><input inputMode="numeric" value={cost} onChange={(event) => setCost(event.target.value)} placeholder="Rp 0" /></Field>
          {!bahan && <Field label="Harga Jual"><input inputMode="numeric" value={rows[0].price_retail} onChange={(event) => set(0, { price_retail: event.target.value })} placeholder="Rp 0" /></Field>}
          {!catalogOnly && <Field label="Stok Awal"><input inputMode="decimal" value={stock} onChange={(event) => setStock(event.target.value)} placeholder="0" /></Field>}
          <Field label="Stok Minimum (opsional)" hint="Kosong = belum diatur. Saran Belanja tetap menghitung dari penjualan."><input inputMode="decimal" value={min} onChange={(event) => setMin(event.target.value)} placeholder="Belum diatur" /></Field>
        </div>
        {b && <small>Harga dan stok dicatat per {b}.</small>}
        <div className={formStyles.tracking}><NavIcon name="/barang" size={28} />
          <div><b>Pelacakan Stok</b><small>Mutasi persediaan tercatat otomatis.</small></div>
          <span>Aktif</span>
        </div>
      </div>

      <details className={`${formStyles.section} ${formStyles.card} ${formStyles.advanced}`} open={advancedOpen}
        onToggle={(event) => setAdvancedOpen(event.currentTarget.open)} tabIndex={-1} ref={(node) => { sections.current[2] = node; }}>
        <summary><NavIcon name="/pengaturan" size={24} /><span><b>Pengaturan Lanjutan</b><small>Grosir, pajak, lokasi stok, dan pengaturan lainnya.</small></span><NavIcon name="down" size={19} /></summary>
        <div className={formStyles.advancedBody}>
          <div className={formStyles.fields}>
            {!bahan && <Field label="Harga Grosir"><input inputMode="numeric" value={rows[0].price_wholesale} onChange={(event) => set(0, { price_wholesale: event.target.value })} placeholder="Opsional" /></Field>}
            <Field label="Stok Maksimum"><input inputMode="decimal" value={max} onChange={(event) => setMax(event.target.value)} placeholder="Opsional" /></Field>
            {!bahan && brands.length > 0 && <Field label="Merek"><select value={brandId} onChange={(event) => setBrandId(event.target.value)}>
              <option value="">Tanpa merek</option>{brands.map((brand) => <option key={brand.id} value={brand.id}>{brand.name}</option>)}
            </select></Field>}
            {taxEnabled && !bahan && <label className={formStyles.check}><input type="checkbox" checked={taxExempt} onChange={(event) => setTaxExempt(event.target.checked)} />Bebas PPN</label>}
          </div>
          {multi && !catalogOnly && <LokasiBar note="Stok awal dicatat di lokasi kerja aktif." onBusyChange={setLocationBusy} />}
          {batch && expiryFields}
          {retail && <details className={formStyles.subDetails}><summary>Informasi katalog</summary><div>
            <Field label="Nama lain di kemasan" hint="Satu nama per baris."><textarea rows={2} maxLength={1010} value={packaging} onChange={(event) => setPackaging(event.target.value)} /></Field>
            <Field label="Deskripsi produk"><textarea rows={3} maxLength={2000} value={description} onChange={(event) => setDescription(event.target.value)} /></Field>
            <Field label="Komposisi produk"><textarea rows={2} maxLength={1000} value={composition} onChange={(event) => setComposition(event.target.value)} /></Field>
          </div></details>}
          {!bahan && <div className={formStyles.advancedActions}>
            {onCreateVariant && <button type="button" disabled={busy} onClick={onCreateVariant}>Tambah Varian</button>}
            {canCreateBreaks && <button type="button" disabled={submitting} onClick={() => save('prices')}>Simpan &amp; Atur Harga Bertingkat</button>}
            {canPromo && <Link href="/promo" target="_blank" rel="noopener noreferrer">Atur Diskon di Promo &amp; Bundling</Link>}
          </div>}
        </div>
      </details>
      <div className={formStyles.formActions}>
        <button type="button" disabled={busy} onClick={onClose}>Batal</button>
        <button type="button" className={formStyles.primary} disabled={submitting} onClick={() => save()}>
          <NavIcon name="done" />{busy ? 'Menyimpan…' : bahan ? 'Simpan Bahan' : 'Simpan Produk'}
        </button>
      </div>
    </section>;
  }

  const closeEdit = () => { if (!saveLock.current) onClose(); };
  const editFooter = <div className={formStyles.editFooter}>
    <button type="button" className={formStyles.primary} onClick={() => save()} disabled={busy}>
      <NavIcon name="done" />{busy ? 'Menyimpan…' : 'Simpan Perubahan'}
    </button>
  </div>;
  return <Sheet title="Ubah Barang" subtitle={p.name} icon="/barang" wide onClose={closeEdit} footer={editFooter}>
    <div className={formStyles.editor}>
      <EditSection title="Data Produk" icon="/barang">
        <div className={formStyles.fields}>
          <div className={formStyles.full}><Field label={bahan ? 'Nama bahan' : 'Nama barang'}><input value={name} onChange={(e) => setName(e.target.value)} placeholder={bahan ? 'mis. Deterjen cair' : 'mis. Gula pasir'} /></Field></div>
          <Field label="Kode barang (opsional)"><input value={sku} maxLength={40} autoCapitalize="characters" onChange={(e) => setSku(e.target.value)} /></Field>
          {!bahan && cats.length > 0 && <Field label="Kategori"><select value={catId} onChange={(e) => setCatId(e.target.value)}><option value="">Tanpa kategori</option>{cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>}
          {!bahan && brands.length > 0 && <Field label="Merek"><select value={brandId} onChange={(e) => setBrandId(e.target.value)}><option value="">Tanpa merek</option>{brands.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></Field>}
          {!bahan && <div className={`${formStyles.full} ${formStyles.inlineField}`}>
            <Field label={`Barcode ${b || 'satuan'} (opsional)`}><input inputMode="numeric" value={rows[0].barcode || ''} maxLength={40} onChange={(e) => set(0, { barcode: e.target.value })} placeholder="scan / ketik angka" /></Field>
            <ScanButton productUnit={b || 'utama'} onCode={(code) => set(0, { barcode: code })} />
          </div>}
        </div>
        {unitWord && <p className="small muted">Jika "{sku.trim()}" adalah satuan, isikan di Satuan utama.</p>}
        {!bahan && <EntityPhotos kosId={kosId} entity="product" entityId={p.id} category="produk" title="Foto barang" max={6} hint="Opsional. Foto utama tampil di katalog halaman bisnis." />}
      </EditSection>

      <EditSection title="Harga & Satuan" icon="/promo">
        <div className={formStyles.fields}>
          <Field label="Satuan utama" hint={baseLocked ? 'Terkunci karena ada stok.' : 'Dasar stok dan harga modal.'}><input value={base} maxLength={20} disabled={baseLocked} placeholder="pilih di bawah atau ketik" onChange={(e) => setBase(e.target.value)} /></Field>
          {p.is_kit ? <p className="small muted">Modal dan stok paket dihitung dari barang isinya.</p> : <Field label={p.consign_contact_id ? `Harga titip per ${b || 'satuan'}` : `Harga modal per ${b || 'satuan'}`} hint={p.consign_contact_id ? 'Diubah dari Konsinyasi.' : 'Harga beli rata-rata.'}><input inputMode="decimal" value={cost} disabled={Boolean(p.consign_contact_id)} onChange={(e) => setCost(e.target.value)} placeholder="mis. 12000" /></Field>}
          {!bahan && <Field label={`Harga eceran per ${b || 'satuan'}`}><input inputMode="decimal" value={rows[0].price_retail} onChange={(e) => set(0, { price_retail: e.target.value })} /></Field>}
          {!bahan && <Field label="Harga grosir"><input inputMode="decimal" value={rows[0].price_wholesale} onChange={(e) => set(0, { price_wholesale: e.target.value })} placeholder="Opsional" /></Field>}
        </div>
        {!baseLocked && <div className={formStyles.advancedActions}>{BASE_PRESETS.map((unit) => <button type="button" key={unit} className={'sm' + (b.toLowerCase() === unit ? ' primary' : '')} onClick={() => setBase(unit)}>{unit}</button>)}</div>}
        {!bahan && <div className={formStyles.target}>
          {canSetMargin ? <Field label="Target margin (%)"><input inputMode="decimal" value={targetText} onChange={(e) => setTargetText(e.target.value)} aria-invalid={target == null} /></Field> : <b>Target margin {angka(target)}%</b>}
          <small>{target == null ? 'Gunakan angka 0 hingga kurang dari 100.' : 'Target hanya untuk simulasi ini. Harga saran memakai HPP ÷ (1 − target margin), dibulatkan ke atas.'}</small>
        </div>}
        {!bahan && <MarginSummary label={b || 'satuan utama'} cost={marginCost}
          retail={readPrice(rows[0].price_retail)} wholesale={readPrice(rows[0].price_wholesale)}
          target={target} onApply={(tier, value) => set(0, { [tier]: String(value) })} />}
        <div className={formStyles.editActions}>
          {!bahan && onBreaks && <EditAction icon="/promo" onClick={() => onBreaks(p)}>Harga bertingkat</EditAction>}
          {!bahan && onOutlet && <EditAction icon="/barang" onClick={() => onOutlet(p)}>Harga per outlet</EditAction>}
          {!bahan && onHistory && <EditAction icon="clock" onClick={() => onHistory(p)}>Riwayat harga</EditAction>}
        </div>
        {conversionFields}
      </EditSection>

      <EditSection title="Stok & Supplier" icon="/mutasi">
        <div className={formStyles.fields}>
          <Field label={`Stok minimum (${b || 'satuan'})`} hint="Opsional. Kosong = belum diatur; Saran Belanja tetap menghitung dari penjualan."><input inputMode="decimal" value={min} onChange={(e) => setMin(e.target.value)} placeholder="Belum diatur" /></Field>
          <Field label={`Stok maksimum (${b || 'satuan'})`}><input inputMode="decimal" value={max} onChange={(e) => setMax(e.target.value)} placeholder="Opsional" /></Field>
        </div>
        {batch ? expiryFields : leadField}
        {onSupplier && !p.is_kit && <EditAction icon="/penghuni" onClick={() => onSupplier(p)}>Harga supplier &amp; minimal pesan</EditAction>}
        <p className="small muted">Perubahan jumlah fisik dicatat melalui tombol Stok.</p>
      </EditSection>

      <details className={`${formStyles.card} ${formStyles.advanced} ${formStyles.editSection}`}>
        <summary><NavIcon name="/pengaturan" size={21} /><span><b>Pengaturan Lanjutan</b><small>Barcode, garansi, varian, dan informasi katalog.</small></span><NavIcon name="down" size={17} /></summary>
        <div className={formStyles.advancedBody}>
          <div className={formStyles.editActions}>
            {onBarcodes && <EditAction icon="barcode" onClick={() => onBarcodes(p)}>Barcode tambahan</EditAction>}
            {onSerial && !p.is_kit && <EditAction icon="/barang" onClick={() => onSerial(p)}>{p.track_serial ? 'Nomor seri & garansi' : 'Nomor seri / IMEI & garansi'}</EditAction>}
            {onKit && (p.is_kit || Number(p.stock) === 0) && !p.consign_contact_id && <EditAction icon="/barang" onClick={() => onKit(p)}>{p.is_kit ? 'Isi paket' : 'Jadikan barang paket'}</EditAction>}
            {group && <EditAction icon="plus" onClick={() => onAddVariant(group)}>Tambah varian dari {group.name}</EditAction>}
          </div>
          {retail && <details className={formStyles.subDetails}><summary>Informasi katalog</summary><div>
            <Field label="Nama lain di kemasan" hint="Satu nama per baris."><textarea rows={2} maxLength={1010} value={packaging} onChange={(e) => setPackaging(e.target.value)} /></Field>
            <Field label="Deskripsi produk"><textarea rows={3} maxLength={2000} value={description} onChange={(e) => setDescription(e.target.value)} /></Field>
            <Field label="Komposisi produk"><textarea rows={2} maxLength={1000} value={composition} onChange={(e) => setComposition(e.target.value)} /></Field>
          </div></details>}
          <IsianTambahan entity="product" id={p.id} extra={p.extra} area="stock" />
          <button type="button" className="ghost" disabled={busy} onClick={archive}>{p.active ? 'Arsipkan barang' : 'Aktifkan lagi'}</button>
        </div>
      </details>
    </div>
  </Sheet>;
}

function EditSection({ title, icon, children }) {
  return <section className={`${formStyles.card} ${formStyles.editSection}`}>
    <h3><NavIcon name={icon} size={19} />{title}</h3>
    {children}
  </section>;
}

function EditAction({ icon, children, onClick }) {
  return <button type="button" className={formStyles.editAction} onClick={onClick}>
    <NavIcon name={icon} size={18} /><span>{children}</span><span aria-hidden="true">›</span>
  </button>;
}

const MARGIN_STATUS = { loss: 'Di bawah modal', low: 'Margin rendah', target: 'Target tercapai', unknown: 'Margin belum tersedia' };
const displayPrice = (number) => number == null || !Number.isFinite(number) ? '—' : `Rp ${angka(Math.round(number * 100) / 100)}`;

function MarginSummary({ label, cost, retail, wholesale, target, onApply }) {
  const tiers = [['price_retail', 'Eceran', retail]];
  if (wholesale > 0) tiers.push(['price_wholesale', 'Grosir', wholesale]);
  return <div className={formStyles.marginSummary}>
    <b>HPP per {label} · {cost > 0 ? displayPrice(cost) : '—'}</b>
    {tiers.map(([tier, name, price]) => {
      const info = packageMargin(cost, price, target);
      return <div key={tier} className={formStyles.marginTier} data-status={info.status}>
        <span><b>{name} · {MARGIN_STATUS[info.status]}</b>
          <small>Laba kotor {displayPrice(info.gross)} · Margin {info.margin == null ? '—' : angka(Math.round(info.margin * 100) / 100) + '%'}</small>
        </span>
        {info.suggested != null && <button type="button" onClick={() => onApply(tier, info.suggested)}
          aria-label={`Pakai harga saran ${name.toLowerCase()} untuk ${label}: ${displayPrice(info.suggested)}`}>
          Pakai {displayPrice(info.suggested)}
        </button>}
      </div>;
    })}
  </div>;
}

const stokDay = (at) => new Date(at).toLocaleDateString('sv-SE', { timeZone: 'Asia/Jakarta' });

const PAKAI = ['pakai', 'Pemakaian bahan', 'Jumlah yang terpakai'];
const REASONS = [
  ['opname', 'Stok opname (hitung ulang)', 'Jumlah fisik hasil hitung'],
  ['tahan', 'Pisahkan: rusak / karantina (belum dibuang)', 'Jumlah yang dipisahkan'],
  ['rusak', 'Barang rusak', 'Jumlah yang rusak'],
  ['kedaluwarsa', 'Kedaluwarsa', 'Jumlah yang kedaluwarsa'],
  ['koreksi', 'Koreksi (tambah/kurang)', 'Jumlah'],
];

function StockSheet({ p, units, loc, bahan, canCorrect, onClose, onSaved }) {
  const reasons = bahan ? [PAKAI, ...REASONS] : REASONS;
  const [reason, setReason] = useState(bahan ? 'pakai' : 'opname');
  const [unit, setUnit] = useState(units[0]?.name || p.base_unit);
  const [qty, setQty] = useState('');
  const [note, setNote] = useState('');
  const [dir, setDir] = useState(1);
  const [hist, setHist] = useState(null);
  const [corrected, setCorrected] = useState([]);
  const [correction, setCorrection] = useState(null);
  const [correctionReason, setCorrectionReason] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    supabase.from('stock_moves').select('id,kind,delta,stock_after,value,note,created_at,branch_id').eq('product_id', p.id).order('created_at', { ascending: false }).limit(15)
      .then(({ data }) => setHist(data || []));
    if (canCorrect) supabase.from('stock_opening_corrections').select('opname_id').eq('kos_id', p.kos_id)
      .then(({ data }) => setCorrected((data || []).map((row) => row.opname_id)));
  }, [p.id, p.kos_id, canCorrect]);
  const mult = Number(units.find((u) => u.name === unit)?.qty || 1);
  const r = reasons.find((x) => x[0] === reason);
  const n = qtyNum(qty);
  const base = isFinite(n) ? toBase(Math.abs(n), mult) * (reason === 'koreksi' ? dir : 1) : NaN;
  const cur = loc ? Number(loc.here) : Number(p.stock); // stok di lokasi kerja (bila ada beberapa lokasi)
  const delta = reason === 'tahan' ? 0 : reason === 'opname' ? base - cur : reason === 'koreksi' ? base : -base;
  const [holdWhy, setHoldWhy] = useState('rusak');

  const save = async () => {
    if (!isFinite(base) || (reason !== 'koreksi' && base < 0) || (reason !== 'opname' && base === 0)) return toast('Isi jumlahnya.');
    if (reason === 'opname' && delta === 0) { toast('Tidak ada selisih.'); return onClose(); }
    setBusy(true);
    if (reason === 'tahan') {
      const ok2 = await run(() => supabase.rpc('hold_create', { p_kos: p.kos_id, p_product: p.id, p_unit: null, p_qty: base, p_reason: holdWhy, p_note: note }), `${angka(base)} ${p.base_unit} ${p.name} dipisahkan — tidak dijual sampai diputuskan`, errMsg);
      setBusy(false);
      if (ok2) onSaved();
      return;
    }
    const ok = await withApproval(() => supabase.rpc('stock_adjust', { p_product: p.id, p_reason: reason, p_qty: base, p_note: note }), `Stok ${p.name} ${delta > 0 ? '+' : ''}${angka(delta)} ${p.base_unit}`,
      { kos: p.kos_id, action: 'penyesuaian_stok', payload: { product_id: p.id, reason, qty: base, note }, reason: note || reason });
    setBusy(false);
    if (ok) onSaved();
  };

  const saveCorrection = async () => {
    setBusy(true);
    const ok = await run(() => supabase.rpc('stock_correct_opening', {
      p_opening: correction.opening.id, p_opname: correction.opname.id,
      p_qty: correction.opname.stock_after, p_reason: correctionReason.trim(),
    }), 'Salah input stok awal dikoreksi.', errMsg);
    setBusy(false);
    if (ok) onSaved();
  };

  if (correction) return (
    <Sheet title="Koreksi salah input stok awal" onClose={() => setCorrection(null)}>
      <p>{p.name} · stok awal {angka(correction.opening.delta)} → {angka(correction.opname.stock_after)} {p.base_unit}</p>
      <p>Stok saat ini tetap <b>{angka(p.stock)} {p.base_unit}</b>. Dampak opname pada laba rugi sebesar <b>{rp(correction.opname.value)}</b> disesuaikan ke saldo awal.</p>
      <Field label="Alasan koreksi"><input maxLength={500} value={correctionReason} onChange={(e) => setCorrectionReason(e.target.value)} placeholder="Misalnya salah ketik jumlah stok awal" /></Field>
      <button className="cta" onClick={saveCorrection} disabled={busy || correctionReason.trim().length < 3}>{busy ? 'Menyimpan…' : 'Simpan koreksi'}</button>
    </Sheet>
  );

  return (
    <Sheet title={`Stok · ${p.name}`} onClose={onClose}>
      {loc ? <>
        <p style={{ margin: 0 }}>Di {loc.name}: <b>{stockText(cur, units, p.base_unit)}</b> · total semua lokasi {stockText(p.stock, units, p.base_unit)}</p>
        {loc.rows.length > 0 && <span className="small muted">{loc.rows.map(([n, q]) => `${n} ${angka(q)} ${p.base_unit}`).join(' · ')}</span>}
      </> : <p style={{ margin: 0 }}>Tercatat <b>{stockText(p.stock, units, p.base_unit)}</b>{units.length > 1 ? ` (${angka(p.stock)} ${p.base_unit})` : ''}</p>}
      <Field label="Alasan"><select value={reason} onChange={(e) => setReason(e.target.value)}>{reasons.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
      {reason === 'tahan' && <>
        <div className="seg">{[['rusak', 'Rusak'], ['karantina', 'Karantina'], ['periksa', 'Perlu diperiksa']].map(([k, l]) => <button key={k} className={holdWhy === k ? 'on' : ''} onClick={() => setHoldWhy(k)}>{l}</button>)}</div>
        <span className="small muted">Barang tetap tercatat di stok & nilai persediaan, tetapi tidak dihitung "tersedia" untuk dijual. Putuskan nanti di Barang › Kesehatan stok: kembalikan ke stok jual, buang, atau tandai sudah diretur ke supplier.</span>
      </>}
      {reason === 'koreksi' && <div className="seg">{[[1, 'Tambah stok'], [-1, 'Kurangi stok']].map(([v, l]) => <button key={v} className={dir === v ? 'on' : ''} onClick={() => setDir(v)}>{l}</button>)}</div>}
      <div className="row">
        <Field label={r[2]}><input inputMode="decimal" value={qty} onChange={(e) => setQty(e.target.value)} /></Field>
        {units.length > 1 && <Field label="Satuan"><select value={unit} onChange={(e) => setUnit(e.target.value)}>{units.map((u) => <option key={u.name} value={u.name}>{u.name}</option>)}</select></Field>}
      </div>
      {isFinite(base) && qty.trim() !== '' && reason !== 'tahan' && <p className="small" style={{ margin: 0 }}>Perubahan: <b>{delta > 0 ? '+' : ''}{angka(delta)} {p.base_unit}</b> → stok{loc ? ` di ${loc.name}` : ''} menjadi {stockText(cur + delta, units, p.base_unit)}{p.cost > 0 ? ` · ${reason === 'pakai' ? 'nilai' : 'dampak laba rugi'} ${rp(delta * p.cost)}` : ''}</p>}
      <Field label="Catatan (opsional)"><input value={note} onChange={(e) => setNote(e.target.value)} placeholder="mis. dimakan tikus, hitung ulang akhir bulan" /></Field>
      <button className="cta" onClick={save} disabled={busy}>{busy ? 'Menyimpan…' : 'Simpan'}</button>
      <span className="label">Riwayat stok</span>
      {hist === null ? <p className="small muted" style={{ margin: 0 }}>Memuat…</p> : hist.length === 0 ? <p className="small muted" style={{ margin: 0 }}>Belum ada perubahan stok.</p> : (
        <div className="list">{hist.map((h, i) => {
          const opening = hist[i + 1];
          const done = corrected.includes(h.id);
          const matches = h.kind === 'opname' && opening?.kind === 'awal' && h.branch_id === opening.branch_id
            && stokDay(h.created_at) === stokDay(opening.created_at);
          return <div className="li" key={h.id}>
            <div className="main"><b className="small">{MOVE[h.kind] || h.kind}</b><span className="small muted">{tgl(String(h.created_at).slice(0, 10))}{loc && h.branch_id ? ` · ${loc.names(h.branch_id)}` : ''}{h.note ? ` · ${h.note}` : ''}</span>
              {done ? <span className="small muted">Salah input stok awal sudah dikoreksi</span> : canCorrect && matches && (
                <button className="sm ghost" onClick={() => { setCorrectionReason(''); setCorrection({ opening, opname: h }); }}>Koreksi salah input</button>
              )}
            </div>
            <span className="small" style={{ textAlign: 'right' }}><b style={{ color: Number(h.delta) < 0 ? 'var(--bad)' : 'var(--good)' }}>{Number(h.delta) > 0 ? '+' : ''}{angka(h.delta)}</b><br /><span className="muted">{h.kind === 'transfer' ? 'total tetap' : `total ${angka(h.stock_after)}`}</span></span>
          </div>;
        })}</div>
      )}
    </Sheet>
  );
}
