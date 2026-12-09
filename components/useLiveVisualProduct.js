'use client';

import { useEffect, useRef, useState } from 'react';
import { mediaUrl } from '@/lib/media';
import { createLiveTextReader } from '@/lib/product-photo-ocr';
import { buildVisualSignature, visualDistance, matchLiveVisual } from '@/lib/kasir-visual-match.mjs';
import { createVisualReviewGate, createVisualSessionGate, liveVisualCrop, liveVisualFrameMarker, directVisualReview } from '@/lib/kasir-visual-session.mjs';

const FRAME_DELAY = 430;
const CATALOG_LIMIT = 128;
const LEARNED_LIMIT = 36;
const SUGGESTION_MAX_AGE = 12000;
const empty = {kind:'none', choices:[]};
const idOf = choice => choice?.productId ?? choice?.product?.id;
const isPaused = paused => typeof paused === 'object' ? Boolean(paused?.current) : Boolean(paused);
const storageKey = scope => scope ? `prasara.visual.products.v1.${scope}` : null;

function loadLearned(key) {
  if (!key) return {};
  try {
    const data = JSON.parse(window.localStorage.getItem(key) || '{}');
    if (!data || Array.isArray(data) || typeof data !== 'object') return {};
    return Object.fromEntries(Object.entries(data).slice(-LEARNED_LIMIT)
      .map(([id, signatures]) => [id, Array.isArray(signatures) ? signatures.filter(s => s && visualDistance(s, s) < 0.001).slice(-2) : []]));
  } catch { return {}; }
}

function remember(key, learned, id, signature) {
  if (!key || !signature) return learned;
  try {
    const json = JSON.stringify(signature);
    if (!json || json.length > 4200) return learned;
    const before = Object.entries(learned).filter(([pid]) => pid !== id);
    const old = learned[id] || [];
    const samples = old.some(sample => visualDistance(sample, signature) < 0.045) ? old : [...old, signature].slice(-2);
    const next = Object.fromEntries([...before, [id,samples]].slice(-LEARNED_LIMIT));
    window.localStorage.setItem(key, JSON.stringify(next));
    return next;
  } catch { return learned; }
}

function imageSignature(path, signal) {
  return new Promise(resolve => {
    const url = mediaUrl(path);
    if (!url || signal.aborted) return resolve(null);
    const image = new Image();
    let finished = false;
    const done = sig => {
      if (finished) return;
      finished = true;
      clearTimeout(timeout);
      signal.removeEventListener('abort',abort);
      image.onload = image.onerror = null;
      resolve(sig);
    };
    const abort = () => { done(null); image.removeAttribute('src'); };
    const timeout = setTimeout(abort, 3200);
    signal.addEventListener('abort',abort,{once:true});
    image.crossOrigin = 'anonymous';
    image.onload = () => {
      let signature = null;
      try {
        if (image.naturalWidth && image.naturalHeight) {
          const canvas = document.createElement('canvas');
          const factor = Math.min(1, 128 / Math.max(image.naturalWidth, image.naturalHeight));
          canvas.width = Math.max(1, Math.round(image.naturalWidth * factor));
          canvas.height = Math.max(1, Math.round(image.naturalHeight * factor));
          const ctx = canvas.getContext('2d',{willReadFrequently:true});
          if (ctx) {
            ctx.fillStyle = 'white';
            ctx.fillRect(0,0,canvas.width,canvas.height);
            ctx.drawImage(image,0,0,canvas.width,canvas.height);
            signature = buildVisualSignature(ctx.getImageData(0,0,canvas.width,canvas.height));
          }
          canvas.width = 0; canvas.height = 0;
        }
      } catch {} // Missing or non-CORS thumbs may inform OCR suggestions, never a claimed visual match.
      done(signature);
    };
    image.onerror = () => done(null);
    image.src = url;
  });
}

