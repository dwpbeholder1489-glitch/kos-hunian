'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import ListThumb from '@/components/media/ListThumb';
import { Sheet } from '@/components/ui';
import { liveSuggestion, matchProductPhoto, normalizePackagingText } from '@/lib/product-photo-match.mjs';
import { createLiveTextReader, readProductPhotoText } from '@/lib/product-photo-ocr';
import { openBarcodeCamera, previewBarcodeCamera, stopCamera } from '@/lib/barcode-scanner.mjs';
import { playScanSuccess, prepareScanSound } from '@/lib/scan-sound';
import { angka, rp } from '@/lib/format';
import styles from './product-photo-scan.module.css';

export default function ProductPhotoButton({ products, onPick, unitsFor, thumbs = {}, className = 'sm', icon, iconOnly = false, purpose = 'stock' }) {
  const [open, setOpen] = useState(false);
  return <>
    <button type="button" className={className} aria-label={iconOnly ? "Pindai foto" : undefined} onClick={() => { prepareScanSound(); setOpen(true); }}>{icon}{!iconOnly && " Pindai foto"}</button>
    {open && <ProductPhotoSheet products={products} thumbs={thumbs} unitsFor={unitsFor} purpose={purpose}
      onPick={onPick} onClose={() => setOpen(false)} />}
  </>;
}

