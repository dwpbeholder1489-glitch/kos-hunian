'use client';

// SATU mesin kamera pemindai untuk semua layar (lembar Pindai barcode & layar pindai Kasir):
// buka kamera, fokus terus, zoom, senter, ganti kamera, baca barcode (BarcodeDetector → ZXing cadangan).
import { useEffect, useRef, useState } from 'react';
import { barcodeCameraControls, barcodePreviewFrames, createBarcodeReader, loadFallbackDecoder, openBarcodeCamera, previewBarcodeCamera, stopCamera } from '@/lib/barcode-scanner.mjs';

const NO_READ_MS = 8000;
const PRODUCT_NO_READ_MS = 1200;
const READ_INTERVAL_MS = 160;

export function cameraMessage(error) {
  const name = error?.name;
  if (['NotAllowedError', 'SecurityError'].includes(name)) {
    return 'Izin kamera belum diberikan. Izinkan kamera di pengaturan situs Safari atau Chrome, lalu coba lagi.';
  }
  if (name === 'NotSupportedError') return 'Kamera tidak tersedia di browser ini. Ketik kode atau gunakan scanner Bluetooth/USB.';
  if (name === 'NotFoundError') return 'Kamera tidak ditemukan. Ketik kode atau gunakan scanner Bluetooth/USB.';
  if (name === 'NotReadableError') return 'Kamera tidak bisa dipakai. Tutup aplikasi atau tab lain yang memakai kamera, lalu coba lagi.';
  return 'Tampilan kamera tidak bisa dimulai. Coba buka kamera lagi atau ketik kode di bawah.';
}

