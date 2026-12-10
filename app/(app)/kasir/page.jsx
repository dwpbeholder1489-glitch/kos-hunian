'use client';
import { useBackLayer, useNavigationState } from '@/components/NavigationBack';
import PrinterManager from '@/components/PrinterManager';
import { autoPrint } from '@/lib/printer';
import { strukText } from '@/lib/struk';
import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { ScanButton } from '@/components/BarcodeScan';
import KasirScanScreen from '@/components/KasirScanScreen';
import KasirBarcodeRegister from '@/components/KasirBarcodeRegister';
import { createPortal, flushSync } from 'react-dom';
import { playScanError, playScanSuccess, prepareScanSound } from '@/lib/scan-sound';
import { lookupKasirBarcode } from '@/lib/kasir-barcode.mjs';
import { createWedge, isTypingTarget } from '@/lib/scanner-wedge.mjs';
import { moduleOn, canArea } from '@/lib/business';
import { supabase } from '@/lib/supabase';
import { useKos } from '@/components/KosProvider';
import { PageTourPrompt } from '@/components/InteractiveGuide';
import PageHelp from '@/components/PageHelp';
import NavIcon from '@/components/NavIcon';
import styles from './kasir.module.css';
import VoiceSale from './VoiceSale';
import { changeSmartCart, undoSmartCart, smartCartKey } from '@/lib/kasir-smart-cart.mjs';
import detailStyles from './cart-detail.module.css';
import LokasiBar from '@/components/LokasiBar';
import ListThumb, { useThumbs } from '@/components/media/ListThumb';
import { Sheet, Field, Loading, Empty, run, toast } from '@/components/ui';
import { rp, angka, parseRp, errMsg, today } from '@/lib/format';
import { unitsOf, stockText, isLow, unitPrice, breakPrice, uid, PAY, PAY_ALL, splitSerials } from '@/lib/retail';
import { toBase } from '@/lib/units';
import { cartQuantity, cartUnitLabels, convertedWholesalePrice, planCashierPackages, cashierCartSubtotal } from '@/lib/kasir-cart.mjs';
import { createKasirCartShare, downloadKasirCartPdf, kasirCartShareText, shareKasirCart } from '@/lib/kasir-cart-share.mjs';
import { useMedia } from '@/components/Page';
import { saveCatalog, loadCatalog, isNetErr, enqueue, deviceId, localNumber, pendingStock, pendingOf, online as isOnline } from '@/lib/offline';
import { useNet, useQueue, AntreanSheet, OfflineStrukSheet, offlineStruk, waktu } from '@/components/KasirOffline';

// Harga dasar = sama dengan price_resolve di server: daftar harga pelanggan (bila berlaku) › harga outlet/umum
const printFailed = (error) => toast('Transaksi tersimpan. Cetak otomatis gagal: ' + errMsg(error) + ' Periksa printer lalu buka struk untuk mencetak ulang.');

// (katalog sudah membawa harga outlet lokasi ini). Pratinjau saja — angka resmi dihitung server saat disimpan.
const listPrice = (d, contactId, pid, unit) => {
  const c = contactId ? d.contacts.find((x) => x.id === contactId) : null;
  if (!c?.price_list_id) return null;
  const it = (d.listItems || []).find((x) => x.list_id === c.price_list_id && x.product_id === pid && x.unit === unit);
  return it ? Number(it.price) : null;
};
const basePrice = (d, u, tier, contactId) => listPrice(d, contactId, u.product_id, u.name) ?? unitPrice(u, tier);
function quantityPrice(d, unit, qty, tier, contactId) {
  const listed = listPrice(d, contactId, unit.product_id, unit.name);
  const normal = listed ?? unitPrice(unit, tier);
  const standard = breakPrice(d.breaks, unit.product_id, unit.name, tier, qty, normal);
  return d.autoWholesale && tier === 'ecer' && listed === null
    ? convertedWholesalePrice(d.units, unit, qty, standard)
    : standard;
}

// Use the existing official price resolver for each actual unit. The legacy bulk
// rate cannot reprice pieces left over from a full-package conversion.
function packagePlan(cart, d, tier, contact, enabled) {
  if (!enabled) return { lines: cart, byLine: new Map() };
  return planCashierPackages(cart, d.units, (unit, qty, original) => {
    if (unit.name !== original.name && listPrice(d, contact, original.product_id, original.name) !== null
      && listPrice(d, contact, unit.product_id, unit.name) === null) return null;
    const normal = basePrice(d, unit, tier, contact);
    return normal > 0 ? breakPrice(d.breaks, unit.product_id, unit.name, tier, qty, normal) : null;
  });
}
const checkoutPricingKey = (cart, d, tier, contact, lines) =>
  smartCartKey(cart, tier, contact, d.autoWholesale) +
    JSON.stringify(lines.map(({ unit, qty, price, packageSplit }) => [unit, qty, price, Boolean(packageSplit)]));

// Harga otomatis mengikuti pelanggan dan jumlah beli.
function reprice(cart, d, tier, contactId) {
  return cart.map((c) => {
    if (!c.auto) return c;
    const u = d.units.find((x) => x.product_id === c.product_id && x.name === c.unit);
    if (!u) return c;
    return { ...c, price: quantityPrice(d, u, c.qty, tier, contactId) };
  });
}
const cartKey = (k) => 'prasara.cart.' + k;
const heldKey = (k) => 'prasara.held.' + k;   // transaksi ditahan (per perangkat)
const lastKey = (k) => 'prasara.lastsale.' + k;

export default function Kasir() {
  const { kosId, session } = useKos();
  const uid = session?.user?.id;
  if (!uid || !kosId) return null;
  const accountKey = uid + ':' + kosId;
  return <KasirWorkspace key={accountKey} accountKey={accountKey} uid={uid} />;
}

