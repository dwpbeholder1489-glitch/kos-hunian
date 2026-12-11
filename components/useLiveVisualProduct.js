'use client';

import { useEffect, useRef, useState } from 'react';
import { createLiveTextReader } from '@/lib/product-photo-ocr';
import { buildVisualSignature, visualDistance } from '@/lib/kasir-visual-match.mjs';
import { createVisualReviewGate, createVisualSessionGate, liveVisualCrop, liveVisualFrameMarker } from '@/lib/kasir-visual-session.mjs';
import { inspectVisualFrame, rankVisualFrame } from '@/lib/kasir-visual-hybrid.mjs';
import { catalogReferences, framePixels, indexReference, openVisualWorker, readVisualIndex, saveVisualIndex, searchVisualIndex } from '@/lib/kasir-visual-index';

const FRAME_DELAY = 320;
const MANIFEST_INTERVAL = 30000;
const REVIEW_AGE = 20000;
const activeProduct = p => p?.id && p.active !== false && p.active !== 0 && p.is_active !== false;
const qualityHints = {
  dark:'Tambah pencahayaan atau nyalakan senter.',
  glare:'Miringkan kemasan sedikit agar pantulan berkurang.',
  low_detail:'Dekatkan kemasan dan tahan kamera hingga fokus.',
};

