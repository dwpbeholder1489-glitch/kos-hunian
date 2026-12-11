'use client';

import { useEffect, useRef, useState } from 'react';
import { mediaUrl } from '@/lib/media';
import { createLiveTextReader } from '@/lib/product-photo-ocr';
import { buildVisualSignature, createQuickVisualEvidence, packagingColorDistance, quickOcrRegion, quickVisualCandidates, visualDistance } from '@/lib/kasir-visual-match.mjs';
import { createVisualSessionGate, liveVisualCrop, liveVisualFrameMarker } from '@/lib/kasir-visual-session.mjs';

const REVIEW_AGE = 20000;
const activeProduct = p => p?.id && p.active !== false && p.active !== 0 && p.is_active !== false;

function sampleColors(source, canvas, ctx) {
  ctx.fillStyle = '#fff';
  ctx.fillRect(0,0,canvas.width,canvas.height);
  ctx.drawImage(source,0,0,canvas.width,canvas.height);
  return buildVisualSignature(ctx.getImageData(0,0,canvas.width,canvas.height));
}

async function readPhotoColors(path, canvas, ctx, signal) {
  const url = mediaUrl(path);
  if (!url || signal.aborted) return null;
  const image = new Image();
  image.crossOrigin = 'anonymous';
  const cancel = () => image.removeAttribute('src');
  const timer = setTimeout(cancel,2500);
  signal.addEventListener('abort',cancel,{once:true});
  try {
    image.src = url;
    await image.decode();
    return signal.aborted ? null : sampleColors(image,canvas,ctx);
  } catch { return null; }
  finally {
    clearTimeout(timer);
    signal.removeEventListener('abort',cancel);
  }
}