function KasirWorkspace({ accountKey, uid: accountId }) {
  const { kos, kosId, ver, session } = useKos();
  const [raw, setD] = useState(null);
  const catalogRequest = useRef(0);
  const catalogReady = useRef(false);
  const online = useNet();
  const queue = useQueue();
  const [antre, setAntre] = useState(false);
  const [err, setErr] = useState(null);
  const [q, setQ] = useNavigationState('kasir.q', '');
  const voiceUndo = useRef(null);
  const voiceCart = useRef([]);
  const [voiceCheckoutSummary, setVoiceCheckoutSummary] = useState(null);
  const searchInput = useRef(null);
  const searchBurst = useRef('');
  // Search rerenders as keys arrive. Allow a longer gap here because a burst must match a catalog code.
  const [searchWedge] = useState(() => createWedge((code) => { searchBurst.current = code; }, { maxGapMs: 150 }));
  useEffect(() => {
    const barcode = new URLSearchParams(window.location.search).get('barcode');
    if (barcode) setQ(barcode);
  }, []);
  const [tier, setTier] = useState('ecer');
  const [cart, setCart] = useState([]);
  voiceCart.current = cart;
  const [cartRestored, setCartRestored] = useState(false);
  const [lead, setLead] = useState(null); // permintaan halaman bisnis yang sedang diproses {id, number, name, phone}
  const [done, setDone] = useState(null);
  const [shift, setShift] = useState(undefined);
  const [sort, setSort] = useNavigationState('kasir.sort', 'favorite');
  const [layout, setLayout] = useState('grid');
  const [limit, setLimit] = useNavigationState('kasir.limit', 48);
  const [selectedUnits, setSelectedUnits] = useState({});
  const [keyboard, setKeyboard] = useState(false);
  const [favoriteBusy, setFavoriteBusy] = useState(null);
  const settingsRef = useRef(null);
  const [catF, setCatF] = useState('');   // saring per kategori
  // Pelanggan, diskon & catatan diatur dari bilah aksi (F2/F3/F4) dan ikut tersimpan bersama keranjang
  const [contact, setContact] = useState('');
  const [discount, setDiscount] = useState('');
  const [note, setNote] = useState('');
  const [held, setHeld] = useState([]);      // transaksi ditahan (di perangkat ini)
  const [sheet, setSheet] = useState(null);
  const [cartOpen, setCartOpen] = useState(false);
  useEffect(() => { if (!cart.length) setCartOpen(false); }, [cart.length]);
  const [scanOpen, setScanOpen] = useState(false); // layar Smart Scan
  const [scanMode,setScanMode] = useState('barcode');
  const [scanRecent,setScanRecent] = useState([]);
  const [voiceLaunch,setVoiceLaunch] = useState(0);
  const scanFromCart = useRef(false);
  const openScan = (mode = 'barcode', fromCart = false) => { scanFromCart.current = fromCart; setCartOpen(false); setScanMode(mode); prepareScanSound(); setScanOpen(true); };
  const rememberScan = key => { if(key) setScanRecent(rows=>[key,...rows.filter(k=>k!==key)].slice(0,30)); };
  const [quickNew, setQuickNew] = useState(null);   // + Barang baru: { name, code } isian awal
  const [cmd, setCmd] = useState({ k: '', n: 0 });  // perintah ke panel bayar: 'pay' | 'disc'
  const [lastSale, setLastSale] = useState(null);
  // nama kasir dari sesi (tetap ada saat offline)
  const who = (() => { const u = session?.user; return u?.user_metadata?.name || u?.user_metadata?.full_name || (u?.email || '').split('@')[0] || ''; })();
  const desk = useMedia('(min-width: 1024px)');
  const [seq, setSeq] = useState(0); // naik setiap transaksi tersimpan → panel bayar dibuat ulang (nomor transaksi baru)
  const thumbs = useThumbs(kosId, 'product', ver);
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    const sync = () => setKeyboard(viewport.scale === 1 && window.innerHeight - viewport.height > 120);
    viewport.addEventListener('resize', sync);
    sync();
    return () => viewport.removeEventListener('resize', sync);
  }, []);
  useEffect(() => setLimit(48), [q, catF, sort]);
  useEffect(() => {
    const closeOutside = (event) => {
      const menu = settingsRef.current;
      if (menu?.open && !menu.contains(event.target)) menu.open = false;
    };
    document.addEventListener('pointerdown', closeOutside);
    return () => document.removeEventListener('pointerdown', closeOutside);
  }, []);
  useEffect(() => { supabase.rpc('shift_current', { p_kos: kosId }).then(({ data, error }) => setShift(error ? undefined : data)); }, [kosId, ver, done]);

  const load = async () => {
    const request = ++catalogRequest.current;
    // katalog kasir dari database tanpa harga modal (aman untuk karyawan kasir); salinannya disimpan di HP untuk Kasir offline
    const { data, error } = await supabase.rpc('kasir_catalog', { p_kos: kosId });
    if (error) {
      if (request !== catalogRequest.current || catalogReady.current) return null;
      if (isNetErr(error)) {
        const c = await loadCatalog(accountId, kosId);
        if (request !== catalogRequest.current) return null;
        if (c?.data) { catalogReady.current = true; setErr(null); setD({ ...c.data, offline: true, cachedAt: c.at }); return null; }
        return setErr('OFFLINE_KOSONG');
      }
      return setErr(errMsg(error));
    }
    const c = await supabase.from('product_categories').select('id, name, sort').eq('kos_id', kosId).order('sort').order('name');
    const next = { products: data.products, units: data.units, contacts: data.customers, cats: c.data || [], breaks: data.breaks || [], policy: data.stock_policy || 'izinkan',
      listItems: data.list_items || [], autoWholesale: data.auto_wholesale === true, pricePolicy: data.price_policy || {} };
    if (request === catalogRequest.current) {
      catalogReady.current = true;
      setErr(null); setD(next);
      saveCatalog(accountId, kosId, next);
    }
    return next;
  };
  useEffect(() => { load(); }, [kosId, ver]);
  // internet kembali / antrean terkirim → muat ulang katalog (stok terbaru dari server)
  const sentN = queue.filter((e) => e.kos === kosId && e.state !== 'antre').length;
  useEffect(() => { if (online && raw) load(); }, [online, sentN]); // eslint-disable-line react-hooks/exhaustive-deps
  // Stok yang tampil = stok terakhir − penjualan di HP yang belum terkirim; pelanggan baru buatan HP ikut terdaftar
  const pend = useMemo(() => pendingStock(queue, kosId), [queue, kosId]);
  const d = useMemo(() => {
    if (!raw) return raw;
    const extra = [];
    for (const e of pendingOf(queue, kosId)) {
      if (e.user !== accountId) continue;
      const nc = e.payload?.new_contact;
      if (nc?.key && !raw.contacts.some((x) => x.id === nc.key) && !extra.some((x) => x.id === nc.key)) extra.push({ id: nc.key, name: nc.name, phone: nc.phone, local: true });
    }
    return { ...raw, offline: raw.offline || !online, products: raw.products.map((p) => (pend[p.id] ? { ...p, stock: Number(p.stock) - pend[p.id] } : p)), contacts: [...raw.contacts, ...extra] };
  }, [raw, pend, online, queue, kosId, accountId]);
  const ownQueue = queue.filter((e) => e.kos === kosId && e.user === accountId);
  const waiting = pendingOf(ownQueue).length;
  const needsAttention = ownQueue.some((e) => e.state === 'gagal' || e.state === 'perlu_cek' || e.err);
  // Keranjang (dan pelanggan/diskon/catatan) disimpan di perangkat ini supaya tidak hilang saat pindah menu
  useEffect(() => {
    try {
      const s = JSON.parse(localStorage.getItem(cartKey(accountKey)) || 'null');
      if (s) { setCart(s.cart || []); setTier(s.tier || 'ecer'); setLead(s.lead || null); setContact(s.contact || ''); setDiscount(s.discount || ''); setNote(s.note || ''); }
      setHeld(JSON.parse(localStorage.getItem(heldKey(accountKey)) || '[]'));
      setLastSale(localStorage.getItem(lastKey(accountKey)) || null);
    } catch {}
    setCartRestored(true);
  }, [accountKey]);
  useEffect(() => {
    if (!cartRestored) return;
    try { localStorage.setItem(cartKey(accountKey), JSON.stringify({ cart, tier, lead, contact, discount, note })); } catch {}
  }, [cartRestored, cart, tier, lead, contact, discount, note, accountKey]);
  const saveHeld = (h) => { setHeld(h); try { localStorage.setItem(heldKey(accountKey), JSON.stringify(h)); } catch {} };

  const shown = useMemo(() => {
    if (!d) return [];
    const w = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const codes = (p) => [p.sku, ...d.units.filter((u) => u.product_id === p.id).flatMap((u) => [u.barcode, ...(u.codes || [])])].filter(Boolean).map((x) => x.toLowerCase());
    const list = d.products.filter((p) => (!catF || (catF === '-' ? !p.category_id : p.category_id === catF))
      && (w.every((x) => (p.name + ' ' + (p.brand || '')).toLowerCase().includes(x)) || (w.length === 1 && codes(p).some((c) => c === w[0] || c.startsWith(w[0])))));
    list.sort((a, b) => {
      const name = a.name.localeCompare(b.name, 'id');
      if (sort === 'new') return (Date.parse(b.created_at) || 0) - (Date.parse(a.created_at) || 0) || name;
      if (sort === 'stock') return Number(b.stock) - Number(a.stock) || name;
      return (sort === 'favorite' ? Number(Boolean(b.favorite)) - Number(Boolean(a.favorite)) : 0) || name;
    });
    return list;
  }, [d, q, catF, sort]);

  const clearAll = () => { voiceUndo.current=null; setScanRecent([]); setCartOpen(false); setCart([]); setLead(null); setContact(''); setDiscount(''); setNote(''); };
  // Tahan: keranjang disimpan di daftar tunggu perangkat ini, kasir bisa melayani pembeli berikutnya
  const hold = () => {
    if (!cart.length) return toast('Keranjang kosong — tidak ada yang ditahan.');
    const c = contact ? d?.contacts.find((x) => x.id === contact) : null;
    saveHeld([{ id: uid(), at: new Date().toISOString(), cart, tier, lead, contact, discount, note, label: c?.name || lead?.name || '' }, ...held].slice(0, 20));
    clearAll(); toast('Transaksi ditahan. Buka lagi lewat tombol Ditahan.');
  };
  const resume = (h) => {
    voiceUndo.current=null; setScanRecent([]);
    const rest = held.filter((x) => x.id !== h.id);
    if (cart.length) { const c = contact ? d?.contacts.find((x) => x.id === contact) : null; rest.unshift({ id: uid(), at: new Date().toISOString(), cart, tier, lead, contact, discount, note, label: c?.name || lead?.name || '' }); }
    saveHeld(rest); setCart(h.cart || []); setTier(h.tier || 'ecer'); setLead(h.lead || null); setContact(h.contact || ''); setDiscount(h.discount || ''); setNote(h.note || ''); setSheet(null);
    toast(cart.length ? 'Keranjang sebelumnya ikut ditahan.' : 'Transaksi dilanjutkan.');
  };

  // Pintasan keyboard (laptop): F2 pelanggan · F3 diskon · F4 catatan · F5 tahan · F6 riwayat · F10 bayar
  const keyRef = useRef(null);
  keyRef.current = (e) => {
    if (scanOpen || e.defaultPrevented || document.querySelector('[data-smart-voice]')) return;
    const map = { F2: () => setSheet('cust'), F3: () => cart.length && setCmd({ k: 'disc', n: Date.now() }), F4: () => setSheet('note'), F5: hold, F6: () => { window.location.href = '/penjualan'; }, F10: () => cart.length && setCmd({ k: 'pay', n: Date.now() }) };
    if (map[e.key] && !e.altKey && !e.ctrlKey && !e.metaKey) { e.preventDefault(); map[e.key](); }
  };
  useEffect(() => { const h = (e) => keyRef.current?.(e); window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h); }, []);
  // Alat scan USB/Bluetooth: tangkap ketikan cepat + Enter walau kotak cari tidak aktif
  // (dilewati saat sedang mengetik di kolom lain atau ada lembar/jendela terbuka).
  // Hook WAJIB di atas semua `return` awal (Loading/galat) — React menolak jumlah hook yang berubah antar render.
  const scannedRef = useRef(null);
  useEffect(() => {
    const wedge = createWedge((code) => scannedRef.current?.(code, true));
    const prime = () => prepareScanSound();
    const onKey = (e) => {
      if (isTypingTarget(e.target) || e.isComposing || e.repeat || document.querySelector('dialog[open], [data-scan-screen]')) { wedge.reset(); return; }
      prepareScanSound();
      if (wedge({ key: e.key, time: e.timeStamp || performance.now(), ctrl: e.ctrlKey, alt: e.altKey, meta: e.metaKey })) e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('blur', wedge.reset);
    window.addEventListener('click', prime);
    return () => { window.removeEventListener('keydown', onKey); window.removeEventListener('blur', wedge.reset); window.removeEventListener('click', prime); };
  }, []);

  if (err === 'OFFLINE_KOSONG') return <Empty title="Kasir belum siap offline di HP ini" text="Buka Kasir sekali saat ada internet supaya daftar barang & harga tersimpan di HP. Setelah itu Kasir bisa dipakai walau internet putus." />;
  if (err) return <div className="notice bad">{err.includes('kasir_catalog') ? 'Database sedang diperbarui. Coba lagi beberapa menit lagi.' : err}</div>;
  if (!d) return <Loading />;

  const cartWithAddedUnit = (current, p, u, step, manual) => {
    const key = p.id + '|' + u.name;
    const priced = manual > 0 ? { price: manual, auto: false } : {};
    const existing = current.find((line) => line.key === key);
    const next = existing
      ? current.map((line) => line.key === key ? { ...line, qty: Math.round((Number(line.qty) + step) * 1000) / 1000, ...priced } : line)
      : [...current, { key, product_id: p.id, name: p.name, unit: u.name, unit_qty: Number(u.qty), qty: step,
          price: basePrice(d, u, tier, contact), auto: true, ...priced, ...(p.track_serial ? { serials: '' } : {}) }];
    return reprice(next, d, tier, contact || null);
  };

  // n = jumlah ditambah (bawaan 1); manual = harga diubah kasir (baris jadi harga manual, tidak ikut promo)
  const add = (p, u, n = 1, manual = null) => {
    const key = p.id + '|' + u.name;
    const step = Number(n) > 0 ? Number(n) : 1;
    setSelectedUnits((current) => ({ ...current, [p.id]: u.name }));
    setCart((current) => cartWithAddedUnit(current, p, u, step, manual));
    const used = cart.filter((line) => line.product_id === p.id).reduce((sum,line) => sum+line.qty*Number(line.unit_qty || 1),0)+step*Number(u.qty || 1);
    const available = Number(p.stock || 0)-Number(p.reserved || 0)-Number(p.held || 0);
    if (d.policy !== 'izinkan' && used > available) toast(d.policy === 'tolak'
      ? `Stok ${p.name} yang bisa dijual tinggal ${angka(Math.max(0,available))} ${p.base_unit} — tidak bisa dibayar melebihi itu.`
      : `Perhatian: ${p.name} yang bisa dijual tinggal ${angka(Math.max(0,available))} ${p.base_unit}.`);
    else toast(`+${angka(step)} ${u.name} ${p.name}`);
    return key;
  };
  const voicePrice = (unit, n=1) => {
    const line = voiceCart.current.find(c => c.product_id === unit.product_id && c.unit === unit.name);
    if (line && !line.auto) return Number(line.price);
    return quantityPrice(d, unit, Number(line?.qty || 0) + n, tier, contact);
  };
  const repriceVoice = rows => reprice(rows,d,tier,contact || null);
  const voiceAction = (command) => {
    const product = d.products.find(p => p.id === command.product?.id);
    const unit = d.units.find(u => u.product_id === product?.id && u.name === command.unit?.name);
    const result = changeSmartCart(voiceCart.current,{...command,product,unit},{
      priceOf:(target,n)=>quantityPrice(d,target,n,tier,contact),reprice:repriceVoice,policy:d.policy,
    });
    if (result.ok) {
      voiceCart.current=result.cart;
      voiceUndo.current=result.undo;
      setCart(result.cart);
      if (result.line) setSelectedUnits(current=>({...current,[product.id]:result.line.unit}));
    }
    return result;
  };
  const voiceUndoAction = () => {
    const next=undoSmartCart(voiceCart.current,voiceUndo.current,repriceVoice);
    voiceUndo.current=null;
    if (!next) return {ok:false,message:'Keranjang sudah berubah. Sesuaikan dari daftar barang.'};
    voiceCart.current=next;
    setCart(next);
    return {ok:true};
  };
  const packagePricingEnabled = kos?.profile?.cashier_auto_package === true;
  const priced = packagePlan(cart, d, tier, contact, packagePricingEnabled);
  const pricingKey = checkoutPricingKey(cart, d, tier, contact, priced.lines);
  const voiceSummaryKey=pricingKey+String(discount);
  const voiceSummaryBase=Math.max(0,cashierCartSubtotal(priced.lines)-parseRp(discount));
  const voiceSummary={
    count:cart.reduce((sum,c)=>sum+Number(c.qty),0),
    total:voiceCheckoutSummary?.key===voiceSummaryKey ? voiceCheckoutSummary.total : voiceSummaryBase,
    pending:!d.offline && cart.length>0 && (voiceCheckoutSummary?.key!==voiceSummaryKey || voiceCheckoutSummary.pending),
    estimated:cart.length>0 && Boolean(d.offline || (voiceCheckoutSummary?.key===voiceSummaryKey && voiceCheckoutSummary.estimated)),
  };
  const reviewVoiceCart=()=>{
    if (voiceCart.current.length) setCmd({k:'voice-review',n:Date.now()});
  };

  // Cari barang dari kode (barcode utama, barcode tambahan, atau SKU) — tanpa menambah ke keranjang.
  const lookup = (code) => lookupKasirBarcode(d, code);
  // Layar pindai › barcode belum terdaftar: hubungkan ke barang lama / buat barang baru, lalu katalog dimuat ulang.
  // Keranjang tidak disentuh di sini; layar pindai yang memutuskan masuk keranjang atau tidak.
  const freshHit = async (productId, unitName) => {
    const next = await load().catch(() => null);
    const p = next?.products?.find((x) => x.id === productId);
    const u = next?.units?.find((x) => x.product_id === productId && x.name === unitName);
    return p && u ? { product: p, unit: u } : { refresh: () => freshHit(productId, unitName) };
  };
  const linkBarcode = async (product, unitName, code) => {
    const { error } = await supabase.rpc('barcode_link', { p_product: product.id, p_unit: unitName, p_code: code });
    if (error) throw new Error(errMsg(error));
    toast(`Barcode ${code} tersimpan untuk ${product.name} (${unitName})`);
    return freshHit(product.id, unitName);
  };
  const createProduct = async (f) => {
    const units = f.isi
      ? [{ name: f.base, price_retail: 0, price_wholesale: 0, barcode: null },
         { name: f.unit, content_qty: f.isi, content_unit: f.base, price_retail: f.price, price_wholesale: 0, barcode: f.code }]
      : [{ name: f.unit, price_retail: f.price, price_wholesale: 0, barcode: f.code }];
    const per = f.isi || 1;
    const { data: id, error } = await supabase.rpc('product_save', { p_kos: kosId, p_id: null, p_name: f.name, p_base: f.base, p_cost: f.cost / per, p_min: 0,
      p_units: units, p_initial_stock: f.stock * per, p_sku: null, p_density: null });
    if (error) throw new Error(errMsg(error));
    if (f.cat) {
      const c = await supabase.rpc('product_set_category', { p_products: [id], p_category: f.cat });
      if (c.error) toast('Produk tersimpan, tetapi kategori belum: ' + errMsg(c.error));
    }
    toast(`${f.name} ditambahkan ke Barang & stok`);
    return freshHit(id, f.unit);
  };
  const fillPrice = async (product, unitName, price) => {
    const { error } = await supabase.rpc('unit_price_fill', { p_product: product.id, p_unit: unitName, p_price: price });
    if (error) throw new Error(errMsg(error));
    toast(`Harga ${product.name} (${unitName}) tersimpan`);
    return freshHit(product.id, unitName);
  };
  const scanLine = (key, patch) => setCart((current) => reprice(current.map((line) => line.key === key ? {...line,...patch} : line),d,tier,contact || null));
  const scanRemove = (key) => setCart((current) => current.filter((line) => line.key !== key));
  const removeOne = (key) => setCart((current) => reprice(current.flatMap((line) => {
    if (line.key !== key) return [line];
    return line.qty > 1 ? [{...line,qty:Math.round((line.qty-1)*1000)/1000}] : [];
  }),d,tier,contact || null));
  const canFavorite = canArea(kos,'stock') && !d.offline;
  const canAddProduct = canArea(kos,'stock') && !d.offline; // + Barang baru (izin stok, perlu internet)
  // Isian awal dari kotak cari: angka/kode tanpa spasi (≥6) = barcode, selain itu = nama barang.
  const openQuickNew = (text = '') => {
    const t = String(text || '').trim();
    setQuickNew(/^[0-9A-Za-z-]{6,40}$/.test(t) && /\d/.test(t) && !/\s/.test(t) ? { code: t } : { name: t });
  };
  const quickDone = ({ product, unit, add: put }) => {
    setQuickNew(null); setQ('');
    if (put && basePrice(d, unit, tier, contact) > 0) add(product, unit);
  };
  const toggleFavorite = async (product) => {
    if (!canFavorite || favoriteBusy) return;
    setFavoriteBusy(product.id);
    const ok = await run(() => supabase.rpc('product_set_favorite',{p_product:product.id,p_on:!product.favorite}),null,errMsg);
    if (ok) await load();
    setFavoriteBusy(null);
  };
  // Scanner barcode (Bluetooth/USB mengetik kode lalu Enter) atau kamera: barcode cocok → langsung masuk keranjang
  const byCode = (code) => {
    if (!code?.trim()) return false;
    const { product: p, unit: u, reason } = lookup(code) || {};
    if (reason === 'duplikat') { toast('Barcode dipakai lebih dari satu satuan. Periksa di Barang & stok.'); return false; }
    if (!p) { toast(`Kode ${code} belum terdaftar. Buka Pindai barcode untuk mendaftarkannya.`); return false; }
    const unit = u || unitsOf(p, d.units)[0];
    if (!unit || !(basePrice(d,unit,tier,contact) > 0)) { toast(`Harga ${unit?.name || 'satuan'} ${p.name} belum diisi.`); return null; }
    add(p, unit); setQ(''); return `${p.name} · ${unit.name}`;
  };
  // Hasil alat scan / Enter di kotak cari: bunyi bip bila barang masuk, bunyi rendah bila kode tidak dikenal.
  const scanned = (code, device) => {
    const result = byCode(code);
    if (typeof result === 'string') playScanSuccess();
    else if (device) playScanError();
    return result;
  };
  scannedRef.current = scanned;
  const scanSearchKey = (e) => {
    prepareScanSound();
    if (e.nativeEvent.isComposing || e.repeat) { searchWedge.reset(); return; }
    searchBurst.current = '';
    searchWedge({ key: e.key, time: e.timeStamp, ctrl: e.ctrlKey, alt: e.altKey, meta: e.metaKey });
    if (e.key !== 'Enter' && (e.key !== 'Tab' || e.shiftKey || !searchBurst.current)) return;
    const value = e.currentTarget.value;
    const burst = searchBurst.current;
    const code = burst && lookup(burst) && !lookup(value) ? burst : value;
    if (e.key === 'Tab' && !lookup(code)) return;
    e.preventDefault();
    scanned(code, false);
  };
  const switchTier = (t) => { setTier(t); setCart(reprice(cart, d, t, contact || null)); };
  const cust = contact ? d.contacts.find((item) => item.id === contact) : null;
  const actions = [
    {icon:'cart',label:'Eceran',active:tier==='ecer',on:()=>switchTier('ecer')},
    {icon:'/barang',label:'Grosir',active:tier==='grosir',on:()=>switchTier('grosir')},
    {icon:'user',label:'Pelanggan',active:Boolean(cust),on:()=>setSheet('cust')},
    {icon:'/promo',label:'Diskon',active:parseRp(discount)>0,on:()=>cart.length ? setCmd({k:'disc',n:Date.now()}) : toast('Tambahkan barang dulu.')},
    {icon:'pause',label:'Tahan',active:held.length>0,on:()=>setSheet('held')},
  ];
  const currentOnline = online && !d.offline;
  const shiftEnabled = moduleOn(kos,'r_shift');
  const shiftLabel = !shiftEnabled ? '' : shift === undefined ? 'Shift belum dapat diperiksa' : shift ? 'Shift aktif' : 'Shift belum dibuka';
  const catalog = (
    <div className={styles.catalog} inert={!desk && cartOpen}>
      <div className={styles.heading}>
        <span className={styles.headingIcon}><NavIcon name="/kasir" size={26} /></span>
        <div className={styles.headingText}><h1>Kasir</h1><small>Transaksi Penjualan</small></div>
        <span className={'chip ' + (currentOnline ? 'good' : 'bad')}>● {currentOnline ? 'Online' : 'Offline'}</span>
        <details ref={settingsRef} className={styles.cashierMenu} onKeyDown={(event) => {
          if (event.key === 'Escape' && event.currentTarget.open) {
            event.currentTarget.open=false;
            event.currentTarget.querySelector('summary')?.focus();
          }
        }}>
          <summary className={styles.cashier} aria-label={`Pengaturan Kasir · ${who || 'Kasir'}`}>
            <PosIcon n="user" /><span><b>{who || 'Kasir'}</b><small>{shiftLabel || 'Pengaturan kasir'}</small></span><NavIcon name="down" size={15} />
          </summary>
          <div className={styles.settings} onClick={(event) => {
            if (event.target.closest('button,a')) event.currentTarget.parentElement.open=false;
          }}>
            {shiftEnabled && <Link href="/shift">{shift ? `Shift aktif · saldo laci ${shift.summary?.expected == null ? '—' : rp(shift.summary.expected)}` : 'Buka atau periksa shift'} ›</Link>}
            <PrinterManager kosId={kosId} />
            <PageHelp page="kasir" /><PageTourPrompt />
            <button type="button" onClick={() => setSheet('note')}>Catatan{note.trim() ? ' ✓' : ''}</button>
            <Link href="/penjualan">Riwayat Transaksi ›</Link>
            {lastSale && <Link href={`/struk/${lastSale}`}>Struk terakhir ›</Link>}
            <Link href="/kasir/demo" data-guide-target="pos-demo">Coba Kasir DEMO ›</Link>
          </div>
        </details>
      </div>
      <div className={styles.actions} role="group" aria-label="Aksi cepat Kasir">
        {actions.map((a,index) => <button key={a.label} type="button"
          aria-pressed={index<2 ? a.active : undefined} data-active={a.active} onClick={a.on}>
          {['user','pause'].includes(a.icon) ? <PosIcon n={a.icon} /> : <NavIcon name={a.icon} size={20} />}
          <b>{a.label}</b>{a.label==='Tahan' && held.length>0 && <small>{angka(held.length)}</small>}
        </button>)}
      </div>
      {d.offline ? <div className="offnote off"><span><b>Offline</b> · daftar barang & harga dari salinan di HP{raw.cachedAt ? ` (${waktu(raw.cachedAt)})` : ''}. Penjualan disimpan di HP dan dikirim otomatis saat internet kembali.</span>
        <button className="sm" onClick={() => setAntre(true)}>{waiting ? `${waiting} menunggu` : 'Antrean HP'}</button></div>
        : ownQueue.length > 0 ? <div className="offnote"><span>{waiting ? <><b>{waiting} transaksi offline</b> masih di antrean HP ini.</> : needsAttention ? 'Ada transaksi offline yang perlu diperiksa.' : 'Transaksi offline di HP ini sudah tersimpan.'}</span><button className="sm ghost" onClick={() => setAntre(true)}>Lihat</button></div> : null}
      {antre && <AntreanSheet kos={kos} onClose={() => setAntre(false)} />}
      <LokasiBar note="Stok yang tampil dan berkurang adalah stok di lokasi ini." />
      {lead && <div className="notice small" style={{ display: 'flex', gap: 8, alignItems: 'center', justifyContent: 'space-between' }}>
        <span>Dari permintaan <b>{lead.number}</b> · {lead.name}. Setelah dibayar, prospeknya otomatis <b>Jadi</b>.</span>
        <button className="sm ghost" aria-label="Lepaskan dari permintaan" onClick={() => setLead(null)}>✕</button></div>}
      {(d.cats?.length > 0 || d.products.length > 0) && <div className="pos-tabs" role="tablist" aria-label="Kategori">
        {[['', 'Semua'], ...d.cats.map((c) => [c.id, c.name]), ...(d.products.some((p) => !p.category_id) ? [['-', 'Lainnya']] : [])].map(([id, nm]) => (
          <button key={id || 'all'} role="tab" aria-selected={catF === id} className={catF === id ? 'on' : ''} onClick={() => setCatF(id)}>{nm}</button>
        ))}</div>}
      <div className={styles.search} data-guide-target="pos-search">
        <div className={styles.searchField} data-filled={q !== ''} data-voice="true">
          <label className="pos-q"><input ref={searchInput} type="search" enterKeyHint="search" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={scanSearchKey} onBlur={searchWedge.reset} placeholder="Cari produk (nama, kode, atau barcode)…" aria-label="Cari barang" /></label>
          <VoiceSale products={d.products} units={d.units} cart={cart} thumbs={thumbs} scope={accountKey} businessId={kosId}
            autoCorrection={kos?.profile?.voice_auto_correction !== false} launch={voiceLaunch} onSwitchScan={openScan}
            priceOf={voicePrice} summary={voiceSummary} onAction={voiceAction} onUndo={voiceUndoAction} onCloseToCart={reviewVoiceCart}
            onManualSearch={(term) => { setCatF(''); setQ(term); }}
            disabled={Boolean(sheet || scanOpen || quickNew || cartOpen || done)} />
          {q !== '' && <button type="button" className={styles.clearSearch} aria-label="Hapus teks pencarian"
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => {
              searchBurst.current = '';
              searchWedge.reset();
              setQ('');
              searchInput.current?.focus();
            }}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18" /></svg>
          </button>}
        </div>
        <div className="pos-scan-actions">
          <button type="button" className={styles.scan} aria-label="Pindai barcode" onClick={() => openScan('barcode')}><NavIcon name="barcode" /></button>
          {canAddProduct && <button type="button" className={styles.scan} aria-label="Tambah barang baru" title="+ Barang baru" data-guide-target="pos-new-product" onClick={() => openQuickNew('')}><NavIcon name="plus" /></button>}
          <button type="button" className={styles.scan} aria-label="Pindai kemasan produk" title="Smart Visual Scanner" onClick={()=>openScan('visual')}><NavIcon name="photo" /></button>
        </div>
      </div>
      <div className={styles.filters}>
        <b>{angka(shown.length)} Produk</b>
        <select value={sort} onChange={(event) => setSort(event.target.value)} aria-label="Urutkan produk">
          <option value="favorite">Favorit dulu</option><option value="new">Terbaru</option><option value="name">Nama A–Z</option><option value="stock">Stok terbanyak</option>
        </select>
        <div className={styles.display} role="group" aria-label="Tampilan produk">
          <button type="button" aria-label="Grid" aria-pressed={layout==='grid'} onClick={() => setLayout('grid')}><NavIcon name="/beranda" size={18} /></button>
          <button type="button" aria-label="Daftar" aria-pressed={layout==='list'} onClick={() => setLayout('list')}><PosIcon n="list" /></button>
        </div>
      </div>
      {shown.length === 0 ? <Empty title={d.products.length ? 'Barang tidak ditemukan' : 'Belum ada barang'}>
        {canAddProduct && <button type="button" onClick={() => openQuickNew(q)}>+ Barang baru{q.trim() ? ` "${q.trim().slice(0, 30)}"` : ''}</button>}
        {!d.products.length && canArea(kos,'stock') && <Link href="/barang">Buka Barang &amp; Stok</Link>}
      </Empty> : <div className={styles.products} data-layout={layout}>{shown.slice(0,limit).map((product) => {
        const units = unitsOf(product,d.units);
        const activeUnit = units.find((u) => u.name === selectedUnits[product.id]) ||
          units.find((u) => cart.some((line) => line.product_id===product.id && line.unit===u.name)) ||
          units.find((u) => basePrice(d,u,tier,contact)>0) || units[0];
        const line = cart.find((item) => item.product_id===product.id && item.unit===activeUnit?.name);
        const price = activeUnit ? (line?.price ?? basePrice(d,activeUnit,tier,contact)) : 0;
        const available = Number(product.stock)-Number(product.reserved || 0)-Number(product.held || 0);
        const photo = thumbs[product.id];
        return <article className={styles.product} key={product.id}>
          <div className={styles.media}>
            <button type="button" className={styles.photo} disabled={!activeUnit || !(price>0)}
              onClick={() => add(product,activeUnit)} aria-label={`Tambah ${product.name} dari foto`}>
              {photo ? <ListThumb path={photo} radius={0} style={{width:'100%',height:'100%',objectFit:'cover'}} />
                : <span aria-hidden="true"><NavIcon name="/barang" size={32} /></span>}
            </button>
            {canFavorite ? <button type="button" className={styles.favorite} aria-label={`Favorit ${product.name}`}
              title="Favorit produk" aria-pressed={Boolean(product.favorite)} disabled={favoriteBusy===product.id} onClick={() => toggleFavorite(product)}><NavIcon name="heart" size={18} /></button>
              : product.favorite && <span className={styles.favorite} data-favorite="true" role="img" aria-label="Favorit produk"><NavIcon name="heart" size={18} /></span>}
          </div>
          <div className={styles.details}>
            <b className={styles.productName}>{product.name}</b>
            {units.length>1 ? <select aria-label={`Satuan ${product.name}`} value={activeUnit.name}
              onChange={(e) => { const unit=e.target.value;setSelectedUnits((current) => ({...current,[product.id]:unit})); }}>
              {units.map((u) => <option key={u.name} value={u.name}>{u.name}</option>)}
            </select> : <small>{activeUnit?.name || product.base_unit}</small>}
            <small data-low={available<=0 || isLow(product)}>Stok tersedia {Number.isFinite(available) ? stockText(available,units,product.base_unit) : '—'}</small>
            <div className={styles.price}>
              <b>{price>0 ? rp(price) : 'Harga kosong'}</b>
              <div className={styles.quantity}>
                {line && <><button type="button" aria-label={`Kurangi ${product.name}`} onClick={() => removeOne(line.key)}>−</button><span>{angka(line.qty)}</span></>}
                <button type="button" aria-label={`Tambah ${product.name}`} disabled={!(price>0)} onClick={() => add(product,activeUnit)}>+</button>
              </div>
            </div>
          </div>
        </article>;
      })}</div>}
      {shown.length>limit && <button type="button" onClick={() => setLimit(limit+48)}>Tampilkan lebih banyak</button>}
    </div>
  );

  const panelProps = { onNote: () => setSheet('note'), onCustomer: () => setSheet('cust'), onTier: switchTier, onScan: (mode) => openScan(mode, true), onVoice: () => { setCartOpen(false); setVoiceLaunch(n => n + 1); }, kos, kosId, d, tier, cart, priced, pricingKey, setCart, lead, contact, setContact, discount, setDiscount, note, setNote, cmd, thumbs, cartOpen, setCartOpen, mobile: !desk, keyboard, onHold: hold, reloadContacts: load, offline: d.offline, onVoiceSummary:setVoiceCheckoutSummary,
    onDone: (r) => { clearAll(); setDone(r); setSeq((x) => x + 1); if (!r.offline) { setLastSale(r.id); try { localStorage.setItem(lastKey(accountKey), r.id); } catch {} } load(); } };
  const emptyPanel = (
    <aside className="pos-cart panel" data-guide-target="pos-cart" aria-label="Keranjang">
      <div className="pos-ch"><h3><PosIcon n="cart" /> Keranjang (0)</h3></div>
      <p className="small muted" style={{ margin: 0 }}>Belum ada barang. Ketuk <b>+</b> pada barang, ketik nama, atau scan barcode.</p>
      {held.length > 0 && <button className="sm" onClick={() => setSheet('held')}>Lanjutkan transaksi ditahan ({held.length})</button>}
    </aside>
  );

  return (
    <div className={styles.workspace} data-desktop={desk} data-cart={!desk && cart.length>0}>
      {catalog}
      {cart.length>0 ? <Checkout key={seq} {...panelProps} /> : desk ? emptyPanel : null}
      {scanOpen && <KasirScanScreen kos={kos} products={d.products} thumbs={thumbs} cart={cart}
        unitsFor={(product) => unitsOf(product, d.units)} priceOf={(unit) => basePrice(d, unit, tier, contact)}
        lookup={lookup} onAdd={add} previewAdd={(p, u, n, manual) => cartWithAddedUnit(cart, p, u, n, manual)}
        getPricePlan={(rows) => rows === cart ? priced : packagePlan(rows, d, tier, contact, packagePricingEnabled)} onLine={scanLine} onRemove={scanRemove}
        canRegister={canArea(kos, 'stock') && !d.offline} cats={d.cats || []} onLinkBarcode={linkBarcode} onCreateProduct={createProduct}
        onFillPrice={canArea(kos, 'stock') && !d.offline ? fillPrice : null}
        initialMode={scanMode} recentKeys={scanRecent} onRemember={rememberScan} summary={voiceSummary} onVisualChange={voiceAction}
        onVoice={()=>{setScanOpen(false);setVoiceLaunch(n=>n+1);}}
        onManualSearch={()=>{setScanOpen(false);setCatF('');requestAnimationFrame(()=>searchInput.current?.focus());}}
        onClose={() => { setScanOpen(false); if (scanFromCart.current) setCartOpen(true); }} onOpenCart={(hasItems) => { setScanOpen(false); if (hasItems) setCartOpen(true); }} />}
      {quickNew && typeof document !== 'undefined' && createPortal(<div className={styles.quickNew} data-scan-screen data-keyboard-screen>
        <KasirBarcodeRegister quick start="new" prefill={quickNew} kosName={kos?.name || 'bisnis ini'} products={d.products} unitsFor={(product) => unitsOf(product, d.units)}
          thumbs={thumbs} cats={d.cats || []} priceOf={(unit) => basePrice(d, unit, tier, contact)} onLink={linkBarcode} onCreate={createProduct}
          onDone={quickDone} onCancel={() => setQuickNew(null)} />
      </div>, document.body)}
      {sheet === 'cust' && <Sheet title="Pelanggan" onClose={() => setSheet(null)}>
        <CustPick contacts={d.contacts} value={contact} onPick={(id) => { setContact(id); setSheet(null); }} />
        <span className="small muted">Pelanggan wajib untuk kasbon. Untuk cara bayar lain opsional: harga khusus pelanggan (daftar harga) dan riwayat belanja ikut tercatat. Pelanggan baru bisa ditambah saat Bayar dengan Kasbon, atau di menu Pelanggan.</span>
      </Sheet>}
      {sheet === 'note' && <Sheet title="Catatan transaksi" onClose={() => setSheet(null)}>
        <Field label="Catatan (tercetak di struk)"><textarea rows={3} value={note} onChange={(e) => setNote(e.target.value)} placeholder="mis. titip, diambil sore" /></Field>
        <button className="primary" onClick={() => setSheet(null)}>Selesai</button>
      </Sheet>}
      {sheet === 'held' && <Sheet title="Transaksi ditahan" onClose={() => setSheet(null)}>
        <span className="small muted">Tersimpan di perangkat ini saja (belum tercatat sebagai penjualan, stok belum berkurang).</span>
        {cart.length>0 && <button type="button" className="primary" onClick={() => {hold();setSheet(null);}}>Tahan transaksi sekarang</button>}
        {held.length === 0 ? <Empty title="Tidak ada transaksi ditahan" /> : <div className="list">{held.map((h) => (
          <div className="li" key={h.id}>
            <div className="main"><b className="small">{h.label || `${h.cart.length} barang`}</b><span className="small muted">{new Date(h.at).toLocaleString('id-ID', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })} · {h.cart.length} barang · {rp(cashierCartSubtotal(packagePlan(reprice(h.cart, d, h.tier || 'ecer', h.contact), d, h.tier || 'ecer', h.contact, packagePricingEnabled).lines))}</span></div>
            <div className="row" style={{ gap: 6, flexWrap: 'nowrap' }}><button className="sm primary" onClick={() => resume(h)}>Lanjutkan</button>
              <button className="sm ghost" aria-label="Hapus transaksi ditahan" onClick={() => saveHeld(held.filter((x) => x.id !== h.id))}>✕</button></div>
          </div>))}</div>}
      </Sheet>}
      {done && <Done r={done} kos={kos} onClose={() => setDone(null)} />}
    </div>
  );
}