function ProductPhotoSheet({ products, thumbs, unitsFor, purpose, onPick, onClose }) {
  const request = useRef(null);
  const accepted = useRef(false);
  const [photo, setPhoto] = useState(null);
  const [text, setText] = useState('');
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [selectedId, setSelectedId] = useState('');
  const [unitName, setUnitName] = useState('');
  const [finished, setFinished] = useState(false);
  // Kamera langsung: membaca tulisan kemasan terus-menerus; hasil hanya saran, kasir tetap menekan Tambah.
  const [live, setLive] = useState(() => typeof navigator !== 'undefined' && Boolean(navigator.mediaDevices?.getUserMedia));
  const [frames, setFrames] = useState([]);
  const [liveState, setLiveState] = useState({ mode: 'loading', message: 'Membuka kamera…' });
  const [added, setAdded] = useState(null);
  const paused = useRef(false);
  paused.current = Boolean(selectedId) || Boolean(query.trim());

  useEffect(() => () => request.current?.abort(), []);
  useEffect(() => () => { if (photo) URL.revokeObjectURL(photo); }, [photo]);

  const liveResult = useMemo(() => live ? liveSuggestion(frames, products) : null, [live, frames, products]);
  const photoCandidates = useMemo(() => matchProductPhoto(text, products), [text, products]);
  const candidates = liveResult ? liveResult.candidates : photoCandidates;
  const sureId = liveResult?.sure?.id;
  useEffect(() => {
    if (sureId && !selectedId && !query.trim()) select(products.find((product) => product.id === sureId));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sureId]);
  const term = normalizePackagingText(query);
  const manualMatches = term ? products.filter((product) =>
    normalizePackagingText([product.name, product.brand, product.sku, ...(product.packaging_aliases || [])].filter(Boolean).join(' ')).includes(term),
  ).slice(0, 12) : null;
  const choices = manualMatches ? manualMatches.map((product) => ({ product, matched: [] })) : candidates;
  const selected = products.find((product) => product.id === selectedId);
  const units = selected && unitsFor ? unitsFor(selected) : [];
  const unit = units.find((option) => option.name === unitName);

  async function scan(event) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = '';
    if (!file) return;
    setLive(false);
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setPhoto(URL.createObjectURL(file));
    setText('');
    setQuery('');
    setSelectedId('');
    setUnitName('');
    setFinished(false);
    setError('');
    setStatus('Menyiapkan pembaca foto…');
    try {
      const result = await readProductPhotoText(file, {
        signal: controller.signal,
        onProgress: (progress) => { if (!controller.signal.aborted) setStatus(progress); },
      });
      if (!controller.signal.aborted) setText(result);
    } catch {
      if (!controller.signal.aborted) setError('Foto belum bisa dibaca. Coba foto bagian depan yang lebih tajam, atau cari barang dengan nama.');
    } finally {
      if (!controller.signal.aborted) { setStatus(''); setFinished(true); }
    }
  }

  function select(product) {
    if (!product) return;
    setSelectedId(product.id);
    const options = unitsFor?.(product) || [];
    setUnitName(options.length === 1 ? options[0].name : '');
  }

  function confirm() {
    if (!selected || (unitsFor && !unit) || accepted.current) return;
    accepted.current = true;
    prepareScanSound();
    try {
      if (onPick(selected, unit) === false) { accepted.current = false; return; }
      if (candidates.some(({ product }) => product.id === selected.id)) playScanSuccess();
      if (live && purpose === 'cart') {
        // Tetap terbuka untuk barang berikutnya.
        setAdded((prev) => ({ name: selected.name, n: (prev?.n || 0) + 1 }));
        setSelectedId('');
        setUnitName('');
        setQuery('');
        setFrames([]);
        accepted.current = false;
        return;
      }
      onClose();
    } catch {
      accepted.current = false;
      setError('Barang belum berhasil dipilih. Coba lagi.');
    }
  }

  return <Sheet title="Pindai foto produk" onClose={onClose}>
    {live ? <LiveCamera paused={paused} onText={(value) => setFrames((list) => [...list.slice(-2), value])} state={liveState} setState={setLiveState} />
      : <p className="small muted" style={{ margin: 0 }}>Foto bagian depan kemasan. Pastikan merek, varian, dan ukuran terbaca.</p>}
    {live && <p className="small muted" style={{ margin: 0 }}>Hadapkan bagian depan kemasan ke kotak, tahan diam sebentar sampai merek, varian, dan ukuran terbaca. Barang yang dikenali muncul di bawah — periksa, lalu tekan {purpose === 'cart' ? 'Tambah ke keranjang' : 'Buka barang'}.</p>}
    {added && <div className="notice good" role="status">✓ {added.n} barang ditambahkan · terakhir <b>{added.name}</b>. Arahkan ke barang berikutnya, atau tekan Selesai.</div>}
    {!live && typeof navigator !== 'undefined' && navigator.mediaDevices?.getUserMedia && <button type="button" className="sm ghost" onClick={() => { setText(''); setPhoto(null); setFinished(false); setError(''); setSelectedId(''); setLive(true); }}>Pakai kamera langsung</button>}
    <div className="row">
      <label className={styles.file}>Ambil foto<input type="file" accept="image/*" capture="environment" onChange={scan} /></label>
      <label className={styles.file}>Pilih foto<input type="file" accept="image/*" onChange={scan} /></label>
    </div>
    {photo && <img className={styles.preview} src={photo} alt="Foto kemasan yang dipindai" />}
    {status && <p className="small muted" role="status" style={{ margin: 0 }}>{status}</p>}
    {error && <div className="notice bad" role="alert">{error}</div>}
    {live && liveState.mode === 'reading' && !candidates.length && !query.trim() && <span className="small muted" role="status">Belum ada barang yang cocok. Dekatkan kemasan sampai tulisannya jelas.</span>}
    {finished && !status && !error && !candidates.length && <div className="notice" role="status">Belum ada kecocokan di katalog. Coba foto lain atau cari nama barang.</div>}
    <label className="f">Cari barang di katalog
      <input value={query} onChange={(event) => { setQuery(event.target.value); setSelectedId(''); setUnitName(''); }} placeholder="Nama, merek, atau kode barang" />
    </label>
    {!!choices.length && <div className="list" role="group" aria-label={manualMatches ? 'Hasil pencarian katalog' : 'Kemungkinan barang dari foto'}>
      {choices.map(({ product, matched }) => <button type="button" key={product.id} className={`li ${styles.choice}`}
        aria-pressed={product.id === selectedId} onClick={() => select(product)}>
        {thumbs[product.id] && <ListThumb path={thumbs[product.id]} size={40} />}
        <span className="main"><b>{product.name}</b>
          <span className="small muted">{[product.brand, product.sku, product.base_unit].filter(Boolean).join(' · ')}</span>
          {!!matched.length && <span className="small muted">Terbaca {matched.join(', ')}</span>}
        </span>
      </button>)}
    </div>}
    {manualMatches && !choices.length && <span className="small muted">Barang tidak ditemukan.</span>}
    {selected && unitsFor && <label className="f">Satuan {selected.name}
      <select value={unitName} onChange={(event) => setUnitName(event.target.value)}>
        <option value="">Pilih satuan</option>
        {units.map((option) => <option key={option.name} value={option.name}>{option.name}
          {Number(option.qty) > 1 ? ` · isi ${angka(option.qty)} ${selected.base_unit}` : ''}
          {option.displayPrice > 0 ? ` · ${rp(option.displayPrice)}` : ''}</option>)}
      </select>
    </label>}
    {selected && <button type="button" className="primary" disabled={Boolean(unitsFor && !unit)} onClick={confirm}>
      {purpose === 'cart' ? 'Tambah ke keranjang' : 'Buka barang'}
    </button>}
    {selected && live && <button type="button" className="ghost" onClick={() => { setSelectedId(''); setUnitName(''); setFrames([]); }}>Bukan ini, baca lagi</button>}
    {live && purpose === 'cart' && <button type="button" className="ghost" onClick={onClose}>Selesai</button>}
  </Sheet>;
}

