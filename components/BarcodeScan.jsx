'use client';

import { useEffect, useRef, useState } from 'react';
import SmartDetailSheet from './SmartDetailSheet';
import { playScanError, playScanSuccess, prepareScanSound } from '@/lib/scan-sound';
import { readBarcodePhoto } from '@/lib/barcode-scanner.mjs';
import { useBarcodeCamera } from './useBarcodeCamera';
import styles from './barcode-scan.module.css';

const SAME_CODE_MS = 2500;

// codes="product": kode barang (barcode garis EAN/UPC/Code 128) — kamera tajam, fokus terus, area pindai di tengah.
// continuous: pemindai tetap terbuka setelah kode diterima (Kasir: pindai beberapa barang tanpa membuka kamera lagi).
export function ScanButton({ onCode, label = 'Pindai', icon = '📷', className = 'sm', productUnit, codes, continuous = false, disabled = false }) {
  const [open, setOpen] = useState(false);
  return <>
    <button type="button" className={className} disabled={disabled} onClick={() => { prepareScanSound(); setOpen(true); }} aria-label="Pindai barcode atau ketik kodenya">{icon} {label}</button>
    {open && <Scanner onClose={() => setOpen(false)} onCode={onCode} productUnit={productUnit} product={Boolean(productUnit) || codes === 'product'} continuous={continuous} />}
  </>;
}

