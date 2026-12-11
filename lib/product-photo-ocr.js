async function imageForOcr(file) {
  const image = new Image();
  const url = URL.createObjectURL(file);
  try {
    await new Promise((resolve, reject) => {
      image.onload = resolve;
      image.onerror = reject;
      image.src = url;
    });
    const scale = Math.min(1, 1800 / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Foto tidak dapat dibuka');
    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas;
  } finally {
    URL.revokeObjectURL(url);
  }
}

// Pembaca untuk kamera langsung: SATU worker dipakai berulang (membuat worker baru per bingkai terlalu lambat di HP).
// Bingkai diambil dari tengah video (area kotak di layar), diperkecil ke maks. 1280 px.
export async function createLiveTextReader({ onProgress, signal } = {}) {
  signal?.throwIfAborted();
  const { createWorker, OEM, PSM } = await import('tesseract.js');
  signal?.throwIfAborted();
  const base = new URL('/ocr-v6/', window.location.origin).href;
  let failed = null;
  const worker = await createWorker('eng', OEM.LSTM_ONLY, {
    workerPath: base + 'worker.min.js',
    corePath: base,
    langPath: base,
    workerBlobURL: false,
    errorHandler: (error) => { failed = error; },
    logger: (progress) => { if (progress.status !== 'recognizing text') onProgress?.('Menyiapkan pembaca tulisan…'); },
  });
  let closing = null;
  const terminate = () => {
    signal?.removeEventListener('abort', terminate);
    return closing ||= worker.terminate().catch(() => {});
  };
  signal?.addEventListener('abort', terminate, {once:true});
  let canvas, context;
  try {
    signal?.throwIfAborted();
    await worker.setParameters({ tessedit_pageseg_mode: PSM.SPARSE_TEXT });
    signal?.throwIfAborted();
    canvas = document.createElement('canvas');
    context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) throw new Error('Kamera tidak dapat dibaca');
  } catch (error) {
    await terminate();
    throw error;
  }
  let reads = 0;
  return {
    async read(video, area, { warmText=false, profile } = {}) {
      signal?.throwIfAborted();
      if (closing) return '';
      if (failed) throw failed;
      const width = video.videoWidth || video.width;
      const height = video.videoHeight || video.height;
      if (!width || !height) return '';
      // Callers that captured a guarded camera ROI can use that exact frame for OCR.
      const crop = area && [area.x, area.y, area.width, area.height].every(Number.isFinite)
        && area.x >= 0 && area.y >= 0 && area.width > 0 && area.height > 0
        && area.x + area.width <= width && area.y + area.height <= height ? area : liveCrop(width, height);
      const scale = Math.min(warmText ? 3 : profile === 'warmInk' ? 1.6 : 1, 1100 / Math.max(crop.width, crop.height));
      const w=Math.max(1,Math.round(crop.width*scale)), h=Math.max(1,Math.round(crop.height*scale));
      if (warmText) {
        // Small warm-colored labels can vanish in grayscale (for example
        // yellow lettering over a red flavour ribbon). Read them separately.
        canvas.width=Math.ceil(w+h*.19);
        canvas.height=Math.ceil(h+w*.19);
        context.fillStyle='#fff';context.fillRect(0,0,canvas.width,canvas.height);
        context.save();
        context.translate(canvas.width/2,canvas.height/2);
        context.rotate(10*Math.PI/180);
        context.drawImage(video,crop.x,crop.y,crop.width,crop.height,-w/2,-h/2,w,h);
        context.restore();
        const pixels=context.getImageData(0,0,canvas.width,canvas.height);
        if (!prepareWarmText(pixels.data)) return '';
        context.putImageData(pixels,0,0);
      } else if (profile === 'warmInk') {
        canvas.width = Math.ceil(w+h*.14);
        canvas.height = Math.ceil(h+w*.14);
        context.fillStyle = '#fff';
        context.fillRect(0,0,canvas.width,canvas.height);
        context.save();
        context.translate(canvas.width/2,canvas.height/2);
        context.rotate(8*Math.PI/180);
        context.drawImage(video,crop.x,crop.y,crop.width,crop.height,-w/2,-h/2,w,h);
        context.restore();
        const image = context.getImageData(0,0,canvas.width,canvas.height);
        if (!prepareWarmInk(image.data)) return '';
        context.putImageData(image,0,0);
      } else {
        canvas.width=w; canvas.height=h;
        context.drawImage(video,crop.x,crop.y,crop.width,crop.height,0,0,w,h);
        if (profile !== 'original') prepareFrame(context,w,h,profile === 'inverse' || (!profile && (reads++%2)===1));
      }
      const result = await worker.recognize(canvas);
      return result.data.text || '';
    },
    terminate,
  };
}

