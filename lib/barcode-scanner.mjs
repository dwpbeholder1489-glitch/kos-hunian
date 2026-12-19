const FORMATS = ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'code_39', 'qr_code'];
const PREFERRED_CAMERA = { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } };
const NATIVE_TIMEOUT_MS = 2000;
// One attempt per frame keeps the view responsive on low-end phones.
const LINEAR_PASSES = [
  ['target', 1440], ['target', 1280, 'enhanced'], ['target', 960],
  ['visible', 1920], ['target', 1440, 'enhanced'], ['target', 1440, 'vertical'],
  ['target', 1280], ['visible', 1280, 'inverted'],
  ['target', 1440], ['target', 1280, 'enhanced'], ['target', 960],
  ['visible', 1440, 'vertical'],
];

export function barcodeLuminance(rgba, width, height, { enhance = false, inverted = false } = {}) {
  const gray = new Uint8ClampedArray(width * height);
  const histogram = enhance ? new Uint32Array(256) : null;
  for (let pixel = 0, offset = 0; pixel < gray.length; pixel++, offset += 4) {
    const luminance = (306 * rgba[offset] + 601 * rgba[offset + 1] + 117 * rgba[offset + 2] + 512) >> 10;
    gray[pixel] = enhance || !inverted ? luminance : 255 - luminance;
    if (histogram) histogram[luminance]++;
  }
  if (!histogram) return gray;

  // Ignore outlier highlights and dark borders before stretching the contrast.
  // Don't turn an essentially blank frame into amplified noise.
  const tail = Math.max(1, Math.floor(gray.length * 0.04));
  let low = 0, high = 255, count = 0;
  while (low < 255 && (count += histogram[low]) < tail) low++;
  count = 0;
  while (high > low && (count += histogram[high]) < tail) high--;
  if (high - low < 9) return gray;
  const gain = Math.min(22, 255 / (high - low));
  const result = new Uint8ClampedArray(gray.length);
  for (let y = 0; y < height; y++) {
    for (let x = 0, i = y * width; x < width; x++, i++) {
      const original = gray[i];
      // Small horizontal edge boost after rotation, without inventing missing bars.
      const edge = x > 0 && x < width - 1 ? (2 * original - gray[i - 1] - gray[i + 1]) * 0.45 : 0;
      result[i] = (original + edge - low) * gain;
    }
  }
  return result;
}

export function stopCamera(stream) {
  stream?.getTracks().forEach((track) => track.stop());
}

export async function openBarcodeCamera(mediaDevices, signal, { detailed = false, facing = 'environment' } = {}) {
  if (!mediaDevices?.getUserMedia) throw new DOMException('Camera API unavailable', 'NotSupportedError');
  signal.throwIfAborted();

  let stream;
  try {
    const base = { ...PREFERRED_CAMERA, facingMode: { ideal: facing } };
    const video = detailed ? { ...base, width: { ideal: 1920 }, height: { ideal: 1080 } } : base;
    stream = await mediaDevices.getUserMedia({ video, audio: false });
  } catch (error) {
    if (!['NotFoundError', 'OverconstrainedError'].includes(error.name)) throw error;
    signal.throwIfAborted();
    if (detailed) {
      try {
        // Keep the selected lens even when older hardware rejects the preferred video profile.
        stream = await mediaDevices.getUserMedia({ video: { facingMode: { ideal: facing } }, audio: false });
      } catch (retryError) {
        if (!['NotFoundError', 'OverconstrainedError'].includes(retryError.name)) throw retryError;
        signal.throwIfAborted();
      }
    }
    if (!stream) stream = await mediaDevices.getUserMedia({ video: true, audio: false });
  }

  if (signal.aborted) stopCamera(stream);
  signal.throwIfAborted();
  return stream;
}

// applyConstraints replaces the previous request; preserve the preferred video profile
// and combine focus, zoom, and torch so one control doesn't undo another.
export function barcodeCameraControls(track) {
  const base = track?.getConstraints?.() || {};
  let applied = {};
  let queue = Promise.resolve();
  return (patch) => {
    const next = queue.then(async () => {
      if (!track?.applyConstraints || track.readyState === 'ended') return;
      const profile = { ...applied, ...patch };
      await track.applyConstraints({ ...base, advanced: [...(base.advanced || []), profile] });
      applied = profile;
      return track.getSettings?.() || {};
    });
    queue = next.catch(() => {});
    return next;
  };
}

