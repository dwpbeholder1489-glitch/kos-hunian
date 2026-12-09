'use client';

// Layar pindai Kasir layar penuh (gambar acuan pemilik 5 Des 2026):
// kamera besar + kartu "Produk ditemukan" (jumlah, satuan, harga, stok, + Keranjang) + "Terakhir dipindai" + total.
// Kamera memakai mesin yang sama dengan lembar Pindai barcode (useBarcodeCamera).
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import ListThumb from '@/components/media/ListThumb';
import KasirBarcodeRegister from './KasirBarcodeRegister';
import { useBarcodeCamera } from './useBarcodeCamera';
import useLiveVisualProduct from './useLiveVisualProduct';
import KasirVisualChoices from './KasirVisualChoices';
import { holdScanAudio, playScanError, playScanSuccess, prepareScanSound } from '@/lib/scan-sound';
import { createCameraBarcodeGate } from '@/lib/kasir-barcode.mjs';
import { createWedge, isTypingTarget } from '@/lib/scanner-wedge.mjs';
import { logoUrl } from '@/lib/logo';
import { angka, parseRp, rp } from '@/lib/format';
import css from './kasir-scan.module.css';

const AUTO_KEY = 'prasara-scan-auto';

const I = {
  back: <path d="M15 5l-7 7 7 7M8 12h13" />,
  flash: <path d="M13 2L4 14h7l-1 8 9-12h-7l1-8z" />,
  swap: <><path d="M4 8h3l2-3h6l2 3h3v11H4z" /><circle cx="12" cy="13" r="3.2" /></>,
  gear: <><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 00.3 1.8l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-1.8-.3 1.7 1.7 0 00-1 1.5V21a2 2 0 11-4 0v-.1a1.7 1.7 0 00-1.1-1.5 1.7 1.7 0 00-1.8.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.7 1.7 0 00.3-1.8 1.7 1.7 0 00-1.5-1H3a2 2 0 110-4h.1a1.7 1.7 0 001.5-1.1 1.7 1.7 0 00-.3-1.8l-.1-.1a2 2 0 112.8-2.8l.1.1a1.7 1.7 0 001.8.3H9a1.7 1.7 0 001-1.5V3a2 2 0 114 0v.1a1.7 1.7 0 001 1.5 1.7 1.7 0 001.8-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.7 1.7 0 00-.3 1.8V9a1.7 1.7 0 001.5 1H21a2 2 0 110 4h-.1a1.7 1.7 0 00-1.5 1z" /></>,
  expand: <path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5" />,
  down: <path d="m6 9 6 6 6-6" />,
  shrink: <path d="M9 4v5H4M20 9h-5V4M15 20v-5h5M4 15h5v5" />,
  mic: <><rect x="9" y="3" width="6" height="12" rx="3"/><path d="M5 11a7 7 0 0 0 14 0m-7 7v3m-3 0h6"/></>,
  scan: <path d="M4 8V5a1 1 0 011-1h3M16 4h3a1 1 0 011 1v3M20 16v3a1 1 0 01-1 1h-3M8 20H5a1 1 0 01-1-1v-3M7 12h10" />,
  cart: <><path d="M3 4h2l2.4 11h10.2L20 7H6.2" /><circle cx="9" cy="19" r="1.4" /><circle cx="17" cy="19" r="1.4" /></>,
  check: <path d="M5 12.5l4.5 4.5L19 7.5" />,
  box: <><path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z" /><path d="M4 7.5l8 4.5 8-4.5M12 12v9" /></>,
  pencil: <path d="M4 20h4L19 9l-4-4L4 16zM14 6l4 4" />,
  more: <><circle cx="12" cy="5" r="1.6" /><circle cx="12" cy="12" r="1.6" /><circle cx="12" cy="19" r="1.6" /></>,
  arrow: <path d="M5 12h14M13 6l6 6-6 6" />,
  alert: <><circle cx="12" cy="12" r="9" /><path d="M12 7.5v5.5M12 16.5v.01" /></>,
  search: <><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></>,
  plus: <path d="M12 5v14M5 12h14" />,
  bars: <path d="M5 6v12M8 6v12M11 6v12M14 6v12M17 6v12" />,
};
const Icon = ({ n, size = 22 }) => <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{I[n]}</svg>;

const round3 = (n) => Math.round(Number(n) * 1000) / 1000;

const visualPercent = new Intl.NumberFormat('id-ID', { style:'percent', maximumFractionDigits:1 });
const ocrLabel = { loading:'Menyiapkan', reading:'Membaca', ready:'Siap', unavailable:'Tidak tersedia' };
const stageLabel = {
  idle:'Belum dimulai', loading:'Memuat', processing:'Memproses', indexing:'Memproses indeks',
  reading:'Membaca', searching:'Mencocokkan', ready:'Siap', active:'Aktif', running:'Berjalan', paused:'Dijeda',
  live:'Aktif', preview:'Aktif', unavailable:'Tidak tersedia', unsupported:'Tidak didukung', disabled:'Nonaktif', error:'Gagal',
  legacy:'Pencocokan visual ringan (tanpa model)', fallback:'Mode cadangan visual ringan (tanpa model)',
};
const stageText = (value, fallback) => typeof value==='string' && value.trim() ? stageLabel[value]||value : fallback;
const visualReason = {
  no_candidate:'Belum ada kandidat', no_vector:'Vektor belum tersedia; opsi manual', index_incomplete:'Indeks foto belum lengkap',
  ocr_unconfirmed:'Teks pembeda belum pasti', uncalibrated:'Belum dikalibrasi untuk tambah otomatis',
  margin_or_score:'Selisih atau skor belum cukup', pending_frames:'Perlu konfirmasi antarbingkai',
};
const stageTime = ms => Number.isFinite(ms)&&ms>=0 ? ' · '+angka(Math.round(ms))+' ms' : '';