// onCode(code) boleh async; selama berjalan pembacaan berhenti. paused = ref boolean (mis. sedang membaca foto).
export function useBarcodeCamera({ video, format, onCode, onFrame, paused, guideRef, previewFit = 'cover', facing = 'environment', attempt = 0, decode = true }) {
  const [camera, setCamera] = useState({ mode: 'loading', message: 'Membuka kamera…' });
  const [connection, setConnection] = useState(null);
  const preview = Boolean(connection && connection.video === video && connection.attempt === attempt && connection.facing === facing);
  const [zoom, setZoom] = useState(null);
  const [torch, setTorch] = useState({ supported: false, on: false });
  const trackRef = useRef(null);
  const controlsRef = useRef(null);
  const switchDecoder = useRef(null);
  const codeRef = useRef(onCode);
  codeRef.current = onCode;
  const frameRef = useRef(onFrame);
  frameRef.current = onFrame;

  useEffect(() => {
    if (!video) return;
    const controller = new AbortController();
    const { signal } = controller;
    const element = video;
    let stream;
    let track;

    function release() {
      controller.abort();
      track?.removeEventListener('ended', ended);
      if (trackRef.current === track) {
        trackRef.current = null;
        controlsRef.current = null;
      }
      stopCamera(stream);
      if (element.srcObject === stream) element.srcObject = null;
      stream = null;
    }
    function fail(message, error) {
      if (signal.aborted) return;
      release();
      setConnection(null);
      setCamera({ mode: 'error', message, error });
    }
    function ended() {
      fail('Koneksi kamera terputus. Coba buka kamera lagi atau ketik kode di bawah.', 'TrackEnded');
    }

    async function start() {
      setConnection(null);
      setCamera({ mode: 'loading', message: 'Membuka kamera…' });
      setTorch({ supported: false, on: false });
      try {
        stream = await openBarcodeCamera(navigator.mediaDevices, signal, { detailed: true, facing });
        if (signal.aborted) { stopCamera(stream); return; }
        track = stream.getVideoTracks()[0];
        track?.addEventListener('ended', ended);
        trackRef.current = track || null;
        const controls = barcodeCameraControls(track);
        controlsRef.current = controls;
        const caps = track?.getCapabilities?.() || {};
        if (caps.focusMode?.includes('continuous')) {
          controls({ focusMode: 'continuous' }).catch(() => {});
        }
        // HP dengan beberapa lensa sering tidak bisa fokus dari dekat: perbesar 2× agar barcode bisa dipindai dari jarak ±20 cm.
        const zoomRange = caps.zoom && caps.zoom.max >= 1.5 ? { min: caps.zoom.min || 1, max: Math.min(caps.zoom.max, 3) } : null;
        setZoom(zoomRange ? { ...zoomRange, value: track.getSettings?.().zoom || zoomRange.min } : null);
        setTorch({ supported: caps.torch === true || (Array.isArray(caps.torch) && caps.torch.includes(true)), on: false });
        await previewBarcodeCamera(element, stream, signal);
        if (signal.aborted) return;
        setConnection({ video: element, attempt, facing, fail });
      } catch (error) {
        fail(cameraMessage(error), error?.name);
        return;
      }
    }

    start();
    return release;
  }, [attempt, video, facing]);

  useEffect(() => {
    if (!preview || !connection) return;
    if (!decode) {
      setCamera({ mode: 'visual', message: 'Arahkan kamera ke kemasan produk' });
      return;
    }
    let stopped = false;
    let readTimer;
    let reader;
    let lastNativeRead;
    let retryFallbackAfter = 0;
    const element = connection.video;
    const waitForDecode = format === 'linear' ? PRODUCT_NO_READ_MS : NO_READ_MS;
    const fail = message => { if (!stopped) connection.fail(message); };

    async function tick() {
      if (stopped) return;
      try {
        if (!paused?.current && element.readyState >= 2 && element.videoWidth > 0) {
          const now = Date.now();
          if (reader.usingNative && now >= retryFallbackAfter && now - lastNativeRead >= waitForDecode) {
            reader.useFallback().catch(() => { retryFallbackAfter = Date.now() + NO_READ_MS; });
          }
          if (stopped) return;
          const code = await reader.read(element);
          if (stopped) return;
          const accepted = paused?.current ? false : frameRef.current?.(code);
          if (code) {
            if (!guideRef || accepted !== false) lastNativeRead = Date.now();
            if (accepted !== false) await codeRef.current?.(code);
          }
        }
      } catch {
        fail('Pemindai cadangan gagal membaca kamera. Coba lagi atau ketik kode di bawah.');
      }
      if (!stopped) readTimer = setTimeout(tick, READ_INTERVAL_MS);
    }

    setCamera({ mode: 'loading', message: 'Menyiapkan pemindai barcode…' });
    (async () => {
      try {
        reader = await createBarcodeReader({
          Detector: window.BarcodeDetector,
          loadFallback: () => loadFallbackDecoder({
            format,
            getScanFrames: guideRef ? (source, width, height) => {
              const guide = guideRef.current;
              return guide && barcodePreviewFrames(width, height, source.getBoundingClientRect(), guide.getBoundingClientRect(), previewFit);
            } : undefined,
          }),
          format,
          onFallback: (state) => {
            if (stopped) return;
            if (state === 'failed') {
              setCamera({ mode: 'native', message: 'Pemindai utama masih aktif. Tahan kamera atau ketik kodenya.' });
            } else if (state === 'ready') {
              setCamera({ mode: 'fallback', message: 'Arahkan kamera ke barcode produk' });
            } else if (!reader) {
              setCamera({ mode: 'loading', message: 'Menyiapkan pemindai cadangan…' });
            }
          },
        });
        if (stopped) return;
        if (reader.usingNative) setCamera({ mode: 'native', message: 'Arahkan kamera ke barcode produk' });
        lastNativeRead = Date.now();
        switchDecoder.current = () => {
          reader.useFallback().catch(() => { retryFallbackAfter = Date.now() + NO_READ_MS; });
        };
        tick();
      } catch {
        fail('Pemindai cadangan gagal dimuat. Periksa koneksi atau ketik kode di bawah.');
      }
    })();
    return () => {
      stopped = true;
      clearTimeout(readTimer);
      switchDecoder.current = null;
    };
  }, [connection, preview, decode, format, paused, guideRef, previewFit]);

  const setZoomLevel = (next) => {
    if (!zoom) return;
    const value = Math.min(Math.max(next, zoom.min), zoom.max);
    const controls = controlsRef.current;
    controls?.({ zoom: value }).then((settings) => {
      if (settings && controlsRef.current === controls) setZoom((z) => z && { ...z, value: settings.zoom ?? value });
    }).catch(() => {});
  };
  const toggleTorch = () => {
    if (!torch.supported) return;
    const on = !torch.on;
    const controls = controlsRef.current;
    controls?.({ torch: on }).then((settings) => {
      if (settings && controlsRef.current === controls) setTorch((t) => ({ ...t, on: settings.torch ?? on }));
    }).catch(() => {});
  };
  return { camera, preview, zoom, setZoomLevel, torch, toggleTorch, useFallback: () => switchDecoder.current?.() };
}
