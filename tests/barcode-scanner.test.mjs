import assert from 'node:assert/strict';
import test from 'node:test';
import { barcodeCameraControls, barcodeFrame, barcodePreviewFrames, createBarcodeReader, loadFallbackDecoder, openBarcodeCamera, previewBarcodeCamera } from '../lib/barcode-scanner.mjs';

test('camera retries flexible constraints when the preferred camera is unavailable', async () => {
  const requests = [];
  const stream = {};
  const mediaDevices = { async getUserMedia(options) {
    requests.push(options);
    if (requests.length === 1) throw new DOMException('Camera unavailable', 'OverconstrainedError');
    return stream;
  } };
  assert.equal(await openBarcodeCamera(mediaDevices, new AbortController().signal), stream);
  assert.equal(requests[0].video.facingMode.ideal, 'environment');
  assert.deepEqual(requests[1], { video: true, audio: false });
});

test('permission denial is forwarded without another camera prompt', async () => {
  let n = 0;
  const mediaDevices = { async getUserMedia() { n++; throw new DOMException('Denied', 'NotAllowedError'); } };
  await assert.rejects(openBarcodeCamera(mediaDevices, new AbortController().signal), { name: 'NotAllowedError' });
  assert.equal(n, 1);
});

test('a camera stream arriving after the dialog closed has all tracks stopped', async () => {
  const controller = new AbortController();
  let finish;
  let stops = 0;
  const mediaDevices = { getUserMedia: () => new Promise((resolve) => { finish = resolve; }) };
  const pending = openBarcodeCamera(mediaDevices, controller.signal);
  controller.abort();
  finish({ getTracks: () => [{ stop() { stops++; } }] });
  await assert.rejects(pending, { name: 'AbortError' });
  assert.equal(stops, 1);
});

test('a preview without camera frames times out', async () => {
  const video = Object.assign(new EventTarget(), { readyState: 0, videoWidth: 0, play: async () => {} });
  await assert.rejects(previewBarcodeCamera(video, {}, new AbortController().signal, 5), { name: 'PreviewError' });
  assert.equal(video.muted, true);
  assert.equal(video.playsInline, true);
});

test('fallback handles missing and broken native detector startup', async () => {
  class UnsupportedDetector {
    static async getSupportedFormats() { return ['ean_13']; }
    constructor() { throw new Error('Unsupported on device'); }
  }
  for (const Detector of [undefined, UnsupportedDetector]) {
    const states = [];
    const frame = {};
    const reader = await createBarcodeReader({
      Detector,
      loadFallback: async () => (source) => { assert.equal(source, frame); return '5901234123457'; },
      onFallback: (state) => states.push(state),
    });
    assert.equal(reader.usingNative, false);
    assert.equal(await reader.read(frame), '5901234123457');
    assert.deepEqual(states, ['loading', 'ready']);
  }
});

test('product barcode mode excludes the QR printed alongside the barcode', async () => {
  class Detector {
    static async getSupportedFormats() { return ['ean_13', 'qr_code']; }
    constructor(options) { assert.deepEqual(options.formats, ['ean_13']); }
    async detect() { return [{ rawValue: '5901234123457' }]; }
  }
  const reader = await createBarcodeReader({ Detector, format: 'linear' });
  assert.equal(await reader.read({}), '5901234123457');
});

test('product frame targets the center and still checks the full image', () => {
  assert.deepEqual(barcodeFrame(1000, 1800, 'linear', 0), { x: 60, y: 612, width: 880, height: 576 });
  assert.deepEqual(barcodeFrame(1000, 1800, 'linear', 3), { x: 0, y: 0, width: 1000, height: 1800 });
});

test('preview guide maps to sensor pixels with quiet-zone padding and the visible crop', () => {
  const result = barcodePreviewFrames(1600, 800,
    { left: 20, top: 100, right: 420, bottom: 500, width: 400, height: 400 },
    { left: 70, top: 180, right: 320, bottom: 300, width: 250, height: 120 });
  assert.deepEqual(result, {
    visible: { x: 400, y: 0, width: 800, height: 800 },
    target: { x: 440, y: 112, width: 620, height: 336 },
  });
});