// Pilih pelanggan dengan pencarian (daftar bisa panjang)
function CustPick({ contacts, value, onPick }) {
  const [w, setW] = useState('');
  const list = contacts.filter((c) => !w.trim() || (c.name + ' ' + (c.phone || '')).toLowerCase().includes(w.trim().toLowerCase())).slice(0, 50);
  return <>
    <input type="search" value={w} onChange={(e) => setW(e.target.value)} placeholder="Cari nama atau No. HP" aria-label="Cari pelanggan" autoFocus />
    <div className="list">
      <button type="button" className="li click" onClick={() => onPick('')} style={LI}><b className="small">Tanpa pelanggan</b>{!value && <span className="chip good">dipilih</span>}</button>
      {list.map((c) => <button type="button" key={c.id} className="li click" onClick={() => onPick(c.id)} style={LI}>
        <div className="main"><b className="small">{c.name}{c.local ? ' · baru (di HP)' : ''}</b>{(c.phone || c.price_list) && <span className="small muted">{[c.phone, c.price_list && `harga ${c.price_list}`].filter(Boolean).join(' · ')}</span>}</div>
        {value === c.id && <span className="chip good">dipilih</span>}</button>)}
    </div>
    {contacts.length === 0 && <span className="small muted">Belum ada pelanggan tersimpan.</span>}
  </>;
}
const LI = { background: 'none', border: 0, borderTop: '1px solid var(--line)', borderRadius: 0, width: '100%', textAlign: 'left', font: 'inherit', color: 'inherit' };