const LIVE_REST_MS = 250;

function LiveCamera({ paused, onText, state, setState }) {
  const [video, setVideo] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const textRef = useRef(onText);
  textRef.current = onText;

  useEffect(() => {
    if (!video) return;
    const controller = new AbortController();
    const { signal } = controller;
    let stream;
    let reader;
    let timer;

    async function loop() {
      if (signal.aborted) return;
      try {
        if (!paused.current && video.readyState >= 2) {
          setState((s) => s.mode === 'reading' ? s : { mode: 'reading', message: 'Membaca tulisan kemasan…' });
          const value = await reader.read(video);
          if (signal.aborted) return;
          textRef.current(value);
        }
      } catch {
        if (!signal.aborted) setState({ mode: 'error', message: 'Pembaca tulisan berhenti. Tekan Coba lagi, atau pakai Ambil foto.' });
        return;
      }
      timer = setTimeout(loop, LIVE_REST_MS);
    }

    (async () => {
      setState({ mode: 'loading', message: 'Membuka kamera…' });
      try {
        stream = await openBarcodeCamera(navigator.mediaDevices, signal, { detailed: true });
        const track = stream.getVideoTracks()[0];
        if (track?.getCapabilities?.().focusMode?.includes('continuous')) {
          track.applyConstraints({ advanced: [{ focusMode: 'continuous' }] }).catch(() => {});
        }
        await previewBarcodeCamera(video, stream, signal);
      } catch (error) {
        if (!signal.aborted) setState({ mode: 'error', message: ['NotAllowedError', 'SecurityError'].includes(error?.name)
          ? 'Izin kamera belum diberikan. Di Safari iPhone: menu halaman › Pengaturan Situs Web › Kamera › Izinkan, lalu Coba lagi.'
          : 'Kamera tidak bisa dibuka. Tekan Coba lagi, atau pakai Ambil foto.' });
        return;
      }
      try {
        setState({ mode: 'loading', message: 'Menyiapkan pembaca tulisan… (pertama kali agak lama)' });
        reader = await createLiveTextReader({});
        if (signal.aborted) { reader.terminate(); return; }
        setState({ mode: 'reading', message: 'Membaca tulisan kemasan…' });
        loop();
      } catch {
        if (!signal.aborted) setState({ mode: 'error', message: 'Pembaca tulisan gagal dimuat. Periksa internet lalu Coba lagi, atau pakai Ambil foto.' });
      }
    })();

    return () => {
      controller.abort();
      clearTimeout(timer);
      reader?.terminate();
      stopCamera(stream);
      if (video.srcObject === stream) video.srcObject = null;
    };
  }, [video, attempt, paused, setState]);

  return <>
    <div className={styles.live}>
      <video ref={setVideo} muted autoPlay playsInline aria-label="Pratinjau kamera" />
      <span className={styles.liveBox} aria-hidden="true" />
    </div>
    <div className={state.mode === 'error' ? 'notice bad' : 'small muted'} role="status">{state.message}</div>
    {state.mode === 'error' && <button type="button" className="sm ghost" onClick={() => setAttempt((n) => n + 1)}>Coba lagi</button>}
  </>;
}
