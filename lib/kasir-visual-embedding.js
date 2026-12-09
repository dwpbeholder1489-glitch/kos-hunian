const HF = 'https://huggingface.co';
// Google SigLIP2 base patch16 224, Apache-2.0. Pinned vision-only q8 ONNX export
// from ONNX Community; this excludes the much larger text encoder.
export const VISUAL_EMBEDDING_MODEL = 'siglip2-base-p16-224-q8-v1';
export const VISUAL_EMBEDDING_DIM = 768;
export const VISUAL_EMBEDDING_BYTES = 94553333;
export const VISUAL_EMBEDDING_URL = HF + '/onnx-community/siglip2-base-patch16-224-ONNX/resolve/dedd1e35000301332db9d8d769b3c0f9d5af72ad/onnx/vision_model_quantized.onnx';
// YOLOS Tiny is a generic COCO localization model, not a product classifier.
export const VISUAL_DETECTION_URL = HF + '/Xenova/yolos-tiny/resolve/4c9a10a995f309a4183e74e0f5e9963418e7462d/onnx/model_quantized.onnx';
const ORT_DIST = '/visual-runtime-1.22.0/';
const EMBEDDING_SIDE = 224;
const SIGLIP_MEAN = [0.5,0.5,0.5];
const SIGLIP_STD = [0.5,0.5,0.5];
const DETECTOR_MEAN = [0.485,0.456,0.406];
const DETECTOR_STD = [0.229,0.224,0.225];
const clamp = (n,min,max) => Math.max(min,Math.min(max,n));
const elapsed = start => Math.round((performance.now() - start)*10)/10;

function pixels(input) {
  const width = Number(input?.videoWidth || input?.naturalWidth || input?.width);
  const height = Number(input?.videoHeight || input?.naturalHeight || input?.height);
  if (!(width >= 2 && height >= 2)) throw new Error('Bingkai visual tidak tersedia.');
  if (input.data && [width*height*3,width*height*4].includes(input.data.length)) return {width,height,sourceWidth:width,sourceHeight:height,data:input.data};
  if (typeof document === 'undefined') throw new Error('Gunakan ImageData saat kamera browser tidak tersedia.');
  const canvas = document.createElement('canvas');
  const factor = Math.min(1, 1024/Math.max(width,height));
  canvas.width = Math.max(2,Math.round(width*factor));
  canvas.height = Math.max(2,Math.round(height*factor));
  try {
    const ctx = canvas.getContext('2d',{willReadFrequently:true});
    if (!ctx) throw new Error('Kamera tidak dapat dibaca.');
    ctx.drawImage(input,0,0,canvas.width,canvas.height);
    const frame = ctx.getImageData(0,0,canvas.width,canvas.height);
    return {width:frame.width,height:frame.height,data:frame.data,sourceWidth:width,sourceHeight:height};
  } finally { canvas.width = canvas.height = 0; }
}

// Bilinear RGB resize into NCHW, with identical preprocessing for catalogue and live frames.
export function visualTensorData(image, area, width, height, mean = [0,0,0], std = [1,1,1]) {
  const {data,width:sw,height:sh} = image;
  const stride = data.length/(sw*sh);
  if (stride !== 3 && stride !== 4) throw new Error('Format warna gambar tidak didukung.');
  const rgb = new Float32Array(width*height*3);
  const plane = width*height;
  const get = (x,y,c) => {
    const i = (y*sw+x)*stride;
    return stride === 4 && data[i+3] !== 255
      ? (data[i+c]*data[i+3] + 255*(255-data[i+3]))/255
      : data[i+c];
  };
  for (let y=0; y<height; y++) {
    const sy = clamp(area.y+(y+.5)*area.height/height-.5,area.y,area.y+area.height-1);
    const y0 = Math.floor(sy), y1 = Math.min(sh-1,Math.ceil(sy)), fy = sy-y0;
    for (let x=0; x<width; x++) {
      const sx = clamp(area.x+(x+.5)*area.width/width-.5,area.x,area.x+area.width-1);
      const x0 = Math.floor(sx), x1 = Math.min(sw-1,Math.ceil(sx)), fx = sx-x0;
      for (let c=0;c<3;c++) {
        const a = get(x0,y0,c)*(1-fx)+get(x1,y0,c)*fx;
        const b = get(x0,y1,c)*(1-fx)+get(x1,y1,c)*fx;
        rgb[c*plane+y*width+x] = ((a*(1-fy)+b*fy)/255-mean[c])/std[c];
      }
    }
  }
  return rgb;
}