export function VisualAudit({ diagnostics, lastRead, preview, paused, products=[] }) {
  const stats=diagnostics||{};
  const indexed=Number(stats.indexed)||0;
  const total=Number(stats.totalRefs)||0;
  const frames=Number(stats.frames??stats.processed)||0;
  const ranked=(Array.isArray(stats.rawTop)?stats.rawTop:[]).filter(row=>Number.isFinite(row?.similarity)).slice(0,5);
  const frameStatus=!preview?'Kamera belum siap':paused?'Pemindaian dijeda':stats.frame?'Gambar terbaca':'Menunggu gambar yang jelas';
  const referenceStatus=stats.totalRefs==null?'Foto: menyiapkan':'Foto: '+angka(indexed)+'/'+angka(total);
  return <details className={css.visualAudit}>
    <summary>
      <span className={css.visualAuditMain}><Icon n="scan" size={16}/>
        <span><strong>{frameStatus}</strong><small>{referenceStatus} · Teks: {ocrLabel[stats.ocrState]?.toLowerCase()||'menunggu'}</small></span>
      </span>
      <span className={css.visualAuditAction}>Lihat skor <Icon n="down" size={14}/></span>
    </summary>
    <div className={css.visualAuditDetail}>
      <dl className={css.visualStages}>
        <div><dt>Kamera</dt><dd>{stageText(stats.camera,preview?'Aktif':'Belum siap')}{stats.crop==='object'?' · area produk':stats.crop==='guide'?' · kotak panduan':''}</dd></div>
        <div><dt>Model / inferensi</dt><dd>{stageText(stats.model,'Belum ada status model')}{stageTime(stats.inferenceMs)}{Number.isFinite(stats.inferences)?' · '+angka(stats.inferences)+' inferensi selesai':''}</dd></div>
        <div><dt>Deteksi objek</dt><dd>{stats.crop==='object'?'Area objek ditemukan':stats.crop==='guide'?'Memakai kotak panduan':'Belum dimulai'}{stageTime(stats.detectorMs)}</dd></div>
        <div><dt>Baca teks (OCR)</dt><dd>{ocrLabel[stats.ocrState]||'Belum dimulai'}{stageTime(stats.ocrMs)}</dd></div>
        <div><dt>{stats.localPilot?'Indeks foto di iPhone':'Indeks foto'}</dt><dd>{stats.totalRefs==null?'Belum tersedia':angka(indexed)+' dari '+angka(total)}{stageTime(stats.indexMs)}{stats.missingPhotos>0?' · '+angka(stats.missingPhotos)+' produk tanpa foto':''}{stats.canIndex===false&&total>indexed?' · perlu akses stok untuk indeks':''}</dd></div>
        <div><dt>Pencarian vektor</dt><dd>{stageText(stats.vectorState,'Belum dimulai')}{stageTime(stats.searchMs)}</dd></div>
        <div><dt>Gambar diproses</dt><dd>{angka(frames)}</dd></div>
        {stats.decision?.reason&&<div><dt>Keputusan</dt><dd>{visualReason[stats.decision.reason]}
          {Number.isFinite(stats.decision.margin)?' · selisih '+visualPercent.format(stats.decision.margin):''}</dd></div>}
      </dl>
      {typeof stats.failure==='string'&&stats.failure.trim()&&<p className={css.visualFailure}><strong>Kendala:</strong> {stats.failure}</p>}
      <p><strong>Kemiripan visual mentah</strong> sebelum filter teks dan aturan pencocokan. Skor ini bukan tingkat akurasi.</p>
      {ranked.length>0 ? <ol aria-label="Skor kemiripan visual sebelum filter">{ranked.map((row,index)=><li key={row.productId||index}>
        <span>{row.name||products.find(p=>p.id===row.productId)?.name||'Produk tanpa nama'}
          {row.reference==='legacy'?' (cadangan ringan)':row.reference==='confirmed'?' (referensi koreksi)':''}</span>
        <strong>{visualPercent.format(row.similarity)}</strong>
      </li>)}</ol>:<p>Skor akan tampil setelah foto acuan dan gambar kamera bisa dibandingkan.</p>}
      <small>{lastRead ? 'Tulisan terbaca: “'+lastRead+'”' : 'Belum ada tulisan yang terbaca.'}</small>
    </div>
  </details>;
}