export function prepareWarmText(data) {
  let selected=0;
  for (let i=0;i<data.length;i+=4) {
    const r=data[i], g=data[i+1], b=data[i+2];
    const warm=(r+g)/2-b>40 && g>95 && r>120 && r-g<90 && data[i+3]>200;
    if (warm) selected++;
    data[i]=data[i+1]=data[i+2]=warm?0:255;
    data[i+3]=255;
  }
  const portion=selected/(data.length/4);
  return portion>=.006 && portion<=.46;
}

export function prepareWarmInk(data) {
  let dark = 0;
  for (let i=0;i<data.length;i+=4) {
    const r = data[i], g = data[i+1], b = data[i+2];
    const ink = r > g*1.65 && r > b*1.15 && g < 105;
    if (ink) dark++;
    data[i] = data[i+1] = data[i+2] = ink ? 0 : 255;
  }
  const fraction = dark/(data.length/4);
  return fraction > .004 && fraction < .6;
}

export function prepareFrame(context, width, height, invert) {
  const image = context.getImageData(0, 0, width, height);
  const data = image.data;
  let low = 255;
  let high = 0;
  for (let i = 0; i < data.length; i += 4) {
    const v = (306 * data[i] + 601 * data[i + 1] + 117 * data[i + 2] + 512) >> 10;
    data[i] = v;
    if (v < low) low = v;
    if (v > high) high = v;
  }
  const range = Math.max(1, high - low);
  for (let i = 0; i < data.length; i += 4) {
    let v = ((data[i] - low) * 255) / range;
    if (invert) v = 255 - v;
    data[i] = data[i + 1] = data[i + 2] = v;
  }
  context.putImageData(image, 0, 0);
}

// Area tengah yang dibaca = kotak panduan di layar (lebar 84%, tinggi 70%).
export function liveCrop(width, height) {
  const w = Math.round(width * 0.84);
  const h = Math.round(height * 0.7);
  return { x: Math.round((width - w) / 2), y: Math.round((height - h) / 2), width: w, height: h };
}

export async function readProductPhotoText(file, { signal, onProgress }) {
  const { createWorker, OEM, PSM } = await import('tesseract.js');
  signal.throwIfAborted();
  const image = await imageForOcr(file);
  signal.throwIfAborted();

  let worker;
  let closed = false;
  let timer;
  let cancel;
  const failure = new Promise((_, reject) => { cancel = reject; });
  const abort = () => cancel(signal.reason);
  signal.addEventListener('abort', abort, { once: true });
  timer = setTimeout(() => cancel(new Error('Pembacaan foto terlalu lama')), 45000);
  const base = new URL('/ocr-v6/', window.location.origin).href;
  const run = async () => {
    worker = await createWorker('eng', OEM.LSTM_ONLY, {
      workerPath: base + 'worker.min.js',
      corePath: base,
      langPath: base,
      workerBlobURL: false,
      errorHandler: (error) => cancel(error),
      logger: (progress) => { if (!closed) onProgress?.(progress.status === 'recognizing text' ? 'Membaca tulisan pada kemasan…' : 'Menyiapkan pembaca foto…'); },
    });
    if (closed) {
      await worker.terminate();
      return '';
    }
    await worker.setParameters({ tessedit_pageseg_mode: PSM.SPARSE_TEXT });
    const result = await worker.recognize(image);
    if (String(result.data.text || '').replace(/[^a-z0-9]/gi, '').length >= 4) return result.data.text;
    // Hampir tidak terbaca: coba lagi sebagai tulisan terang di atas warna gelap.
    const context = image.getContext('2d', { willReadFrequently: true });
    prepareFrame(context, image.width, image.height, true);
    const inverted = await worker.recognize(image);
    return [result.data.text, inverted.data.text].filter(Boolean).join('\n');
  };
  try {
    return await Promise.race([run(), failure]);
  } finally {
    closed = true;
    clearTimeout(timer);
    signal.removeEventListener('abort', abort);
    if (worker) await worker.terminate().catch(() => {});
  }
}
