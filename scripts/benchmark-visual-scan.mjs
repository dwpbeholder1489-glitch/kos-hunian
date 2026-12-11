import { readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as transformers from '@huggingface/transformers';
import sharp from 'sharp';
import { createWorker, OEM, PSM } from 'tesseract.js';
import { loadVisualEncoder, MODEL_REVISION, visualCosine } from '../lib/kasir-visual-embedding.mjs';
import { inspectVisualFrame, rankVisualFrame } from '../lib/kasir-visual-hybrid.mjs';
import { buildVisualSignature, matchLiveVisual } from '../lib/kasir-visual-match.mjs';
import { prepareFrame } from '../lib/product-photo-ocr.js';

const manifestPath = process.argv[2];
if (!manifestPath) throw new Error('Usage: node scripts/benchmark-visual-scan.mjs <manifest.json>');
const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
const { products, samples } = manifest;
const photo = path => resolve(dirname(manifestPath), path);
const cachePath = new URL('../node_modules/@tesseract.js-data/eng/4.0.0_best_int/', import.meta.url);
const now = () => performance.now();

if (process.env.PRASARA_VISUAL_MODEL_DIR) {
  transformers.env.localModelPath = resolve(process.env.PRASARA_VISUAL_MODEL_DIR) + '/';
  transformers.env.allowRemoteModels = false;
}

async function pixels(image, limit, box) {
  let pipeline = sharp(image);
  if (box) pipeline = pipeline.extract(box);
  const { data, info } = await pipeline.resize(limit,limit,{fit:'inside',withoutEnlargement:true})
    .ensureAlpha().raw().toBuffer({resolveWithObject:true});
  return { data:new Uint8ClampedArray(data), width:info.width,height:info.height };
}

async function recognize(worker, image, inverted, box) {
  const frame = await pixels(image,960,box);
  prepareFrame({ getImageData:()=>frame, putImageData:()=>{} },frame.width,frame.height,inverted);
  const file = await sharp(Buffer.from(frame.data.buffer), {
    raw:{ width:frame.width, height:frame.height, channels:4 },
  }).png().toBuffer();
  const { data } = await worker.recognize(file);
  return data.text;
}

function imageBox(image, normalized) {
  if (!normalized) return undefined;
  const left = Math.floor(normalized.x * image.width);
  const top = Math.floor(normalized.y * image.height);
  return { left,top, width:Math.min(image.width-left,Math.ceil(normalized.width*image.width)),
    height:Math.min(image.height-top,Math.ceil(normalized.height*image.height)) };
}

function metrics(rows, engine) {
  const known = rows.filter(row=>row.expected!==null);
  const unknown = rows.filter(row=>row.expected===null);
  const latencies = rows.map(row=>row[engine].ms).sort((a,b)=>a-b);
  const mid = Math.floor(latencies.length / 2);
  return {
    known:known.length, unknown:unknown.length,
    top1:known.filter(row=>row[engine].ids[0]===row.expected).length,
    top5:known.filter(row=>row[engine].ids.includes(row.expected)).length,
    noSuggestion:known.filter(row=>row[engine].ids.length===0).length,
    unknownOfferedReview:unknown.filter(row=>row[engine].ids.length>0).length,
    unknownEligibleForAuto:unknown.filter(row=>row[engine].kind==='certain').length,
    medianMs:Math.round(latencies.length % 2 ? latencies[mid] : (latencies[mid-1]+latencies[mid])/2),
  };
}

const start = now();
const encode = await loadVisualEncoder(transformers,{revision:MODEL_REVISION,device:'cpu'});
const coldModelMs = Math.round(now()-start);
const worker = await createWorker('eng',OEM.LSTM_ONLY,{
  langPath:fileURLToPath(cachePath), cacheMethod:'none',
});
try {
  await worker.setParameters({ tessedit_pageseg_mode:PSM.SPARSE_TEXT });
  const vectors = new Map();
  const signatures = {};
  for (const product of products) {
    const references = product.references || [];
    vectors.set(product.id,[]);
    for (const reference of references) vectors.get(product.id).push(await encode(await pixels(photo(reference),320)));
    // The legacy RPC exposed only the first thumbnail for a product.
    if (references[0]) signatures[product.id] = [buildVisualSignature(await pixels(photo(references[0]),128))];
  }
  const rows = [];
  for (const [index, query] of samples.entries()) {
    const file = photo(query.path);
    const image = await sharp(file).metadata();
    const beganLegacy = now();
    const legacySignature = buildVisualSignature(await pixels(file,112));
    const legacyText = await recognize(worker,file,index%2===1);
    const pre = matchLiveVisual({text:legacyText,frameSignature:legacySignature,products});
    const shortlist = Object.fromEntries(pre.choices.slice(0,6).map(({productId})=>[productId,signatures[productId] || []]));
    const legacy = matchLiveVisual({text:legacyText,frameSignature:legacySignature,products,signatures:shortlist});
    const legacyMs = now()-beganLegacy;

    const beganHybrid = now();
    const quality = inspectVisualFrame(await pixels(file,96));
    const box = imageBox(image, index%3===0 ? null : quality.box);
    const similarities = new Map();
    let text = '';
    if (!quality.reason) {
      const [queryVector, read] = await Promise.all([
        pixels(file,320,box).then(encode),recognize(worker,file,index%2===1,box),
      ]);
      text = read;
      for (const [id,refs] of vectors) if (refs.length) {
        similarities.set(id,Math.max(...refs.map(ref=>visualCosine(queryVector,ref))));
      }
    }
    const hybrid = rankVisualFrame({products,text,similarities});
    const hybridMs = now()-beganHybrid;
    const result = (item,ms) => ({kind:item.kind,ids:item.choices.slice(0,5).map(row=>row.productId),ms:Math.round(ms)});
    rows.push({ photo:query.path,expected:query.productId,legacy:result(legacy,legacyMs),hybrid:result(hybrid,hybridMs) });
  }
  console.log(JSON.stringify({ coldModelMs, legacy:metrics(rows,'legacy'), hybrid:metrics(rows,'hybrid'), rows },null,2));
} finally {
  await worker.terminate();
}
