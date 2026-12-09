'use client';

import { useEffect, useRef, useState } from 'react';
import { mediaUrl } from '@/lib/media';
import { createVisualEmbeddingRuntime } from '@/lib/kasir-visual-embedding';
import { VISUAL_AUTO_CALIBRATION } from '@/lib/kasir-visual-calibration.mjs';
import { visualIndexStatus, visualIndexSearch, confirmVisualVector, indexVisualCatalogPage, localPreviewPhotoVector, localPreviewNeighbors } from '@/lib/kasir-visual-vector';
import { createLiveTextReader } from '@/lib/product-photo-ocr';
import { buildVisualSignature, visualDistance, matchLiveVisual } from '@/lib/kasir-visual-match.mjs';
import { createVisualReviewGate, createVisualSessionGate, liveVisualCrop, liveVisualFrameMarker, directVisualReview } from '@/lib/kasir-visual-session.mjs';

const FRAME_DELAY = 430;
const CATALOG_LIMIT = 128;
const LEARNED_LIMIT = 36;
const SUGGESTION_MAX_AGE = 12000;
const empty = {rawTop:[],kind:'none', choices:[]};
const idOf = choice => choice?.productId ?? choice?.product?.id;
const isPaused = paused => typeof paused === 'object' ? Boolean(paused?.current) : Boolean(paused);
const storageKey = scope => scope ? `prasara.visual.products.v1.${scope}` : null;

function forThisFrame(work, limit, fallback, onTimeout) {
  let timer;
  return Promise.race([work,new Promise(resolve=>{
    timer=setTimeout(()=>{onTimeout?.();resolve(fallback);},limit);
  })]).finally(()=>clearTimeout(timer));
}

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

