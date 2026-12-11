import { get, set } from 'idb-keyval';
import { supabase } from '@/lib/supabase';
import { mediaUrl } from '@/lib/media';
import { EMBEDDING_VERSION, normalizeVisualVector, visualCosine } from './kasir-visual-embedding.mjs';

const SIZE = 320;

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
  worker.onmessage = ({data}) => {
    if (pending?.id !== data.id) return;
    if (Number.isFinite(data.download)) { onDownload?.(data.download); return; }
    if (data.error) pending.reject(new Error(data.error));
    else pending.resolve(data.vector);
  };
  worker.onerror = error => close(new Error(error.message || 'Worker model gagal dimulai'));
  signal.addEventListener('abort', abort, { once:true });
  if (signal.aborted) abort();
  return async function request(pixels) {
    if (closed) throw closed;
    if (pending) throw new Error('Worker model sedang digunakan');
    const id = ++nextId;
    const timer = setTimeout(() => close(new Error(pixels ? 'Inference melewati batas waktu' : 'Model melewati batas waktu unduh')), pixels ? 12000 : 90000);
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

export async function catalogReferences(scope, signal) {
  if (!supabase) throw new Error('Koneksi katalog belum dikonfigurasi');
  const references = [];
  const pageSize = 250;
  for (let start = 0; ; start += pageSize) {
    const { data, error } = await supabase.from('media_links')
      .select('id,entity_id,media!inner(kos_id,thumb_path,path,uploaded_at)')
      .eq('kos_id', scope).eq('entity', 'product').eq('media.kos_id', scope)
      .is('media.deleted_at', null).not('media.uploaded_at', 'is', null)
      .order('id').range(start, start + pageSize - 1).abortSignal(signal);
    if (error) throw new Error(error.message);
    for (const link of data) {
      const path = link.media?.thumb_path || link.media?.path;
      if (path) references.push({ id:link.id, productId:link.entity_id, path, fullPath:link.media.path, version:link.media.uploaded_at });
    }
    if (data.length < pageSize) return references;
  }
}

export function framePixels(canvas, box = { x:0, y:0, width:canvas.width, height:canvas.height }) {
  const resized = document.createElement('canvas');
  const scale = Math.min(1, SIZE / Math.max(box.width, box.height));
  resized.width = Math.max(1, Math.round(box.width * scale));
  resized.height = Math.max(1, Math.round(box.height * scale));
  const ctx = resized.getContext('2d', { willReadFrequently:true });
  if (!ctx) throw new Error('Canvas embedding tidak tersedia');
  ctx.drawImage(canvas, box.x, box.y, box.width, box.height, 0, 0, resized.width, resized.height);
  const pixels = ctx.getImageData(0, 0, resized.width, resized.height);
  resized.width = resized.height = 0;
  return pixels;
}

async function referencePixels(path, signal) {
  signal.throwIfAborted();
  const request = new AbortController();
  const abort = () => request.abort(signal.reason);
  const timeout = setTimeout(() => request.abort(new Error('Foto katalog melewati batas waktu')), 8000);
  signal.addEventListener('abort', abort, { once:true });
  let blob;
  try {
    const url = mediaUrl(path);
    if (!url) throw new Error('Alamat storage belum dikonfigurasi');
    const response = await fetch(url, { signal:request.signal });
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
    return framePixels(image, { x:0, y:0, width:image.naturalWidth, height:image.naturalHeight });
  } finally { URL.revokeObjectURL(source); }
}

export async function indexReference(reference, stored, encode, signal) {
  if (stored?.path === reference.path && stored.version === reference.version) {
    const vector = normalizeVisualVector(stored.vector);
    if (vector) return { ...reference, vector };
  }
  let pixels;
  try {
    pixels = await referencePixels(reference.path, signal).catch(error => {
      if (!reference.fullPath || reference.fullPath === reference.path || signal.aborted) throw error;
      return referencePixels(reference.fullPath, signal);
    });
  } catch (error) {
    throw new Error(error?.message || String(error), { cause:'catalog_storage' });
  }
  return { ...reference, vector:await encode(pixels) };
}

const indexKey = (account, scope) => ['prasara-visual', EMBEDDING_VERSION, account, scope].join(':');
export async function readVisualIndex(account, scope) {
  return (await get(indexKey(account, scope))) || {};
}
export async function saveVisualIndex(account, scope, entries) {
  await set(indexKey(account, scope), Object.fromEntries(entries));
}

export function searchVisualIndex(query, entries, activeIds) {
  const scores = new Map();
  if (!query) return scores;
  for (const { productId, vector } of entries.values()) {
    if (!activeIds.has(productId)) continue;
    const score = visualCosine(query, vector);
    if (score > (scores.get(productId) ?? -1)) scores.set(productId, score);
  }
  return scores;
}