export function normalizeVisualEmbedding(data) {
  if (data?.length !== VISUAL_EMBEDDING_DIM) throw new Error('Dimensi model visual tidak cocok.');
  let s = 0;
  for (const n of data) { if (!Number.isFinite(n)) throw new Error('Embedding visual tidak valid.'); s += n*n; }
  if (!Number.isFinite(s) || s < 1e-10) throw new Error('Embedding visual kosong.');
  const scale = 1/Math.sqrt(s);
  return Float32Array.from(data,n => n*scale);
}

function intersection(a,b) {
  const overlap = Math.max(0,Math.min(a.x+a.width,b.x+b.width)-Math.max(a.x,b.x))
    * Math.max(0,Math.min(a.y+a.height,b.y+b.height)-Math.max(a.y,b.y));
  return overlap/Math.max(1,a.width*a.height+b.width*b.height-overlap);
}

export function chooseVisualDetection(logits,boxes,width,height) {
  const classes = logits?.dims?.at(-1), count = boxes?.dims?.at(-2);
  if (!classes || !count || classes < 2 || boxes.data?.length !== count*4 || logits.data?.length !== count*classes) return {status:'none',box:null};
  const candidates = [];
  for (let i=0;i<count;i++) {
    let peak = -Infinity, chosen = -1;
    for (let k=0;k<classes;k++) {
      const n = logits.data[i*classes+k];
      if (n > peak) {peak=n;chosen=k;}
    }
    if (chosen < 0 || chosen === classes-1 || chosen === 1) continue; // ignore no-object and persons
    let den = 0;
    for (let k=0;k<classes;k++) den += Math.exp(logits.data[i*classes+k]-peak);
    const score = 1/den;
    if (!(score >= 0.36)) continue;
    const [cx,cy,bw,bh] = boxes.data.subarray(i*4,i*4+4);
    if (![cx,cy,bw,bh].every(Number.isFinite) || bw*bh < .045 || bw*bh > .94 || cx < .19 || cx > .81 || cy < .17 || cy > .83) continue;
    const x = clamp(Math.floor((cx-bw/2)*width),0,width-1);
    const y = clamp(Math.floor((cy-bh/2)*height),0,height-1);
    const right = clamp(Math.ceil((cx+bw/2)*width),x+1,width);
    const bottom = clamp(Math.ceil((cy+bh/2)*height),y+1,height);
    const box = {x,y,width:right-x,height:bottom-y,labelId:chosen,score};
    const rank = score - Math.hypot(cx-.5,cy-.5)*.65 + Math.min(.6,bw*bh)*.12;
    candidates.push({box,rank});
  }
  candidates.sort((a,b) => b.rank-a.rank);
  const first = candidates[0], rival = candidates.find(c => first && c !== first && intersection(c.box,first.box) < .35);
  if (!first) return {status:'none',box:null};
  if (rival && first.rank-rival.rank < .08) return {status:'ambiguous',box:null};
  return {status:'detected',box:first.box};
}

function paddedCrop(box,width,height) {
  const pad = Math.max(box.width,box.height)*.11;
  const x = clamp(Math.floor(box.x-pad),0,width-1), y = clamp(Math.floor(box.y-pad),0,height-1);
  const right = clamp(Math.ceil(box.x+box.width+pad),x+1,width), bottom = clamp(Math.ceil(box.y+box.height+pad),y+1,height);
  return {x,y,width:right-x,height:bottom-y};
}

// The caller supplies coordinates in the current input's pixels, not normalized coordinates.
export function validateVisualCrop(box,width,height) {
  if (!box || ![box.x,box.y,box.width,box.height,width,height].every(Number.isFinite) || !(box.width > 0 && box.height > 0)) return null;
  const x = clamp(Math.floor(box.x),0,width);
  const y = clamp(Math.floor(box.y),0,height);
  const right = clamp(Math.ceil(box.x+box.width),0,width);
  const bottom = clamp(Math.ceil(box.y+box.height),0,height);
  return right-x >= 24 && bottom-y >= 24 ? {x,y,width:right-x,height:bottom-y} : null;
}

function internalCoordinates(box,image) {
  const crop = validateVisualCrop(box,image.sourceWidth,image.sourceHeight);
  if (!crop) return null;
  const sx=image.width/image.sourceWidth, sy=image.height/image.sourceHeight;
  return validateVisualCrop({
    x:crop.x*sx,y:crop.y*sy,width:crop.width*sx,height:crop.height*sy,
  },image.width,image.height);
}

