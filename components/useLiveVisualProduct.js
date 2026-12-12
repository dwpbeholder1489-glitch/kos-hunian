'use client';

// Kasir › Visual: kenali kemasan dari kamera TANPA barcode dan tanpa memotret.
// Dua jalur, berjalan bersamaan dan saling melengkapi:
// 1. Model gambar di HP (sidik jari bingkai kamera vs sidik jari foto produk di katalog) — untuk barang berfoto.
// 2. Tulisan kemasan (OCR) dicocokkan dengan NAMA barang di katalog — juga untuk barang yang BELUM punya foto.
//    Jalur ini tetap bekerja selama model gambar masih diunduh, gagal dimuat, atau katalog belum punya foto sama sekali
//    (model gambar tidak diunduh bila tidak ada foto).
// Foto katalog yang belum punya sidik jari dihitung bergiliran di HP ini lalu disimpan ke server (visual_vector_save)
// agar HP lain tinggal memakai. Bingkai kamera TIDAK disimpan atau dikirim ke mana pun.
import { useEffect, useRef, useState } from 'react';
import { createLiveTextReader } from '@/lib/product-photo-ocr';
import { buildVisualSignature, quickOcrRegion, visualDistance } from '@/lib/kasir-visual-match.mjs';
import { createVisualSessionGate, liveVisualCrop, liveVisualFrameMarker } from '@/lib/kasir-visual-session.mjs';
import { createVisualStability, rankVisualCandidates, searchVisualIndex, visualCoverage } from '@/lib/kasir-visual-vectors.mjs';
import { createVectorSaver, encodeReference, framePixels, loadVisualCatalog, openVisualWorker } from '@/lib/kasir-visual-index.js';

const REVIEW_AGE = 20000;
const OCR_EVERY = 3;          // tulisan dibaca tiap bingkai ke-3 bila gambar sudah mengenali barang
const activeProduct = p => p?.id && p.active !== false && p.active !== 0 && p.is_active !== false;

function sampleColors(source, canvas, ctx) {
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  return buildVisualSignature(ctx.getImageData(0, 0, canvas.width, canvas.height));
}

