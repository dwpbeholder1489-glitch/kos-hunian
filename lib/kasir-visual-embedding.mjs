// "Sidik jari gambar" kemasan untuk Kasir › Visual. SATU tempat untuk model, ukuran vektor, dan cara menyimpannya.
// Model: DINOv2-small (Meta, lisensi Apache-2.0) versi terkuantisasi 8-bit ±24 MB, berjalan di HP (ONNX Runtime WASM).
// Dipilih lewat uji 300 produk ritel nyata (RP2K, Des 2026): lebih akurat & ±3× lebih cepat daripada MobileCLIP/CLIP kecil.
// Mengganti model = ganti MODEL_KEY: vektor lama otomatis tidak dipakai dan dihitung ulang (product_visual_vectors per model).
export const MODEL_ID = 'Xenova/dinov2-small';
export const MODEL_REVISION = 'c2bb04a51fab207c420665f1946016107bffc701';
export const MODEL_DTYPE = 'q8';
export const DIMENSIONS = 384;
export const MODEL_KEY = 'dinov2s-q8-cls-v1';

export function normalizeVisualVector(data) {
  if (data?.length !== DIMENSIONS) return null;
  let sum = 0;
  for (let i = 0; i < DIMENSIONS; i++) sum += data[i] * data[i];
  const length = Math.sqrt(sum);
  return Number.isFinite(length) && length > 0 ? Float32Array.from(data, value => value / length) : null;
}

export function visualCosine(a, b) {
  let sum = 0;
  for (let i = 0; i < DIMENSIONS; i++) sum += a[i] * b[i];
  return Math.max(-1, Math.min(1, sum));
}

// Disimpan sebagai int8 (384 byte): skala per vektor, lalu dinormalkan ulang saat dibaca. Selisih cosine < 0,002.
export function quantizeVisualVector(vector) {
  let max = 0;
  for (let i = 0; i < DIMENSIONS; i++) max = Math.max(max, Math.abs(vector[i]));
  const out = new Int8Array(DIMENSIONS);
  if (!(max > 0)) return out;
  for (let i = 0; i < DIMENSIONS; i++) out[i] = Math.round(vector[i] / max * 127);
  return out;
}

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
export function visualVectorToBase64(vector) {
  const bytes = new Uint8Array(quantizeVisualVector(vector).buffer);
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const n = (bytes[i] << 16) | ((bytes[i + 1] ?? 0) << 8) | (bytes[i + 2] ?? 0);
    out += B64[n >> 18 & 63] + B64[n >> 12 & 63] + (i + 1 < bytes.length ? B64[n >> 6 & 63] : '=') + (i + 2 < bytes.length ? B64[n & 63] : '=');
  }
  return out;
}

export function visualVectorFromBase64(text) {
  const clean = String(text || '').replace(/[^A-Za-z0-9+/]/g, '');
  const bytes = new Uint8Array(Math.floor(clean.length * 3 / 4));
  let j = 0;
  for (let i = 0; i < clean.length; i += 4) {
    const n = (B64.indexOf(clean[i]) << 18) | (B64.indexOf(clean[i + 1]) << 12) | ((B64.indexOf(clean[i + 2]) & 63) << 6) | (B64.indexOf(clean[i + 3]) & 63);
    if (j < bytes.length) bytes[j++] = n >> 16 & 255;
    if (j < bytes.length) bytes[j++] = n >> 8 & 255;
    if (j < bytes.length) bytes[j++] = n & 255;
  }
  if (bytes.length !== DIMENSIONS) return null;
  return normalizeVisualVector(new Int8Array(bytes.buffer));
}

// Kemasan tinggi (botol) & lebar (rentengan) diberi bingkai putih agar seluruh label ikut, lalu diproses model.
export async function loadVisualEncoder({ AutoProcessor, AutoModel, RawImage }, options) {
  const [processor, model] = await Promise.all([
    AutoProcessor.from_pretrained(MODEL_ID, options),
    AutoModel.from_pretrained(MODEL_ID, { ...options, dtype: MODEL_DTYPE }),
  ]);
  return async ({ data, width, height }) => {
    const side = Math.max(width, height);
    const rgb = new Uint8ClampedArray(side * side * 3).fill(255);
    const top = Math.floor((side - height) / 2);
    const left = Math.floor((side - width) / 2);
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      const src = (y * width + x) * 4;
      const dst = ((top + y) * side + left + x) * 3;
      const alpha = data[src + 3] / 255;
      for (let channel = 0; channel < 3; channel++) rgb[dst + channel] = data[src + channel] * alpha + 255 * (1 - alpha);
    }
    const { last_hidden_state: hidden } = await model(await processor(new RawImage(rgb, side, side, 3)));
    // Token pertama (CLS) = ringkasan seluruh gambar.
    const vector = normalizeVisualVector(hidden.data.subarray(0, hidden.dims.at(-1)));
    if (!vector) throw new Error('Sidik jari gambar tidak valid');
    return vector;
  };
}