function sourceCoordinates(box,image) {
  if (!box) return null;
  const sx = image.sourceWidth/image.width, sy = image.sourceHeight/image.height;
  const x = Math.floor(box.x*sx), y=Math.floor(box.y*sy);
  const right = Math.min(image.sourceWidth,Math.ceil((box.x+box.width)*sx));
  const bottom = Math.min(image.sourceHeight,Math.ceil((box.y+box.height)*sy));
  return {...box,x,y,width:right-x,height:bottom-y};
}

const closeSession = async session => { try { await session?.release(); } catch {} };
const releaseOutputs = output => Object.values(output || {}).forEach(tensor => { try { tensor.dispose(); } catch {} });

export async function createVisualEmbeddingRuntime({signal,onProgress,preferDevice='auto',fetcher=globalThis.fetch,ortModule}={}) {
  const controller = new AbortController();
  const check = request => { signal?.throwIfAborted(); request?.throwIfAborted(); controller.signal.throwIfAborted(); };
  check();
  let ort, clip, detector, device, detectorFailed = false, active = null, initial = null, closePromise = null;
  const progress = (stage,extra={}) => { if (!controller.signal.aborted && !signal?.aborted) onProgress?.({stage,model:VISUAL_EMBEDDING_MODEL,device,...extra}); };
  const dispose = () => {
    if (closePromise) return closePromise;
    controller.abort();
    signal?.removeEventListener('abort',dispose);
    closePromise = (async () => {
      try { await (active || initial); } catch {}
      await Promise.all([closeSession(clip),closeSession(detector)]);
      clip = detector = null;
    })();
    return closePromise;
  };
  signal?.addEventListener('abort',dispose,{once:true});

  // Stream into exactly one destination buffer for the 90 MiB artifact. No camera
  // pixels are read here; download is model bytes only.
  async function loadWeights(response, url, download) {
    if (url !== VISUAL_EMBEDDING_URL || !response.body?.getReader) return response.arrayBuffer();
    const total = VISUAL_EMBEDDING_BYTES;
    const out = new Uint8Array(total);
    const reader = response.body.getReader();
    let bytes = 0, last = -Infinity;
    try {
      for (;;) {
        download.signal.throwIfAborted();
        const {done,value} = await reader.read();
        if (done) break;
        if (bytes+value.byteLength > total) throw new Error('Ukuran model visual tidak sesuai versi.');
        out.set(value,bytes);
        bytes += value.byteLength;
        if (performance.now()-last > 250 || bytes===total) {
          last = performance.now();
          progress('embedding-downloading',{bytes,total,percentage:Math.round(100*bytes/total)});
        }
      }
      if (bytes!==total) throw new Error('Berkas model visual kurang lengkap.');
      return out.buffer;
    } catch (error) {
      await reader.cancel().catch(() => {});
      throw error;
    } finally { reader.releaseLock(); }
  }

  async function create(url,asked) {
    const download = new AbortController();
    const abort = () => download.abort(controller.signal.reason);
    controller.signal.addEventListener('abort',abort,{once:true});
    const timeout = setTimeout(() => download.abort(new Error('Pengunduhan model visual terlalu lama.')),url === VISUAL_EMBEDDING_URL ? 180000 : 35000);
    let buffer;
    try {
      check();
      const response = await fetcher(url,{signal:download.signal,cache:'force-cache',credentials:'omit',referrerPolicy:'no-referrer'});
      if (!response.ok) throw new Error('Berkas model visual tidak dapat diunduh.');
      buffer = await loadWeights(response,url,download);
    } finally { clearTimeout(timeout); controller.signal.removeEventListener('abort',abort); }
    check();
    const session = await ort.InferenceSession.create(buffer,{executionProviders:[asked],graphOptimizationLevel:'all'});
    if (controller.signal.aborted || signal?.aborted) { await closeSession(session); check(); }
    return session;
  }

  const requireClip = async forceWasm => {
    if (clip && !forceWasm) return clip;
    if (forceWasm) { await closeSession(clip); clip = null; }
    device = !forceWasm && preferDevice !== 'wasm' && globalThis.navigator?.gpu ? 'webgpu' : 'wasm';
    try { clip = await create(VISUAL_EMBEDDING_URL,device); }
    catch (error) {
      check();
      if (device !== 'webgpu') throw error;
      device = 'wasm';
      progress('device-fallback');
      clip = await create(VISUAL_EMBEDDING_URL,device);
    }
    return clip;
  };

  initial = (async () => {
    const start = performance.now();
    progress('embedding-loading');
    ort = ortModule || (typeof window === 'undefined' ? await import('onnxruntime-web') : await import('onnxruntime-web/webgpu'));
    ort.env.wasm.numThreads = 1;
    ort.env.wasm.proxy = false;
    if (typeof window !== 'undefined') ort.env.wasm.wasmPaths = new URL(ORT_DIST, window.location.origin).href;
    await requireClip(false);
    check();
    progress('embedding-ready',{loadMs:elapsed(start)});
  })();
  try { await initial; } catch (error) { await dispose(); throw error; }

  async function detectObject(image,request) {
    if (!detector && !detectorFailed) {
      const start = performance.now();
      progress('detection-loading');
      try {
        // YOLOS has dynamic image shape. WASM is the portable detector backend.
        detector = await create(VISUAL_DETECTION_URL,'wasm');
        progress('detection-ready',{loadMs:elapsed(start),device:'wasm'});
      } catch (error) {
        check(request);
        detectorFailed = true;
        progress('detection-unavailable');
      }
    }
    if (!detector) return {status:'unavailable',box:null};
    const whole = {x:0,y:0,width:image.width,height:image.height};
    const scale = Math.min(512/Math.min(image.width,image.height),1024/Math.max(image.width,image.height));
    const width = Math.max(16,Math.round(image.width*scale/16)*16), height = Math.max(16,Math.round(image.height*scale/16)*16);
    const input = new ort.Tensor('float32',visualTensorData(image,whole,width,height,DETECTOR_MEAN,DETECTOR_STD),[1,3,height,width]);
    try {
      check(request);
      const prediction = await detector.run({[detector.inputNames[0]]:input});
      try {
        check(request);
        return chooseVisualDetection(prediction.logits,prediction.pred_boxes,image.width,image.height);
      } finally { releaseOutputs(prediction); }
    } catch (error) {
      check(request);
      detectorFailed = true;
      await closeSession(detector);
      detector = null;
      progress('detection-unavailable');
      return {status:'unavailable',box:null};
    } finally { input.dispose(); }
  }

  async function runEmbedding(input,{detect=false,cropOverride,signal:request}={}) {
    check(request);
    const image = pixels(input);
    const start = performance.now();
    const reused = !detect && internalCoordinates(cropOverride,image);
    const found = detect ? await detectObject(image,request) : {status:reused ? 'reused' : 'off',box:null};
    const detectMs = detect ? elapsed(start) : 0;
    check(request);
    const full = {x:0,y:0,width:image.width,height:image.height};
    const crop = found.box ? paddedCrop(found.box,image.width,image.height) : reused || null;
    const embeddingStarted = performance.now();
    const values = visualTensorData(image,crop || full,EMBEDDING_SIDE,EMBEDDING_SIDE,SIGLIP_MEAN,SIGLIP_STD);
    const tensor = new ort.Tensor('float32',values,[1,3,EMBEDDING_SIDE,EMBEDDING_SIDE]);
    const run = async () => {
      const output = await clip.run({[clip.inputNames[0]]:tensor});
      try {
        check(request);
        if (!output.pooler_output) throw new Error('Keluaran embedding SigLIP2 tidak ditemukan.');
        return normalizeVisualEmbedding(output.pooler_output.data);
      } finally { releaseOutputs(output); }
    };
    try {
      let embedding;
      try { embedding = await run(); }
      catch (error) {
        check(request);
        if (device !== 'webgpu') throw error;
        progress('device-fallback');
        await requireClip(true);
        embedding = await run();
      }
      const diagnostics = {model:VISUAL_EMBEDDING_MODEL,device,detectStatus:found.status,detectMs,embedMs:elapsed(embeddingStarted),totalMs:elapsed(start)};
      return {embedding,crop:sourceCoordinates(crop,image),box:sourceCoordinates(found.box,image),diagnostics};
    } finally { tensor.dispose(); }
  }

  function embed(input, options={}) {
    check(options.signal);
    const previous = active;
    const next = (async () => {
      try { await previous; } catch {}
      check(options.signal);
      return runEmbedding(input,options);
    })();
    active = next;
    return next.finally(() => { if (active === next) active = null; });
  }

  return {embed,close:dispose,get device(){return device;}};
}
