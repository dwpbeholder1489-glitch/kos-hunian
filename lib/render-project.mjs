// Project portability: length-prefixed UTF-8 manifest + original asset bytes.
const MAGIC='PRASARA3D1',MAX=150*1024*1024,MAX_FILE=25*1024*1024,MAX_MANIFEST=2*1024*1024;
const validName=n=>typeof n==='string'&&n.length>0&&n.length<=250&&!/[/\\\u0000-\u001f]/.test(n);
export function inspectProject(p,modelNames=[],audioNames=[]){
 const models=new Set(modelNames),audio=new Set(audioNames),missingModels=new Set(),missingAudio=new Set(),warnings=[];
 let t=0;const scenes=p.scenes.map((s,i)=>{
  const item={index:i,start:t,end:t+s.duration,title:typeof s.title==='string'?s.title.slice(0,100):'Scene '+(i+1),objects:s.objects.length};t=item.end;
  for(const o of s.objects){if(o.type==='model'&&!models.has(o.asset))missingModels.add(o.asset);if(o.lipSync?.asset&&!audio.has(o.lipSync.asset))missingAudio.add(o.lipSync.asset);}
  return item;
 });
 for(const c of p.audio||[])if(!audio.has(c.asset))missingAudio.add(c.asset);
 if(p.width*p.height>1280*720)warnings.push('Full HD lebih berat pada HP.');
 if(p.fps===60)warnings.push('60 FPS membutuhkan encoder dan GPU yang mendukung.');
 if(p.scenes.some(s=>s.objects.length>100))warnings.push('Scene padat: lebih dari 100 objek.');
 if(p.scenes.some(s=>s.effects?.dof))warnings.push('Depth of field aktif hanya pada kualitas tinggi.');
 return {scenes,objects:scenes.reduce((a,s)=>a+s.objects,0),frames:Math.ceil(t*p.fps-1e-8),missingModels:[...missingModels],missingAudio:[...missingAudio],warnings};
}
export function validateManifest(m){
 if(!m||m.version!==1||!validName(m.title)||typeof m.raw!=='string'||m.raw.length>1000000||!['low','medium','high'].includes(m.quality)||!Array.isArray(m.assets)||m.assets.length>16)throw Error('Manifest proyek tidak valid.');
 let bytes=0;const counts={model:0,audio:0},seen=new Set();
 for(const a of m.assets){
  if(!a||!['model','audio'].includes(a.kind)||!validName(a.name)||!Number.isInteger(a.size)||a.size<1||a.size>MAX_FILE||typeof a.mime!=='string'||a.mime.length>120||(a.kind==='model'&&!a.name.toLowerCase().endsWith('.glb')))throw Error('Metadata aset tidak valid.');
  const key=a.kind+':'+a.name;if(seen.has(key))throw Error('Nama aset duplikat.');seen.add(key);counts[a.kind]++;bytes+=a.size;
 }
 if(counts.model>8||counts.audio>8||bytes>MAX)throw Error('Paket maksimal 8 model, 8 audio dan 150 MiB total.');
 return bytes;
}
export function packProject({title,raw,quality,files}){
 const m={version:1,title,raw,quality,assets:files.map(({kind,file})=>({kind,name:file.name,size:file.size,mime:file.type||''}))};
 validateManifest(m);
 const enc=new TextEncoder(),json=enc.encode(JSON.stringify(m));if(json.length>MAX_MANIFEST)throw Error('Manifest terlalu besar.');
 const header=new Uint8Array(MAGIC.length+4);header.set(enc.encode(MAGIC));new DataView(header.buffer).setUint32(MAGIC.length,json.length,true);
 return new Blob([header,json,...files.map(a=>a.file)],{type:'application/octet-stream'});
}
export async function unpackProject(blob){
 const start=MAGIC.length+4;if(!blob||blob.size<start||blob.size>MAX+MAX_MANIFEST+start)throw Error('Ukuran paket tidak valid.');
 const h=await blob.slice(0,start).arrayBuffer(),dec=new TextDecoder('utf-8',{fatal:true});
 if(dec.decode(h.slice(0,MAGIC.length))!==MAGIC)throw Error('Bukan paket PRASARA 3D.');
 const len=new DataView(h).getUint32(MAGIC.length,true);if(!len||len>MAX_MANIFEST||start+len>blob.size)throw Error('Panjang manifest tidak valid.');
 const m=JSON.parse(dec.decode(await blob.slice(start,start+len).arrayBuffer())),bytes=validateManifest(m);
 if(start+len+bytes!==blob.size)throw Error('Paket terpotong atau memiliki data tambahan.');
 let offset=start+len;
 const files=m.assets.map(a=>{const file=new File([blob.slice(offset,offset+a.size)],a.name,{type:a.mime});offset+=a.size;return {kind:a.kind,file};});
 return {title:m.title,raw:m.raw,quality:m.quality,files};
}
