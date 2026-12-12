// Ukur akurasi Kasir › Visual dengan kode yang SAMA dengan aplikasi (encoder + aturan peringkat).
// Pakai: PRASARA_VISUAL_MODEL_DIR=/folder/model node scripts/benchmark-visual-scan.mjs /path/manifest.json
// manifest: { products:[{id,name,references:[path]}], samples:[{path, productId|null}] } — path relatif terhadap manifest.
// Foto sampel harus BERBEDA dari foto referensi. productId null = barang di luar katalog (seharusnya tanpa saran).
import { readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import * as transformers from '@huggingface/transformers';
import sharp from 'sharp';
import { loadVisualEncoder, MODEL_KEY, MODEL_REVISION, visualVectorFromBase64, visualVectorToBase64 } from '../lib/kasir-visual-embedding.mjs';
import { rankVisualCandidates, searchVisualIndex, VISUAL_RULES } from '../lib/kasir-visual-vectors.mjs';

const manifestPath = process.argv[2];
if (!manifestPath) throw new Error('Usage: node scripts/benchmark-visual-scan.mjs <manifest.json>');
const { products, samples } = JSON.parse(await readFile(manifestPath, 'utf8'));
const photo = path => resolve(dirname(manifestPath), path);
if (process.env.PRASARA_VISUAL_MODEL_DIR) {
  transformers.env.localModelPath = resolve(process.env.PRASARA_VISUAL_MODEL_DIR) + '/';
  transformers.env.allowRemoteModels = false;
}

async function pixels(path) {
  const { data, info } = await sharp(path).resize(320, 320, { fit: 'inside', withoutEnlargement: true })
    .ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { data: new Uint8ClampedArray(data), width: info.width, height: info.height };
}

const started = performance.now();
const encode = await loadVisualEncoder(transformers, { revision: MODEL_REVISION, device: 'cpu' });
const coldModelMs = Math.round(performance.now() - started);
// Referensi melewati jalur simpan server (int8 base64) agar hasilnya sama dengan di HP.
const refs = [];
for (const product of products) for (const ref of product.references || []) {
  refs.push({ products: [product.id], vector: visualVectorFromBase64(visualVectorToBase64(await encode(await pixels(photo(ref))))) });
}
const activeIds = new Set(products.map(p => p.id));
const known = { n: 0, top1: 0, top5: 0, suggested: 0, suggestedRight: 0, sure: 0, sureRight: 0 };
const unknown = { n: 0, suggested: 0, sure: 0 };
const ms = [];
for (const sample of samples) {
  const t = performance.now();
  const query = await encode(await pixels(photo(sample.path)));
  const scores = searchVisualIndex(query, refs, activeIds);
  const result = rankVisualCandidates({ products, scores });
  ms.push(performance.now() - t);
  const ranked = [...scores].sort((a, b) => b[1] - a[1]).map(([id]) => id);
  if (sample.productId === null) {
    unknown.n++;
    if (result.choices.length) unknown.suggested++;
    if (result.sure) unknown.sure++;
    continue;
  }
  known.n++;
  if (ranked[0] === sample.productId) known.top1++;
  if (ranked.slice(0, 5).includes(sample.productId)) known.top5++;
  if (result.choices.length) { known.suggested++; if (result.choices.some(c => c.productId === sample.productId)) known.suggestedRight++; }
  if (result.sure) { known.sure++; if (result.topId === sample.productId) known.sureRight++; }
}
ms.sort((a, b) => a - b);
console.log(JSON.stringify({ model: MODEL_KEY, rules: VISUAL_RULES, coldModelMs, medianMs: Math.round(ms[Math.floor(ms.length / 2)] || 0), known, unknown }, null, 2));
