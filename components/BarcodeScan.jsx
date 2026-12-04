'use client';

import { useEffect, useRef, useState } from 'react';
import SmartDetailSheet from './SmartDetailSheet';
import { playScanError, playScanSuccess, prepareScanSound } from '@/lib/scan-sound';
import { createBarcodeReader, loadFallbackDecoder, openBarcodeCamera, previewBarcodeCamera, readBarcodePhoto, stopCamera } from '@/lib/barcode-scanner.mjs';
import styles from './barcode-scan.module.css';

const NO_READ_MS = 8000;
const READ_INTERVAL_MS = 160;
const SAME_CODE_MS = 2500;

// codes="product": kode barang (barcode garis EAN/UPC/Code 128) — kamera tajam, fokus terus, area pindai di tengah.
// continuous: pemindai tetap terbuka setelah kode diterima (Kasir: pindai beberapa barang tanpa membuka kamera lagi).
export function ScanButton({ onCode, label = 'Pindai', icon = '📷', className = 'sm', productUnit, codes, continuous = false }) {
  const [open, setOpen] = useState(false);
  return <>
    <button type="button" className={className} onClick={() => { prepareScanSound(); setOpen(true); }} aria-label="Pindai barcode atau ketik kodenya">{icon} {label}</button>
    {open && <Scanner onClose={() => setOpen(false)} onCode={onCode} productUnit={productUnit} product={Boolean(productUnit) || codes === 'product'} continuous={continuous} />}
  </>;
}

function cameraMessage(error) {
  const name = error?.name;
  if (['NotAllowedError', 'SecurityError'].includes(name)) {
    return 'Izin kamera belum diberikan. Di Safari iPhone, buka menu halaman → Pengaturan Situs Web → Kamera, lalu izinkan akses dan coba lagi.';
  }
  if (name === 'NotSupportedError') return 'Kamera tidak tersedia di browser ini. Ketik kode atau gunakan scanner Bluetooth/USB.';
  if (name === 'NotFoundError') return 'Kamera tidak ditemukan. Ketik kode atau gunakan scanner Bluetooth/USB.';
  if (name === 'NotReadableError') return 'Kamera tidak bisa dipakai. Tutup aplikasi atau tab lain yang memakai kamera, lalu coba lagi.';
  return 'Tampilan kamera tidak bisa dimulai. Coba buka kamera lagi atau ketik kode di bawah.';
}