export default function useLiveVisualProduct({ enabled, video, products, scope, account, guideRef, paused, onDetect }) {
  const [status, setStatus] = useState('');
  const [lastRead, setLastRead] = useState(null);
  const [diagnostics, setDiagnostics] = useState({});
  const [coverage, setCoverage] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const latest = useRef(null);
  latest.current = { products, onDetect, enabled, scope, account };
  const runtime = useRef(null);

  function confirm(productId) {
    const state = runtime.current;
    const pending = state?.pending;
    if (!pending || Date.now() - pending.at > REVIEW_AGE || !pending.choices.some(choice => choice.productId === productId)
        || !latest.current.enabled || state.scope !== latest.current.scope || state.account !== latest.current.account) return null;
    const product = latest.current.products.find(p => p.id === productId && activeProduct(p));
    if (!product) return null;
    state.gate.lock(productId, pending.signature);
    state.stability.reset();
    state.pending = null;
    return product;
  }

  function clear() {
    const state = runtime.current;
    if (!state) return;
    state.dismissed = state.pending?.signature;
    state.pending = null;
    state.gate.clearStreak();
    state.stability.reset();
  }

  useEffect(() => {
    setStatus('');
    setLastRead(null);
    setDiagnostics({});
    setCoverage(null);
    if (!enabled || !video || !scope || !account) return;
    const controller = new AbortController();
    const { signal } = controller;
    const state = { scope, account, gate: createVisualSessionGate(visualDistance), stability: createVisualStability(), pending: null, dismissed: null };
    runtime.current = state;
    const active = () => !signal.aborted && latest.current.enabled && latest.current.scope === scope && latest.current.account === account;
    const publish = data => { if (active()) setDiagnostics(previous => ({ ...previous, ...data })); };
    const canvas = document.createElement('canvas');
    const small = document.createElement('canvas');
    small.width = small.height = 64;
    const context = canvas.getContext('2d');
    const colors = small.getContext('2d', { willReadFrequently: true });
    let encode = null, reader = null, catalog = null, refs = [], todo = [], saver = null;
    let timer, marker, lastFrameAt, backfillTurn = false, backfillTick = 0, frameCount = 0, text = '', textRead = 0, visualHit = false, candidates = [], activeIds = new Set(), catalogOf = null;
    let modelState = 'none', readerState = 'loading';
    const later = (delay = 120) => { if (active()) timer = setTimeout(loop, delay); };
    const report = () => { if (catalog) setCoverage(visualCoverage(catalog, refs.filter(ref => ref.vector).length)); };

    function syncProducts() {
      if (catalogOf === latest.current.products) return;
      catalogOf = latest.current.products;
      candidates = (catalogOf || []).filter(activeProduct);
      activeIds = new Set(candidates.map(product => product.id));
    }

    // Satu foto katalog per giliran: tidak menghambat kamera, berlanjut saat kasir sedang memilih saran.
    async function backfillStep() {
      if (!encode) return false;
      const ref = todo.shift();
      if (!ref) return false;
      try {
        ref.vector = await encodeReference(ref, encode, signal);
        saver.add(ref, ref.vector);
      } catch (error) {
        if (signal.aborted) return false;
        ref.failed = true;
        publish({ backfillError: error?.message || String(error) });
      }
      report();
      if (!todo.length) saver.flush();
      return true;
    }

    async function loop() {
      if (!active()) return;
      try {
        const idle = document.visibilityState === 'hidden' || paused.current || video.readyState < 2 || !video.videoWidth;
        const nextMarker = idle ? null : liveVisualFrameMarker(video);
        // Foto katalog yang belum siap dikerjakan bergiliran dengan bingkai kamera (2 foto : 1 bingkai — selama belum lengkap,
        // tebakan gambar belum dipakai dan bingkai kamera hanya untuk membaca tulisan), dan terus saat kamera diam.
        backfillTurn = (backfillTick = (backfillTick + 1) % 3) !== 0;
        if (idle || !nextMarker || marker === nextMarker || (backfillTurn && todo.length)) {
          if (!(await backfillStep())) later(idle ? 220 : 160);
          else later(0);
          return;
        }
        marker = nextMarker;
        const start = performance.now();
        const fps = lastFrameAt ? +(1000 / (start - lastFrameAt)).toFixed(2) : null;
        lastFrameAt = start;
        const box = liveVisualCrop(video.videoWidth, video.videoHeight, video.getBoundingClientRect(), guideRef.current?.getBoundingClientRect());
        if (!box) { later(); return; }
        const scale = Math.min(1, 800 / Math.max(box.width, box.height));
        canvas.width = Math.round(box.width * scale);
        canvas.height = Math.round(box.height * scale);
        context.drawImage(video, box.x, box.y, box.width, box.height, 0, 0, canvas.width, canvas.height);
        const signature = sampleColors(canvas, small, colors);
        const vectorsReady = encode && refs.some(ref => ref.vector);
        const query = vectorsReady ? await encode(framePixels(canvas)) : null;
        // Belum ada foto / model belum siap: tulisan dibaca setiap bingkai. Gambar belum mengenali apa pun: tiap bingkai ke-2.
        // Gambar sudah mengenali: tiap bingkai ke-3 (hanya pelengkap pembeda varian/ukuran).
        const mustRead = state.stability.waitingRead(textRead);
        let fresh = false;
        if (reader && (mustRead || !vectorsReady || frameCount % (visualHit ? OCR_EVERY : 2) === 0)) {
          const { area, profile } = quickOcrRegion(canvas.width, canvas.height, textRead);
          text = await reader.read(canvas, area, { profile }).catch(() => '');
          textRead++;
          fresh = true;
          setLastRead(String(text || '').replace(/\s+/g, ' ').trim().slice(0, 160));
        }
        frameCount++;
        if (!active()) return;
        if (paused.current || document.visibilityState === 'hidden') { later(); return; }
        syncProducts();
        // Sidik jari semua foto katalog sudah ada (foto yang gagal dihitung dilewati)? Belum → tebakan gambar saja tidak ditampilkan.
        const complete = refs.every(ref => ref.vector || ref.failed);
        const result = rankVisualCandidates({ products: candidates, scores: searchVisualIndex(query, refs, activeIds), text, complete });
        visualHit = result.choices.some(choice => choice.visualScore != null && !choice.byName);
        const stable = state.stability.accept(result, reader ? textRead : undefined, fresh);
        const accepted = stable ? state.gate.evaluate({ kind: 'suggestions', choices: result.choices }, signature, marker) : null;
        const dismissed = state.dismissed && signature && visualDistance(state.dismissed, signature) <= .24;
        if (!dismissed) state.dismissed = null;
        if (!dismissed && accepted?.choices?.length) {
          state.pending = { at: Date.now(), choices: accepted.choices, signature };
          latest.current.onDetect?.({ ...accepted, sure: result.sure });
        }
        setStatus(state.pending ? 'Periksa pilihan produk.' : result.choices.length ? 'Tahan sebentar, sedang memastikan barangnya.' : 'Arahkan bagian depan kemasan ke kotak.');
        publish({ engine: 'ready', model: modelState, reader: readerState, frameCount, frameRate: fps, latencyMs: Math.round(performance.now() - start), text: text.slice(0, 160),
          margin: +result.margin.toFixed(3), sure: result.sure,
          top5: result.top.map(row => ({ name: row.product.name, visual: +row.visualScore.toFixed(3), score: +row.score.toFixed(3) })),
          names: result.choices.filter(choice => choice.byName).map(choice => choice.product.name) });
      } catch (error) {
        if (!active()) return;
        publish({ engine: 'error', failure: 'frame', error: error?.message || String(error) });
        setStatus('Pengenal kemasan berhenti. Ketuk Muat ulang pengenalan.');
        return;
      }
      later();
    }

    function fail(message) {
      publish({ engine: 'error', failure: 'load', model: modelState, reader: readerState });
      setStatus(message);
    }

    (async () => {
      if (!context || !colors) { publish({ engine: 'error', failure: 'canvas' }); return; }
      publish({ engine: 'loading' });
      setStatus('Menyiapkan pengenal kemasan…');
      let started = false;
      const start = () => { if (!started && active()) { started = true; later(0); } };
      // Pembaca tulisan: cukup ini saja sudah bisa mengenali barang dari NAMA di katalog.
      const textReader = createLiveTextReader({ signal }).then(result => {
        if (!active()) { result.terminate(); return; }
        reader = result;
        readerState = 'ready';
        start();
      }).catch(() => { readerState = 'error'; publish({ ocr: 'unavailable' }); });
      // Katalog foto; gagal (mis. offline tanpa salinan) = lanjut dengan tulisan saja.
      try {
        catalog = await loadVisualCatalog(scope, account);
      } catch (error) {
        publish({ catalogError: error?.message || String(error) });
        catalog = null;
      }
      if (!active()) return;
      refs = (catalog?.refs || []).map(ref => ({ ...ref }));
      report();
      if (refs.length) {
        // Model gambar hanya diunduh bila ada foto katalog. Selama diunduh, pengenalan lewat nama sudah berjalan.
        modelState = 'loading';
        try {
          const worker = openVisualWorker(signal, percent => {
            if (!active()) return;
            publish({ download: percent });
            if (!reader) setStatus('Mengunduh pengenal kemasan (sekali saja)… ' + percent + '%');
          });
          await worker(null);
          if (!active()) return;
          encode = worker;
          modelState = 'ready';
          // Foto barang yang belum punya sidik jari sama sekali didahulukan, baru foto tambahan.
          const covered = new Set(refs.filter(ref => ref.vector).flatMap(ref => ref.products));
          todo = refs.filter(ref => !ref.vector).sort((a, b) =>
            Number(a.products.some(id => covered.has(id))) - Number(b.products.some(id => covered.has(id))));
          saver = createVectorSaver(scope);
          publish({ refs: refs.length, vectors: refs.length - todo.length });
          start();
        } catch (error) {
          if (!active()) return;
          modelState = 'error';
          publish({ modelError: error?.message || String(error) });
        }
      }
      await textReader;
      if (!active()) return;
      if (!encode && !reader) {
        fail(refs.length
          ? 'Pengenal kemasan belum bisa dimuat. Periksa internet lalu ketuk Muat ulang pengenalan.'
          : 'Pembaca tulisan kemasan belum bisa dimuat. Periksa internet lalu ketuk Muat ulang pengenalan.');
        return;
      }
      publish({ engine: 'ready', model: modelState, reader: readerState });
      if (!started) start();
      setStatus('Arahkan bagian depan kemasan ke kotak.');
    })();

    return () => {
      controller.abort();
      saver?.flush();
      reader?.terminate();
      clearTimeout(timer);
      canvas.width = small.width = 0;
      if (runtime.current === state) runtime.current = null;
    };
  }, [enabled, video, scope, account, guideRef, paused, attempt]);

  return { status, lastRead, diagnostics, coverage, confirm, clear, retry: () => setAttempt(n => n + 1) };
}