test('native failure during scan switches once and decodes the current frame', async () => {
  let reads = 0;
  let fallbackStarts = 0;
  class Detector {
    static async getSupportedFormats() { return ['ean_13', 'unsupported_here']; }
    constructor(options) { assert.deepEqual(options, { formats: ['ean_13'] }); }
    async detect() { reads++; if (reads === 1) return []; throw new Error('Failed on frame'); }
  }
  const reader = await createBarcodeReader({ Detector, loadFallback: async () => {
    fallbackStarts++;
    return () => 'TEST-007';
  } });
  assert.equal(reader.usingNative, true);
  assert.equal(await reader.read({}), null);
  assert.equal(await reader.read({}), 'TEST-007');
  assert.equal(reader.usingNative, false);
  assert.equal(await reader.read({}), 'TEST-007');
  assert.equal(fallbackStarts, 1);
});

test('the bundled fallback reads EAN-13 from camera pixels', async () => {
  // EAN-13 for 5901234123457, including start, center, and end guards.
  const bars = '10100010110100111011001100100110111101001110101010110011011011001000010101110010011101000100101';
  const width = 360;
  const height = 150;
  const image = new Uint8ClampedArray(width * height * 4).fill(255);
  for (let y = 20; y < 130; y++) {
    for (let x = 0; x < bars.length; x++) {
      if (bars[x] === '0') continue;
      for (let pixel = 0; pixel < 3; pixel++) {
        const index = (y * width + 38 + x * 3 + pixel) * 4;
        image.fill(0, index, index + 3);
      }
    }
  }
  const documentBefore = globalThis.document;
  globalThis.document = {
    createElement: () => ({ getContext: () => ({ drawImage() {}, save() {}, restore() {}, getImageData: () => ({ data: image }) }) }),
  };
  try {
    const read = await loadFallbackDecoder();
    assert.equal(read({ videoWidth: width, videoHeight: height }), '5901234123457');
  } finally {
    if (documentBefore === undefined) delete globalThis.document;
    else globalThis.document = documentBefore;
  }
});

test('product (linear) camera mode reads a barcode on almost every frame across crops and sizes', async () => {
  // EAN-13 5901234123457 inside a 1280x720 camera frame; the fake canvas resamples the drawn crop (nearest neighbour).
  const bars = '10100010110100111011001100100110111101001110101010110011011011001000010101110010011101000100101';
  const W = 1280;
  const H = 720;
  let label = { x: 400, y: 300, module: 5, height: 120 };
  let faint = false;
  const pixel = (x, y) => {
    const i = Math.floor((x - label.x) / label.module);
    if (!faint) return y > label.y && y < label.y + label.height && bars[i] === '1' ? 0 : 255;
    const barAt = (dx) => y > label.y && y < label.y + label.height
      && bars[Math.floor((x + dx - label.x) / label.module)] === '1';
    // Low-contrast dim exposure plus a 3-tap blur around each printed edge.
    return Math.round(59 - 11 * (0.25 * barAt(-1) + 0.5 * barAt(0) + 0.25 * barAt(1)));

  };
  let drawn;
  const documentBefore = globalThis.document;
  globalThis.document = {
    createElement: () => ({
      width: 0,
      height: 0,
      getContext() {
        const canvas = this;
        return {
          save() {}, restore() {}, translate() {}, rotate() {},
          drawImage(_s, sx, sy, sw, sh) { drawn = { sx, sy, sw, sh }; },
          getImageData: () => {
            const { width, height } = canvas;
            const data = new Uint8ClampedArray(width * height * 4);
            for (let y = 0; y < height; y++) {
              for (let x = 0; x < width; x++) {
                const v = pixel(drawn.sx + (x * drawn.sw) / width, drawn.sy + (y * drawn.sh) / height);
                data.fill(v, (y * width + x) * 4, (y * width + x) * 4 + 3);
              }
            }
            return { data };
          },
        };
      },
    }),
  };
  try {
    const read = await loadFallbackDecoder({ format: 'linear' });
    const results = Array.from({ length: 12 }, () => read({ videoWidth: W, videoHeight: H }));
    const ok = results.filter((code) => code === '5901234123457').length;
    assert.ok(ok >= 10, `read ${ok}/12 frames: ${results.join(',')}`);

    label = { x: 330, y: 565, module: 2, height: 40 };
    const readOffCenter = await loadFallbackDecoder({
      format: 'linear',
      getScanFrames: () => ({
        target: { x: 260, y: 170, width: 760, height: 360 },
        visible: { x: 140, y: 0, width: 1000, height: 720 },
      }),
    });
    assert.deepEqual(
      Array.from({ length: 4 }, () => readOffCenter({ videoWidth: W, videoHeight: H })),
      [null, null, null, '5901234123457'],
    );

    faint = true;
    label = { x: 400, y: 260, module: 4, height: 160 };
    const readFaint = await loadFallbackDecoder({ format: 'linear' });
    const camera = { videoWidth: W, videoHeight: H };
    assert.equal(readFaint(camera), null, 'raw dim frame is insufficient');
    assert.equal(readFaint(camera), '5901234123457', 'enhanced dim frame retains the exact digits and checksum');
    const readPhoto = await loadFallbackDecoder({ format: 'linear', photo: true });
    assert.equal(readPhoto({ naturalWidth: W, naturalHeight: H }), '5901234123457');

    label = { ...label, height: 0 };
    assert.deepEqual(Array.from({ length: 12 }, () => readFaint(camera)), Array(12).fill(null));
  } finally {
    if (documentBefore === undefined) delete globalThis.document;
    else globalThis.document = documentBefore;
  }
});