export default function useLiveVisualProduct({ enabled, video, products, scope, account, catalogVersion, guideRef, paused, onDetect, refreshCatalog }) {
  const [status, setStatus] = useState('');
  const [lastRead, setLastRead] = useState(null);
  const [diagnostics, setDiagnostics] = useState({});
  const [attempt, setAttempt] = useState(0);
  const latest = useRef({});
  latest.current = { enabled, scope, account, products, paused, onDetect, catalogVersion, refreshCatalog };
  const runtime = useRef(null);

  function confirm(productId) {
    const state = runtime.current;
    const candidate = state?.pending;
    if (!candidate || !latest.current.enabled || latest.current.scope !== state.scope
        || latest.current.account !== state.account || Date.now() - candidate.at > REVIEW_AGE) return null;
    const choice = candidate.choices.find(item => item.productId === productId);
    const product = choice && (latest.current.products || []).find(p => p.id === productId && activeProduct(p));
    if (!product) return null;
    // Only keep an exemplar when the existing photo and independently read
    // identity agree with the choice. A learned exemplar cannot seed itself.
    if (candidate.vector && candidate.coverageComplete && choice.textStrong && choice.visualScore >= .84 && candidate.quality.box) {
      const photos = [...state.entries.values()].filter(entry => entry.productId === productId);
      const fingerprint = photos.map(entry => entry.id + ':' + entry.path + ':' + entry.version).sort().join('|');
      if (fingerprint) {
        state.learned.set(productId, { productId, vector:candidate.vector, fingerprint });
        if (state.learned.size > 36) state.learned.delete(state.learned.keys().next().value);
        state.persist();
      }
    }
    state.gate.lock(productId, candidate.signature);
    state.pending = null;
    return product;
  }

  function clear() {
    const state = runtime.current;
    if (!state) return;
    state.dismissed = state.pending?.signature;
    state.pending = null;
    state.gate.clearStreak();
    state.review.reset();
  }

  useEffect(() => {
    setStatus('');
    setLastRead(null);
    setDiagnostics({});
    if (!enabled || !video || !scope || !account) return;
    const controller = new AbortController();
    const { signal } = controller;
    const state = {
      scope, account, entries:new Map(), learned:new Map(), pending:null, dismissed:null,
      gate:createVisualSessionGate(visualDistance), review:createVisualReviewGate(),
    };
    runtime.current = state;
    const canvas = document.createElement('canvas');
    const small = document.createElement('canvas');
    small.width = small.height = 96;
    const context = canvas.getContext('2d');
    const sampleContext = small.getContext('2d', { willReadFrequently:true });
    const active = () => !signal.aborted && latest.current.enabled && latest.current.scope === scope && latest.current.account === account;
    const publish = patch => { if (active()) setDiagnostics(old => ({ ...old, ...patch })); };
    const fail = (stage, error) => {
      if (!active()) return;
      const detail = { stage, message:String(error?.message || error).slice(0, 350) };
      setDiagnostics(old => ({ ...old, errors:[...(old.errors || []), detail].slice(-12) }));
    };
    if (!context || !sampleContext) {
      fail('frame', 'Canvas tidak tersedia');
      setStatus('Bingkai kamera tidak dapat diproses.');
      return () => { controller.abort(); runtime.current = null; };
    }

    let timer, reader, encode, marker, lastFrameAt, frameCount = 0, rawEncode;
    let ocrReads = 0;
    let recent = [];
    let sourceProducts, candidates = [], ids = new Set();
    let download = null;
    let modelStatus = 'loading', ocrStatus = 'loading', catalogStatus = 'loading';
    let manifest = [], signature = null, queue = [], failedRefs = new Set(), manifestAt = 0, syncedVersion;
    let stored = {};
    let saved = Promise.resolve();
    let dirty = false;
    let lastFlush = 0;
    state.persist = () => {
      if (!active() || catalogStatus !== 'ready') return;
      const snapshot = [...state.entries, ...[...state.learned].map(([id, entry]) => ['learned:' + id, entry])];
      saved = saved.then(() => active() && saveVisualIndex(account, scope, snapshot)).catch(error => fail('cache_write', error));
      dirty = false;
      lastFlush = Date.now();
    };

    const cached = readVisualIndex(account, scope).then(entries => { stored = entries; })
      .catch(error => fail('cache_read', error));
    try {
      rawEncode = openVisualWorker(signal, percent => {
        if (!active() || percent === download) return;
        download = percent;
        publish({ downloadPercent:percent });
        if (percent < 100) setStatus('Mengunduh model visual (' + percent + '%)…');
      });
      rawEncode().then(() => { if (active()) { encode = rawEncode; modelStatus = 'ready'; publish({ model:modelStatus }); } })
        .catch(error => { modelStatus = 'error'; fail('model_load',error); publish({ model:modelStatus }); });
    } catch (error) { modelStatus = 'error'; fail('model_load',error); }
    let readerExpired = false;
    const ocrInit = setTimeout(() => {
      readerExpired = true; ocrStatus = 'error';
      fail('ocr_load', 'Waktu pemuatan OCR habis'); publish({ ocr:ocrStatus });
    }, 25000);
    createLiveTextReader({ signal }).then(result => {
      if (!active() || readerExpired) { result.terminate(); return; }
      reader = result; ocrStatus = 'ready'; publish({ ocr:ocrStatus });
    }).catch(error => { ocrStatus = 'error'; fail('ocr_load',error); publish({ ocr:ocrStatus }); })
      .finally(() => clearTimeout(ocrInit));
    publish({ model:modelStatus, ocr:ocrStatus, catalog:catalogStatus });
    setStatus('Menyiapkan pengenalan kemasan…');

    async function syncCatalog() {
      const version = latest.current.catalogVersion;
      const refreshProducts = manifestAt && version === syncedVersion;
      manifestAt = Date.now();
      if (refreshProducts) Promise.resolve().then(() => latest.current.refreshCatalog?.())
        .catch(error => fail('catalog_products', error));
      try {
        const refs = await catalogReferences(scope, signal);
        await cached;
        if (!active()) return;
        manifest = refs;
        catalogStatus = 'ready';
        syncedVersion = version;
        if (failedRefs.size) signature = null;
        failedRefs.clear();
      } catch (error) {
        catalogStatus = 'error';
        syncedVersion = version;
        fail('catalog_network', error);
      }
    }

    function reconcile(ids) {
      const next = manifest.filter(ref => ids.has(ref.productId));
      const tag = next.map(ref => [ref.id,ref.productId,ref.path,ref.version].join(':')).join('|');
      if (tag === signature) return;
      signature = tag;
      recent = [];
      const older = state.entries;
      state.entries = new Map();
      queue = [];
      const photoTags = new Map();
      const byProduct = new Map();
      for (const ref of next) {
        const entry = older.get(ref.id) || stored[ref.id];
        if (!photoTags.has(ref.productId)) photoTags.set(ref.productId, []);
        photoTags.get(ref.productId).push(ref.id + ':' + ref.path + ':' + ref.version);
        if (entry?.path === ref.path && entry.version === ref.version && entry.productId === ref.productId && validStored(entry.vector)) {
          state.entries.set(ref.id, entry);
        } else if (!failedRefs.has(ref.id)) {
          if (!byProduct.has(ref.productId)) byProduct.set(ref.productId, []);
          byProduct.get(ref.productId).push(ref);
        }
      }
      // Give each product a searchable reference before processing extra views.
      while (byProduct.size) for (const [id, refs] of byProduct) {
        queue.push(refs.shift());
        if (!refs.length) byProduct.delete(id);
      }
      for (const [id, tags] of photoTags) {
        const exemplar = state.learned.get(id) || stored['learned:' + id];
        if (exemplar?.productId === id && exemplar.fingerprint === tags.sort().join('|') && validStored(exemplar.vector)) {
          state.learned.set(id, exemplar);
        } else state.learned.delete(id);
      }
      for (const id of state.learned.keys()) if (!photoTags.has(id)) state.learned.delete(id);
      if (next.length !== older.size || [...older].some(([id,entry]) => state.entries.get(id) !== entry)) dirty = true;
    }

    function later(delay = FRAME_DELAY) { if (active()) timer = setTimeout(loop, delay); }

    async function indexNext(priority = []) {
      let reference;
      if (encode && catalogStatus === 'ready') {
        const preferred = priority.find(id => queue.some(ref => ref.productId === id));
        const index = preferred ? queue.findIndex(ref => ref.productId === preferred) : 0;
        [reference] = queue.splice(index, 1);
      }
      if (reference) {
        try {
          const entry = await indexReference(reference, stored[reference.id], encode, signal);
          if (active()) { state.entries.set(reference.id, entry); dirty = true; }
        } catch (error) {
          failedRefs.add(reference.id);
          if (error?.cause === 'catalog_storage') fail('catalog_storage', error);
          else if (active()) {
            encode = null;
            modelStatus = 'error';
            fail('catalog_embedding', error);
            publish({ model:modelStatus });
          }
        }
      }
      if (dirty && (!queue.length || Date.now() - lastFlush > 5000)) state.persist();
    }

    async function loop() {
      if (!active()) return;
      if (document.visibilityState === 'hidden') { later(500); return; }
      if (paused.current || video.readyState < 2 || !video.videoWidth) {
        await indexNext();
        later(250);
        return;
      }
      const nextMarker = liveVisualFrameMarker(video);
      if (nextMarker == null || nextMarker === marker) {
        if (lastFrameAt && performance.now() - lastFrameAt > 2500) {
          publish({ failure:'frame_stalled' });
          setStatus('Bingkai kamera berhenti. Coba buka kembali kamera.');
        }
        later(200);
        return;
      }
      marker = nextMarker;
      const started = performance.now();
      const frameRate = lastFrameAt ? +(1000 / (started - lastFrameAt)).toFixed(2) : null;
      lastFrameAt = started;
      try {
        if (sourceProducts !== latest.current.products) {
          sourceProducts = latest.current.products;
          candidates = (sourceProducts || []).filter(activeProduct);
          ids = new Set(candidates.map(p => p.id));
        }
        // Fetch the manifest independently so a slow catalogue cannot stop OCR.
        if ((!manifestAt || Date.now() - manifestAt >= MANIFEST_INTERVAL || syncedVersion !== latest.current.catalogVersion)
            && !syncing) {
          syncing = syncCatalog().finally(() => { syncing = null; });
        }
        if (catalogStatus === 'ready') reconcile(ids);

        const roi = liveVisualCrop(video.videoWidth, video.videoHeight, video.getBoundingClientRect(), guideRef.current?.getBoundingClientRect());
        if (!roi) { publish({ failure:'invalid_roi' }); later(); return; }
        const downscale = Math.min(1, 960 / Math.max(roi.width, roi.height));
        canvas.width = Math.round(roi.width * downscale);
        canvas.height = Math.round(roi.height * downscale);
        context.drawImage(video, roi.x, roi.y, roi.width, roi.height, 0, 0, canvas.width, canvas.height);
        sampleContext.drawImage(canvas, 0, 0, small.width, small.height);
        const sample = sampleContext.getImageData(0, 0, small.width, small.height);
        const quality = inspectVisualFrame(sample);
        const frameSignature = buildVisualSignature(sample);
        const bounded = quality.box;
        const useCrop = bounded && frameCount % 3 !== 0;
        const x = useCrop ? Math.floor(bounded.x * canvas.width) : 0;
        const y = useCrop ? Math.floor(bounded.y * canvas.height) : 0;
        const box = { x, y,
          width:useCrop ? Math.min(canvas.width - x, Math.ceil(bounded.width * canvas.width)) : canvas.width,
          height:useCrop ? Math.min(canvas.height - y, Math.ceil(bounded.height * canvas.height)) : canvas.height,
        };
        let vector = null;
        let text = '';
        let inference = quality.reason ? 'quality_rejected' : 'waiting';
        if (!quality.reason) {
          const tasks = [];
          if (encode && state.entries.size) {
            tasks.push((async () => {
              try { vector = await encode(framePixels(canvas, box)); inference = 'ready'; }
              catch (error) { inference = 'error'; fail('frame_embedding',error); encode = null; modelStatus = 'error'; }
            })());
          }
          if (reader) {
            tasks.push((async () => {
              let deadline;
              try {
                text = await Promise.race([reader.read(canvas, box), new Promise((_, reject) => {
                  deadline = setTimeout(() => reject(new Error('OCR melewati batas waktu')), 5000);
                })]);
                ocrReads++;
              } catch (error) {
                reader.terminate();
                reader = null;
                ocrStatus = 'error';
                fail('ocr_read', error);
              } finally { clearTimeout(deadline); }
            })());
          }
          await Promise.all(tasks);
        }
        if (!active()) return;
        if (paused.current || document.visibilityState === 'hidden') { later(); return; }
        const visual = searchVisualIndex(vector, state.entries, ids);
        const learned = searchVisualIndex(vector, state.learned, ids);
        recent = quality.reason || !frameSignature ? [] : recent.filter(frame =>
          started - frame.at < 4500 && visualDistance(frameSignature, frame.signature) <= .24);
        const result = rankVisualFrame({ products:candidates, text, similarities:visual, learned,
          history:recent.map(frame => frame.scores) });
        if (frameSignature && !quality.reason) {
          recent = [...recent.slice(-1), { at:started, signature:frameSignature, scores:result.frameScores }];
        }
        const accepted = state.gate.evaluate(result, frameSignature, marker);
        const ready = state.review.allow(result, false, marker) || result.earlyReview;
        const coverage = new Set([...state.entries.values()].map(entry => entry.productId)).size;
        const withPhotos = manifest.filter(ref => ids.has(ref.productId));
        const coverageComplete = catalogStatus === 'ready' && state.entries.size === withPhotos.length;
        const dismissed = state.dismissed && frameSignature && visualDistance(state.dismissed, frameSignature) <= .24;
        if (!dismissed) state.dismissed = null;
        if (ready && accepted?.choices.length && !dismissed) {
          state.pending = { at:Date.now(), choices:accepted.choices, signature:frameSignature, vector, quality, coverageComplete };
          latest.current.onDetect?.(accepted);
        }
        const lastText = String(text || '').replace(/\s+/g,' ').trim().slice(0,160);
        if (reader || lastText) setLastRead(lastText);
        const failure = quality.reason || (result.kind !== 'none' ? null
          : modelStatus === 'error' ? 'model_unavailable'
          : catalogStatus === 'error' ? 'catalog_unavailable'
          : queue.length ? 'catalog_indexing'
          : !state.entries.size ? 'no_indexed_references' : 'low_match');
        const hint = qualityHints[quality.reason] || (state.pending ? 'Periksa pilihan produk.'
          : modelStatus === 'error' ? 'Model visual gagal dimuat. Pembacaan tulisan tetap tersedia jika OCR aktif.'
          : catalogStatus === 'error' ? 'Foto katalog belum dapat dimuat. Periksa koneksi.'
          : queue.length ? 'Mengindeks foto katalog (' + state.entries.size + '/' + withPhotos.length + ')…'
          : modelStatus === 'loading' ? (download !== null && download < 100 ? 'Mengunduh model visual (' + download + '%)…' : 'Memuat model visual…')
          : 'Arahkan kamera ke bagian depan kemasan.');
        setStatus(hint);
        publish({
          frameRate, frameCount:++frameCount, resolution:video.videoWidth + '×' + video.videoHeight,
          model:modelStatus, catalog:catalogStatus, inference, ocr:ocrStatus, ocrReads, text:lastText,
          detector:bounded ? 'edge_proposal' : 'guide', box, quality,
          vectorSearch:vector ? 'cosine_exact' : 'waiting', latencyMs:Math.round(performance.now() - started),
          coverage:{ products:ids.size, productsWithPhotos:new Set(withPhotos.map(ref=>ref.productId)).size,
            indexedProducts:coverage, refs:withPhotos.length, indexedRefs:state.entries.size, failedRefs:failedRefs.size },
          confidence:result.confidence, margin:result.margin, failure, referencePriority:result.referencePriority,
          top5:result.top.map(({product,visualScore,ocrScore,score}) => ({ id:product.id, name:product.name, visualScore, ocrScore, score })),
        });
        await indexNext(result.referencePriority);
      } catch (error) {
        fail('frame',error);
        setStatus('Bingkai kamera gagal diproses. Geser kamera atau coba lagi.');
      }
      later();
    }
    let syncing;
    later(0);
    return () => {
      controller.abort();
      reader?.terminate();
      clearTimeout(ocrInit);
      clearTimeout(timer);
      if (runtime.current === state) runtime.current = null;
      canvas.width = canvas.height = small.width = small.height = 0;
    };
  }, [enabled, video, scope, account, guideRef, paused, attempt]);

  return { status, lastRead, confirm, clear, diagnostics, retry:() => setAttempt(n => n + 1) };
}

function validStored(vector) {
  if (!(vector instanceof Float32Array) || vector.length !== 512) return false;
  const magnitude = Math.hypot(...vector);
  return Math.abs(magnitude - 1) < .01;
}
