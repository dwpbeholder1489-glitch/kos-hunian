'use client';

// SATU mesin kamera pemindai untuk semua layar (lembar Pindai barcode & layar pindai Kasir):
// buka kamera, fokus terus, zoom, senter, ganti kamera, baca barcode (BarcodeDetector → ZXing cadangan).
import { useEffect, useRef, useState } from 'react';
import { barcodePreviewFrames, createBarcodeReader, loadFallbackDecoder, openBarcodeCamera, previewBarcodeCamera, stopCamera } from '@/lib/barcode-scanner.mjs';

const NO_READ_MS = 8000;
const GUIDED_NO_READ_MS = 1200;
const READ_INTERVAL_MS = 160;

export function cameraMessage(error) {
  const name = error?.name;
  if (['NotAllowedError', 'SecurityError'].includes(name)) {
    return 'Izin kamera belum diberikan. Di Safari iPhone, buka menu halaman → Pengaturan Situs Web → Kamera, lalu izinkan akses dan coba lagi.';
  }
  if (name === 'NotSupportedError') return 'Kamera tidak tersedia di browser ini. Ketik kode atau gunakan scanner Bluetooth/USB.';
  if (name === 'NotFoundError') return 'Kamera tidak ditemukan. Ketik kode atau gunakan scanner Bluetooth/USB.';
  if (name === 'NotReadableError') return 'Kamera tidak bisa dipakai. Tutup aplikasi atau tab lain yang memakai kamera, lalu coba lagi.';
  return 'Tampilan kamera tidak bisa dimulai. Coba buka kamera lagi atau ketik kode di bawah.';
}

// onCode(code) boleh async; selama berjalan pembacaan berhenti. paused = ref boolean (mis. sedang membaca foto).
export function useBarcodeCamera({ video, format, onCode, onFrame, paused, guideRef, facing = 'environment', attempt = 0 }) {
  const [camera, setCamera] = useState({ mode: 'loading', message: 'Membuka kamera…' });
  const [preview, setPreview] = useState(false);
  const [zoom, setZoom] = useState(null);
  const [torch, setTorch] = useState({ supported: false, on: false });
  const trackRef = useRef(null);
  const switchDecoder = useRef(null);
  const busy = useRef(false);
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
    let timer;
    let reader;
    let lastNativeRead;
    const waitForDecode = guideRef ? GUIDED_NO_READ_MS : NO_READ_MS;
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
        if (!busy.current && !paused?.current && element.readyState >= 2 && element.videoWidth > 0) {
          if (reader.usingNative && Date.now() - lastNativeRead >= waitForDecode) await reader.useFallback();
          const code = await reader.read(element);
          if (signal.aborted) return;
          const accepted = paused?.current ? false : frameRef.current?.(code);
          if (code) {
            if (!guideRef || accepted !== false) lastNativeRead = Date.now();
            if (accepted !== false) {
              busy.current = true;
              try { await codeRef.current?.(code); } finally { busy.current = false; }
            }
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
      setTorch({ supported: false, on: false });
      try {
        stream = await openBarcodeCamera(navigator.mediaDevices, signal, { detailed: true, facing });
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
        setTorch({ supported: Boolean(caps.torch), on: false });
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
          loadFallback: () => loadFallbackDecoder({
            format,
            getScanFrames: guideRef ? (source, width, height) => {
              const guide = guideRef.current;
              return guide && barcodePreviewFrames(width, height, source.getBoundingClientRect(), guide.getBoundingClientRect());
            } : undefined,
          }),
          format,
          onFallback: (state) => {
            if (signal.aborted) return;
            setCamera(state === 'loading'
              ? { mode: 'loading', message: 'Menyiapkan pemindai cadangan…' }
              : { mode: 'fallback', message: 'Arahkan kamera ke barcode produk' });
          },
        });
        if (signal.aborted) return;
        if (reader.usingNative) setCamera({ mode: 'native', message: 'Arahkan kamera ke barcode produk' });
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
  }, [attempt, format, video, facing, paused, guideRef]);

  const setZoomLevel = (next) => {
    if (!zoom) return;
    const value = Math.min(Math.max(next, zoom.min), zoom.max);
    trackRef.current?.applyConstraints({ advanced: [{ zoom: value }] })
      .then(() => setZoom((z) => z && { ...z, value })).catch(() => {});
  };
  const toggleTorch = () => {
    if (!torch.supported) return;
    const on = !torch.on;
    trackRef.current?.applyConstraints({ advanced: [{ torch: on }] })
      .then(() => setTorch((t) => ({ ...t, on }))).catch(() => {});
  };
  return { camera, preview, zoom, setZoomLevel, torch, toggleTorch, useFallback: () => switchDecoder.current?.() };
}