test('basic mobile retry prefers the selected camera without requiring 1080p', async () => {
  const requests = [];
  const stream = {};
  const mediaDevices = { async getUserMedia(options) {
    requests.push(options);
    if (requests.length === 1) throw new DOMException('Profile unavailable', 'OverconstrainedError');
    return stream;
  } };
  const signal = new AbortController().signal;
  assert.equal(await openBarcodeCamera(mediaDevices, signal, { detailed: true, facing: 'environment' }), stream);
  assert.equal(requests[0].video.width.ideal, 1920);
  assert.deepEqual(requests[1], { video: { facingMode: { ideal: 'environment' } }, audio: false });
});

test('optional fallback download failure does not interrupt a working mobile detector', async () => {
  let finish;
  const states = [];
  class Detector {
    async detect() { return [{ rawValue: '5901234123457' }]; }
  }
  const reader = await createBarcodeReader({ Detector, loadFallback: () => new Promise((_, reject) => { finish = reject; }),
    onFallback: (state) => states.push(state) });
  const pending = reader.useFallback();
  assert.equal(await reader.read({}), '5901234123457');
  finish(new Error('temporary download failure'));
  await assert.rejects(pending, /temporary/);
  assert.equal(reader.usingNative, true);
  assert.equal(await reader.read({}), '5901234123457');
  assert.deepEqual(states, ['loading', 'failed']);
});

test('preview mapping excludes letterboxing in the contain-based product sheet', () => {
  const result = barcodePreviewFrames(1280, 720,
    { left: 0, right: 400, top: 0, bottom: 400, width: 400, height: 400 },
    { left: 90, right: 310, top: 170, bottom: 230, width: 220, height: 60 },
    'contain');
  assert.deepEqual(result.visible, { x: 0, y: 0, width: 1280, height: 720 });
  assert.deepEqual(result.target, { x: 203, y: 225, width: 874, height: 270 });
});

test('camera controls keep the capture profile and each accepted camera preference', async () => {
  const trace = [];
  const constraints = { width: { ideal: 1920 }, facingMode: { ideal: 'environment' } };
  const track = {
    getConstraints: () => constraints, getSettings: () => ({ zoom: 2 }), readyState: 'live',
    async applyConstraints(value) {
      trace.push(value);
      if (value.advanced.at(-1).torch) throw new Error('Flash not available');
    },
  };
  const adjust = barcodeCameraControls(track);
  await Promise.all([adjust({ focusMode: 'continuous' }), adjust({ zoom: 2 }),
    assert.rejects(adjust({ torch: true }), /Flash not available/)]);
  assert.deepEqual(await adjust({ zoom: 1 }), { zoom: 2 });
  assert.deepEqual(trace.at(-1), { ...constraints, advanced: [{ focusMode: 'continuous', zoom: 1 }] });
  track.readyState = 'ended';
  await adjust({ torch: false });
  assert.equal(trace.length, 4);
});