export function previewBarcodeCamera(video, stream, signal, timeout = 8000) {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted();
    video.muted = true;
    video.playsInline = true;
    const hasFrame = () => video.readyState >= 2 && video.videoWidth > 0;
    const cleanup = () => {
      clearTimeout(timer);
      video.removeEventListener('loadeddata', ready);
      video.removeEventListener('playing', ready);
      video.removeEventListener('error', fail);
      signal.removeEventListener('abort', abort);
    };
    const ready = () => {
      if (!hasFrame()) return;
      cleanup();
      resolve();
    };
    const fail = () => {
      cleanup();
      reject(new DOMException('Camera preview could not start', 'PreviewError'));
    };
    const abort = () => { cleanup(); reject(signal.reason); };
    const timer = setTimeout(fail, timeout);
    video.addEventListener('loadeddata', ready);
    video.addEventListener('playing', ready);
    video.addEventListener('error', fail);
    signal.addEventListener('abort', abort, { once: true });
    video.srcObject = stream;
    Promise.resolve().then(() => video.play()).then(ready, fail);
  });
}

async function runNative(action) {
  let timer;
  try {
    return await Promise.race([
      Promise.resolve().then(action),
      new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('Native detector timed out')), NATIVE_TIMEOUT_MS); }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

function formatsFor(format) {
  if (format === 'linear') return FORMATS.filter((name) => name !== 'qr_code');
  if (format === 'qr') return ['qr_code'];
  return FORMATS;
}

export async function createBarcodeReader({ Detector, loadFallback, onFallback, format }) {
  let native;
  let fallback;
  let loading;

  async function useFallback() {
    if (fallback) return fallback;
    if (loading) return loading;
    onFallback?.('loading');
    loading = Promise.resolve().then(loadFallback)
      .then((reader) => {
        fallback = reader;
        native = null;
        onFallback?.('ready');
        return reader;
      })
      .catch((error) => {
        if (native) onFallback?.('failed');
        throw error;
      })
      .finally(() => { loading = null; });
    return loading;
  }

  if (typeof Detector === 'function') {
    try {
      const supported = Detector.getSupportedFormats ? await runNative(() => Detector.getSupportedFormats()) : FORMATS;
      const formats = formatsFor(format).filter((name) => supported.includes(name));
      if (formats.length) native = new Detector({ formats });
    } catch {
      // Native API can exist but reject the formats or initialization on this device.
    }
  }
  if (!native) await useFallback();

  return {
    get usingNative() { return Boolean(native) && !loading; },
    useFallback,
    async read(video) {
      if (fallback) return fallback(video);
      try {
        const detector = native;
        const matches = await runNative(() => detector.detect(video));
        if (fallback) return fallback(video);
        return matches.find((match) => match.rawValue)?.rawValue || null;
      } catch {
        native = null;
        return (await useFallback())(video);
      }
    },
  };
}

export function barcodeFrame(width, height, format, attempt) {
  if (format !== 'linear' || attempt % 4 === 3) return { x: 0, y: 0, width, height };
  const cropWidth = Math.max(1, Math.round(width * (attempt % 4 === 1 ? 0.62 : 0.88)));
  const cropHeight = Math.max(1, Math.round(height * (attempt % 4 === 0 ? 0.32 : 0.52)));
  return { x: Math.round((width - cropWidth) / 2), y: Math.round((height - cropHeight) / 2), width: cropWidth, height: cropHeight };
}

// Convert the centered CSS preview (cover or contain) to sensor pixels.
export function barcodePreviewFrames(width, height, preview, guide, fit = 'cover') {
  if (!preview.width || !preview.height || !guide.width || !guide.height) return null;
  const scale = (fit === 'contain' ? Math.min : Math.max)(preview.width / width, preview.height / height);
  const originX = preview.left + (preview.width - width * scale) / 2;
  const originY = preview.top + (preview.height - height * scale) / 2;
  function frame(left, top, right, bottom) {
    const x = Math.min(width, Math.max(0, Math.floor((left - originX) / scale)));
    const y = Math.min(height, Math.max(0, Math.floor((top - originY) / scale)));
    const endX = Math.max(x, Math.min(width, Math.ceil((right - originX) / scale)));
    const endY = Math.max(y, Math.min(height, Math.ceil((bottom - originY) / scale)));
    return { x, y, width: endX - x, height: endY - y };
  }
  const visible = frame(preview.left, preview.top, preview.right, preview.bottom);
  // Leave room for the quiet zones immediately outside the printed bars.
  const padX = guide.width * 0.12;
  const padY = guide.height * 0.20;
  const target = frame(
    Math.max(preview.left, guide.left - padX), Math.max(preview.top, guide.top - padY),
    Math.min(preview.right, guide.right + padX), Math.min(preview.bottom, guide.bottom + padY),
  );
  return { visible, target: target.width > 0 && target.height > 0 ? target : visible };
}

export async function loadFallbackDecoder({ format, photo = false, getScanFrames } = {}) {
  const zx = await import('@zxing/library');
  const hints = new Map([
    [zx.DecodeHintType.POSSIBLE_FORMATS, formatsFor(format).map((name) => zx.BarcodeFormat[name.toUpperCase()])],
    [zx.DecodeHintType.TRY_HARDER, true],
  ]);
  const reader = new zx.MultiFormatReader();
  reader.setHints(hints);
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) throw new Error('Camera frames are unavailable');

  let attempt = 0;
  function decode(source, frame, inverted, rotate = false, size, enhance = false) {
    const cap = size || (photo ? 1800 : format === 'linear' ? 1440 : 960);
    const scale = Math.min(1, cap / Math.max(frame.width, frame.height));
    const width = Math.round((rotate ? frame.height : frame.width) * scale);
    const height = Math.round((rotate ? frame.width : frame.height) * scale);
    if (!width || !height) return null;
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    context.save();
    try {
      if (rotate) {
        context.translate(width, 0);
        context.rotate(Math.PI / 2);
      }
      context.drawImage(source, frame.x, frame.y, frame.width, frame.height, 0, 0,
        rotate ? height : width, rotate ? width : height);
    } finally {
      context.restore();
    }
    const rgba = context.getImageData(0, 0, width, height).data;
    const grayscale = barcodeLuminance(rgba, width, height, { enhance, inverted });
    const bitmap = new zx.BinaryBitmap(new zx.HybridBinarizer(new zx.RGBLuminanceSource(grayscale, width, height)));
    try {
      return reader.decodeWithState(bitmap).getText();
    } catch (error) {
      if (error instanceof zx.NotFoundException || error instanceof zx.ChecksumException || error instanceof zx.FormatException) return null;
      throw error;
    }
  }

  return (source) => {
    const width = source.videoWidth ?? source.naturalWidth;
    const height = source.videoHeight ?? source.naturalHeight;
    if (!width || !height) return null;
    if (!photo) {
      const index = attempt++;
      if (format !== 'linear') return decode(source, barcodeFrame(width, height, format, index), index % 8 >= 4);

      const frames = getScanFrames?.(source, width, height);
      const [region, size, mode] = LINEAR_PASSES[index % LINEAR_PASSES.length];
      const frame = region === 'visible'
        ? frames?.visible || { x: 0, y: 0, width, height }
        : frames?.target || barcodeFrame(width, height, format, index % 3);
      return decode(source, frame, mode === 'inverted', mode === 'vertical', size,
        mode === 'enhanced' || mode === 'vertical');
    }
    const full = { x: 0, y: 0, width, height };
    for (const frame of [barcodeFrame(width, height, format, 0), full]) {
      for (const rotate of [false, true]) {
        for (const inverted of [false, true]) {
          const code = decode(source, frame, inverted, rotate);
          if (code) return code;
        }
        if (format !== 'qr') {
          const enhanced = decode(source, frame, false, rotate, undefined, true);
          if (enhanced) return enhanced;
        }
      }
    }
    return null;
  };
}

export async function readBarcodePhoto(file, format) {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    const loaded = new Promise((resolve, reject) => {
      image.onload = resolve;
      image.onerror = reject;
    });
    image.src = url;
    const [decode] = await Promise.all([loadFallbackDecoder({ format, photo: true }), loaded]);
    return decode(image);
  } finally {
    URL.revokeObjectURL(url);
  }
}