// Ikon garis sederhana untuk Kasir (tanpa pustaka)
function PosIcon({ n }) {
  const P = {
    user: <><circle cx="12" cy="8" r="4" /><path d="M4 21c0-4 4-6 8-6s8 2 8 6" /></>,
    disc: <><path d="M5 19 19 5" /><circle cx="7" cy="7" r="2.5" /><circle cx="17" cy="17" r="2.5" /></>,
    note: <><rect x="5" y="3" width="14" height="18" rx="2" /><path d="M9 8h6M9 12h6M9 16h4" /></>,
    pause: <><path d="M9 5v14M15 5v14" /></>,
    clock: <><circle cx="12" cy="12" r="8" /><path d="M12 8v4l3 2" /></>,
    list: <><path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01" /></>,
    print: <><path d="M7 9V3h10v6" /><rect x="4" y="9" width="16" height="8" rx="2" /><path d="M7 14h10v7H7z" /></>,
    mic: <><rect x="9" y="3" width="6" height="12" rx="3"/><path d="M5 11a7 7 0 0 0 14 0m-7 7v3m-3 0h6"/></>,
    search: <><circle cx="11" cy="11" r="6" /><path d="m20 20-4-4" /></>,
    barcode: <><path d="M4 6v12M7 6v12M10 6v12M14 6v12M17 6v12M20 6v12" /></>,
    cart: <><path d="M3 4h2l2 11h11l2-8H6" /><circle cx="9" cy="19" r="1.5" /><circle cx="17" cy="19" r="1.5" /></>,
    trash: <><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" /></>,
    save: <path d="M6 3h12v18l-6-4-6 4z" />,
    tag: <><path d="M3 12V4h8l10 10-8 8z" /><circle cx="7.5" cy="8.5" r="1.5" /></>,
    coins: <><ellipse cx="9" cy="7" rx="6" ry="3" /><path d="M3 7v4c0 1.7 2.7 3 6 3s6-1.3 6-3V7M3 11v4c0 1.7 2.7 3 6 3 1 0 2-.1 2.8-.4" /><ellipse cx="17" cy="15" rx="4" ry="2" /><path d="M13 15v3c0 1.1 1.8 2 4 2s4-.9 4-2v-3" /></>,
    calc: <><rect x="5" y="3" width="14" height="18" rx="2" /><path d="M8 7h8M8 11h.01M12 11h.01M16 11h.01M8 15h.01M12 15h.01M16 15h.01M8 18h.01M12 18h4" /></>,
    card: <><rect x="3" y="6" width="18" height="12" rx="2" /><path d="M3 10h18" /></>,
  };
  return <svg className="pos-ic" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{P[n]}</svg>;
}

