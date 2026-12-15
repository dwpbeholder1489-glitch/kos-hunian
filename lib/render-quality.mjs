// Conservative estimates and container-independent output checks. Estimates are not device guarantees.
export function qualityReport(p,quality='medium'){
 const pixels=p.width*p.height,frames=Math.ceil(p.total*p.fps-1e-8),heavy=quality==='high';
 const peakObjects=Math.max(...p.scenes.map(s=>s.objects.length),0);
 const peakModels=Math.max(...p.scenes.map(s=>s.objects.filter(o=>o.type==='model').length),0);
 const hasPost=p.scenes.some(s=>s.effects&&(s.effects.bloom>0||s.effects.dof||s.effects.vignette||s.effects.grain||s.effects.contrast!==undefined));
 const estimatedTargetsMiB=Math.ceil(pixels*4*(hasPost&&quality!=='low'?heavy?16:10:3)/1048576);
 const warnings=[];
 if(peakObjects>100)warnings.push('Scene sangat padat. Kurangi objek atau bagi menjadi beberapa scene.');
 if(peakModels>4)warnings.push('Banyak model GLB bersamaan; jumlah poligon/tekstur bisa membatasi GPU.');
 if(p.fps===60)warnings.push('60 FPS memperberat encoder; coba 30 FPS jika gagal.');
 if(heavy&&pixels>1280*720)warnings.push('Full HD + efek tinggi memerlukan GPU/RAM lebih besar.');
 if(estimatedTargetsMiB>96)warnings.push('Estimasi buffer efek besar; pilih kualitas standar/ringan.');
 return {frames,peakObjects,peakModels,estimatedTargetsMiB,warnings};
}
export function validateGLBMetadata(doc){
 if(!doc||doc.asset?.version!=='2.0')throw Error('GLB harus glTF 2.0.');
 for(const k of ['nodes','meshes','accessors','images','textures','animations','buffers','bufferViews','skins','materials']){
  if(doc[k]!==undefined&&!Array.isArray(doc[k]))throw Error('Metadata GLB tidak valid: '+k);
 }
 if((doc.nodes?.length||0)>3000||(doc.meshes?.length||0)>500||(doc.images?.length||0)>64||(doc.animations?.length||0)>80||(doc.materials?.length||0)>256)throw Error('Model GLB melampaui anggaran kompleksitas lokal.');
 let vertices=0,indices=0,primitives=0;
 for(const mesh of doc.meshes||[])for(const p of mesh.primitives||[]){
  primitives++;const a=doc.accessors?.[p.attributes?.POSITION],i=p.indices===undefined?null:doc.accessors?.[p.indices];
  if(!a||!Number.isSafeInteger(a.count)||a.count<1||i&&(!Number.isSafeInteger(i.count)||i.count<1))throw Error('Accessor geometri GLB tidak valid.');
  vertices+=a.count;indices+=i?.count||a.count;
 }
 if(vertices>1500000||indices>4500000||primitives>2000)throw Error('GLB terlalu padat untuk anggaran perangkat (1,5 juta vertex / 4,5 juta indeks).');
 if((doc.accessors||[]).some(a=>!Number.isSafeInteger(a.count)||a.count<1||a.count>4500000))throw Error('Accessor GLB melampaui batas.');
 return {vertices,indices,primitives};
}
export function assessVideo(meta,expected){
 const issues=[];
 if(!Number.isFinite(meta.duration)||meta.duration<=0)issues.push('Durasi video tidak dapat diverifikasi.');
 else if(Math.abs(meta.duration-expected.total)>Math.max(.25,2/expected.fps))issues.push('Durasi hasil berbeda dari blueprint.');
 if(meta.width!==expected.width||meta.height!==expected.height)issues.push('Resolusi hasil berbeda dari blueprint.');
 if(!meta.firstFrame)issues.push('Frame awal belum berhasil didekode.');
 return {ok:issues.length===0,issues};
}
