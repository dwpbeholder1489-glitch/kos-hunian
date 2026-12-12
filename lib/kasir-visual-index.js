// Kasir › Visual di browser: worker model, katalog sidik jari foto (server), dan pengisian sidik jari foto yang belum ada.
import { supabase } from '@/lib/supabase';
import { mediaUrl } from '@/lib/media';
import { kvGet, kvSet } from '@/lib/offline';
import { DIMENSIONS, MODEL_KEY, visualVectorFromBase64, visualVectorToBase64 } from './kasir-visual-embedding.mjs';

const SIZE = 320;            // model memakai 224 px; 320 cukup untuk bingkai & foto katalog
const SAVE_BATCH = 8;
const CATALOG_TTL = 5 * 60 * 1000;
const catalogCache = new Map();

export function openVisualWorker(signal, onDownload) {
  const worker = new Worker(new URL('./kasir-visual.worker.js', import.meta.url), { type: 'module' });
  let pending = null;
  let nextId = 0;
  let closed;
  function close(error) {
    if (closed) return;
    closed = error;
    signal.removeEventListener('abort', abort);
    worker.terminate();
    pending?.reject(error);
  }
  const abort = () => close(signal.reason || new Error('Sesi visual berakhir'));
  worker.onmessage = ({ data }) => {
    if (pending?.id !== data.id) return;
    if (Number.isFinite(data.download)) { onDownload?.(data.download); return; }
    if (data.error) pending.reject(new Error(data.error));
    else pending.resolve(data.vector);
  };
  worker.onerror = error => close(new Error(error.message || 'Model gambar gagal dimulai'));
  signal.addEventListener('abort', abort, { once: true });
  if (signal.aborted) abort();
  // Satu permintaan pada satu waktu: pemanggil (loop kamera) berjalan berurutan.
  return async function request(pixels) {
    if (closed) throw closed;
    if (pending) throw new Error('Model gambar sedang dipakai');
    const id = ++nextId;
    const timer = setTimeout(() => close(new Error(pixels ? 'Model gambar terlalu lama' : 'Unduhan model gambar terlalu lama')), pixels ? 15000 : 180000);
    try {
      return await new Promise((resolve, reject) => {
        pending = { id, resolve, reject };
        worker.postMessage({ id, pixels }, pixels ? [pixels.data.buffer] : []);
      });
    } finally {
      clearTimeout(timer);
      pending = null;
    }
  };
}

// Katalog foto produk aktif + sidik jari yang sudah dihitung (oleh HP mana pun di bisnis ini).
// Salinan terakhir disimpan di HP (IndexedDB) agar Visual tetap jalan saat internet putus.
export async function loadVisualCatalog(scope, account, { fresh = false } = {}) {
  if (!supabase) throw new Error('Koneksi katalog belum dikonfigurasi');
  const key = scope + ':' + account;
  const cached = catalogCache.get(key);
  if (!fresh && cached && Date.now() - cached.at < CATALOG_TTL) return cached.data;
  const storeKey = ['vis', account, scope, MODEL_KEY].join(':');
  let data;
  try {
    const response = await supabase.rpc('visual_catalog', { p_kos: scope, p_model: MODEL_KEY });
    if (response.error) throw new Error(response.error.message);
    data = response.data;
    kvSet(storeKey, { at: Date.now(), data });
  } catch (error) {
    const saved = await kvGet(storeKey);
    if (!saved?.data) throw error;
    data = saved.data;
  }
  const refs = (data?.refs || []).map(ref => ({
    mediaId: ref.media_id, version: ref.version, path: ref.path, fullPath: ref.full,
    products: ref.products || [], vector: ref.vec ? visualVectorFromBase64(ref.vec) : null,
  }));
  const result = { products: data?.products || 0, with_photo: data?.with_photo || 0, refs };
  catalogCache.set(key, { at: Date.now(), data: result });
  return result;
}

export function framePixels(source, box) {
  const area = box || { x: 0, y: 0, width: source.naturalWidth || source.width, height: source.naturalHeight || source.height };
  const resized = document.createElement('canvas');
  const scale = Math.min(1, SIZE / Math.max(area.width, area.height));
  resized.width = Math.max(1, Math.round(area.width * scale));
  resized.height = Math.max(1, Math.round(area.height * scale));
  const ctx = resized.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('Canvas tidak tersedia');
  ctx.drawImage(source, area.x, area.y, area.width, area.height, 0, 0, resized.width, resized.height);
  const pixels = ctx.getImageData(0, 0, resized.width, resized.height);
  resized.width = resized.height = 0;
  return pixels;
}

async function photoPixels(path, signal) {
  const url = mediaUrl(path);
  if (!url) throw new Error('Alamat foto belum dikonfigurasi');
  const request = new AbortController();
  const abort = () => request.abort(signal.reason);
  const timeout = setTimeout(() => request.abort(new Error('Foto katalog terlalu lama')), 10000);
  signal.addEventListener('abort', abort, { once: true });
  let blob;
  try {
    const response = await fetch(url, { signal: request.signal });
    if (!response.ok) throw new Error('Foto katalog HTTP ' + response.status);
    blob = await response.blob();
  } finally {
    signal.removeEventListener('abort', abort);
    clearTimeout(timeout);
  }
  const source = URL.createObjectURL(blob);
  try {
    const image = new Image();
    image.src = source;
    await image.decode();
    signal.throwIfAborted();
    return framePixels(image);
  } finally { URL.revokeObjectURL(source); }
}

// Hitung sidik jari satu foto katalog (thumbnail dulu, foto asli bila thumbnail gagal).
export async function encodeReference(ref, encode, signal) {
  const pixels = await photoPixels(ref.path, signal).catch(error => {
    if (!ref.fullPath || ref.fullPath === ref.path || signal.aborted) throw error;
    return photoPixels(ref.fullPath, signal);
  });
  return encode(pixels);
}

// Antrean simpan ke server: dikirim per 8 foto; galat simpan tidak menghentikan pemindaian (vektor tetap dipakai di HP ini).
export function createVectorSaver(scope) {
  let queue = [];
  let sending = null;
  async function flush(all = false) {
    if (sending || !supabase) return sending;
    if (!queue.length || (!all && queue.length < SAVE_BATCH)) return null;
    const items = queue.splice(0, 40);
    sending = supabase.rpc('visual_vector_save', { p_kos: scope, p_model: MODEL_KEY, p_dim: DIMENSIONS, p_items: items })
      .then(({ error }) => { if (error) throw error; for (const key of catalogCache.keys()) if (key.startsWith(scope + ':')) catalogCache.delete(key); })
      .catch(() => {})
      .finally(() => { sending = null; });
    return sending;
  }
  return {
    add(ref, vector) {
      queue.push({ media_id: ref.mediaId, version: ref.version, vec: visualVectorToBase64(vector) });
      flush();
    },
    flush: () => flush(true),
    get pending() { return queue.length; },
  };
}