function Checkout({ kos, kosId, d, tier, cart, priced, pricingKey, setCart, lead, contact, setContact, discount, setDiscount, note, setNote, cmd, thumbs, cartOpen, setCartOpen, mobile, keyboard, onHold, onDone, reloadContacts, offline, onNote, onScan, onVoice, onCustomer, onTier, onVoiceSummary }) {
  const { session } = useKos();
  const [offReason, setOffReason] = useState('');   // offline: alasan diskon di atas batas (dicatat untuk pemilik)
  const [payOpen, setPayOpen] = useState(false);  // lembar Pembayaran (cara bayar, uang diterima, simpan)
  const [discOpen, setDiscOpen] = useState(!!discount);
  const openPayment = () => { setCartOpen(false); setPayOpen(true); };
  const [cartQuery, setCartQuery] = useState('');
  const [costCheck, setCostCheck] = useState({});
  const [promoRefresh, setPromoRefresh] = useState(0);
  const [showPromo, setShowPromo] = useState(false);
  const [promoError, setPromoError] = useState(false);
  const [lineOpen, setLineOpen] = useState(null);
  const [manual, setManual] = useState(null);
  const [selected, setSelected] = useState([]);
  const [collapsed, setCollapsed] = useState(false);
  const [costState, setCostState] = useState('loading');
  const [noteDraft, setNoteDraft] = useState(null);
  const closeCart = useBackLayer(() => setCartOpen(false), Boolean(mobile && cartOpen));
  const unitScroll = useRef(null);
  const cartScreen = useRef(null);
  const cartLauncher = useRef(null);
  const priceInput = useRef(null);
  const noteInput = useRef(null);
  useEffect(() => {
    if (!cartOpen) { setManual(null); setLineOpen(null); setMoreOpen(false); setNoteDraft(null); return; }
    if (!mobile) return;
    cartScreen.current?.querySelector('h1')?.focus({ preventScroll: true });
    return () => {
      requestAnimationFrame(() => {
        if (document.activeElement === document.body && !document.querySelector('[data-keyboard-screen], dialog[open]')) {
          cartLauncher.current?.focus({ preventScroll: true });
        }
      });
    };
  }, [cartOpen, mobile]);
  useEffect(() => { setSelected(current => current.some(key => !cart.some(line => line.key === key)) ? current.filter(key => cart.some(line => line.key === key)) : current); }, [cart]);
  const discRef = useRef(null);
  const [method, setMethod] = useState('tunai');
  const [paid, setPaid] = useState('');
  const paidRef = useRef(null);
  const [fromShortCash, setFromShortCash] = useState(false);
  const [consent, setConsent] = useState(null);
  const [addCustomer, setAddCustomer] = useState(false);
  const [newName, setNewName] = useState(lead?.name || '');
  const [newPhone, setNewPhone] = useState(lead?.phone || '');
  const [dueDate, setDue] = useState('');
  const [busy, setBusy] = useState(false);
  const [txId] = useState(uid);
  const [split, setSplit] = useState({ tunai: '', transfer: '', kasbon: '' });   // bayar campuran
  const [promo, setPromo] = useState({ total: 0, items: [], cartKey: null });   // promo otomatis: dihitung server, di sini hanya pratinjau
  const [promoBusy, setPromoBusy] = useState(false);
  // baris berharga otomatis tidak mengirim harga (server memakai harga resmi → ikut promo); harga yang diubah manual dikirim & tidak ikut promo
  const lineOut = (c) => ({ product_id: c.product_id, unit: c.unit, qty: c.qty, ...(c.auto ? (d.autoWholesale && !c.packageSplit ? { auto_wholesale: true } : {}) : { price: c.price }), ...(splitSerials(c.serials).length ? { serials: splitSerials(c.serials) } : {}) });
  const [nota, setNota] = useState(null);   // nota kredit dipakai {id, number, balance, customer}
  const [notaOpen, setNotaOpen] = useState(false);
  const [notaNo, setNotaNo] = useState('');
  const [kw, setKw] = useState([]);   // peringatan kasbon (tidak memblokir)
  const [ov, setOv] = useState(null);  // diskon/margin melewati batas → izin pemilik/pengelola {msg, reason}
  // Pilih pelanggan → harga dasar ikut daftar harganya (bila ada)
  // Harga otomatis selalu mengikuti pelanggan terpilih — juga untuk barang yang ditambahkan setelahnya (panel bayar laptop tetap terbuka)
  useEffect(() => { const r = reprice(cart, d, tier, contact || null); if (r.some((x, i) => x.price !== cart[i].price)) setCart(r); }, [contact, cart, d, tier]);
  const cartKey = pricingKey;
  useEffect(() => {
    if (offline || !cart.length || cart.some((c) => !(c.qty > 0))) { setPromo({ total: 0, items: [] }); setPromoBusy(false); return undefined; }
    const controller = new AbortController();
    setPromoBusy(true);
    setPromoError(false);
    const t = setTimeout(async () => {
      const { data, error } = await supabase.rpc('promo_preview', { p_kos: kosId, p_tier: tier, p_lines: priced.lines.map(lineOut), ...(contact ? { p_contact: contact } : {}) }).abortSignal(controller.signal);
      if (controller.signal.aborted) return;
      setPromoError(Boolean(error));
      setPromo(error || !data ? { total: 0, items: [], cartKey } : { total: Number(data.total) || 0, items: data.items || [], cartKey });
      setPromoBusy(false);
    }, 350);
    return () => { clearTimeout(t); controller.abort(); };
  }, [cartKey, offline, promoRefresh]);

  const canReadCost = canArea(kos, 'finance');
  const costKey = JSON.stringify(cart.map(({key,product_id,unit,price})=>({key,product_id,unit,price})));
  useEffect(() => {
    setCostCheck({});
    setCostState('loading');
    if (offline || !canReadCost || costKey === '[]') return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      const {data,error}=await supabase.rpc('cashier_cart_cost_check',{p_kos:kosId,p_lines:JSON.parse(costKey)}).abortSignal(controller.signal);
      if (!controller.signal.aborted) { setCostState(error ? 'error' : 'ready'); if (!error) setCostCheck(data || {}); }
    },250);
    return () => {clearTimeout(timer);controller.abort();};
  },[costKey,kosId,offline,canReadCost]);

  const sub = cashierCartSubtotal(priced.lines);
  const disc = parseRp(discount);
  const pro = promo.cartKey === cartKey && !offline ? Math.min(promo.total, sub) : 0;
  const total = Math.max(0, sub - pro - disc);
  useEffect(() => {
    const pending=!offline && (promo.cartKey!==cartKey || promoBusy);
    onVoiceSummary?.({
      key:cartKey+String(discount),
      total:pending || offline ? Math.max(0,sub-disc) : total,
      pending,
      estimated:Boolean(offline || promoError),
    });
  }, [onVoiceSummary,cartKey,discount,promo.cartKey,promoBusy,promoError,offline,sub,disc,total]);
  const notaAmt = nota ? Math.min(Number(nota.balance) || 0, total) : 0;
  const due = total - notaAmt;   // sisa yang dibayar dengan cara bayar biasa
  // Bayar campuran: bagian tunai/transfer/kasbon harus berjumlah sama dengan total
  const sp = { tunai: parseRp(split.tunai), transfer: parseRp(split.transfer), kasbon: parseRp(split.kasbon) };
  const spSum = sp.tunai + sp.transfer + sp.kasbon;
  const cashPart = method === 'campuran' ? sp.tunai : due;
  const paidN = paid.trim() ? parseRp(paid) : cashPart;
  const change = paidN - cashPart;
  const needContact = due > 0 && (method === 'kasbon' || (method === 'campuran' && sp.kasbon > 0));
  const shortage = method === 'tunai' && paid.trim() ? Math.max(0, due - paidN) : 0;
  const showNewCustomer = !contact && (needContact || addCustomer);
  const confirmShortCash = fromShortCash && needContact;
  const consentKey = JSON.stringify([method, total, notaAmt, paidN, sp.tunai, sp.transfer, sp.kasbon, contact, showNewCustomer ? newName.trim() : '', showNewCustomer ? newPhone.trim() : '', dueDate]);
  const approvedShortCash = consent === consentKey;

  const chooseMethod = (next) => {
    if (next === method) return;
    setMethod(next);
    setFromShortCash(false);
    setConsent(null);
  };
  const recordShortCash = () => {
    if (!shortage) return;
    setSplit({ tunai: paidN > 0 ? angka(paidN) : '', transfer: '', kasbon: angka(shortage) });
    setMethod(paidN > 0 ? 'campuran' : 'kasbon');
    setFromShortCash(true);
    setConsent(null);
  };
  // Perkiraan PPN (harga termasuk PPN); angka resmi dihitung server saat disimpan
  const tax = kos?.profile?.tax;
  const rate = tax?.aktif ? Number(tax.rate) || 0 : 0;
  const taxable = cashierCartSubtotal(priced.lines.filter((c) => !d.products.find((p) => p.id === c.product_id)?.tax_exempt));
  const ppn = rate && sub ? Math.round(((taxable - ((disc + pro) * taxable) / sub) * rate) / (100 + rate)) : 0;
  const setLine = (key, patch) => setCart((current) => reprice(current.map((c) => (c.key === key ? { ...c, ...patch } : c)), d, tier, contact || null));
  // bisa dijual = stok − dipesan pelanggan grosir − ditahan (rusak/karantina)
  const stockOf = (id) => { const p = d.products.find((x) => x.id === id); return Number(p?.stock || 0) - Number(p?.reserved || 0) - Number(p?.held || 0); };
  const baseUsed = (id) => cart.filter((c) => c.product_id === id).reduce((s, c) => s + toBase(c.qty, c.unit_qty), 0);
  const base = (c) => { const u = d.units.find((x) => x.product_id === c.product_id && x.name === c.unit); return u ? basePrice(d, u, tier, contact || null) : 0; };
  const cust = contact ? d.contacts.find((x) => x.id === contact) : null;
  // Batas diskon (pratinjau; server yang memutuskan, termasuk margin minimum yang butuh harga modal)
  const pol = d.pricePolicy || {};
  const discPct = sub > 0 ? Math.round((disc * 10000) / sub) / 100 : 0;
  const overDisc = pol.max_disc != null && discPct > Number(pol.max_disc);
  const canAllow = canArea(kos, 'settings');
  // Peringatan kasbon melewati batas kredit / piutang lewat jatuh tempo — tidak memblokir (keputusan pemilik)
  const kasbonAmt = due <= 0 ? 0 : method === 'kasbon' ? due : method === 'campuran' ? sp.kasbon : 0;
  const checkNota = async () => {
    if (!notaNo.trim()) return toast('Ketik nomor nota kredit (mis. NK-261121-001).');
    const { data, error } = await supabase.rpc('credit_note_check', { p_kos: kosId, p_number: notaNo.trim() });
    if (error) return toast(errMsg(error));
    if (!data?.found) return toast('Nota kredit tidak ditemukan.');
    if (!data.usable) return toast(`${data.number}: ${data.reason}`);
    setNota(data); setNotaOpen(false);
  };
  const serialProblem = (c) => { const n = splitSerials(c.serials).length; return n > toBase(c.qty, c.unit_qty) ? `Nomor seri ${c.name} (${n}) lebih banyak dari jumlahnya.` : null; };
  useEffect(() => {
    if (offline || !contact || String(contact).startsWith('new:') || !(kasbonAmt > 0)) { setKw([]); return undefined; }
    const t = setTimeout(async () => {
      const { data, error } = await supabase.rpc('kasbon_check', { p_kos: kosId, p_contact: contact, p_amount: kasbonAmt });
      setKw(error ? [] : data?.warnings || []);
    }, 400);
    return () => clearTimeout(t);
  }, [contact, kasbonAmt]);
  useEffect(() => { setOv(null); }, [cartKey, discount]);
  useEffect(() => { if (offline) { setNota(null); setNotaOpen(false); } }, [offline]);

  // Offline (atau internet putus saat menyimpan): simpan di HP. Harga = harga yang ditagih sekarang; server mencatat temuan untuk pemilik.
  const saveOffline = async (cid) => {
    const dev = deviceId();
    const local = cid && String(cid).startsWith('new:') ? d.contacts.find((x) => x.id === cid) : null;
    const nc = local ? { key: cid, name: local.name, phone: local.phone || '' }
      : !cid && showNewCustomer ? { key: 'new:' + txId, name: newName.trim(), phone: newPhone.trim() } : null;
    const restPay = method === 'campuran' ? Object.entries(sp).filter(([, v]) => v > 0).map(([m, a]) => ({ method: m, amount: a })) : null;
    const cashIn = method === 'tunai' || (method === 'campuran' && sp.tunai > 0);
    const at = new Date().toISOString();
    const payload = {
      id: txId, client_at: at, device: dev, tier, total,
      lines: priced.lines.map((c) => ({ product_id: c.product_id, unit: c.unit, qty: c.qty, price: c.price, ...(c.auto ? (d.autoWholesale && !c.packageSplit ? { auto_wholesale: true } : {}) : { manual: true }), ...(splitSerials(c.serials).length ? { serials: splitSerials(c.serials) } : {}) })),
      discount: disc, method: total > 0 ? method : 'tunai', paid: total > 0 && cashIn ? paidN : null,
      contact: local ? null : cid || null, ...(nc ? { new_contact: nc } : {}),
      due: needContact && dueDate ? dueDate : null, note,
      ...(restPay ? { payments: restPay } : {}),
      ...(overDisc && offReason.trim() ? { override_reason: offReason.trim() } : {}),
      ...(lead ? { lead_id: lead.id } : {}),
      ...(kos?.locs?.current ? { branch_id: kos.locs.current } : {}),
    };
    const whoC = (local || (cid && d.contacts.find((x) => x.id === cid))) || (nc ? { name: nc.name, phone: nc.phone } : null);
    const entry = { id: txId, kos: kosId, user: session?.user?.id, userName: (session?.user?.email || '').split('@')[0], at, payload,
      view: { number: localNumber(dev), total, sub, contact: whoC?.name || '', phone: whoC?.phone || '',
        lines: priced.lines.map((c) => ({ product_id: c.product_id, name: c.name, unit: c.unit, unit_qty: c.unit_qty, qty: c.qty, price: c.price, serials: splitSerials(c.serials) })) } };
    await enqueue(entry);
    setPayOpen(false);
    autoPrint(kosId, (paper) => offlineStruk(kos, entry, paper), printFailed);
    onDone({ offline: true, entry, number: entry.view.number, total, method: payload.method, change: total > 0 && cashIn ? Math.max(0, change) : 0 });
  };
  // Perintah dari bilah aksi / keyboard: F10 bayar, F3 diskon
  const cmd0 = useRef(cmd?.n);   // perintah lama (sebelum panel ini dibuat) diabaikan
  useEffect(() => {
    if (!cmd?.n || cmd.n === cmd0.current) return;
    cmd0.current = cmd.n;
    if (cmd.k === 'pay') { if (payOpen) pay(); else openPayment(); }
    if (cmd.k === 'voice-review') setCartOpen(true);
    if (cmd.k === 'disc') { setCartOpen(true); setDiscOpen(true); setTimeout(() => discRef.current?.focus(), 120); }
  }, [cmd?.n]);

  const pay = async (override) => {
    if (busy) return;
    if (!cart.length) return toast('Keranjang kosong.');
    if (cart.some((c) => !(c.qty > 0))) return toast('Ada jumlah yang belum benar.');
    if (promoBusy) return toast('Sebentar, promo sedang dihitung.');
    if (d.policy === 'tolak') { const kurang = cart.find((c) => baseUsed(c.product_id) > stockOf(c.product_id)); if (kurang) return toast(`Stok ${kurang.name} tidak cukup. Catat stok masuk dulu (aturan stok minus: tolak).`); }
    if (disc > sub - pro) return toast(pro > 0 ? `Diskon melebihi sisa setelah promo (${rp(sub - pro)}).` : 'Diskon melebihi subtotal.');
    const sErr = cart.map(serialProblem).find(Boolean); if (sErr) return toast(sErr);
    if (shortage) return toast('Tambah pembayaran atau pilih Catat sisa sebagai kasbon.');
    if (due > 0 && method === 'campuran') {
      if (spSum !== due) return toast(`Rincian bayar ${rp(spSum)} belum sama dengan ${notaAmt ? 'sisa setelah nota ' : 'total '}${rp(due)}.`);
      if (paid.trim() && paidN < sp.tunai) return toast('Uang tunai diterima kurang dari bagian tunai.');
    }
    if (showNewCustomer && !newName.trim()) return toast('Pilih pelanggan atau isi nama pelanggan baru.');
    if (confirmShortCash && !approvedShortCash) return toast('Konfirmasi dulu bahwa pelanggan setuju dengan kasbon ini.');
    let cid = contact || null;
    if (offline || !isOnline()) {
      if (overDisc && offReason.trim().length < 3) return toast('Diskon melewati batas pemilik — tulis alasan singkat (dicatat untuk dicek pemilik).');
      setBusy(true);
      try { await saveOffline(cid); } catch (e) { toast('Gagal menyimpan di HP: ' + errMsg(e) + '. Pastikan memori HP tidak penuh.'); }
      setBusy(false);
      return;
    }
    setBusy(true);
    try {
      if (cid && String(cid).startsWith('new:')) {
        // pelanggan baru yang dibuat saat offline dan belum terkirim → lewat jalur offline supaya tidak jadi dua pelanggan
        await saveOffline(cid); setBusy(false); return;
      }
      if (showNewCustomer && !cid) {
        const { data, error } = await supabase.rpc('contact_save', { p_kos: kosId, p_id: null, p_kind: 'pelanggan', p_name: newName.trim(), p_phone: newPhone.trim() });
        if (error) throw error;
        cid = data; setContact(data); reloadContacts();
      }
      // Diskon/margin melewati batas: pemilik/pengelola mengizinkan dengan alasan (sale_create_ov); selain itu sale_create biasa
      // Nota kredit menutup sebagian/seluruh total; sisanya lewat cara bayar yang dipilih (jadi Campuran bila ada sisa)
      const notaPay = notaAmt > 0 ? [{ method: 'nota', amount: notaAmt, note_id: nota.id }] : [];
      const restPay = due <= 0 ? [] : method === 'campuran' ? Object.entries(sp).filter(([, v]) => v > 0).map(([m, a]) => ({ method: m, amount: a })) : [{ method, amount: due }];
      const pMethod = notaAmt > 0 ? (due <= 0 ? 'nota' : 'campuran') : method;
      const cashIn = due > 0 && (method === 'tunai' || (method === 'campuran' && sp.tunai > 0));
      const { data, error } = await supabase.rpc(override ? 'sale_create_ov' : 'sale_create', {
        ...(override ? { p_override: override } : {}),
        p_id: txId, p_kos: kosId, p_tier: tier,
        p_lines: priced.lines.map(lineOut),
        p_discount: disc, p_method: pMethod, p_paid: cashIn ? paidN : null, p_contact: cid, p_due: needContact && due > 0 && dueDate ? dueDate : null, p_note: note,
        // dikirim hanya untuk Campuran / nota: penjualan biasa tetap jalan walau database belum diperbarui
        ...(pMethod === 'campuran' || pMethod === 'nota' ? { p_payments: [...notaPay, ...restPay] } : {}),
      });
      if (error) throw error;
      if (lead) { const r2 = await supabase.rpc('lead_mark_sold', { p_lead: lead.id, p_sale: txId }); if (r2.error) toast('Penjualan tersimpan, tetapi prospek belum ditandai Jadi: ' + errMsg(r2.error)); }
      if (!data.duplicate) autoPrint(kosId, async (paper) => {
        const receipt = await supabase.rpc('sale_detail', { p_sale: data.id || txId });
        if (receipt.error) throw receipt.error;
        const { sale, lines, contact } = receipt.data;
        return strukText(kos, sale, lines || [], contact, paper);
      }, printFailed);
      onDone({ ...data, change: due > 0 && (method === 'tunai' || method === 'campuran') ? Math.max(0, change) : 0, method: data.method || pMethod, nota: notaAmt > 0 ? { number: nota.number, amount: notaAmt, left: Number(nota.balance) - notaAmt } : null });
    } catch (e) {
      if (/BATAS_DISKON/.test(e?.message || '')) setOv({ msg: errMsg(e), reason: '' });
      else if (isNetErr(e) && notaAmt === 0) {
        // Internet putus saat menyimpan: simpan di HP dengan nomor transaksi yang SAMA — bila ternyata sudah masuk server, tidak dobel
        try { await saveOffline(cid); toast('Internet putus — transaksi disimpan di HP dan dikirim otomatis nanti.'); } catch (e2) { toast(errMsg(e2)); }
      } else toast(errMsg(e));
    }
    setBusy(false);
  };

  const thumbOf = (id) => thumbs?.[id];
  const delLine = (key) => {
    setCart((current) => current.filter((x) => x.key !== key));
    setLineOpen(null);
  };
  const productCount = new Set(cart.map((line)=>line.product_id)).size;
  const picked = new Set(selected.filter(key => cart.some(line => line.key === key)));
  const toggleLine = key => setSelected(current => current.includes(key) ? current.filter(k => k !== key) : [...current, key]);
  const deletePicked = () => {
    setCart(current => current.filter(line => !picked.has(line.key)));
    setSelected([]);
    setLineOpen(null);
  };
  const query = cartQuery.trim().toLowerCase();
  const codeFor = line => d.products.find(p => p.id === line.product_id)?.sku ||
    d.units.find(u => u.product_id === line.product_id && u.name === line.unit)?.barcode || '';
  const cartRows = query ? cart.filter(line => [line.name, line.unit, codeFor(line),
    ...d.units.filter(u => u.product_id === line.product_id).flatMap(u => [u.barcode, ...(u.codes || [])])]
    .some(value => String(value || '').toLowerCase().includes(query))) : cart;
  // iOS needs focus in the original tap, not a delayed autofocus. The shared
  // keyboard layout then reveals the field inside the cart's scroll area only.
  const showCartField = (update, ref) => {
    flushSync(update);
    ref.current?.focus({ preventScroll: true });
    // With a physical keyboard there is no viewport resize to reveal it.
    const field = ref.current;
    const scroll = field?.closest('[data-keyboard-scroll]');
    if (scroll && field) {
      const box = scroll.getBoundingClientRect(), input = field.getBoundingClientRect();
      if (input.top < box.top + 8 || input.bottom > box.bottom - 8) {
        // The shared controller already captured the pre-focus scroll position.
        scroll.scrollTop += input.top < box.top + 8 ? input.top - box.top - 8 : input.bottom - box.bottom + 8;
      }
    }
  };
  const focusDiscount = () => {
    const open = () => { setRinci(true); setDiscOpen(true); setShowPromo(true); };
    if (mobile) showCartField(open, discRef);
    else {
      open();
      requestAnimationFrame(() => { unitScroll.current?.scrollIntoView({ block: 'nearest' }); discRef.current?.focus(); });
    }
    if (!offline) setPromoRefresh(n => n + 1);
  };
  const editPrice = c => {
    const open = () => { setManual({ key: c.key, value: angka(c.price) }); setLineOpen(null); setNoteDraft(null); };
    if (manual?.key === c.key) setManual(null);
    else if (mobile) showCartField(open, priceInput);
    else open();
  };
  const editNote = () => {
    if (!mobile) return onNote();
    showCartField(() => { setNoteDraft(note); setManual(null); }, noteInput);
  };
  const editedLine = mobile ? cartRows.find(c => c.key === manual?.key) : null;
  const savePrice = c => {
    const input = String(manual?.value ?? '').trim();
    if (!/^(?:rp\s*)?[0-9][0-9.,\s]*(?:rb|ribu|k|jt|juta)?$/i.test(input)) { toast('Masukkan nominal harga jual yang valid.'); return; }
    setLine(c.key, { price: parseRp(input), auto: false });
    setManual(null);
  };
  function previewUnit(c, unit, current) {
    if (!unit || unit.name===c.unit || !(Number(unit.qty)>0) || !(c.qty>0)) return null;
    const key = c.product_id+'|'+unit.name;
    const existing = current.find((line)=>line.key===key);
    // Ganti satuan = konversi jumlah (24 pcs → 1 Box). Tidak pas satu kemasan → kemasan penuh + sisa tetap di satuan lama;
    // kurang dari satu kemasan → dijadikan 1 kemasan (kasir memang memilih menjual satuan itu).
    const factor = Number(unit.qty);
    const sourceBase = toBase(c.qty, c.unit_qty);
    const exact = Math.round(sourceBase / factor * 1000) / 1000;
    const whole = Math.floor(sourceBase / factor + 0.0005);
    let moved = exact, rest = 0, roundedUp = false;
    if (Math.abs(exact - Math.round(exact)) > 0.0005) {
      if (whole < 1) { moved = 1; roundedUp = true; }
      else {
        const restQty = Math.round((sourceBase - whole * factor) / Number(c.unit_qty || 1) * 1000) / 1000;
        if (splitSerials(c.serials).length || !(restQty > 0)) moved = exact;
        else { moved = whole; rest = restQty; }
      }
    } else moved = Math.round(exact);
    const qty = Math.round((moved+Number(existing?.qty || 0))*1000)/1000;
    const price = quantityPrice(d, unit, qty, tier, contact);
    const serials = [...splitSerials(c.serials),...splitSerials(existing?.serials)];
    const newBase = toBase(qty,unit.qty);
    const otherBase = current.filter((line) => line.product_id === c.product_id && line.key !== c.key && line.key !== key)
      .reduce((sum, line) => sum + toBase(line.qty, line.unit_qty), 0);
    const reservedBase = Math.round((otherBase + newBase + toBase(rest, c.unit_qty)) * 1000) / 1000;
    const over = reservedBase>stockOf(c.product_id)+0.0005;
    const problem = !(price>0) ? 'Harga satuan tujuan belum tersedia.'
      : serials.length>newBase ? 'Nomor seri melebihi jumlah hasil konversi.'
      : new Set(serials).size!==serials.length ? 'Nomor seri ganda. Periksa kedua baris dahulu.'
      : over && d.policy==='tolak' ? 'Stok tersedia tidak mencukupi.' : '';
    return {unit,existing,qty,moved,rest,roundedUp,price,key,serials,newBase,over,problem};
  }
  function applyUnit(c, target) {
    if (busy || target.name === c.unit) return;
    const preview = previewUnit(c, target, cart);
    if (!preview || preview.problem) return toast(preview?.problem || 'Satuan ini belum bisa dipilih.');
    setCart((current) => {
      const source = current.find((line) => line.key === c.key);
      const change = source && previewUnit(source, target, current);
      if (!change || change.problem) return current;
      const { unit, key, existing, qty, rest, price, serials } = change;
      const row = { ...source, key, unit: unit.name, unit_qty: Number(unit.qty), qty, price, auto: true,
        ...((source.serials !== undefined || existing?.serials !== undefined) ? { serials: serials.join(', ') } : {}) };
      const left = rest > 0 ? [{ ...source, qty: rest }, row] : [row];
      return reprice(current.flatMap((line) => line.key === source.key ? left : line.key === key ? [] : [line]), d, tier, contact || null);
    });
    const from = `${angka(c.qty)} ${unitShort(c.unit)}`, to = `${angka(preview.moved)} ${unitShort(target.name)}`;
    toast(preview.roundedUp ? `${from} kurang dari 1 ${unitShort(target.name)} — dijadikan 1 ${unitShort(target.name)}.`
      : preview.rest > 0 ? `${from} → ${to} + sisa ${angka(preview.rest)} ${unitShort(c.unit)}.`
      : `${from} → ${to}${!c.auto || preview.existing?.auto === false ? ' · harga dihitung otomatis' : ''}.`);
    setLineOpen(null);
    setCartQuery('');
  }
  const unitShort = (name) => cartUnitLabels([{ name }])[0];
  // Keep physical units distinct even when automatic package pricing splits the sales line.
  const quantities = Array.from(cart.reduce((acc, line) => {
    const unit = String(line.unit).trim().toLocaleLowerCase('id-ID');
    acc.set(unit, Math.round(((acc.get(unit) || 0) + Number(line.qty)) * 1000) / 1000);
    return acc;
  }, new Map())).map(([unit, qty]) => `${angka(qty)} ${unitShort(unit)}`).join(' + ');
  // Hemat = harga normal satuan × jumlah − total bayar (harga kemasan, grosir, promo, diskon)
  const normalSum = cart.reduce((sum, line) => sum + Math.round(line.qty * (base(line) || line.price)), 0);
  const saved = Math.max(0, normalSum - total);
  const [savedInfo, setSavedInfo] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [rinci, setRinci] = useState(true);
  const [shareFallback, setShareFallback] = useState(null);
  const [exporting, setExporting] = useState(false);
  const exportUnavailable = !priced.lines.length || priced.lines.some(row => !(Number(row.qty) > 0) || !(Number(row.price) >= 0))
    ? 'Periksa produk dan jumlah di keranjang.'
    : !offline && (promoBusy || promo.cartKey !== cartKey) ? 'Tunggu sampai promo selesai dihitung.'
    : disc > sub - pro ? 'Kurangi diskon sebelum mengekspor atau membagikan keranjang.'
    : '';
  const exportCart = async (share) => {
    if (exporting || busy) return;
    if (exportUnavailable) return toast(exportUnavailable);
    const data = createKasirCartShare({
      business: kos?.name, lines: priced.lines, subtotal: sub, promo: pro, discount: disc, total,
      estimated: offline || promoError,
    });
    setMoreOpen(false);
    setShareFallback(null);
    if (share) {
      const result = await shareKasirCart(data);
      if (result === 'copied') toast('Ringkasan keranjang disalin.');
      if (result === 'manual') setShareFallback({ key: cartKey, discount, text: kasirCartShareText(data) });
      return;
    }
    setExporting(true);
    try { await downloadKasirCartPdf(data); }
    catch (error) { toast('Gagal menyiapkan PDF: ' + errMsg(error)); }
    finally { setExporting(false); }
  };
  const footer = <footer className={detailStyles.footer} data-keyboard-footer>
    <div className={detailStyles.selectionBar}>
      <label><input type="checkbox" checked={cart.length > 0 && picked.size === cart.length} onChange={e => setSelected(e.target.checked ? cart.map(row => row.key) : [])} /> Pilih semua</label>
      <button type="button" className={detailStyles.warning} disabled={!picked.size || busy} onClick={deletePicked}><PosIcon n="trash" /> Hapus ({picked.size})</button>
      <span title={quantities}>{productCount} produk · {quantities}</span>
    </div>
    <div className={detailStyles.paymentBar}>
      <div><small>Total Belanja</small><strong>{promoBusy ? '…' : rp(total)}</strong></div>
      <button type="button" className={detailStyles.savings} aria-expanded={savedInfo} title={savedInfo ? undefined : 'Lihat rinci penghematan'} onClick={() => setSavedInfo(!savedInfo)}><small>Hemat</small><b>{rp(saved)}</b></button>
      <button type="button" className="primary" disabled={busy || promoBusy} data-guide-target="pos-pay" onClick={openPayment}><NavIcon name="cart" size={18}/> {promoBusy ? 'Hitung promo…' : `Checkout (${productCount})`}</button>
    </div>
    {savedInfo && <small className={detailStyles.savedNote}>Harga normal {rp(normalSum)} dikurangi total {rp(total)}, termasuk penghematan harga kemasan, grosir, promo, dan diskon.</small>}
  </footer>;
  const cartPanel = (
    <section className={detailStyles.panel} data-guide-target="pos-cart" data-mobile={mobile} aria-label="Keranjang">
      <header className={detailStyles.cartHeader}>
        <div className={detailStyles.heading}>
          {mobile && <button type="button" aria-label="Kembali ke Kasir" onClick={closeCart}>←</button>}
          <h1 tabIndex={-1}>{mobile ? 'Keranjang' : 'Ringkasan Keranjang'}</h1>
          <button type="button" disabled={busy} onClick={onHold}><PosIcon n="save" /> Simpan</button>
          <div className={detailStyles.more}>
            <button type="button" aria-label="Pilihan lain keranjang" aria-expanded={moreOpen} onClick={() => setMoreOpen(!moreOpen)}>⋯</button>
            {moreOpen && <div className={detailStyles.moreMenu} role="menu">
              <button type="button" role="menuitem" disabled={!cart.length || exporting || busy} onClick={() => exportCart(false)}><PosIcon n="save" /> {exporting ? 'Menyiapkan PDF…' : 'Ekspor PDF'}</button>
              <button type="button" role="menuitem" disabled={!cart.length || busy} onClick={() => exportCart(true)}><PosIcon n="note" /> Bagikan</button>
              <button type="button" role="menuitem" className={detailStyles.warning} onClick={() => { setMoreOpen(false); if (window.confirm('Kosongkan keranjang?')) setCart([]); }}><PosIcon n="trash" /> Kosongkan keranjang</button>
            </div>}
          </div>
        </div>
        <div className={detailStyles.summary}>
          <div className={detailStyles.sumCount}><span className={detailStyles.sumIcon} aria-hidden="true"><NavIcon name="cart" size={25} /></span>
            <span><strong>{angka(productCount)} Produk</strong><small>{quantities || '0'}</small></span></div>
          <div className={detailStyles.sumSub}><span>Subtotal</span><b>{rp(sub)}</b></div>
        </div>
        <div className={detailStyles.tools}>
          <label className={detailStyles.find}><PosIcon n="search" /><input type="search" aria-label="Cari produk di keranjang" placeholder="Nama, kode, atau barcode…" value={cartQuery} onChange={(e)=>setCartQuery(e.target.value)} /></label>
          <button type="button" className={detailStyles.scanBtn} title="Pindai barcode" aria-label="Pindai barcode" onClick={() => onScan('barcode')}><NavIcon name="barcode" size={21} /></button>
          <button type="button" className={detailStyles.scanBtn} title="Visual Scan" aria-label="Visual Scan" onClick={() => onScan('visual')}><NavIcon name="/barang" size={19} /><small>Visual</small></button>
          <button type="button" className={detailStyles.scanBtn} title="Voice Search" aria-label="Voice Search" onClick={onVoice}><PosIcon n="mic" /><small>Voice</small></button>
        </div>
        <div className={detailStyles.featureRow}>
          {!collapsed && <div className={detailStyles.toolbar}>
            <button type="button" onClick={focusDiscount}><PosIcon n="tag" /> Promo &amp; Diskon{(pro > 0 || disc > 0) && <i className={detailStyles.dot} aria-label="ada potongan" />}</button>
            <button type="button" onClick={editNote}><PosIcon n="note" /> Catatan{note.trim() ? ' ✓' : ''}</button>
            <button type="button" onClick={onCustomer} title={cust?.name} aria-label={cust ? `Pelanggan: ${cust.name}` : 'Pelanggan'}><PosIcon n="user" /> <span>{cust ? 'Pelanggan ✓' : 'Pelanggan'}</span></button>
            <button type="button" role="switch" aria-label="Harga Grosir" aria-checked={tier === 'grosir'} onClick={() => onTier(tier === 'grosir' ? 'ecer' : 'grosir')}>% <span>Harga Grosir</span></button>
          </div>}
          <button type="button" className={detailStyles.collapse} aria-expanded={!collapsed} aria-label={collapsed ? 'Tampilkan fitur' : 'Ringkas fitur'} onClick={() => setCollapsed(!collapsed)}>{collapsed ? 'Tampilkan fitur ⌄' : '⌃'}</button>
        </div>
      </header>
      <div className={detailStyles.scroll} data-keyboard-scroll>
      {mobile && noteDraft !== null && <div className={detailStyles.detail}>
        <Field label="Catatan (tercetak di struk)"><textarea ref={noteInput} rows={3} value={noteDraft} onChange={e => setNoteDraft(e.target.value)} placeholder="mis. titip, diambil sore" /></Field>
      </div>}
      {shareFallback?.key === cartKey && shareFallback.discount === discount && <div className={detailStyles.shareFallback}>
        <label htmlFor="cart-share-summary">Salin ringkasan keranjang</label>
        <textarea id="cart-share-summary" readOnly rows={4} value={shareFallback.text} onFocus={e => e.currentTarget.select()} />
        <button type="button" onClick={() => setShareFallback(null)}>Tutup ringkasan</button>
      </div>}
      <div className={detailStyles.items}>{!cartRows.length && <span className="small muted">Tidak ada produk yang cocok.</span>}{cartRows.map((c) => {
        const over = baseUsed(c.product_id) > stockOf(c.product_id);
        const opened = lineOpen === c.key;
        // Satuan cepat: hanya satuan yang terdaftar di produk ini, dari yang terkecil
        const options = [...unitsOf({ id: c.product_id }, d.units)].sort((a, b) => Number(a.qty) - Number(b.qty));
        const labels = cartUnitLabels(options);
        const unitBase = d.products.find(product=>product.id===c.product_id)?.base_unit || options.find(unit=>Number(unit.qty)===1)?.name || c.unit;
        const cost = canReadCost ? costCheck[c.key] : null;
        const baseAmount = Number(c.unit_qty);
        const stockInUnit = baseAmount > 0 ? Math.floor(Math.max(0, stockOf(c.product_id)) * 1000 / baseAmount) / 1000 : 0;
        const regularWithBreak = breakPrice(d.breaks, c.product_id, c.unit, tier, c.qty, base(c));
        const packages = priced.byLine.get(c.key);
        const lineAmount = cashierCartSubtotal(packages || [c]);
        const autoWholesale = !packages && c.auto && c.price < regularWithBreak;
        return (
          <div className={detailStyles.item} key={c.key} data-open={opened}>
            <div className={detailStyles.top}>
              <input className={detailStyles.rowSelect} type="checkbox" checked={picked.has(c.key)} aria-label={`Pilih ${c.name} per ${c.unit}`} onChange={() => toggleLine(c.key)} />
              <span className={detailStyles.thumb}>{thumbOf(c.product_id) ? <ListThumb path={thumbOf(c.product_id)} size={52} radius={10} /> : <span className="pos-ini" aria-hidden="true">{c.name.trim().slice(0, 1).toUpperCase()}</span>}</span>
              <div className={detailStyles.name}>
                <div className={detailStyles.head}>
                  <b>{c.name}</b>
                  {mobile && manual?.key === c.key
                    ? <div className={detailStyles.inlinePrice}>
                        <input ref={priceInput} inputMode="numeric" aria-label={`Harga jual baru ${c.name}`} value={manual.value}
                          onChange={e => setManual({ key: c.key, value: e.target.value })}
                          onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); savePrice(c); } if (e.key === 'Escape') setManual(null); }} />
                        <small>/{unitShort(c.unit).toLowerCase()}</small>
                      </div>
                    : <button type="button" className={detailStyles.price} aria-label={`Ubah harga jual ${c.name} per ${c.unit}`} aria-expanded={manual?.key === c.key} disabled={busy} onClick={() => editPrice(c)}><b>{rp(c.price)}/{unitShort(c.unit).toLowerCase()}</b>{!c.auto && <small>manual</small>}</button>}
                </div>
                <span className={detailStyles.meta}>
                  {codeFor(c) && <span>Kode: {codeFor(c)}</span>}
                  <span className={detailStyles.stock} data-over={over}>Stok: {angka(stockInUnit)} {unitShort(c.unit).toLowerCase()}</span>
                  {baseAmount !== 1 && <span>Isi: {angka(baseAmount)} {unitBase}/{unitShort(c.unit).toLowerCase()}</span>}
                </span>
              </div>
              <div className={detailStyles.lineMore}>
                <button type="button" className={detailStyles.kebab} aria-expanded={opened} aria-label={`Ringkasan modal dan HPP ${c.name}`} onClick={() => { setLineOpen(opened ? null : c.key); setManual(null); }}>⋮</button>
                {opened && <div className={detailStyles.costPopup} role="region" aria-label={`Modal dan HPP ${c.name}`}>
                  <div className={detailStyles.popupHead}><b>Modal &amp; HPP</b><button type="button" onClick={() => setLineOpen(null)} aria-label="Tutup ringkasan modal">×</button></div>
                  {!canReadCost ? <small>Akses keuangan diperlukan.</small> : offline ? <small>Modal tersedia saat online.</small> : costState !== 'ready' ? <small>{costState === 'error' ? 'Modal belum bisa diperiksa.' : 'Memeriksa modal…'}</small> : cost?.cost != null && baseAmount > 0 ? <dl className={detailStyles.preview}>
                    <div><dt>Modal per {unitBase}</dt><dd>{rp(cost.cost / baseAmount)}</dd></div>
                    <div><dt>HPP per {c.unit}</dt><dd>{rp(cost.cost)}</dd></div>
                    <div><dt>Total HPP ({angka(c.qty)} {c.unit})</dt><dd>{rp(cost.cost * c.qty)}</dd></div>
                  </dl> : <small>Modal belum diisi.</small>}
                  <button type="button" className={detailStyles.warning} onClick={() => delLine(c.key)}>Hapus produk</button>
                </div>}
              </div>
            </div>
            <div className={detailStyles.bottom}>
            <div className={detailStyles.controls}>
              <div className="qtybox">
                <button aria-label={`Kurangi ${c.name}`} onClick={() => (c.qty <= 1 ? delLine(c.key) : setLine(c.key, { qty: Math.round((c.qty - 1) * 1000) / 1000 }))}>−</button>
                <QtyInput inputId={`cart-qty-${c.key}`} label={`Jumlah ${c.name}`} value={c.qty} onChange={(n) => setLine(c.key, { qty: n })} />
                <button aria-label={`Tambah ${c.name}`} onClick={() => setLine(c.key, { qty: Math.round((c.qty + 1) * 1000) / 1000 })}>+</button>
              </div>
              <button type="button" className={detailStyles.calc} aria-label={`Isi jumlah manual ${c.name}`} title="Isi jumlah manual" onClick={() => { const input = document.getElementById(`cart-qty-${c.key}`); input?.focus(); input?.select(); }}><PosIcon n="calc" /></button>
            </div>
            {options.length > 0 && <div className={detailStyles.units} role="group" aria-label={`Satuan ${c.name}`}>
              <small>Satuan Cepat:</small>
              <div>{options.map((unit, index) => (
                <button key={unit.name} type="button" aria-pressed={unit.name === c.unit} disabled={busy}
                  aria-label={labels[index] !== unit.name ? `${labels[index]} (${unit.name})` : undefined}
                  title={labels[index] !== unit.name ? unit.name : undefined}
                  onClick={() => applyUnit(c, unit)}>{unit.name === c.unit && <span aria-hidden="true">✓ </span>}{labels[index]}</button>
              ))}</div>
            </div>}
            <div className={detailStyles.amounts}><small>Subtotal</small><b className={detailStyles.value}>{rp(lineAmount)}</b></div>
            </div>
            {cost?.below && <span className={detailStyles.warning + ' ' + detailStyles.full} role="status">Harga jual di bawah HPP.</span>}
            <div className={detailStyles.full}>
            {!mobile && manual?.key === c.key && <div className={detailStyles.detail}>
              <Field label={`Harga jual per ${c.unit}`}><input autoFocus inputMode="numeric" aria-label={`Harga jual baru ${c.name}`} value={manual.value} onChange={(e) => setManual({ key: c.key, value: e.target.value })} onKeyDown={e => { if (e.key === 'Enter') savePrice(c); if (e.key === 'Escape') setManual(null); }} /></Field>
              <div className={detailStyles.editorActions}>
                <button type="button" className="primary sm" onClick={() => savePrice(c)}>Simpan harga</button>
                <button type="button" className="sm" onClick={() => setManual(null)}>Batal</button>
                {!c.auto && <button type="button" className="sm" onClick={() => { setLine(c.key, { auto: true }); setManual(null); }}>Harga otomatis</button>}
              </div>
              <small className="muted">Hanya untuk baris transaksi ini. Harga manual tidak ikut promo dan harga khusus.</small>
            </div>}
            {c.auto && listPrice(d, contact || null, c.product_id, c.unit) != null && <span className="small" style={{ color: 'var(--good)' }}>Harga khusus pelanggan{cust?.price_list ? ` (${cust.price_list})` : ''}</span>}
            {packages && <span className={detailStyles.good}>Harga kemasan otomatis: {packages.map((part) =>
              `${angka(part.qty)} ${unitShort(part.unit).toLowerCase()} × ${rp(part.price)}`).join(' + ')}</span>}
            {autoWholesale && <span className={detailStyles.good}>Harga grosir otomatis · biasa {rp(regularWithBreak)} / {unitShort(c.unit).toLowerCase()}</span>}
            {c.auto && !packages && !autoWholesale && c.price < (base(c) || 0) && <span className="small" style={{ color: 'var(--good)' }}>Harga beli banyak: {rp(c.price)} per {unitShort(c.unit).toLowerCase()} (biasa {rp(base(c))})</span>}
            {c.serials !== undefined && <div className="row" style={{ flexWrap: 'nowrap', alignItems: 'flex-end', gap: 6 }}>
              <Field label={`Nomor seri / IMEI (${splitSerials(c.serials).length}/${angka(toBase(c.qty, c.unit_qty))}, boleh menyusul)`}><input style={{ minWidth:0, fontSize:16 }} value={c.serials} onChange={(e) => setLine(c.key, { serials: e.target.value })} placeholder="scan atau ketik, pisahkan koma" /></Field>
              <ScanButton onCode={(code) => { setLine(c.key, { serials: (c.serials.trim() ? c.serials.trim() + ', ' : '') + code }); return true; }} />
            </div>}
            {c.serials !== undefined && serialProblem(c) && <span className="small" style={{ color: 'var(--bad)' }}>{serialProblem(c)}</span>}
            {over && <span className="small" style={{ color: d.policy === 'tolak' ? 'var(--bad)' : 'var(--warn)' }}>{d.policy === 'tolak' ? `Melebihi stok yang bisa dijual (${angka(Math.max(0, stockOf(c.product_id)))}) — tidak bisa dibayar.` : 'Melebihi stok yang bisa dijual (sudah dikurangi pesanan grosir & barang ditahan). Tetap bisa dijual; periksa stok nanti.'}</span>}
            </div>
          </div>
        );
      })}</div>
      <div ref={unitScroll} className={detailStyles.rinci}>
        <div className={detailStyles.rinciLeft}>
          <button type="button" className={detailStyles.rinciHead} aria-expanded={rinci} onClick={() => setRinci(!rinci)}><PosIcon n="note" /> <b>Rincian &amp; Promo</b> <span aria-hidden="true">{rinci ? '⌃' : '⌄'}</span></button>
          {rinci && <>
            <button type="button" disabled={offline || promoBusy} onClick={()=>{setShowPromo(true);setPromoRefresh(n=>n+1);}}><PosIcon n="tag" /> Pakai Promo <span aria-hidden="true">›</span></button>
            <button type="button" aria-pressed={discOpen} onClick={() => { if (mobile && !discOpen) showCartField(() => setDiscOpen(true), discRef); else { setDiscOpen(!discOpen); if (!mobile && !discOpen) setTimeout(() => discRef.current?.focus(), 30); } }}><span aria-hidden="true" className={detailStyles.pct}>%</span> Diskon Manual <span aria-hidden="true">›</span></button>
            {offline && <small className="muted">Promo tersedia saat online.</small>}
            {showPromo && !offline && <small role="status" className="muted">{promoBusy?'Memeriksa promo…':promoError?'Promo belum bisa diperiksa. Coba lagi.':promo.items.length?'Promo yang berlaku tercantum di rincian.':'Tidak ada promo yang berlaku.'}</small>}
          </>}
        </div>
        <div className={detailStyles.rinciRight}>
          <div><span>Subtotal</span><b>{rp(sub)}</b></div>
          {promo.items.map((x) => <div key={x.id} className={detailStyles.goodRow}><span>Promo · {x.name}</span><b>−{rp(x.amount)}</b></div>)}
          <div><span>{pro > 0 ? 'Diskon tambahan' : 'Diskon'}</span>
            {discOpen ? <input ref={discRef} inputMode="numeric" aria-label="Diskon (rupiah)" value={discount} onChange={(e) => setDiscount(e.target.value)} placeholder="0" />
              : <b className={detailStyles.minus}>−{rp(disc)}</b>}</div>
          {rate > 0 && <div><span>PPN {rate}% (termasuk harga)</span><span>{rp(ppn)}</span></div>}
          <div className={detailStyles.grand}><b>Total Pembayaran</b><strong>{promoBusy ? '…' : rp(total)}</strong></div>
        </div>
        {promo.items.length > 0 && cart.some((c) => !c.auto) && <small className={detailStyles.full + ' muted'}>Barang yang harganya diubah manual tidak ikut promo.</small>}
        {overDisc && <small className={detailStyles.full} style={{ color: 'var(--warn)' }}>Diskon {angka(discPct)}% melewati batas {angka(pol.max_disc)}% dari pemilik. {offline ? 'Saat offline tetap bisa disimpan dengan alasan; pemilik akan memeriksanya.' : canAllow ? 'Anda bisa mengizinkannya dengan alasan saat menyimpan.' : 'Perlu izin pemilik/pengelola, atau kurangi diskon.'}</small>}
        {note.trim() && <small className={detailStyles.full + ' muted'}>Catatan: {note}</small>}
      </div>
      </div>
      <div className={detailStyles.bottomDock}>
        {editedLine && <div className={detailStyles.editBar} role="group" aria-label="Ubah harga jual, hanya untuk transaksi ini">
          {!editedLine.auto
            ? <button type="button" className={detailStyles.autoPrice} onClick={() => { setLine(editedLine.key, { auto: true }); setManual(null); }}>Harga otomatis</button>
            : <span>Ubah harga jual</span>}
          <button type="button" onClick={() => setManual(null)}>Batal</button>
          <button type="button" className="primary" onClick={() => savePrice(editedLine)}>Simpan harga</button>
        </div>}
        {mobile && noteDraft !== null && <div className={detailStyles.editBar} role="group" aria-label="Edit catatan transaksi">
          <span>Catatan</span>
          <button type="button" onClick={() => setNoteDraft(null)}>Batal</button>
          <button type="button" className="primary" onClick={() => { setNote(noteDraft); setNoteDraft(null); }}>Simpan catatan</button>
        </div>}
        {footer}
      </div>
    </section>
  );

  const paySheet = payOpen && (
    <Sheet title={`Pembayaran · ${rp(total)}`} onClose={() => setPayOpen(false)}
      footer={<button className="cta" onClick={() => pay()} disabled={busy || shortage > 0 || (confirmShortCash && !approvedShortCash)}>{busy ? 'Menyimpan…' : `${offline ? 'Simpan di HP' : confirmShortCash ? (method === 'campuran' ? 'Simpan tunai + kasbon' : 'Simpan kasbon') : 'Proses Pembayaran'} · ${rp(total)}`}</button>}>
      <div className="pos-total"><span>Total Bayar</span><b>{rp(total)}</b></div>
      {ppn > 0 && <span className="small muted">Termasuk PPN {rate}% ± {rp(ppn)} (dihitung pasti saat disimpan; barang bebas PPN tidak dikenai)</span>}
      {offline ? <span className="small muted">Saat offline: promo otomatis & nota kredit tidak bisa dihitung/dipakai, batas kredit dicek setelah terkirim. Harga mengikuti salinan di HP.</span> : nota ? <div className="notice small" style={{ display: 'grid', gap: 4 }}>
        <div className="row between" style={{ flexWrap: 'nowrap', gap: 8 }}><span>Nota kredit <b>{nota.number}</b>{nota.customer ? ` · ${nota.customer}` : ''}</span><button className="sm ghost" aria-label="Lepas nota kredit" onClick={() => setNota(null)}>✕</button></div>
        <div className="row between"><span>Dipakai</span><b>−{rp(notaAmt)}</b></div>
        {Number(nota.balance) - notaAmt > 0 && <span className="muted">Sisa nota {rp(Number(nota.balance) - notaAmt)} tetap bisa dipakai lain kali.</span>}
        <div className="row between" style={{ fontSize: 18 }}><b>Sisa dibayar</b><b>{rp(due)}</b></div>
      </div> : notaOpen ? <div className="row" style={{ flexWrap: 'nowrap', alignItems: 'flex-end' }}>
        <Field label="Nomor nota kredit"><input value={notaNo} autoCapitalize="characters" onChange={(e) => setNotaNo(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); checkNota(); } }} placeholder="NK-…" /></Field>
        <ScanButton onCode={(c) => { setNotaNo(c); return true; }} />
        <button className="sm primary" style={{ flex: 'none' }} onClick={checkNota}>Pakai</button>
      </div> : <button className="sm ghost" style={{ alignSelf: 'flex-start' }} onClick={() => setNotaOpen(true)}>Pakai nota kredit ›</button>}
      {due > 0 && <div className="seg">{Object.entries({ ...PAY, campuran: 'Campuran' }).map(([k, l]) => <button key={k} className={method === k ? 'on' : ''} onClick={() => chooseMethod(k)} aria-pressed={method === k}>{l}</button>)}</div>}
      {due > 0 && method === 'campuran' && <>
        <span className="small muted">Bagi {notaAmt ? 'sisa setelah nota' : 'total'} ke beberapa cara bayar. Jumlahnya harus sama dengan {rp(due)}.</span>
        {[['tunai', 'Tunai'], ['transfer', 'Transfer / QRIS'], ['kasbon', 'Kasbon (utang pelanggan)']].map(([k, l]) => (
          <div className="row" key={k} style={{ flexWrap: 'nowrap', gap: 6 }}>
            <Field label={l}><input inputMode="numeric" value={split[k]} placeholder="0" onChange={(e) => setSplit({ ...split, [k]: e.target.value })} /></Field>
            {due - spSum + sp[k] > 0 && sp[k] !== due - spSum + sp[k] && <button className="sm" style={{ alignSelf: 'flex-end' }} onClick={() => setSplit({ ...split, [k]: angka(due - spSum + sp[k]) })}>Sisa</button>}
          </div>
        ))}
        <div className="row between"><span>Terbagi</span><b style={{ color: spSum === due ? 'var(--good)' : 'var(--bad)' }}>{rp(spSum)} dari {rp(due)}{spSum !== due ? ` · ${spSum < due ? 'kurang' : 'lebih'} ${rp(Math.abs(due - spSum))}` : ' ✓'}</b></div>
        {sp.tunai > 0 && <>
          <Field label="Uang tunai diterima (opsional)"><input inputMode="numeric" value={paid} onChange={(e) => setPaid(e.target.value)} placeholder={angka(sp.tunai)} /></Field>
          {paid.trim() && <div className="row between"><span>Kembalian</span><b style={{ color: change < 0 ? 'var(--bad)' : 'var(--good)' }}>{change < 0 ? 'kurang ' + rp(-change) : rp(change)}</b></div>}
        </>}
      </>}
      {due > 0 && method === 'tunai' && <>
        <Field label="Uang diterima"><input ref={paidRef} inputMode="numeric" autoFocus value={paid} onChange={(e) => setPaid(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); pay(); } }} placeholder={angka(due)} /></Field>
        <div className="row">{[due, 20000, 50000, 100000].filter((v, i, a) => v >= due && a.indexOf(v) === i).map((v) => <button key={v} className="sm" onClick={() => setPaid(angka(v))}>{v === due ? 'Uang pas' : rp(v)}</button>)}</div>
        {shortage > 0 ? <div className="notice bad" role="status">
          <b>Pembayaran kurang {rp(shortage)}</b>
          <p className="small">Jika pelanggan setuju, sisa pembayaran bisa dicatat sebagai kasbon.</p>
          <div className="row">
            <button type="button" className="sm" onClick={() => paidRef.current?.focus()}>Ubah uang diterima</button>
            <button type="button" className="sm" onClick={recordShortCash} disabled={busy}>Catat sisa sebagai kasbon</button>
          </div>
        </div> : paid.trim() && <div className="row between" style={{ fontSize: 18 }}><span>Kembalian</span><b style={{ color: 'var(--good)' }}>{rp(change)}</b></div>}
      </>}
      {due > 0 && method === 'transfer' && <p className="small muted" style={{ margin: 0 }}>Simpan setelah uang masuk ke rekening atau QRIS terkonfirmasi.</p>}
      <Field label={needContact ? 'Pelanggan' : 'Pelanggan (opsional)'}>
        <select value={showNewCustomer ? 'tambah' : contact || ''} onChange={(e) => {
          const value = e.target.value;
          setAddCustomer(value === 'tambah');
          setContact(value === 'tambah' ? '' : value);
        }}>
          {!needContact && <option value="">Tanpa pelanggan</option>}
          <option value="tambah">+ Pelanggan baru</option>
          {d.contacts.map((c) => <option key={c.id} value={c.id}>{c.name}{c.price_list ? ` · ${c.price_list}` : ''}{c.local ? ' · baru (di HP)' : ''}</option>)}
        </select>
      </Field>
      {!needContact && cust?.price_list && <span className="small muted">Harga mengikuti daftar harga <b>{cust.price_list}</b> untuk barang yang ada di daftar itu.</span>}
      {showNewCustomer && <div className="row">
        <Field label="Nama pelanggan baru"><input value={newName} maxLength={120} onChange={(e) => setNewName(e.target.value)} /></Field>
        <Field label="No. HP (opsional)"><input inputMode="tel" maxLength={30} value={newPhone} onChange={(e) => setNewPhone(e.target.value)} /></Field>
      </div>}
      {needContact && <Field label="Janji bayar (opsional)"><input type="date" min={today()} value={dueDate} onChange={(e) => setDue(e.target.value)} /></Field>}
      {confirmShortCash && <div className="notice">
        <p className="small">Total {rp(total)} · Tunai {rp(method === 'campuran' ? sp.tunai : 0)} · Kasbon {rp(kasbonAmt)}</p>
        <label><input type="checkbox" checked={approvedShortCash} onChange={(e) => setConsent(e.target.checked ? consentKey : null)} /> Pelanggan setuju mencatat kasbon {rp(kasbonAmt)}</label>
      </div>}
      {kw.map((w) => <div key={w} className="notice small" style={{ borderColor: 'var(--warn)', color: 'var(--warn)' }}>{w}</div>)}
      <Field label="Catatan (opsional)"><input value={note} onChange={(e) => setNote(e.target.value)} /></Field>
      {ov && <div className="notice small" style={{ display: 'grid', gap: 8 }}>
        <span>{ov.msg}</span>
        {canAllow ? <>
          <Field label="Alasan mengizinkan"><input value={ov.reason} onChange={(e) => setOv({ ...ov, reason: e.target.value })} placeholder="mis. pelanggan langganan, barang hampir kedaluwarsa" /></Field>
          <button className="primary" disabled={busy || ov.reason.trim().length < 3} onClick={() => pay(ov.reason.trim())}>Izinkan & simpan</button>
        </> : <span className="muted">Kurangi diskon, atau minta pemilik/pengelola menyimpan transaksi ini dari akun mereka.</span>}
      </div>}
      {overDisc && offline && <Field label="Alasan diskon (wajib saat offline)"><input value={offReason} onChange={(e) => setOffReason(e.target.value)} placeholder="mis. pelanggan langganan, barang hampir kedaluwarsa" /></Field>}
    </Sheet>
  );
  return <>
    {!mobile && <aside className="pos-cart panel" aria-label="Ringkasan keranjang">
      <div className="pos-ch"><h3><PosIcon n="cart" /> Keranjang ({productCount})</h3></div>
      <span className="small">{quantities}</span><strong>{promoBusy ? '…' : rp(total)}</strong>
      <button type="button" data-guide-target="pos-cart" onClick={() => setCartOpen(true)}>Buka keranjang</button>
      <button type="button" className="primary" onClick={openPayment} disabled={busy} data-guide-target="pos-pay">Bayar / Proses</button>
    </aside>}
    {cartOpen && (mobile ? createPortal(<main ref={cartScreen} className={detailStyles.fullPage} data-keyboard-screen aria-label="Halaman keranjang">{cartPanel}</main>, document.body)
      : <Sheet title="Keranjang" icon="cart" wide onClose={() => setCartOpen(false)}>{cartPanel}</Sheet>)}
    {mobile && !keyboard && !cartOpen && <div className={`cartbar ${styles.cartBar}`} aria-label="Ringkasan keranjang">
      <button type="button" className={styles.expand} data-guide-target="pos-cart" ref={cartLauncher} aria-expanded={cartOpen} onClick={() => setCartOpen(true)}>
        <NavIcon name="cart" size={20} /><span><small>Keranjang ({productCount} produk)</small><b>{promoBusy ? "Menghitung promo…" : rp(total)}</b></span>
      </button>
      <button type="button" className={styles.pay} data-guide-target="pos-pay" onClick={openPayment} disabled={busy}>
        <NavIcon name="/kasir" size={19} /> Bayar / Proses
      </button>
    </div>}
    {paySheet}
  </>;
}