function Scanner({ onCode, onClose, productUnit, product, continuous }) {
  const [video, setVideo] = useState(null);
  const guideRef = useRef(null);
  const lastCameraCode = useRef({ code: null, at: 0 });
  const busy = useRef(false);
  const readingPhoto = useRef(false);
  const active = useRef(false);
  const [attempt, setAttempt] = useState(0);
  const [typed, setTyped] = useState('');
  const [unknown, setUnknown] = useState(null);
  const [submitError, setSubmitError] = useState(null);
  const [checking, setChecking] = useState(false);
  const [photoPending, setPhotoPending] = useState(false);
  const [format, setFormat] = useState(product ? 'linear' : undefined);
  const [added, setAdded] = useState(null);

  useEffect(() => {
    active.current = true;
    return () => { active.current = false; };
  }, []);

  async function handle(raw, source) {
    const code = String(raw ?? '').trim();
    if (!code || busy.current || !active.current) return;
    if (source === 'camera') {
      const now = Date.now();
      const last = lastCameraCode.current;
      const repeat = last.code === code && now - last.at < SAME_CODE_MS;
      lastCameraCode.current = { code, at: now };
      if (repeat) return;
    }
    busy.current = true;
    setChecking(true);
    setUnknown(null);
    setSubmitError(null);
    try {
      const result = await onCode(code);
      if (!active.current) return;
      if (result === false) {
        if (source !== 'manual') playScanError();
        setUnknown(code);
        if (source !== 'manual') setTyped((value) => value || code);
      } else {
        if (source !== 'manual' && result !== null) playScanSuccess();
        if (continuous && result !== null) {
          setAdded((prev) => ({ code, label: typeof result === 'string' ? result : null, n: (prev?.n || 0) + 1 }));
          if (source === 'manual') setTyped('');
        } else onClose();
      }
    } catch {
      if (active.current) setSubmitError('Kode gagal diproses. Coba lagi atau ketik kodenya.');
    } finally {
      busy.current = false;
      if (active.current) setChecking(false);
    }
  }

  const handleLatest = useRef(handle);
  handleLatest.current = handle;

  async function fromPhoto(event) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || busy.current || readingPhoto.current) return;
    readingPhoto.current = true;
    setPhotoPending(true);
    setSubmitError(null);
    try {
      const code = await readBarcodePhoto(file, format);
      if (!active.current) return;
      if (!code) {
        setSubmitError('Kode di foto belum terbaca. Coba foto lebih dekat, ratakan kemasan, dan hindari pantulan.');
        return;
      }
      await handleLatest.current(code, 'photo');
    } catch {
      if (active.current) setSubmitError('Foto gagal dibuka. Pilih foto lain atau ketik kodenya.');
    } finally {
      readingPhoto.current = false;
      if (active.current) setPhotoPending(false);
    }
  }

  const { camera, preview, zoom, setZoomLevel, torch, toggleTorch, useFallback } = useBarcodeCamera({
    video, format, attempt, paused: readingPhoto, guideRef: format === 'linear' ? guideRef : undefined, previewFit: 'contain',
    onCode: (code) => handleLatest.current(code, 'camera'),
  });

  return (
    <SmartDetailSheet title="Pindai barcode" icon="barcode" onClose={onClose}>
      {product && <div className="row between">
        <span className="small muted">{productUnit ? `Satuan ${productUnit}` : 'Jenis kode'}</span>
        <div className="seg" role="group" aria-label="Jenis kode">
          <button type="button" aria-pressed={format === 'linear'} disabled={photoPending || checking} className={format === 'linear' ? 'on' : ''} onClick={() => setFormat('linear')}>Barcode garis</button>
          <button type="button" aria-pressed={format === 'qr'} disabled={photoPending || checking} className={format === 'qr' ? 'on' : ''} onClick={() => setFormat('qr')}>QR</button>
        </div>
      </div>}
      <div className={styles.preview} hidden={!preview && camera.mode === 'error'}>
        <video ref={setVideo} muted autoPlay playsInline aria-label="Pratinjau kamera" />
        {preview && <span ref={guideRef} className={format === 'linear' ? styles.frame : styles.guide} aria-hidden="true" />}
        {preview && zoom && <button type="button" className={styles.zoom} aria-pressed={zoom.value > zoom.min}
          onClick={() => setZoomLevel(zoom.value > zoom.min ? zoom.min : 2)}>{zoom.value > zoom.min ? '1×' : '2×'}</button>}
      </div>
      {preview && torch.supported && <button type="button" className="sm ghost" aria-pressed={torch.on} onClick={toggleTorch}>{torch.on ? 'Matikan senter' : 'Nyalakan senter'}</button>}
      <div className={camera.mode === 'error' ? 'notice bad' : 'small muted'} role="status">{camera.message}</div>
      {product && format === 'linear' && <p className="small muted" style={{ margin: 0 }}>Masukkan seluruh barcode ke kotak, lalu tahan sebentar. Bila buram, jauhkan sedikit{zoom ? ' atau gunakan 2×' : ''}. Miringkan kemasan jika memantul.</p>}
      {added && <div className="notice good" role="status">✓ {added.n} kode diterima · terakhir <b>{added.label || added.code}</b>. Arahkan ke barang berikutnya, atau tekan Selesai. Barang yang sama: jauhkan kamera sebentar lalu pindai lagi, atau tambah jumlahnya di keranjang.</div>}
      {camera.mode === 'native' && <button type="button" className="sm ghost" onClick={useFallback}>Pakai pemindai cadangan</button>}
      {camera.mode === 'error' && <button type="button" className="sm ghost" onClick={() => setAttempt((value) => value + 1)}>Coba kamera lagi</button>}
      {unknown && <div className="notice" role="status"><b>{unknown}</b> belum terdaftar. Periksa kodenya atau daftarkan melalui Barang &amp; stok.</div>}
      {submitError && <div className="notice bad" role="alert">{submitError}</div>}
      {product && <label className={styles.photo}>
        <span>{photoPending ? 'Membaca foto…' : 'Pindai dari foto'}</span>
        <input type="file" accept="image/*" disabled={photoPending || checking} onChange={fromPhoto} />
      </label>}
      <form className={styles.manual} onSubmit={(event) => {
        event.preventDefault();
        event.stopPropagation();
        handle(typed, 'manual');
      }}>
        <label className="f">Ketik kode barcode
          <input value={typed} onChange={(event) => setTyped(event.target.value)} autoCapitalize="none"
            autoCorrect="off" spellCheck={false} autoComplete="off" enterKeyHint="done" placeholder="Masukkan atau pindai kode" />
        </label>
        <button type="submit" className="primary" disabled={checking || photoPending || !typed.trim()}>{checking ? 'Memeriksa…' : 'Gunakan kode'}</button>
      </form>
      {continuous && <button type="button" className="ghost" onClick={onClose}>Selesai</button>}
    </SmartDetailSheet>
  );
}