export default function useLiveVisualProduct({enabled,video,products,thumbs,scope,guideRef,paused,onDetect}) {
  const [status,setStatus] = useState('');
  const [error,setError] = useState('');
  const [lastRead,setLastRead] = useState(null);
  const latest = useRef(null);
  latest.current = {products,thumbs,paused,onDetect,enabled,scope};
  const runtime = useRef(null);
  const cache = useRef({scope, entries:new Map()});

  const confirm = (productId) => {
    const state = runtime.current;
    const candidate = state?.pending;
    if (!state || state.scope !== latest.current.scope || !latest.current.enabled || !candidate
        || Date.now() - candidate.at > SUGGESTION_MAX_AGE || !candidate.ids.includes(productId)) return null;
    const product = latest.current.products?.find(p => p.id === productId && p.active !== false && p.active !== 0 && p.is_active !== false);
    if (!product) return null;
    state.learned = remember(state.key, state.learned, productId, candidate.signature);
    state.gate.lock(productId, candidate.signature);
    state.pending = null;
    state.lastEmitted = '';
    return product;
  };

  const clear = () => {
    const state = runtime.current;
    if (state) {
      if (state.pending) state.dismissed = state.pending;
      state.pending = null;
      state.lastEmitted = '';
      state.gate.clearStreak();
      state.review.reset();
    }
  };

  useEffect(() => {
    if (!enabled || !video) { setStatus(''); setError(''); setLastRead(null); return; }
    if (cache.current.scope !== scope) cache.current = {scope, entries:new Map()};
    const entries = cache.current.entries;
    const controller = new AbortController();
    const {signal} = controller;
    const key = storageKey(scope);
    const state = {scope,key, gate:createVisualSessionGate(visualDistance), review:createVisualReviewGate(), learned:loadLearned(key), pending:null, dismissed:null, lastEmitted:''};
    runtime.current = state;
    let reader, timer, lastMarker = null, loading = 0, readCount=0, weakStreak=0;
    let canvas, context, small, rc;
    setError('');
    setLastRead(null);
    setStatus('Menyiapkan pemindai visual…');

    const active = () => !signal.aborted && latest.current.enabled && latest.current.scope === scope;
    const later = delay => { if (active()) timer = setTimeout(loop, delay); };
    const loadThumbs = (choices, currentThumbs) => {
      for (const c of choices.slice(0,6)) {
        if (loading >= 4) return;
        const pid = idOf(c);
        const path = pid && currentThumbs?.[pid];
        if (!path || entries.has(path)) continue;
        const entry = {sig:null,pending:true};
        entries.set(path,entry);
        loading++;
        imageSignature(path,signal).then(sig => {
          if (signal.aborted) { if (entries.get(path) === entry) entries.delete(path); return; }
          entry.sig = sig;
          entry.pending = false;
        }).finally(() => { loading--; });
      }
      if (entries.size > CATALOG_LIMIT) {
        for (const [path,value] of entries) {
          if (entries.size <= CATALOG_LIMIT) break;
          if (!value.pending) entries.delete(path);
        }
      }
    };

    function signaturesFor(validProducts,currentThumbs) {
      return Object.fromEntries(validProducts.flatMap(product => {
        const sig = entries.get(currentThumbs?.[product.id])?.sig;
        return sig ? [[product.id,[sig]]] : [];
      }));
    }

    function emit(result,signature) {
      const ids = result.choices.map(idOf).filter(Boolean);
      if (state.dismissed) {
        const sameChoices = ids.length === state.dismissed.ids.length && ids.every(id => state.dismissed.ids.includes(id));
        const sameView = !signature || !state.dismissed.signature || visualDistance(signature,state.dismissed.signature) <= 0.24;
        if (result.kind === 'suggestions' && sameChoices && sameView) return;
        state.dismissed = null;
      }
      if (result.kind === 'suggestions' && ids.length) state.pending = {ids,at:Date.now(),signature};
      else state.pending = null;
      const sig = result.kind + ':' + ids.join('|');
      if (sig !== state.lastEmitted) {
        const had = Boolean(state.lastEmitted);
        state.lastEmitted = sig;
        if (result.kind !== 'none' || had) latest.current.onDetect?.(result);
      }
    }

    async function loop() {
      if (!active()) return;
      if (document.visibilityState === 'hidden' || isPaused(latest.current.paused) || video.readyState < 2
          || !(video.videoWidth > 0 && video.videoHeight > 0)) { later(220); return; }
      const marker = liveVisualFrameMarker(video);
      if (marker == null || marker === lastMarker) { later(190); return; }
      lastMarker = marker;
      try {
        const guide = guideRef?.current;
        const crop = liveVisualCrop(video.videoWidth,video.videoHeight,video.getBoundingClientRect(),guide?.getBoundingClientRect());
        if (!crop) { later(220); return; }
        const factor = Math.min(1, 960/Math.max(crop.width,crop.height));
        canvas.width = Math.max(1,Math.round(crop.width*factor));
        canvas.height = Math.max(1,Math.round(crop.height*factor));
        context.drawImage(video,crop.x,crop.y,crop.width,crop.height,0,0,canvas.width,canvas.height);
        const scale = Math.min(1, 112/Math.max(canvas.width,canvas.height));
        small.width = Math.max(1,Math.round(canvas.width*scale));
        small.height = Math.max(1,Math.round(canvas.height*scale));
        rc.drawImage(canvas,0,0,small.width,small.height);
        const signature = buildVisualSignature(rc.getImageData(0,0,small.width,small.height));
        const readIndex=readCount++;
        const warmLabel=weakStreak>=2 && readIndex%2===1;
        const tighter=readIndex%4===3;
        const area=warmLabel
          ? {x:Math.floor(canvas.width*(tighter ? .313 : .23)),y:Math.floor(canvas.height*(tighter ? .541 : .46)),width:Math.floor(canvas.width*(tighter ? .329 : .50)),height:Math.floor(canvas.height*(tighter ? .237 : .36))}
          : readIndex%3===2
            ? {x:Math.floor(canvas.width*.08),y:0,width:Math.floor(canvas.width*.84),height:Math.floor(canvas.height*.78)}
            : {x:0,y:0,width:canvas.width,height:canvas.height};
        const text = await reader.read(canvas,area,{warmText:warmLabel});
        if (!active() || isPaused(latest.current.paused) || document.visibilityState === 'hidden') { later(220); return; }
        const sample=String(text||'').replace(/[^\p{L}\p{N}\s.’'-]+/gu,' ').replace(/\s+/g,' ').trim().slice(0,60);
        setLastRead(sample.length>=3?sample:'');
        const currentThumbs = latest.current.thumbs || {};
        const validProducts = (latest.current.products || []).filter(product => product.active !== false && product.active !== 0 && product.is_active !== false);
        const signatures = signaturesFor(validProducts, currentThumbs);
        const raw = matchLiveVisual({text,frameSignature:signature,products:validProducts,signatures,learned:state.learned}) || empty;
        const catalog = new Map(validProducts.map(product => [product.id,product]));
        let choices = (raw.choices || []).filter(c => catalog.has(idOf(c))).map(c => ({...c,product:catalog.get(idOf(c)),productId:idOf(c)}));
        if (raw.kind === 'certain' && !catalog.has(idOf(raw.choices?.[0]))) choices = [];
        // A color-isolated label is a useful clue, never an automatic add.
        const kind=choices.length ? (warmLabel?'suggestions':raw.kind) : 'none';
        const result={...raw,kind,choices};
        weakStreak=kind==='certain'?0:Math.min(20,weakStreak+1);
        loadThumbs(choices,currentThumbs);
        const waitingForThumbs = choices.slice(0,6).some(choice => {
          const path = currentThumbs[idOf(choice)];
          return path && mediaUrl(path) && (!entries.has(path) || entries.get(path).pending);
        });
        const direct=directVisualReview(result);
        if (waitingForThumbs && !direct) state.gate.clearStreak();
        const accepted = waitingForThumbs && !direct ? null : state.gate.evaluate(direct||result,signature,marker);
        const reviewReady=direct ? true : state.review.allow(result,waitingForThumbs,marker);
        if (reviewReady && accepted) emit(accepted,signature);
        setStatus(accepted?.kind === 'certain' ? 'Kemasan cocok'
          : state.pending ? 'Periksa pilihan produk'
          : result.choices.length ? 'Mencocokkan tulisan dan foto katalog…'
          : 'Arahkan kamera ke bagian depan kemasan');
        later(FRAME_DELAY);
      } catch {
        if (active()) {
          setError('Pemindai visual tidak dapat membaca kamera. Gunakan pencarian manual atau mode barcode.');
          setStatus('');
          reader?.terminate();
        }
      }
    }

    (async () => {
      try {
        canvas = document.createElement('canvas');
        context = canvas.getContext('2d');
        small = document.createElement('canvas');
        rc = small.getContext('2d',{willReadFrequently:true});
        if (!context || !rc) throw new Error('Canvas tidak tersedia');
        reader = await createLiveTextReader({signal});
        if (!active()) { reader.terminate(); return; }
        setStatus('Arahkan kamera ke bagian depan kemasan');
        later(0);
      } catch {
        if (active()) {
          setError('Pembaca kemasan tidak dapat dimulai. Gunakan pencarian manual atau mode barcode.');
          setStatus('');
        }
      }
    })();

    return () => {
      controller.abort();
      clearTimeout(timer);
      reader?.terminate();
      for (const [path, e] of entries) if (e.pending) entries.delete(path);
      if (canvas) { canvas.width = 0; canvas.height = 0; }
      if (small) { small.width = 0; small.height = 0; }
      if (runtime.current === state) runtime.current = null;
    };
  },[enabled,video,scope,guideRef]);

  return {status,error,lastRead,confirm,clear};
}