// Kolom jumlah yang bisa diisi desimal (mis. 1,5 kg) tanpa melompat saat mengetik koma
function QtyInput({ value, onChange, label, inputId }) {
  const display = String(value).replace('.', ',');
  const [draft, setDraft] = useState(null);
  useEffect(() => {
    setDraft((text) => text !== null && cartQuantity(text) === value ? text : null);
  }, [value]);
  return <input id={inputId} inputMode="decimal" aria-label={label} value={draft ?? display}
    onChange={(e) => {
      const text = e.target.value;
      setDraft(text);
      const qty = cartQuantity(text);
      if (qty !== null) onChange(qty);
    }}
    onBlur={() => setDraft(null)}
    onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} />;
}

function Done({ r, kos, onClose }) {
  const [struk, setStruk] = useState(false);
  if (r.offline) return (
    <Sheet title="Tersimpan di HP" onClose={onClose}>
      <div className="notice">{r.number} · {rp(r.total)} · {PAY_ALL[r.method] || 'Campuran'}<br /><span className="small">Dikirim otomatis saat internet kembali. Nomor TRX resmi muncul setelah terkirim.</span></div>
      {r.change > 0 && <div className="row between" style={{ fontSize: 22 }}><span>Kembalian</span><b>{rp(r.change)}</b></div>}
      <button className="primary" style={{ width: '100%' }} onClick={() => setStruk(true)}>Lihat / cetak struk</button>
      <button className="cta" onClick={onClose}>Transaksi baru</button>
      {struk && <OfflineStrukSheet kos={kos} entry={r.entry} onClose={() => setStruk(false)} />}
    </Sheet>
  );
  return (
    <Sheet title="Transaksi tersimpan" onClose={onClose}>
      <div className="notice good">{r.number} · {rp(r.total)} · {PAY_ALL[r.method] || 'Campuran'}{Number(r.promo) > 0 ? ` · hemat promo ${rp(r.promo)}` : ''}{Number(r.tax) > 0 ? ` · termasuk PPN ${rp(r.tax)}` : ''}</div>
      {r.change > 0 && <div className="row between" style={{ fontSize: 22 }}><span>Kembalian</span><b>{rp(r.change)}</b></div>}
      {r.nota && <span className="small">Nota {r.nota.number} dipakai {rp(r.nota.amount)}{r.nota.left > 0 ? ` · sisa ${rp(r.nota.left)}` : ' · habis'}</span>}
      <Link href={`/struk/${r.id}`}><button className="primary" style={{ width: '100%' }}>Lihat / kirim struk</button></Link>
      <button className="cta" onClick={onClose}>Transaksi baru</button>
    </Sheet>
  );
}