function Scanner({ onCode, onClose, productUnit, product, continuous }) {
  const [video, setVideo] = useState(null);
  const switchDecoder = useRef(null);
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
  const [zoom, setZoom] = useState(null);
  const trackRef = useRef(null);
  const [camera, setCamera] = useState({ mode: 'loading', message: 'Membuka kamera…' });
  const [preview, setPreview] = useState(false);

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

  useEffect(() => {
    if (!video) return;
    const controller = new AbortController();
    const { signal } = controller;
    const element = video;
    let stream;
    let timer;
    let reader;
    let lastNativeRead;
    let track;

    function release() {
      controller.abort();
      clearTimeout(timer);
      switchDecoder.current = null;
      track?.removeEventListener('ended', ended);
      trackRef.current = null;
      stopCamera(stream);
      if (element.srcObject === stream) element.srcObject = null;
      stream = null;
    }

    function fail(message) {
      if (signal.aborted) return;
      release();
      setPreview(false);
      setCamera({ mode: 'error', message });
    }

    function ended() {
      fail('Koneksi kamera terputus. Coba buka kamera lagi atau ketik kode di bawah.');
    }

    async function tick() {
      if (signal.aborted) return;
      try {
        if (!busy.current && !readingPhoto.current && element.readyState >= 2 && element.videoWidth > 0) {
          if (reader.usingNative && Date.now() - lastNativeRead >= NO_READ_MS) await reader.useFallback();
          const code = await reader.read(element);
          if (signal.aborted) return;
          if (code && !readingPhoto.current) {
            lastNativeRead = Date.now();
            await handleLatest.current(code, 'camera');
          }
        }
      } catch {
        fail('Pemindai cadangan gagal membaca kamera. Coba lagi atau ketik kode di bawah.');
      }
      if (!signal.aborted) timer = setTimeout(tick, READ_INTERVAL_MS);
    }

    async function start() {
      setPreview(false);
      setCamera({ mode: 'loading', message: 'Membuka kamera…' });
      try {
        stream = await openBarcodeCamera(navigator.mediaDevices, signal, { detailed: true });
        if (signal.aborted) { stopCamera(stream); return; }
        track = stream.getVideoTracks()[0];
        track?.addEventListener('ended', ended);
        trackRef.current = track || null;
        const caps = track?.getCapabilities?.() || {};
        if (caps.focusMode?.includes('continuous')) {
          track.applyConstraints({ advanced: [{ focusMode: 'continuous' }] }).catch(() => {});
        }
        // HP dengan beberapa lensa sering tidak bisa fokus dari dekat: perbesar 2× agar barcode bisa dipindai dari jarak ±20 cm.
        const zoomRange = caps.zoom && caps.zoom.max >= 1.5 ? { min: caps.zoom.min || 1, max: Math.min(caps.zoom.max, 3) } : null;
        setZoom(zoomRange ? { ...zoomRange, value: track.getSettings?.().zoom || zoomRange.min } : null);
        await previewBarcodeCamera(element, stream, signal);
        if (signal.aborted) return;
        setPreview(true);
      } catch (error) {
        fail(cameraMessage(error));
        return;
      }

      try {
        reader = await createBarcodeReader({
          Detector: window.BarcodeDetector,
          loadFallback: () => loadFallbackDecoder({ format }),
          format,
          onFallback: (state) => {
            if (signal.aborted) return;
            setCamera(state === 'loading'
              ? { mode: 'loading', message: 'Menyiapkan pemindai cadangan…' }
              : { mode: 'fallback', message: 'Pemindai cadangan aktif. Arahkan kamera ke barcode.' });
          },
        });
        if (signal.aborted) return;
        if (reader.usingNative) setCamera({ mode: 'native', message: 'Arahkan kamera ke barcode sampai terlihat jelas.' });
        lastNativeRead = Date.now();
        switchDecoder.current = () => {
          reader.useFallback().catch(() => fail('Pemindai cadangan gagal dimuat. Coba lagi atau ketik kode di bawah.'));
        };
        tick();
      } catch {
        fail('Pemindai cadangan gagal dimuat. Periksa koneksi atau ketik kode di bawah.');
      }
    }

    start();
    return release;
  }, [attempt, format, video]);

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
        {preview && <span className={format === 'linear' ? styles.frame : styles.guide} aria-hidden="true" />}
        {preview && zoom && <button type="button" className={styles.zoom} aria-pressed={zoom.value > zoom.min}
          onClick={() => {
            const next = zoom.value > zoom.min ? zoom.min : Math.min(2, zoom.max);
            trackRef.current?.applyConstraints({ advanced: [{ zoom: next }] })
              .then(() => setZoom((z) => z && { ...z, value: next })).catch(() => {});
          }}>{zoom.value > zoom.min ? '1×' : '2×'}</button>}
      </div>
      <div className={camera.mode === 'error' ? 'notice bad' : 'small muted'} role="status">{camera.message}</div>
      {product && format === 'linear' && <p className="small muted" style={{ margin: 0 }}>Penuhi kotak dengan barcode garis (jarak ±15–20 cm). Bila buram, jauhkan sedikit{zoom ? ' atau tekan 2×' : ''}. Miringkan sedikit jika ada pantulan.</p>}
      {added && <div className="notice good" role="status">✓ {added.n} kode diterima · terakhir <b>{added.label || added.code}</b>. Arahkan ke barang berikutnya, atau tekan Selesai. Barang yang sama: jauhkan kamera sebentar lalu pindai lagi, atau tambah jumlahnya di keranjang.</div>}
      {camera.mode === 'native' && <button type="button" className="sm ghost" onClick={() => switchDecoder.current?.()}>Pakai pemindai cadangan</button>}
      {camera.mode === 'error' && <button type="button" className="sm ghost" onClick={() => setAttempt((value) => value + 1)}>Coba kamera lagi</button>}
      {unknown && <div className="notice" role="status"><b>{unknown}</b> belum terdaftar. Periksa kodenya atau daftarkan melalui Barang &amp; stok.</div>}
      {submitError && <div className="notice bad" role="alert">{submitError}</div>}
      {productUnit && <label className={styles.photo}>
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