export default function KasirScanScreen({ kos, products, thumbs = {}, cart, unitsFor, priceOf, lookup, onAdd, previewAdd, onLine, onRemove, onClose, onOpenCart,
  canRegister = false, cats = [], onLinkBarcode, onCreateProduct, onFillPrice = null, initialMode='barcode',
  recentKeys, onRemember, summary, onVoice, onManualSearch, onVisualChange, localPilot=false }) {
  const [mode,setMode]=useState(initialMode==='visual'?'visual':'barcode');
  const modeRef=useRef(mode);
  modeRef.current=mode;
  const [visualChoices,setVisualChoices]=useState(null);
  const [visualProblem,setVisualProblem]=useState('');
  const [visualTips,setVisualTips]=useState(true);
  const [reg, setReg] = useState(null); // { code, start } — daftarkan barcode belum terdaftar
  const [video, setVideo] = useState(null);
  const [facing, setFacing] = useState('environment');
  const [attempt, setAttempt] = useState(0);
  const [big, setBig] = useState(false);
  const [found, setFound] = useState(null); // { product, unit, code, added } | { unknown: code, reason }
  const [qtyInput, setQty] = useState('1');
  const qty = round3(String(qtyInput).replace(',', '.'));
  const [unitName, setUnitName] = useState('');
  const [price, setPrice] = useState(null); // string saat diubah manual
  const [editPrice, setEditPrice] = useState(false);
  const [recent, setRecent] = useState([]); // kunci baris keranjang, terbaru di depan
  const [menu, setMenu] = useState(null);
  const [opts, setOpts] = useState(false);
  const [soundTest, setSoundTest] = useState(null);
  const [typed, setTyped] = useState('');
  const [auto, setAuto] = useState(() => { try { return localStorage.getItem(AUTO_KEY) === '1'; } catch { return false; } });
  const [mounted, setMounted] = useState(false);
  const [cameraGate] = useState(createCameraBarcodeGate);
  const scanRef = useRef(null);
  const guideRef = useRef(null);
  const pendingCommitted = useRef(null);
  const paused = useRef(false);
  const refreshing = useRef(false);
  const closed = useRef(false);
  const [reloadBusy, setReloadBusy] = useState(false);
  const [fill, setFill] = useState({ value: '', busy: false, error: '' }); // isi harga kosong dari layar pindai
  paused.current = opts || editPrice || Boolean(reg) || found?.reason === 'katalog';

  useEffect(() => {
    setMounted(true);
    closed.current = false;
    // Bip tidak boleh "kadang hilang": jalur suara dijaga hidup selama layar pindai terbuka,
    // dan setiap ketukan di layar ini membangunkan suara lagi (iPhone menahan suara setelah kamera/panggilan).
    const release = holdScanAudio();
    const wake = () => prepareScanSound();
    window.addEventListener('pointerdown', wake, true);
    return () => { closed.current = true; release(); window.removeEventListener('pointerdown', wake, true); };
  }, []);

  useEffect(() => {
    const wedge = createWedge((code) => scanRef.current?.(code));
    const onKey = (event) => {
      if (closed.current || modeRef.current!=='barcode' || paused.current || isTypingTarget(event.target) || event.isComposing || event.repeat) {
        wedge.reset();
        return;
      }
      prepareScanSound(); // ketikan alat scan = interaksi pengguna → suara boleh dibangunkan
      if (wedge({ key: event.key, time: event.timeStamp, ctrl: event.ctrlKey, alt: event.altKey, meta: event.metaKey })) event.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('blur', wedge.reset);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('blur', wedge.reset);
    };
  }, []);

  function show(code) {
    commitPending(); // barang sebelumnya yang belum ditekan + Keranjang ikut ditumpuk, tidak hilang
    const hit = lookup(code);
    if (!hit?.product) {
      playScanError();
      setFound({ unknown: code, reason: hit?.reason || 'kode' });
      return;
    }
    const units = unitsFor(hit.product);
    const unit = hit.unit || units[0];
    if (!unit || !(priceOf(unit) > 0)) {
      playScanError();
      setFill({ value: '', busy: false, error: '' });
      setFound({ unknown: code, reason: 'harga', product: hit.product, unit });
      return;
    }
    playScanSuccess();
    setQty(1);
    setUnitName(unit.name);
    setPrice(null);
    setEditPrice(false);
    if (auto) {
      const key = onAdd(hit.product, unit, 1, null);
      remember(key);
      setFound({ product: hit.product, unit, code, added: true });
    } else {
      setFound({ product: hit.product, unit, code, added: false });
    }
  }

  scanRef.current = show;
  const { camera, preview, zoom, setZoomLevel, torch, toggleTorch } = useBarcodeCamera({
    video, format: 'linear', attempt, facing, paused, guideRef, decode:mode==='barcode',
    onFrame: (code) => isTypingTarget(document.activeElement) ? false : cameraGate(code),
    onCode: code=>{if (modeRef.current==='barcode') show(code);},
  });
  const visual=useLiveVisualProduct({
    enabled:mode==='visual',cameraReady:preview,cameraMessage:camera.message,video,products,thumbs,scope:kos?.id,guideRef,paused,localPilot,
    onDetect:result=>{
      if (closed.current || modeRef.current!=='visual' || paused.current) return;
      if (result.kind==='certain' && result.choices?.[0]?.product) presentVisual(result.choices[0].product,'certain');
      else if (result.kind==='suggestions' && result.choices?.length) setVisualChoices(result.choices);
      else if(result.kind==='none') setVisualChoices(null);
    },
  });

  function switchMode(next) {
    if (next===mode) return;
    if (mode==='barcode') commitPending();
    visual.clear?.();
    setVisualChoices(null); setVisualProblem(''); setFound(null); setMenu(null); setPrice(null); setEditPrice(false);
    if (next==='voice') {
      closed.current=true;
      onVoice?.();
      return;
    }
    modeRef.current=next;
    setMode(next);
  }

  function presentVisual(hit,source) {
    const actual=products.find(p=>p.id===hit.id);
    if (!actual) return;
    setVisualChoices(null);setVisualProblem('');setQty(1);setPrice(null);setEditPrice(false);
    const options=unitsFor(actual).filter(u=>priceOf(u)>0);
    const base=options.filter(u=>Number(u.qty)===1);
    const picked=base.find(u=>String(u.name).toLowerCase()===String(actual.base_unit).toLowerCase()) || (base.length===1?base[0]:null);
    const option=picked||options[0];
    if (!option) {setFound(null);setVisualProblem('Harga jual '+actual.name+' belum tersedia. Belum masuk keranjang.');return;}
    setUnitName(option.name);
    if (!picked) {
      setFound({product:actual,unit:option,code:actual.sku,visual:true,source,added:false});
      setVisualProblem('Pilih satuan jual lalu ketuk + Keranjang. Kemasan belum otomatis dihitung.');
      return;
    }
    const changed=onVisualChange?.({action:'add',product:actual,unit:picked,qty:1});
    setFound({product:actual,unit:picked,code:actual.sku,visual:true,source,added:Boolean(changed?.ok)});
    if (!changed?.ok) {setVisualProblem(changed?.message || 'Belum masuk keranjang.');return;}
    remember(changed.key);
    if (changed.warning) setVisualProblem(changed.warning);
    playScanSuccess();
  }

  function adjustVisual(action,extras={}) {
    if (!product || !unit) return false;
    const result=onVisualChange?.({action,product,unit,line:visualLine,...extras});
    if (!result?.ok) {setVisualProblem(result?.message || 'Keranjang tidak berubah.');return false;}
    setVisualProblem(result.warning||'');
    if (!result.line) {setFound(null); return true;}
    const next=units.find(u=>u.name===result.line.unit)||unit;
    setUnitName(next.name);
    setFound(current=>current&&({...current,unit:next,added:true}));
    remember(result.key);
    if (action==='add') playScanSuccess();
    return true;
  }

  function remember(key) {
    if (!key) return;
    if (onRemember) onRemember(key);
    else setRecent((list) => [key, ...list.filter((k) => k !== key)].slice(0, 30));
  }

  const product = found?.product && !found.unknown ? found.product : null;
  const units = useMemo(() => (product ? unitsFor(product) : []), [product, unitsFor]);
  const unit = units.find((u) => u.name === unitName) || found?.unit || null;
  const visualLine=found?.visual&&found.added&&unit ? cart.find(c=>c.key===product.id+'|'+unit.name) : null;
  const latestQty=visualLine?Number(visualLine.qty):qty;
  const autoPrice = visualLine ? Number(visualLine.price) : unit ? priceOf(unit) : 0;
  const enteredPrice = price !== null ? parseRp(price) : 0;
  const manualPrice = enteredPrice > 0 ? enteredPrice : null;
  const shownPrice = manualPrice ?? autoPrice;
  const priceOverride = manualPrice !== autoPrice ? manualPrice : null;
  const available = product ? Number(product.stock || 0) - Number(product.reserved || 0) - Number(product.held || 0) : 0;
  const stockInUnit = unit ? round3(available / Number(unit.qty || 1)) : 0;
  const content = unit && Number(unit.qty) > 1 ? `Isi: ${angka(unit.qty)} ${product?.base_unit || ''}` : null;

  // Barang di kartu yang belum masuk keranjang → masukkan dengan jumlah/satuan/harga yang sedang dipilih.
  function commitPending() {
    if (!product || !unit || found?.visual || found?.added || pendingCommitted.current === found || !(qty > 0) || !(shownPrice > 0)) return;
    pendingCommitted.current = found;
    const key = onAdd(product, unit, qty, priceOverride);
    remember(key);
    return key;
  }
  function leave(go) {
    const key = commitPending();
    closed.current = true;
    go(Boolean(key || cart.length));
  }

  function addFound() {
    if (found?.visual) {
      prepareScanSound();
      if (!found.added) adjustVisual('add',{qty,price:priceOverride||undefined});
      else adjustVisual('add',{qty:1});
      setPrice(null);setEditPrice(false);
      return;
    }
    if (!product || !unit || !(qty > 0) || !(shownPrice > 0)) return;
    prepareScanSound();
    if (!found.added) commitPending();
    else remember(onAdd(product, unit, qty, priceOverride));
    playScanSuccess();
    setFound((f) => f && { ...f, added: true, saved: false });
    setQty(1);
    setPrice(null);
    setEditPrice(false);
  }

  // Barcode baru tersimpan (dihubungkan / barang baru) → tutup lembar, kamera aktif lagi; masuk keranjang bila dipilih.
  function registered({ product: p, unit: u, add, refresh }, code = reg?.code) {
    setReg(null);
    cameraGate(code); // barcode yang masih di depan kamera tidak terbaca dua kali
    if (!p || !u) { setFound({ unknown: code, reason: 'katalog', refresh, add }); return; }
    setQty(1); setUnitName(u.name); setPrice(null); setEditPrice(false);
    if (!(priceOf(u) > 0)) { playScanError(); setFound({ unknown: code, reason: 'harga', product: p, unit: u, registered: true }); return; }
    playScanSuccess();
    if (add) { remember(onAdd(p, u, 1, null)); setFound({ product: p, unit: u, code, added: true }); }
    else setFound({ product: p, unit: u, code, added: true, saved: true });
  }

  // Isi harga eceran yang masih kosong → katalog dimuat ulang, barang masuk keranjang, kamera aktif lagi.
  async function submitFill(event) {
    event.preventDefault();
    const target = found;
    const value = Number(fill.value.replace(/\D/g, ''));
    if (!target?.product || !target.unit || !(value > 0) || fill.busy) return;
    setFill((f) => ({ ...f, busy: true, error: '' }));
    try {
      const hit = await onFillPrice(target.product, target.unit.name, value);
      if (closed.current) return;
      setFill({ value: '', busy: false, error: '' });
      registered({ ...hit, add: true }, target.unknown);
    } catch (e) {
      setFill((f) => ({ ...f, busy: false, error: e?.message || 'Harga belum tersimpan. Coba lagi.' }));
    }
  }

  async function reloadRegistered() {
    if (refreshing.current) return;
    refreshing.current = true;
    setReloadBusy(true);
    try {
      const hit = await found.refresh();
      if (!closed.current) registered({ ...hit, add: found.add }, found.unknown);
    } finally {
      refreshing.current = false;
      if (!closed.current) setReloadBusy(false);
    }
  }

  const lines = (recentKeys || recent).map((key) => cart.find((c) => c.key === key)).filter(Boolean);
  // Pratinjau memakai harga keranjang yang sama, termasuk harga berdasarkan jumlah.
  const previewCart = product && unit && !found?.visual && !found?.added && qty > 0 && shownPrice > 0
    ? previewAdd(product, unit, qty, priceOverride)
    : cart;
  const itemCount = mode==='visual'?previewCart.reduce((n,line)=>n+Number(line.qty),0):previewCart.length;
  const subtotal = mode==='visual'&&summary ? summary.total : previewCart.reduce((sum, line) => sum + Number(line.qty) * Number(line.price), 0);
  const scanLabel=mode==='visual'?'Smart Scan':'Pindai Barcode';
  const cameraHint=mode==='visual'&&preview ? visual.error||visual.status||'Arahkan kamera ke depan kemasan' : camera.message;
  const logo = logoUrl(kos?.profile?.logo_path);

  const screen = (
    <div className={css.screen} data-scan-screen data-keyboard-screen role="dialog" aria-modal="true" aria-label={"Kasir · "+scanLabel}>
      <header className={css.head}>
        <button type="button" className={css.back} onClick={() => leave(onClose)} aria-label="Kembali ke Kasir"><Icon n="back" size={26} /></button>
        {logo ? <img className={css.logo} src={logo} alt="" /> : <span className={css.logo + ' ' + css.logoText}>{(kos?.name || 'P').slice(0, 1)}</span>}
        <div className={css.title}><b>{kos?.name || 'Kasir'}</b><small>{localPilot?'Uji saja · tanpa transaksi':'Kasir · '+scanLabel}</small></div>
        <div className={css.tools}>
          <button type="button" onClick={toggleTorch} disabled={!torch.supported} aria-pressed={torch.on}
            title={torch.supported ? 'Senter' : 'Senter tidak didukung kamera/browser ini'}><Icon n="flash" /><span>Flash</span></button>
          <button type="button" onClick={() => setFacing((f) => (f === 'environment' ? 'user' : 'environment'))}><Icon n="swap" /><span>Ganti</span></button>
          <button type="button" onClick={() => setOpts(true)}><Icon n="gear" /><span>Opsi</span></button>
        </div>
      </header>

      <nav className={css.scanModes} aria-label="Mode pemindai">
        {[['barcode','bars','Barcode'],['visual','scan','Visual'],['voice','mic','Voice']].filter(([k])=>k!=='voice'||onVoice).map(([k,icon,label])=>(
          <button key={k} type="button" aria-pressed={mode===k} onClick={()=>switchMode(k)}><Icon n={icon} size={20}/>{label}</button>
        ))}
      </nav>
      <div className={css.cam + (mode==='visual' ? ' '+css.visualCam : '') + (big ? ' ' + css.camBig : '')}>
        <video ref={setVideo} muted autoPlay playsInline aria-label="Pratinjau kamera" />
        {preview && <div ref={guideRef} className={css.frame+(mode==='visual'?' '+css.visualFrame:'')} aria-hidden="true"><i /><i /><i /><i />{mode==='barcode'&&<span className={css.laser} />}</div>}
        <div className={css.side}>
          {zoom && <>
            <button type="button" aria-pressed={zoom.value >= 1.9} onClick={() => setZoomLevel(2)}>2×</button>
            <button type="button" aria-pressed={zoom.value < 1.9} onClick={() => setZoomLevel(zoom.min)}>1×</button>
          </>}
          <button type="button" onClick={() => setBig((b) => !b)} aria-label={big ? 'Perkecil kamera' : 'Perbesar kamera'}><Icon n={big ? 'shrink' : 'expand'} /></button>
        </div>
        <div className={css.hint + (camera.mode === 'error' ? ' ' + css.hintBad : '')} role="status">
          <Icon n={camera.mode === 'error' ? 'alert' : 'scan'} size={20} /><span>{cameraHint}</span>
          {camera.mode === 'error' && <>
            <button type="button" onClick={() => setAttempt((n) => n + 1)}>Coba lagi</button>
            <button type="button" onClick={() => mode==='visual'?onManualSearch?.():setOpts(true)}>{mode==='visual'?'Cari barang':'Ketik kode'}</button>
          </>}
        </div>
      </div>

      <div className={css.body}>
        {mode==='visual'&&<VisualAudit diagnostics={visual.diagnostics} lastRead={visual.lastRead} preview={preview} paused={Boolean(opts||reg||editPrice)} products={products} />}
        {mode==='visual'&&visualProblem&&<p className={css.visualEvidence} role="status">{visualProblem}</p>}
        {mode==='visual'&&visualChoices&&<KasirVisualChoices choices={visualChoices} thumbs={thumbs} unitsFor={unitsFor} priceOf={priceOf}
          onPick={p=>{const chosen=visual.confirm(p.id);if(chosen) presentVisual(chosen,'selected');else {setVisualChoices(null);setVisualProblem('Saran sudah berubah. Arahkan kamera ke kemasan lagi.');}}}
          onDismiss={()=>{visual.clear?.();setVisualChoices(null);}} />}
        {mode==='visual'&&!found&&!visualChoices&&<div className={css.card + ' ' + css.empty}>
          <b>Belum ada produk dikenali</b>
          <span>Arahkan bagian depan satu kemasan ke kotak hijau. Tahan sejenak di tempat terang.</span>
          <button type="button" onClick={()=>switchMode('barcode')}>Gunakan barcode</button>
          {onManualSearch&&<button type="button" onClick={onManualSearch}>Cari produk manual</button>}
        </div>}
        {mode==='barcode'&&!found && <div className={css.card + ' ' + css.empty}>
          <b>Belum ada barang terpindai</b>
          <span>Masukkan seluruh barcode ke kotak hijau. Jika kecil, gunakan 2× bila tersedia. {auto ? 'Barang langsung masuk keranjang.' : 'Barang tertumpuk otomatis saat Anda memindai barang berikutnya atau menekan Selesai. Ubah jumlah/satuan dulu bila perlu.'}</span>
        </div>}

        {found?.unknown && found.reason === 'harga' && <div className={css.card + ' ' + css.bad} role="alert">
          <Icon n="alert" />
          <div>
            <b>{`Harga ${found.unit?.name || ''} ${found.product?.name || ''} belum diisi`}</b>
            <span>{found.registered ? 'Barcode sudah tersimpan. ' : ''}{onFillPrice && found.product && found.unit ? 'Isi harga jualnya di sini agar bisa langsung dijual.' : 'Isi harga jualnya di Barang & stok agar bisa dijual.'}</span>
            {onFillPrice && found.product && found.unit && <form className={css.fill} onSubmit={submitFill}>
              <label>
                <small>Harga jual per {found.unit.name}</small>
                <span className={css.fillBox}><i>Rp</i><input inputMode="numeric" enterKeyHint="done" autoComplete="off" aria-label={`Harga jual per ${found.unit.name}`}
                  placeholder="0" value={fill.value} disabled={fill.busy}
                  onChange={(e) => { const digits = e.target.value.replace(/\D/g, '').slice(0, 12); setFill({ value: digits ? Number(digits).toLocaleString('id-ID') : '', busy: false, error: '' }); }} /></span>
              </label>
              <button type="submit" disabled={fill.busy || !fill.value}>{fill.busy ? 'Menyimpan…' : 'Simpan & Tambahkan'}</button>
              {fill.error && <em role="alert">{fill.error}</em>}
              <small>Harga eceran tersimpan di Barang &amp; stok. Harga grosir tetap diatur di sana.</small>
            </form>}
          </div>
        </div>}

        {found?.unknown && ['duplikat', 'katalog'].includes(found.reason) && <div className={css.card + ' ' + css.bad} role="alert">
          <Icon n="alert" />
          <div>
            <b>{found.reason === 'duplikat' ? 'Barcode dipakai lebih dari satu satuan' : 'Barcode sudah tersimpan'}</b>
            <span>{found.reason === 'duplikat' ? 'Periksa barcode di Barang & stok sebelum menjual barang ini.' : 'Muat ulang katalog untuk melanjutkan tanpa mendaftarkan ulang barcode.'}</span>
            {found.reason === 'katalog' && <button type="button" disabled={reloadBusy} onClick={reloadRegistered}>{reloadBusy ? 'Memuat…' : 'Muat ulang katalog'}</button>}
          </div>
        </div>}

        {found?.unknown && found.reason === 'kode' && <section className={css.card + ' ' + css.missing} role="alert" aria-label="Barcode tidak ditemukan">
          <div className={css.missTop}>
            <span className={css.missIcon} aria-hidden="true"><Icon n="bars" size={30} /><i>?</i></span>
            <div>
              <b>Barcode tidak ditemukan</b>
              <span className={css.code}>Kode: {found.unknown}</span>
              <small>Barcode ini belum terdaftar di {kos?.name || 'bisnis ini'}.</small>
            </div>
          </div>
          {canRegister ? <>
            <div className={css.missActs}>
              <button type="button" className={css.missFind} onClick={() => setReg({ code: found.unknown, start: 'link' })}>
                <b><Icon n="search" size={20} /> Cari Produk yang Mirip</b><small>Cocokkan dengan produk yang sudah ada</small>
              </button>
              <button type="button" className={css.missAdd} onClick={() => setReg({ code: found.unknown, start: 'pick' })}>
                <b><Icon n="plus" size={20} /> Tambahkan Barcode ini ke Produk</b><small>Daftarkan ke produk baru atau yang sudah ada</small>
              </button>
            </div>
            <button type="button" className={css.missSkip} onClick={() => setFound(null)}>Abaikan &amp; pindai lagi</button>
          </> : <small className={css.missNote}>Hanya pemilik atau karyawan dengan akses Barang &amp; stok yang bisa mendaftarkan barcode. Periksa kodenya atau pindai barang lain.</small>}
        </section>}

        {product && unit && <section className={css.card} aria-label="Produk ditemukan">
          <div className={css.top}>
            <div className={css.thumb}>{thumbs[product.id] ? <ListThumb path={thumbs[product.id]} size={68} radius={12} /> : <Icon n="box" size={30} />}</div>
            <div className={css.info}>
              <span className={css.ok}><span className={css.okDot}><Icon n="check" size={14} /></span>{found.saved ? 'Barcode tersimpan' : found.added ? 'Masuk keranjang' : 'Produk ditemukan'}{!found.added&&!found.visual && <small className={css.next}>masuk otomatis saat pindai berikutnya</small>}</span>
              <h2>{product.name}</h2>
              {found.visual&&<small className={css.visualEvidence}>{found.source==='certain'?'Terdeteksi lewat visual dan teks kemasan':'Dipilih dari saran Visual'}</small>}
              {found.code&&<span className={css.code}>Kode: {found.code}</span>}
              <div className={css.chips}><span className={css.chipGreen}>{unit.name}</span>{content && <span className={css.chip}>{content}</span>}</div>
            </div>
          </div>
          <div className={css.priceRow}>
            <div>
              <small>Harga Jual</small>
              {editPrice
                ? <input className={css.priceInput} inputMode="numeric" autoFocus value={price ?? String(autoPrice)}
                    onChange={(e) => setPrice(e.target.value)} onBlur={() => {if(visualLine&&manualPrice){adjustVisual('price',{price:manualPrice});setPrice(null);}setEditPrice(false);}}
                    onKeyDown={(e) => { if(e.key==='Enter') e.currentTarget.blur(); }} aria-label="Harga jual manual" />
                : <button type="button" className={css.price} onClick={() => setEditPrice(true)} aria-label="Ubah harga">
                    <b>{rp(shownPrice)}</b><span>/ {unit.name}</span><Icon n="pencil" size={20} />
                  </button>}
              {manualPrice !== null && manualPrice !== autoPrice && <em>Harga manual · tidak ikut promo</em>}
            </div>
            <div className={css.stock}>
              <small>Stok</small>
              <span className={stockInUnit <= 0 ? css.stockBad : ''}><Icon n="box" size={22} /><b>{angka(Math.max(0, Math.floor(stockInUnit * 1000) / 1000))}</b> {unit.name}</span>
            </div>
          </div>
          <div className={css.actions}>
            <label className={css.qty}><span className={css.lbl}>Jumlah</span>
              <span className={css.stepper}>
                <button type="button" onClick={() => visualLine?adjustVisual('set-qty',{qty:Math.max(0,round3(latestQty-1))}):setQty(Math.max(1,round3((qty||1)-1)))} aria-label="Kurangi jumlah">−</button>
                {visualLine ? <input readOnly value={latestQty} aria-label="Jumlah di keranjang"/> : <input inputMode="decimal" value={qtyInput} onChange={(e) => { if (/^\d*(?:[.,]\d{0,3})?$/.test(e.target.value)) setQty(e.target.value); }} onBlur={() => { if (!(qty > 0)) setQty(1); }} aria-label="Jumlah" />}
                <button type="button" className={css.plus} onClick={() => visualLine?adjustVisual('set-qty',{qty:round3(latestQty+1)}):setQty(round3((qty||0)+1))} aria-label="Tambah jumlah">+</button>
              </span>
            </label>
            <label className={css.unit}><span className={css.lbl}>Satuan</span>
              <span className={css.select}><Icon n="box" size={20} />
                <select value={unit.name} onChange={(e) => { const target=units.find(u=>u.name===e.target.value); if(visualLine&&target) adjustVisual('unit',{unit:target}); else setUnitName(e.target.value); setPrice(null); }} aria-label="Satuan">
                  {units.filter((u) => u.name === unit.name || priceOf(u) > 0).map((u) => <option key={u.name} value={u.name}>{u.name}</option>)}
                </select>
              </span>
            </label>
            <button type="button" className={css.add} disabled={!(shownPrice > 0) || !(qty > 0)} onClick={addFound}><Icon n="cart" size={18} /> {found.added && !found.saved ? '+ Lagi' : '+ Keranjang'}</button>
          </div>
        </section>}

        <div className={css.recentHead}>
          <b>{mode==='visual'?'Terakhir Terdeteksi':'Terakhir dipindai'} <span>({lines.length})</span></b>
          <button type="button" onClick={() => leave(onOpenCart)}>Lihat Keranjang <Icon n="arrow" size={18} /></button>
        </div>
        {lines.length ? <ul className={css.recent}>
          {lines.map((c) => <li key={c.key}>
            <span className={css.rThumb}>{thumbs[c.product_id] ? <ListThumb path={thumbs[c.product_id]} size={40} radius={8} /> : <Icon n="box" size={20} />}</span>
            <span className={css.rName}><b>{c.name}</b><small>{angka(c.qty)} {c.unit} × {rp(c.price)} = {rp(Number(c.qty) * Number(c.price))}</small></span>
            <b className={css.rTotal}>{rp(Number(c.qty) * Number(c.price))}</b>
            <span className={css.rQty}>{angka(c.qty)} {c.unit}</span>
            <span className={css.rMore}>
              <button type="button" aria-label={`Atur ${c.name}`} aria-expanded={menu === c.key} onClick={() => setMenu(menu === c.key ? null : c.key)}><Icon n="more" /></button>
              {menu === c.key && <span className={css.menu} role="menu">
                <button type="button" role="menuitem" onClick={() => onLine(c.key, { qty: round3(c.qty + 1) })}>Tambah 1</button>
                <button type="button" role="menuitem" onClick={() => (c.qty <= 1 ? onRemove(c.key) : onLine(c.key, { qty: round3(c.qty - 1) }))}>Kurangi 1</button>
                <button type="button" role="menuitem" className={css.danger} onClick={() => { onRemove(c.key); setMenu(null); }}>Hapus</button>
              </span>}
            </span>
          </li>)}
        </ul> : <p className={css.none}>Barang yang dipindai dari layar ini muncul di sini.</p>}
        {mode==='visual'&&visualTips&&<aside className={css.visualTips}><div><b>Tips Smart Scan</b><small>Gunakan bagian depan kemasan dan pencahayaan yang baik. Angkat produk dari kamera sebelum memindai ulang.</small></div><button type="button" aria-label="Tutup tips" onClick={()=>setVisualTips(false)}>×</button></aside>}
      </div>

      <footer className={css.foot}>
        <div className={css.sum}>
          <span className={css.count}><Icon n="cart" size={24} /> {itemCount} item</span>
          <span className={css.total}><small>{mode==='visual'&&(summary?.estimated||summary?.pending)?'Estimasi Total':'Total Belanja'}</small><b>{rp(subtotal)}</b></span>
        </div>
        <button type="button" className={css.done} onClick={() => leave(mode==='visual' ? onOpenCart : onClose)}><Icon n="check" size={26} /> {localPilot?'Tutup Uji':mode==='visual'?'Selesaikan':'Selesai'}</button>
      </footer>

      {reg && <KasirBarcodeRegister code={reg.code} start={reg.start} kosName={kos?.name || 'bisnis ini'} products={products} unitsFor={unitsFor}
        thumbs={thumbs} cats={cats} priceOf={priceOf} onLink={onLinkBarcode} onCreate={onCreateProduct}
        onDone={registered} onCancel={() => { cameraGate(reg.code); setReg(null); setFound(null); }} />}

      {opts && <div className={css.optsWrap} onClick={(e) => { if (e.target === e.currentTarget) setOpts(false); }}>
        <div className={css.opts} role="dialog" aria-label="Opsi pemindai">
          <b>Opsi pemindai</b>
          {mode==='visual'&&<small className={css.note}>Mode Visual menambah barang hanya saat cocok kuat atau saat Bapak memilih hasil. Kamera tidak menyimpan foto.</small>}
          {mode==='barcode'&&<label className={css.toggle}>
            <input type="checkbox" checked={auto} onChange={(e) => { setAuto(e.target.checked); try { localStorage.setItem(AUTO_KEY, e.target.checked ? '1' : '0'); } catch { /* perangkat menolak penyimpanan */ } }} />
            <span><b>Langsung masuk keranjang</b><small>Barang yang terpindai langsung ditambah 1 tanpa menekan + Keranjang.</small></span>
          </label>}
          <form className={css.manual} onSubmit={(e) => { e.preventDefault(); if (typed.trim()) { if(mode==='visual') switchMode('barcode'); show(typed.trim()); setTyped(''); setOpts(false); } }}>
            <label>Ketik kode barcode
              <input value={typed} onChange={(e) => setTyped(e.target.value)} autoCapitalize="none" autoCorrect="off" spellCheck={false} autoComplete="off" enterKeyHint="done" placeholder="Masukkan kode" />
            </label>
            <button type="submit" disabled={!typed.trim()}>Cari kode</button>
          </form>
          <button type="button" className={css.close} disabled={soundTest === 'testing'} onClick={async () => {
            setSoundTest('testing');
            setSoundTest(await playScanSuccess() ? 'played' : 'blocked');
          }}>Tes bip</button>
          <small className={css.note} role="status">
            {soundTest === 'testing' ? 'Mencoba memutar bip…'
              : soundTest === 'blocked' ? 'Browser belum bisa memutar bip. Ketuk Tes bip lagi.'
              : 'Jika bip tidak terdengar, periksa volume media, mode senyap, dan perangkat audio Bluetooth.'}
          </small>
          <button type="button" className={css.close} onClick={() => setOpts(false)}>Tutup</button>
        </div>
      </div>}
    </div>
  );
  return mounted ? createPortal(screen, document.body) : null;
}
