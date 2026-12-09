import { supabase } from '@/lib/supabase';
import { mediaUrl } from '@/lib/media';
import { VISUAL_EMBEDDING_DIM, VISUAL_EMBEDDING_MODEL } from '@/lib/kasir-visual-embedding';

function vectorValues(embedding) {
  if (!embedding || embedding.length !== VISUAL_EMBEDDING_DIM) throw new Error('Dimensi embedding tidak cocok dengan indeks katalog.');
  const vector = Array.from(embedding);
  if (!vector.every(Number.isFinite) || !vector.some(value => value !== 0)) throw new Error('Embedding visual kosong atau tidak valid.');
  return vector;
}

async function rpc(name, scope, args, signal) {
  if (signal?.aborted) throw signal.reason;
  if (!supabase || !scope) throw new Error('Bisnis aktif belum tersedia.');
  const query = supabase.rpc(name,{p_kos:scope,p_model:VISUAL_EMBEDDING_MODEL,...args});
  const {data,error} = await (signal ? query.abortSignal(signal) : query);
  if (signal?.aborted) throw signal.reason;
  if (error) {
    const hints = {PGRST202:'RPC indeks visual belum terpasang.',42883:'RPC indeks visual belum terpasang.',
      42501:'Akun ini tidak memiliki akses indeks visual.',57014:'Permintaan indeks visual melebihi waktu tunggu.'};
    throw new Error(hints[error.code] || 'Layanan indeks visual tidak merespons.');
  }
  return data;
}

export const visualIndexStatus = (scope,signal) => rpc('kasir_visual_status',scope,{},signal);
export const visualIndexSearch = (scope,embedding,signal) =>
  rpc('kasir_visual_search',scope,{p_vector:vectorValues(embedding),p_limit:8},signal);
export const confirmVisualVector = (scope,product,embedding,signal) =>
  rpc('kasir_visual_confirm',scope,{p_product:product,p_vector:vectorValues(embedding)},signal);

async function decodeCatalogPhoto(path,sourceToken,signal) {
  const url=mediaUrl(path);
  if(!url) throw new Error('Foto katalog belum tersedia.');
  const source=new URL(url);
  if(sourceToken)source.searchParams.set('rev',sourceToken);
  const response=await fetch(source,{signal, credentials:'omit'});
  if(!response.ok) throw new Error('Foto katalog tidak dapat dimuat.');
  const blob=await response.blob();
  if(blob.size>8*1024*1024 || !blob.type.startsWith('image/')) throw new Error('Format foto katalog tidak dapat dibaca.');
  const objectURL=URL.createObjectURL(blob);
  const image=new Image();
  try {
    image.src=objectURL;
    await image.decode();
    if(signal?.aborted) throw signal.reason;
    // Keep normalization local; do not give the recognition runtime a network URL.
    const factor=Math.min(1,720/Math.max(image.naturalWidth,image.naturalHeight));
    const canvas=document.createElement('canvas');
    canvas.width=Math.max(1,Math.round(image.naturalWidth*factor));
    canvas.height=Math.max(1,Math.round(image.naturalHeight*factor));
    const ctx=canvas.getContext('2d');
    if(!ctx) throw new Error('Kamera tidak menyediakan pemrosesan gambar.');
    ctx.fillStyle='white';
    ctx.fillRect(0,0,canvas.width,canvas.height);
    ctx.drawImage(image,0,0,canvas.width,canvas.height);
    return canvas;
  } finally { URL.revokeObjectURL(objectURL); }
}

export async function indexVisualCatalogPage(scope,runtime,{signal,after=null,failedSources=new Set(),onStored}={}) {
  const page=await rpc('kasir_visual_pending',scope,{p_after:after,p_limit:1},signal);
  let failed=0,attempted=0;
  let lastFailure=null;
  for (const row of page?.items||[]) {
    if (signal?.aborted) throw signal.reason;
    if(failedSources.has(row.sourceToken)) continue;
    const timeout = typeof AbortSignal.timeout==='function' ? AbortSignal.timeout(15000) : signal;
    // Safari versions without AbortSignal.any still get explicit checks.
    const photoSignal=signal&&timeout&&typeof AbortSignal.any==='function'?AbortSignal.any([signal,timeout]):signal||timeout;
    let image;
    attempted++;
    try {
      image = await decodeCatalogPhoto(row.thumbPath,row.sourceToken,photoSignal);
      const {embedding}=await runtime.embed(image,{signal});
      const response=await rpc('kasir_visual_upsert',scope,{
        p_product:row.productId,p_source:row.sourceToken,p_vector:vectorValues(embedding),
      },signal);
      if (response?.stored) onStored?.(row);
    } catch(error) {
      if(signal?.aborted) throw error;
      failed++;
      lastFailure=error instanceof Error?error.message:'Foto katalog gagal diindeks.';
      failedSources.add(row.sourceToken);
    } finally {
      if(image) {image.width=0; image.height=0;}
    }
    // One actively computed picture per page tick, yielding to the live camera.
    if (attempted) break;
  }
  return {after:page?.nextCursor||null,hasMore:!!page?.nextCursor,attempted,failed,lastFailure};
}

export async function localPreviewPhotoVector(path,runtime,signal) {
  const timer=typeof AbortSignal.timeout==='function'?AbortSignal.timeout(15000):signal;
  const combined=timer&&signal&&typeof AbortSignal.any==='function'?AbortSignal.any([signal,timer]):signal||timer;
  const canvas=await decodeCatalogPhoto(path,null,combined);
  try { const {embedding}=await runtime.embed(canvas,{signal});return embedding; }
  finally {canvas.width=0;canvas.height=0;}
}
export function localPreviewNeighbors(index,query,thumbs,products,k=8) {
  const matches=[];
  for (const p of products) {
    if(!p?.id||p.active===false||p.active===0||p.is_active===false)continue;
    const row=index.get(p.id);
    if(!row||row.path!==thumbs[p.id]||row.embedding.length!==query.length)continue;
    let dot=0;for(let j=0;j<query.length;j++)dot+=query[j]*row.embedding[j];
    if(Number.isFinite(dot))matches.push({productId:p.id,distance:Math.max(0,Math.min(2,1-dot)),photoReady:true});
  }
  return matches.sort((a,b)=>a.distance-b.distance).slice(0,k);
}