export default function useLiveVisualProduct({ enabled, video, products, thumbs, scope, account, guideRef, paused, onDetect }) {
  const [status,setStatus] = useState('');
  const [lastRead,setLastRead] = useState(null);
  const [diagnostics,setDiagnostics] = useState({});
  const [attempt,setAttempt] = useState(0);
  const latest = useRef(null);
  latest.current = { products, thumbs, onDetect, enabled, scope, account };
  const runtime = useRef(null);

  function confirm(productId) {
    const state = runtime.current;
    const pending = state?.pending;
    if (!pending || Date.now()-pending.at > REVIEW_AGE || !pending.choices.some(choice=>choice.productId===productId)
        || !latest.current.enabled || state.scope!==latest.current.scope || state.account!==latest.current.account) return null;
    const product = latest.current.products.find(p=>p.id===productId && activeProduct(p));
    if (!product) return null;
    state.gate.lock(productId,pending.signature);
    state.evidence.reset();
    state.pending = null;
    return product;
  }

  function clear() {
    const state = runtime.current;
    if (!state) return;
    state.dismissed = state.pending?.signature;
    state.pending = null;
    state.gate.clearStreak();
    state.evidence.reset();
  }

  useEffect(() => {
    setStatus('');
    setLastRead(null);
    setDiagnostics({});
    if (!enabled || !video || !scope || !account) return;
    const controller = new AbortController();
    const {signal} = controller;
    const state = {scope,account,gate:createVisualSessionGate(visualDistance),pending:null,dismissed:null,evidence:createQuickVisualEvidence()};
    runtime.current = state;
    const active = () => !signal.aborted && latest.current.enabled && latest.current.scope===scope && latest.current.account===account;
    const publish = data => { if (active()) setDiagnostics(previous=>({...previous,...data})); };
    const fail = (stage,error) => {
      if (!active()) return;
      publish({ocr:'error',failure:stage,error:error?.message || String(error)});
      setStatus('Pembaca kemasan gagal. Ketuk Muat ulang pengenalan.');
    };
    const canvas = document.createElement('canvas');
    const small = document.createElement('canvas');
    const photo = document.createElement('canvas');
    small.width = small.height = photo.width = photo.height = 64;
    const context = canvas.getContext('2d');
    const colors = small.getContext('2d',{willReadFrequently:true});
    const photoColors = photo.getContext('2d',{willReadFrequently:true});
    const referenceCache = new Map();
    let reader, timer, marker, lastFrameAt, catalog, candidates = [], frameCount = 0;
    let loadTimer;
    function later(delay = 160) { if (active()) timer = setTimeout(loop,delay); }

    async function rankColors(choices, signature) {
      if (!signature || !photoColors || choices.length < 2) return choices;
      const contenders = choices.filter(choice=>choices[0].score-choice.score<=.12);
      if (contenders.length < 2) return choices;
      const pending = contenders.map(choice=>{
        const path = latest.current.thumbs?.[choice.productId];
        if (!path) return null;
        if (!referenceCache.has(path)) {
          if (referenceCache.size>=64) referenceCache.delete(referenceCache.keys().next().value);
          referenceCache.set(path,readPhotoColors(path,photo,photoColors,signal));
        }
        return referenceCache.get(path);
      });
      let deadline;
      const references = await Promise.race([
        Promise.all(pending),
        new Promise(resolve=>{deadline=setTimeout(()=>resolve(null),180);}),
      ]);
      clearTimeout(deadline);
      if (!references || references.filter(Boolean).length<2) return choices;
      return choices.map((choice,i)=>{
        const reference = references[i];
        const colorScore = reference ? 1-packagingColorDistance(signature,reference) : null;
        return {...choice,colorScore,sortScore:choice.score+(colorScore ?? 0)*.10};
      }).sort((a,b)=>b.sortScore-a.sortScore);
    }

    async function loop() {
      if (!active()) return;
      if (document.visibilityState==='hidden' || paused.current || video.readyState<2 || !video.videoWidth) { later(220); return; }
      const nextMarker = liveVisualFrameMarker(video);
      if (!nextMarker || marker===nextMarker) {
        if (lastFrameAt && performance.now()-lastFrameAt>2500) publish({failure:'frame_stalled'});
        later(180);
        return;
      }
      marker = nextMarker;
      const start = performance.now();
      const fps = lastFrameAt ? +(1000/(start-lastFrameAt)).toFixed(2) : null;
      lastFrameAt = start;
      let deadline;
      try {
        const box = liveVisualCrop(video.videoWidth,video.videoHeight,video.getBoundingClientRect(),guideRef.current?.getBoundingClientRect());
        if (!box) { later(); return; }
        const scale = Math.min(1,800/Math.max(box.width,box.height));
        canvas.width = Math.round(box.width*scale);
        canvas.height = Math.round(box.height*scale);
        context.drawImage(video,box.x,box.y,box.width,box.height,0,0,canvas.width,canvas.height);
        const signature = sampleColors(canvas,small,colors);
        const {area,profile} = quickOcrRegion(canvas.width,canvas.height,frameCount);
        const text = await Promise.race([
          reader.read(canvas,area,{profile}),
          new Promise((_,reject)=>{deadline=setTimeout(()=>reject(new Error('Waktu baca OCR habis')),5000);}),
        ]);
        clearTimeout(deadline);
        if (!active()) return;
        if (paused.current || document.visibilityState==='hidden') { later(); return; }
        if (catalog!==latest.current.products) {
          catalog = latest.current.products;
          candidates = (catalog || []).filter(activeProduct);
        }
        const matches = quickVisualCandidates(text,candidates);
        const choices = await rankColors(state.evidence.accept(matches,signature,performance.now()),signature);
        if (!active()) return;
        if (paused.current || document.visibilityState==='hidden') { later(); return; }
        const accepted = state.gate.evaluate({kind:'suggestions',choices},signature,marker);
        const dismissed = state.dismissed && signature && visualDistance(state.dismissed,signature)<=.24;
        if (!dismissed) state.dismissed = null;
        if (!dismissed && accepted?.choices?.length) {
          state.pending = {at:Date.now(),choices:accepted.choices,signature};
          latest.current.onDetect?.(accepted);
        }
        const read = String(text || '').replace(/\s+/g,' ').trim().slice(0,160);
        setLastRead(read);
        setStatus(state.pending ? 'Periksa pilihan produk.' : matches.length ? 'Tahan sebentar, sedang mencocokkan tulisan.' : 'Arahkan kamera ke nama atau varian pada kemasan.');
        publish({ocr:'ready',text:read,frameCount:++frameCount,frameRate:fps,latencyMs:Math.round(performance.now()-start),
          profile,failure:choices.length ? null : matches.length ? 'insufficient_evidence' : 'no_match',top5:matches.map(({product,score,colorScore})=>({name:product.name,score,colorScore}))});
      } catch (error) {
        clearTimeout(deadline);
        reader?.terminate();
        fail('ocr_read',error);
        return;
      }
      later();
    }

    if (context && colors) {
      publish({ocr:'loading'});
      setStatus('Menyiapkan pembaca kemasan…');
      loadTimer = setTimeout(() => {
        fail('ocr_load',new Error('Waktu memuat OCR habis'));
        controller.abort();
      },20000);
      createLiveTextReader({signal}).then(result=>{
        if (!active()) { result.terminate(); return; }
        reader = result;
        publish({ocr:'ready'});
        later(0);
      }).catch(error=>fail('ocr_load',error)).finally(()=>clearTimeout(loadTimer));
    } else fail('camera_frame',new Error('Canvas tidak tersedia'));

    return () => {
      controller.abort();
      reader?.terminate();
      clearTimeout(loadTimer);
      clearTimeout(timer);
      canvas.width = small.width = photo.width = 0;
      if (runtime.current===state) runtime.current = null;
    };
  },[enabled,video,scope,account,guideRef,paused,attempt]);

  return {status,lastRead,diagnostics,confirm,clear,retry:()=>setAttempt(n=>n+1)};
}