export default function useLiveVisualProduct({enabled,video,products,thumbs,scope,guideRef,paused,onDetect,cameraReady,cameraMessage,localPilot=false}) {
  const [status,setStatus] = useState('');
  const [error,setError] = useState('');
  const [lastRead,setLastRead] = useState(null);
  const [diagnostics,setDiagnostics] = useState(null);
  const latest = useRef(null);
  latest.current = {products,thumbs,paused,onDetect,enabled,scope,cameraReady,cameraMessage};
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
    if(candidate.embedding && !state.localPilot) {
      confirmVisualVector(state.scope,productId,candidate.embedding,state.signal)
        .catch(error=>{if(!state.signal.aborted)setDiagnostics(previous=>previous&&({...previous,failure:error.message}));});
    }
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
    if (!enabled || !video) { setStatus(''); setError(''); setLastRead(null); setDiagnostics(null); return; }
    if (cache.current.scope !== scope) cache.current = {scope, entries:new Map()};
    const entries = cache.current.entries;
    const controller = new AbortController();
    const {signal} = controller;
    const key = storageKey(scope);
    const state = {scope,key,signal,localPilot, gate:createVisualSessionGate(visualDistance), review:createVisualReviewGate(), learned:loadLearned(key), pending:null, dismissed:null, lastEmitted:''};
    runtime.current = state;
    let reader, model, timer, lastMarker = null, loading = 0, readCount=0, weakStreak=0;
    let ocrState='loading',modelState='Memuat model visual…',ocrFailure='',modelFailure='';
    let indexTimer,indexCursor=null,indexStatus=null,indexStatusAt=0,indexFailure='',indexBusy=false,indexMs=null;
    let vectorState='Menunggu embedding', searchFailure='', searchMs=null, inferenceMs=null, ocrMs=null, cropMode=null;
    let latestRaw=[], processed=0, hasFrame=false, missed=0, ocrBusy=false, modelBusy=false, lateVector=null;
    let lastDetection=null,inferences=0,detectorMs=null,decision=null;
    const failedSources=new Set();
    const localVectors=new Map();
    let priority=[];
    const describe = (error,fallback) => error instanceof Error ? (error.message || fallback).slice(0,150) : fallback;
    const present = (camera=latest.current.cameraReady?'Kamera aktif':latest.current.cameraMessage||'Menunggu bingkai kamera') => {
      if(!active()) return;
      setDiagnostics({
        camera,model:modelState,ocrState,indexed:indexStatus?.indexed??0,totalRefs:indexStatus?.total??null,missingPhotos:indexStatus?.missingPhotos??null,canIndex:indexStatus?.canIndex??null,
        localPilot,vectorState,processed,inferences,frame:hasFrame,crop:cropMode,rawTop:latestRaw,inferenceMs,detectorMs,ocrMs,indexMs,searchMs,decision,
        failure:[modelFailure,ocrFailure,searchFailure,indexFailure].filter(Boolean).join(' · '),
      });
    };

    let canvas, context, small, rc;
    setError('');
    setLastRead(null);
    setStatus('Menyiapkan pemindai visual…');

    const active = () => !signal.aborted && latest.current.enabled && latest.current.scope === scope;
    const later = delay => { if (active()) timer = setTimeout(loop, delay); };
    const loadThumbs = (choices, currentThumbs) => {
      for (const c of choices) {
        if (loading >= 4) break;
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

    const scheduleIndex = (delay) => {
      if(active()) indexTimer=setTimeout(indexTick,delay);
    };
    async function indexTick() {
      if(!active())return;
      if(!scope||document.visibilityState==='hidden') {scheduleIndex(3000);return;}
      const now=Date.now();
      if(localPilot){
        const thumbs=latest.current.thumbs||{};
        const products=(latest.current.products||[]).filter(p=>p.active!==false&&p.active!==0&&p.is_active!==false);
        const photos=products.filter(p=>thumbs[p.id]);
        const indexed=photos.filter(p=>localVectors.get(p.id)?.path===thumbs[p.id]).length;
        indexStatus={total:photos.length,indexed,pending:photos.length-indexed,missingPhotos:products.length-photos.length,canIndex:true};
        if(!model||modelBusy){present();scheduleIndex(500);return;}
        const ranks=new Map(priority.map((id,i)=>[id,i]));
        // Start with the package used for this pilot and then prioritize OCR matches.
        const rank=p=>ranks.has(p.id)?ranks.get(p.id):/mocafrio|good day.*coolin|good day.*hazelnut/i.test(p.name)?100:1000;
        const next=photos.filter(p=>localVectors.get(p.id)?.path!==thumbs[p.id]&&!failedSources.has(thumbs[p.id]))
          .sort((a,b)=>rank(a)-rank(b))[0];
        if(!next){present();scheduleIndex(4000);return;}
        const path=thumbs[next.id];
        const at=performance.now();indexBusy=true;
        try{
          const embedding=await localPreviewPhotoVector(path,model,signal);
          if(active()&&latest.current.thumbs?.[next.id]===path&&embedding?.length){
            localVectors.set(next.id,{path,embedding}); indexStatus.indexed++;indexStatus.pending--;
          }
        }catch(error){if(active()){failedSources.add(path);indexFailure=describe(error,'Ada foto acuan yang tidak dapat dimuat.');}}
        finally{indexBusy=false;indexMs=Math.round(performance.now()-at);present();scheduleIndex(780);}
        return;
      }
      try {
        if(!indexStatus||now-indexStatusAt>12000) {
          const at=performance.now();
          indexStatus=await visualIndexStatus(scope,signal);
          indexMs=Math.round(performance.now()-at);
          indexStatusAt=now;
          if(failedSources.size===0)indexFailure='';
        }
        if(!model||modelBusy||!indexStatus?.canIndex||!indexStatus?.pending) {present();scheduleIndex(2500);return;}
        indexBusy=true;
        const at=performance.now();
        const step=await indexVisualCatalogPage(scope,model,{
          signal,after:indexCursor,failedSources,
          onStored:()=>{if(indexStatus) {indexStatus.indexed++;indexStatus.pending=Math.max(0,indexStatus.pending-1);}},
        });
        indexMs=Math.round(performance.now()-at);
        indexCursor=step.after;
        if(step.failed)indexFailure=step.lastFailure;
        if(!step.hasMore){indexStatusAt=0;indexCursor=null;}
        present();
        scheduleIndex(step.hasMore ? 950 : 9000);
      } catch(error) {
        if(active()){indexFailure=describe(error,'Indeks katalog tidak tersedia.');present();scheduleIndex(15000);}
      } finally {indexBusy=false;}
    }
    function emit(result,signature,embedding=null) {
      const ids = result.choices.map(idOf).filter(Boolean);
      if (state.dismissed) {
        const sameChoices = ids.length === state.dismissed.ids.length && ids.every(id => state.dismissed.ids.includes(id));
        const sameView = !signature || !state.dismissed.signature || visualDistance(signature,state.dismissed.signature) <= 0.24;
        if (result.kind === 'suggestions' && sameChoices && sameView) return;
        state.dismissed = null;
      }
      if (result.kind === 'suggestions' && ids.length) state.pending = {ids,at:Date.now(),signature,embedding};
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
      if (document.visibilityState === 'hidden' || isPaused(latest.current.paused) || !latest.current.cameraReady || video.readyState < 2
          || !(video.videoWidth > 0 && video.videoHeight > 0)) {
        if(!latest.current.cameraReady){hasFrame=false;present();}
        else if(!processed)present('Menunggu bingkai kamera');
        later(250); return;
      }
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
        hasFrame=Boolean(signature);
        processed++;
        const currentThumbs = latest.current.thumbs || {};
        const validProducts = (latest.current.products || []).filter(product => product.active !== false && product.active !== 0 && product.is_active !== false);
        // Bootstrap the local compatibility path before OCR proposes a product. It
        // is deliberately best effort; complete catalogue search uses pgvector.
        if(!model||!indexStatus?.indexed) loadThumbs(validProducts.filter(p=>currentThumbs[p.id]&&!entries.has(currentThumbs[p.id]))
          .slice(0,Math.min(4,Math.max(0,CATALOG_LIMIT-entries.size))).map(p=>({productId:p.id})),currentThumbs);
        if(reader) ocrState='reading';
        if(model&&!indexBusy&&!modelBusy&&signature) vectorState='Membuat embedding kamera';
        present();
        const ocrWork=async()=>{
          if(!reader||ocrBusy)return '';
          ocrBusy=true;
          const started=performance.now();
          try {
            const text=await reader.read(canvas,area,{warmText:warmLabel});
            ocrState='ready';ocrFailure='';
            return text;
          } catch(error) {
            ocrState='unavailable';
            ocrFailure=describe(error,'Pembaca tulisan tidak tersedia.');
            reader?.terminate();reader=null;
            return '';
          } finally {ocrBusy=false;ocrMs=Math.round(performance.now()-started);}
        };
        const vectorWork=async()=>{
          if(!model||!signature||indexBusy||modelBusy||inferences>0&&!indexStatus?.indexed)return null;
          modelBusy=true;
          const frozen=document.createElement('canvas');
          frozen.width=canvas.width;frozen.height=canvas.height;
          try {frozen.getContext('2d').drawImage(canvas,0,0);}
          catch {modelBusy=false;return null;}
          let result;
          const started=performance.now();
          try {
            const sameBounds=lastDetection&&lastDetection.w===frozen.width&&lastDetection.h===frozen.height;
            const trackable=sameBounds&&visualDistance(lastDetection.signature,signature)<.17;
            const detect=!trackable||Date.now()-lastDetection.at>4200;
            result=await model.embed(frozen,{detect,cropOverride:detect?null:lastDetection.crop,signal});
            if(detect)lastDetection={at:Date.now(),w:frozen.width,h:frozen.height,signature,crop:result.crop};

            if(!active())return null;
            inferenceMs=Math.round(performance.now()-started);
            detectorMs=result.diagnostics?.detectMs??null;
            cropMode=result.crop?'object':'guide';
            modelFailure=result.diagnostics?.detectStatus==='unavailable'
              ? 'Detektor objek tidak tersedia; model memakai kotak panduan.' : '';
            if(!result.embedding?.length)throw new Error('Model tidak menghasilkan embedding kamera.');
            inferences++;
            modelState='Model visual menghasilkan embedding'+(result.diagnostics?.device?' ('+result.diagnostics.device.toUpperCase()+')':'');
            vectorState=indexStatus?.indexed?'Mencari tetangga di katalog':'Menunggu vektor foto katalog';
            present();
          } catch(error){
            if(active()){
              modelFailure=describe(error,'Inferensi visual gagal.');
              modelState='Inferensi visual gagal; OCR tetap tersedia';
              vectorState='Belum ada embedding untuk dicari';
            }
            modelBusy=false;
            return null;
          } finally {frozen.width=0;frozen.height=0;if(!active())modelBusy=false;}
          if(!indexStatus?.indexed){modelBusy=false;return null;}
          const began=performance.now();
          try {
            const data=localPilot
              ? {matches:localPreviewNeighbors(localVectors,result.embedding,currentThumbs,validProducts)}
              : await visualIndexSearch(scope,result.embedding,signal);
            searchFailure='';
            vectorState=data?.matches?.length ? `${data.matches.length} tetangga dari ${localPilot?'indeks lokal':'katalog'}` : 'Belum ada vektor katalog yang cocok';
            return {matches:data?.matches||[],embedding:result.embedding,available:true,crop:result.crop};
          } catch(error) {
            if(active()){searchFailure=describe(error,'Pencarian vektor gagal.');vectorState='Pencarian vektor tidak tersedia';}
            return {matches:[],embedding:null,available:false,crop:result.crop};
          } finally {modelBusy=false;searchMs=Math.round(performance.now()-began);}
        };
        // Independent jobs on the same frozen camera frame. Failure/absence of one
        // channel never suppresses results from the other.
        let timedOut=false;
        const vectorPromise=vectorWork().then(value=>{
          if(active()&&timedOut&&value?.available&&signature) lateVector={value,signature,at:Date.now()};
          return value;
        });
        let [text, vectors]=await Promise.all([
          forThisFrame(ocrWork(),2400,'',()=>{ocrFailure='OCR masih bekerja; hasil visual tetap dipakai.';present();}),
          forThisFrame(vectorPromise,3200,null,()=>{timedOut=true;searchFailure='Model atau pencarian vektor masih bekerja; teks tetap dipakai.';present();}),
        ]);
        if (!active() || isPaused(latest.current.paused) || document.visibilityState === 'hidden') { later(220); return; }
        if(!vectors&&lateVector) {
          const late=lateVector;lateVector=null;
          // A delayed inference can still furnish review candidates if the scene
          // stayed put. It cannot count as a fresh verification or teach a new view.
          if(signature&&Date.now()-late.at<2000&&visualDistance(late.signature,signature)<.19)
            vectors={...late.value,embedding:null,reviewOnly:true,crop:null};
        }
        if(!String(text||'').trim()&&vectors?.crop&&!warmLabel&&reader&&!ocrBusy) {
          try {
            const at=performance.now();ocrBusy=true;
            const cropRead=reader.read(canvas,vectors.crop).finally(()=>{ocrBusy=false;});
            text=await forThisFrame(cropRead,1250,'');
            ocrMs+=Math.round(performance.now()-at);
          }
          catch(error){ocrFailure=describe(error,'Pembacaan tulisan pada objek gagal.');}
        }
        if(!active()||isPaused(latest.current.paused)){later(220);return;}
        const sample=String(text||'').replace(/[^\p{L}\p{N}\s.’'-]+/gu,' ').replace(/\s+/g,' ').trim().slice(0,60);
        setLastRead(sample.length>=3?sample:'');
        const signatures = signaturesFor(validProducts, currentThumbs);
        const raw = matchLiveVisual({text,frameSignature:signature,products:validProducts,signatures,learned:state.learned,
          hybrid:{matches:vectors?.matches,vectorAvailable:vectors?.available,indexComplete:!localPilot&&indexStatus?.total>0&&indexStatus?.pending===0,calibration:localPilot||vectors?.reviewOnly?null:VISUAL_AUTO_CALIBRATION}}) || empty;
        if(localPilot&&raw.choices.some(choice=>choice.ocrScore>0))priority=raw.choices.filter(choice=>choice.ocrScore>0).map(idOf);
        latestRaw=raw.rawTop;
        decision=raw.decision;
        const kind=raw.choices.length ? (warmLabel?'suggestions':raw.kind) : 'none';
        const result={...raw,kind};
        weakStreak=kind==='certain'?0:Math.min(20,weakStreak+1);
        loadThumbs(result.choices,currentThumbs);
        // Opaque repeat from OCR-noise is not a prerequisite to show candidates.
        // If calibration enables auto-add, the session gate still requires two
        // new consistent frames and blocks adding the same held product again.
        const accepted=state.gate.evaluate(result,signature,marker);
        const reviewReady=kind==='certain'||directVisualReview(result)||state.review.allow(result,false,marker);
        if(kind==='none'){
          if(++missed>=3&&accepted)emit(accepted,signature);
        }else {
          missed=0;
          if(reviewReady&&accepted)emit(accepted,signature,vectors?.embedding);
        }
        setStatus(accepted?.kind === 'certain' ? 'Kemasan cocok'
          : state.pending ? 'Periksa pilihan produk'
          : kind!=='none' ? 'Mencocokkan kemasan dengan katalog…'
          : 'Bingkai diproses. Belum ada kandidat yang cukup jelas.');
        present();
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
        setStatus('Membaca bingkai dari kamera…');
        present('Menunggu bingkai kamera');
        later(0);
        scheduleIndex(0);
        createLiveTextReader({signal}).then(value=>{
          if(!active()){value.terminate();return;}
          reader=value;ocrState='ready';present();
        }).catch(error=>{
          if(active()){ocrState='unavailable';ocrFailure=describe(error,'OCR tidak dapat dimulai.');present();}
        });
        createVisualEmbeddingRuntime({signal,onProgress:progress=>{
          if(!active())return;
          if(typeof progress==='string')modelState=progress;
          else if(progress?.stage==='embedding-loading')modelState='Memuat model embedding…';
          else if(progress?.stage==='embedding-downloading')modelState=Number.isFinite(progress.percentage)
            ? 'Mengunduh model visual ('+Math.min(100,Math.max(0,Math.round(progress.percentage)))+'%)…'
            : 'Mengunduh model visual (~95 MB)…';
          else if(progress?.stage==='detection-loading')modelState='Memuat detektor objek…';
          else if(progress?.stage==='device-fallback')modelState='Mencoba pemrosesan WASM…';
          present();
        }}).then(value=>{
          if(!active()){value.close();return;}
          model=value;modelState='Model siap; menunggu inferensi';present();
        }).catch(error=>{
          if(active()){modelState='Model tidak tersedia; OCR tetap aktif';modelFailure=describe(error,'Model visual tidak dapat dimuat.');present();}
        });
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
      clearTimeout(indexTimer);
      model?.close();
      reader?.terminate();
      for (const [path, e] of entries) if (e.pending) entries.delete(path);
      if (canvas) { canvas.width = 0; canvas.height = 0; }
      if (small) { small.width = 0; small.height = 0; }
      if (runtime.current === state) runtime.current = null;
    };
  },[enabled,video,scope,guideRef,localPilot]);

  return {status,error,lastRead,diagnostics,confirm,clear};
}
