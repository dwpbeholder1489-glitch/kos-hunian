#!/usr/bin/env node
/** Offline, consented-image benchmark. No source image or embedding is retained by this script. */
import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';
import { dirname, isAbsolute, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { performance } from 'node:perf_hooks';
import { createRequire } from 'node:module';
const sharp = createRequire(import.meta.url)('sharp');

const args = Object.fromEntries(process.argv.slice(2).map(arg => {
  const split = arg.indexOf('=');
  return split < 0 ? [arg.replace(/^--/,''), true] : [arg.slice(2,split), arg.slice(split+1)];
}));
if (!args.manifest || args.help) {
  console.log('Usage: node scripts/benchmark-visual-embedding.mjs --manifest=/tmp/items.json [--output=/tmp/report.json] [--module=./lib/kasir-visual-embedding.js] [--model=/tmp/weights.onnx] [--detector=/tmp/detector.onnx] [--device=wasm] [--no-synthetic] [--ocr] [--quiet]');
  process.exit(args.help?0:2);
}
const manifestPath=resolve(args.manifest), manifest=JSON.parse(await readFile(manifestPath,'utf8'));
const file=path=>isAbsolute(path)?path:resolve(dirname(manifestPath),path);
const items=manifest.items;
if(!Array.isArray(items)||items.length<2||new Set(items.map(i=>i.id)).size!==items.length||items.some(i=>typeof i.id!=='string'||!i.ref?.path))throw Error('Invalid manifest: unique items and ref.path are required');
const threshold=Number(args['probe-similarity']??.85);
const gap=Number(args['probe-margin']??.035);
if (!Number.isFinite(threshold) || !Number.isFinite(gap)) throw Error('Invalid probe thresholds');
const wantSynthetic=!args['no-synthetic'];
const transform=['brightness','scale','angle'];
const tell=(phase,index,total)=>{if(!args.quiet&&(index===1||index%10===0||index===total)) console.error(phase,index+'/'+total);};
const normalizeWords=text=>String(text).normalize('NFKD').toLowerCase().replace(/\p{M}/gu,'').replace(/[^\p{L}\p{N}]+/gu,' ').trim();
async function ocrPhoto({input,terms=[]}) {
  const start=performance.now();
  const png=await sharp(Buffer.from(input.data),{raw:{width:input.width,height:input.height,channels:4}}).png().toBuffer();
  const result=await new Promise((done,reject)=>{
    const child=spawn('tesseract',['stdin','stdout','-l',args['ocr-language']||'eng','--psm','11'],{timeout:20000});
    const chunks=[];
    child.stdout.on('data',part=>chunks.push(part));
    child.stderr.resume(); child.stdin.on('error',()=>{});
    child.on('error',reject);
    child.on('exit',code=>code===0?done(Buffer.concat(chunks).toString()):reject(Error('OCR exited with status '+code)));
    child.stdin.end(png);
  });
  const text=normalizeWords(result);
  return {ms:performance.now()-start,chars:text.length,expected:terms.length,matched:terms.filter(t=>(' '+text+' ').includes(' '+normalizeWords(t)+' ')).length};
}
const mod=await import(pathToFileURL(resolve(args.module||'./lib/kasir-visual-embedding.js')));
const weights=args.model?await readFile(resolve(args.model)):null;
const detector=args.detector?await readFile(resolve(args.detector)):null;
const offlineAsset=(bytes)=>new Response(bytes,{headers:{'content-length':String(bytes.byteLength)}});
const initAt=performance.now();
const runtime=await mod.createVisualEmbeddingRuntime({
  preferDevice:args.device||'wasm',
  ortModule:createRequire(import.meta.url)('onnxruntime-web'),
  ...(weights||detector?{fetcher:async (url,options)=> {
    const target=String(url);
    if(weights&&target===mod.VISUAL_EMBEDDING_URL) return offlineAsset(weights);
    if(detector&&target===mod.VISUAL_DETECTION_URL) return offlineAsset(detector);
    return fetch(url,options);
  }}:{}),
});
const initMs=performance.now()-initAt;
let firstInferenceMs=null;
const asHash=buf=>createHash('sha256').update(buf).digest('hex');
const luminance={r:44,g:49,b:46,alpha:1};
const decoded=async (entry,type=null) => {
  const bytes=await readFile(file(entry.path));
  let png=sharp(bytes).autoOrient().resize({width:512,height:512,fit:'inside',withoutEnlargement:true}).removeAlpha();
  let pixels=await png.png().toBuffer({resolveWithObject:true});
  if (entry.crop) {
    const [x,y,w,h]=entry.crop.map(Number);
    const width=pixels.info.width, height=pixels.info.height;
    const left=Math.max(0,Math.floor(x*width)), top=Math.max(0,Math.floor(y*height));
    if (![x,y,w,h].every(Number.isFinite)||left>=width||top>=height||!(w>0&&h>0)) throw Error('Invalid crop');
    const area={left,top,width:Math.min(width-left,Math.max(1,Math.round(w*width))),height:Math.min(height-top,Math.max(1,Math.round(h*height)))};
    pixels=await sharp(pixels.data).extract(area).png().toBuffer({resolveWithObject:true});
  }
  const {width,height}=pixels.info;
  png=sharp(pixels.data);
  if(type==='brightness') png=png.modulate({brightness:.62,saturation:.74});
  if(type==='scale') png=png.resize(Math.max(1,Math.round(width*.72)),Math.max(1,Math.round(height*.72)),{fit:'contain',background:luminance}).extend({left:Math.round(width*.14),right:Math.round(width*.14),top:Math.round(height*.14),bottom:Math.round(height*.14),background:luminance});
  if(type==='angle') {
    const rotated=await png.rotate(12,{background:luminance}).png().toBuffer();
    png=sharp(rotated).resize(width,height,{fit:'cover',position:'centre'});
  }
  const {data,info}=await png.ensureAlpha().raw().toBuffer({resolveWithObject:true});
  return {input:{data:new Uint8ClampedArray(data),width:info.width,height:info.height},hash:asHash(bytes)};
};
const refRows=[];
const embeddings=[];
async function extract(entry,type,detect=false,ocrTerms=null){
  const start=performance.now();
  const {input,hash}=await decoded(entry,type);
  const ready=performance.now();
  const result=await runtime.embed(input,{detect});
  const inferMs=performance.now()-ready;
  if(firstInferenceMs===null) firstInferenceMs=inferMs;
  if(!result?.embedding?.length) throw Error('Model produced no embedding');
  const embedding=Array.from(result.embedding);
  if(embedding.some(v=>!Number.isFinite(v))) throw Error('Model produced nonfinite embedding');
  const norm=Math.hypot(...embedding);
  if(!norm) throw Error('Model produced zero vector');
  const totalMs=performance.now()-start;
  return {embedding:embedding.map(v=>v/norm),inferMs,totalMs,hash,crop:result.crop,ocr:ocrTerms&&await ocrPhoto({input,terms:ocrTerms})};
}
const dot=(a,b)=>a.reduce((sum,part,i)=>sum+part*b[i],0);
for(const [index,item] of items.entries()){
  const x=await extract(item.ref);
  tell('References',index+1,items.length);
  embeddings.push({id:item.id, group:item.group??null, hash:x.hash, embedding:x.embedding});
  refRows.push({id:item.id,inferMs:x.inferMs,totalMs:x.totalMs});
}
const rows=[];
for(const [index,item] of items.entries()){
  const jobs=(item.queries||[]).map(q=>({...q,kind:q.kind||'held-out',transform:null}));
  if(wantSynthetic) for(const mode of transform)jobs.push({...item.ref,kind:'synthetic-'+mode,transform:mode});
  for(const query of jobs){
    const indexed=embeddings.find(ref=>ref.id===item.id);
    const pair=await extract(query,query.transform,query.detect??false,args.ocr?(query.ocrTerms||item.ocrTerms||[]):null);
    if(!query.transform && (indexed.hash===pair.hash || item.ref.captureId&&query.captureId===item.ref.captureId))throw Error('Held-out query shares a source capture for '+item.id);
    if(pair.embedding.length!==indexed.embedding.length)throw Error('Embedding dimension mismatch');
    const now=performance.now();
    const ranked=embeddings.map(reference=>({id:reference.id,group:reference.group,similarity:dot(pair.embedding,reference.embedding)})).sort((a,b)=>b.similarity-a.similarity||a.id.localeCompare(b.id));
    const searchMs=performance.now()-now;
    const actual=ranked.find(row=>row.id===item.id).similarity;
    const rival=ranked.find(row=>row.id!==item.id);
    const hard=ranked.find(row=>row.id!==item.id&&row.group&&row.group===item.group);
    const margin=ranked[0].similarity-ranked[1].similarity;
    const rank=ranked.findIndex(row=>row.id===item.id)+1;
    rows.push({
      id:item.id,kind:query.kind,rank,actualSimilarity:actual,rivalSimilarity:rival.similarity,correctMargin:actual-rival.similarity,
      nearestHardNegative:hard?{id:hard.id,similarity:hard.similarity,margin:actual-hard.similarity}:null,
      top:ranked.slice(0,5),margin,probeAccepted:ranked[0].similarity>=threshold&&margin>=gap,
      inferMs:pair.inferMs,totalMs:pair.totalMs+searchMs,searchMs,crop:pair.crop,ocr:pair.ocr,
    });
  }
  tell('Query products',index+1,items.length);
}
const quantile=(list,q)=>{const xs=list.filter(Number.isFinite).sort((a,b)=>a-b);return xs.length?xs[Math.min(xs.length-1,Math.ceil(q*xs.length)-1)]:null;};
const stats=(xs,field)=>[quantile(xs.map(x=>x[field]),.5),quantile(xs.map(x=>x[field]),.95)];
const count=(xs,filter)=>xs.filter(filter).length;
const byKind={};
for(const kind of new Set(rows.map(x=>x.kind))){
  const xs=rows.filter(x=>x.kind===kind);
  const hard=xs.filter(x=>x.nearestHardNegative).map(x=>x.nearestHardNegative.margin);
  byKind[kind]={queries:xs.length,top1:count(xs,x=>x.rank===1),top5:count(xs,x=>x.rank<=5),
    scoreProbeAccepted:count(xs,x=>x.probeAccepted),scoreProbeWrong:count(xs,x=>x.probeAccepted&&x.rank!==1),
    positiveSimilarityP05P50:[quantile(xs.map(x=>x.actualSimilarity),.05),quantile(xs.map(x=>x.actualSimilarity),.5)],
    signedMarginP05P50:[quantile(xs.map(x=>x.correctMargin),.05),quantile(xs.map(x=>x.correctMargin),.5)],
    hardNegativeMarginP05P50:[quantile(hard,.05),quantile(hard,.5)],
    inferenceMsP50P95:stats(xs,'inferMs'),endToEndMsP50P95:stats(xs,'totalMs'),searchMsP50P95:stats(xs,'searchMs'),
    ...(args.ocr?{ocr:{textDetected:count(xs,x=>x.ocr?.chars>0),expectedTerms:xs.reduce((a,x)=>a+(x.ocr?.expected||0),0),
      matchedTerms:xs.reduce((a,x)=>a+(x.ocr?.matched||0),0),msP50P95:stats(xs.map(x=>x.ocr||{}),'ms')}}:{})};
}
// Remove one SKU from the gallery and score its genuine reference photo as a
// missing product. This is an offline rejection probe, not a camera trial.
const absentSkuRows=embeddings.map(query=>{
  const ranked=embeddings.filter(ref=>ref.id!==query.id).map(ref=>({id:ref.id,similarity:dot(query.embedding,ref.embedding)}))
    .sort((a,b)=>b.similarity-a.similarity||a.id.localeCompare(b.id));
  const margin=ranked.length>1?ranked[0].similarity-ranked[1].similarity:0;
  return {id:query.id,nearest:ranked[0],margin,falseAccept:ranked[0].similarity>=threshold&&margin>=gap};
});
const openSetProbe={queries:absentSkuRows.length,falseAccepted:count(absentSkuRows,r=>r.falseAccept),
  closestSimilarityP50P95:stats(absentSkuRows.map(r=>({similarity:r.nearest.similarity})),'similarity'),rows:absentSkuRows};
const report={model:mod.VISUAL_EMBEDDING_MODEL??null,weightsSha256:weights?asHash(weights):null,device:args.device||'wasm',dataset:manifest.description??null,skuCount:items.length,dimension:embeddings[0].embedding.length,
  probe:{threshold,gap,description:'Offline score gate only, not released auto-add or a calibration recommendation.'},
  timing:{runtimeInitMs:initMs,firstInferenceMs,referenceInferMsP50P95:stats(refRows,'inferMs')},byKind,openSetProbe,rows};
if(args.output) await writeFile(resolve(args.output),JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify({...report,openSetProbe:{...openSetProbe,rows:openSetProbe.rows.length},rows:report.rows.length},null,2));
await runtime.dispose?.();
