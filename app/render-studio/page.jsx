'use client';
import {useEffect,useRef,useState} from 'react';
import Link from 'next/link';
import dynamic from 'next/dynamic';
const RenderStudio3D = dynamic(() => import('@/components/RenderStudio3D'), {ssr:false,loading:()=> <p role="status">Memuat mesin 3D…</p>});
import {useRenderAccess} from '@/components/RenderStudioAccess';
import {parse,missingAssets} from '@/lib/render-blueprint.mjs';
import {draw,readImage,readFont} from '@/lib/render-2d';
import {readAudio,createAudioSession} from '@/lib/render-audio-browser';
import {makeRenderControl} from '@/lib/render-frame-plan.mjs';
import {readZip,sortKit} from '@/lib/render-zip.mjs';

const EXAMPLE={title:'Animasi contoh',width:720,height:1280,fps:30,scenes:[
 {duration:4,background:'#123c30',layers:[
  {type:'circle',x:360,y:390,r:120,color:'#a7e8a9',fromY:-200,fade:0.8},
  {type:'text',text:'PRASARA',x:360,y:650,size:68,color:'#ffffff',fromY:100,fade:0.7},
  {type:'text',text:'Render Studio',x:360,y:735,size:38,color:'#d4f5dc',fade:1.3}]},
 {duration:4,background:'#f3f7ef',layers:[
  {type:'rect',x:90,y:330,w:540,h:540,color:'#185d46',radius:30,fromX:-700,fade:0.6},
  {type:'text',text:'0 token AI',x:360,y:600,size:62,color:'#ffffff',fade:1.1},
  {type:'text',text:'Render di perangkat',x:360,y:690,size:34,color:'#ffffff',fade:1.5}]}]};
const sample=JSON.stringify(EXAMPLE,null,2);
const AUDIO_MAX=8,AUDIO_BYTES=96*1024*1024;
const IMAGE_TYPES={png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',webp:'image/webp',gif:'image/gif'};
async function audioInto(store,f){
 if(store.size>=AUDIO_MAX)throw Error('Maksimal 8 file audio per sesi.');
 const b=await readAudio(f),size=x=>x.length*x.numberOfChannels*4;
 if([...store.values()].reduce((a,x)=>a+size(x),0)+size(b)>AUDIO_BYTES)throw Error('Batas memori audio 96 MB. Gunakan file lebih pendek/mono.');
 store.set(f.name,b);
}
function download(blob,name){const u=URL.createObjectURL(blob);const a=document.createElement('a');a.href=u;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),60000);}
function Studio({account,on3D}){
 const [raw,setRaw]=useState(sample),[cleared,setCleared]=useState(null),[project,setProject]=useState(EXAMPLE),[ready,setReady]=useState(false),[error,setError]=useState(''),[busy,setBusy]=useState(false),[progress,setProgress]=useState(0),[status,setStatus]=useState(''),[output,setOutput]=useState(null),[assetList,setAssetList]=useState({images:[],fonts:[],audio:[]}),[loading,setLoading]=useState(false);
 const canvas=useRef(null),stop=useRef(null),run=useRef(null),file=useRef(null),previewAudio=useRef(null),alive=useRef(true);
 const assets=useRef({images:new Map(),fonts:new Map(),audio:new Map()}),imageInput=useRef(null),fontInput=useRef(null),audioInput=useRef(null),kitInput=useRef(null);
 const paint=(p,t)=>{if(canvas.current)draw(canvas.current,p,t,assets.current);};
 useEffect(()=>{try{setRaw(localStorage.getItem('prasara.render.'+account)??sample);}catch{}},[account]);
 useEffect(()=>{const p=parse(sample);setProject(p);paint(p,0);},[]);
 // Gambar diam memakai detik ke-2 (bukan 0): pada detik 0 layer biasanya baru mulai muncul sehingga kanvas tampak kosong.
 useEffect(()=>{if(project.total&&!busy)paint(project,Math.min(2,project.total/2));},[project,busy,assetList]);
 useEffect(()=>()=>{alive.current=false;stop.current?.();previewAudio.current?.stop();if(run.current)cancelAnimationFrame(run.current);for(const b of assets.current.images.values())b.close?.();},[]);
 useEffect(()=>()=>{if(output?.url)URL.revokeObjectURL(output.url);},[output]);
 const refreshAssets=()=>setAssetList({images:[...assets.current.images.keys()],fonts:[...assets.current.fonts.keys()],audio:[...assets.current.audio.entries()].map(([name,b])=>({name,duration:b.duration}))});
 function stopPreview(){if(run.current)cancelAnimationFrame(run.current);run.current=null;previewAudio.current?.stop();previewAudio.current=null;}
 function clearBlueprint(){if(busy||stop.current||!raw)return;stopPreview();setCleared(raw);setRaw('');setReady(false);setError('');try{localStorage.setItem('prasara.render.'+account,'');}catch{}}
 function undoClear(){if(busy||cleared===null)return;setRaw(cleared);setCleared(null);setReady(false);setError('');try{localStorage.setItem('prasara.render.'+account,cleared);}catch{}}
 function validate(){const p=parse(raw);setProject(p);setReady(true);setError('');try{localStorage.setItem('prasara.render.'+account,raw);}catch{}return p;}
 function validateComplete(){const p=validate();const missing=missingAssets(p,assets.current);if(missing.length)throw Error('Impor aset terlebih dahulu: '+missing.join(', '));return p;}
 async function importFiles(kind,files){
  if(busy||loading)return;stopPreview();setLoading(true);setError('');
  const store=assets.current[kind];
  try{for(const f of files){
   if(store.has(f.name))throw Error('Nama file sudah diimpor: '+f.name);
   if(kind==='images')store.set(f.name,await readImage(f,store));
   if(kind==='fonts')store.set(f.name,await readFont(f,store));
   if(kind==='audio')await audioInto(store,f);
   if(!alive.current)return;refreshAssets();
  }}catch(e){if(alive.current)setError(e.message);}finally{if(alive.current)setLoading(false);}
 }
 // Satu ZIP = blueprint .json + gambar/font/audio. Isi kit menggantikan aset sesi sebelumnya.
 async function importKit(file){
  if(busy||loading||!file)return;stopPreview();setLoading(true);setError('');setStatus('');
  const next={images:new Map(),fonts:new Map(),audio:new Map()};let installed=false;
  try{
   const kit=sortKit(await readZip(await file.arrayBuffer()));
   const text=new TextDecoder().decode(kit.blueprint[0].data),p=parse(text);
   const asFile=(f,type)=>new File([f.data],f.name,{type});
   for(const f of kit.images)next.images.set(f.name,await readImage(asFile(f,IMAGE_TYPES[f.name.split('.').pop().toLowerCase()]),next.images));
   for(const f of kit.fonts)next.fonts.set(f.name,await readFont(asFile(f,''),next.fonts));
   for(const f of kit.audio)await audioInto(next.audio,asFile(f,''));
   const missing=missingAssets(p,next);if(missing.length)throw Error('Kit belum lengkap, file ini tidak ada di ZIP: '+missing.join(', '));
   if(!alive.current)return;
   for(const b of assets.current.images.values())b.close?.();
   assets.current=next;installed=true;
   setRaw(text);setCleared(null);setProject(p);setReady(true);refreshAssets();
   try{localStorage.setItem('prasara.render.'+account,text);}catch{}
   setStatus('Kit dimuat: '+next.images.size+' gambar, '+next.fonts.size+' font, '+next.audio.size+' audio. Tekan ▶ Pratinjau atau Render video.');
  }catch(e){if(alive.current)setError(e.message);}
  finally{if(!installed)for(const b of next.images.values())b.close?.();if(alive.current)setLoading(false);}
 }
 function removeAsset(kind,name){if(busy)return;stopPreview();assets.current[kind].get(name)?.close?.();assets.current[kind].delete(name);refreshAssets();}
 async function preview(){
  try{
   const p=validateComplete();stopPreview();
   const audio=await createAudioSession(p,assets.current.audio,true);previewAudio.current=audio;
   const start=performance.now();audio?.start(0);
   function frame(now){if(!canvas.current)return;const t=audio?audio.time():(now-start)/1000;paint(p,t);if(t<p.total)run.current=requestAnimationFrame(frame);else stopPreview();}
   run.current=requestAnimationFrame(frame);
  }catch(e){stopPreview();setError(e.message);}
 }
 // Render per frame (WebCodecs): waktu video tetap i/fps sehingga gerak mulus walau perangkat lambat.
 async function renderOffline(p){
  const control=makeRenderControl();stop.current=()=>control.cancel();
  const {renderFrames}=await import('@/lib/render-offline');
  return renderFrames({canvas:canvas.current,p,renderer:{draw:t=>paint(p,t)},quality:'medium',buffers:assets.current.audio,control,
   onProgress:v=>{if(alive.current)setProgress(v);},onStatus:s=>{if(alive.current)setStatus(s);}});
 }
 // Cadangan bila WebCodecs tidak ada: rekam canvas (dan audio) secara real-time.
 function renderRealtime(p){return new Promise(async(resolve,reject)=>{
  let stream,recorder,chunks=[],raf=0,cancelled=false,finished=false,audio=null;
  const cleanup=()=>{cancelAnimationFrame(raf);audio?.stop();stream?.getTracks().forEach(t=>t.stop());document.removeEventListener('visibilitychange',visibility);};
  function abort(reason){cancelled=true;if(recorder?.state==='recording')recorder.stop();else{cleanup();reject(Error(reason||'Render dibatalkan.'));}if(reason)setError(reason);}
  function visibility(){if(document.hidden)abort('Render dihentikan karena tab tidak aktif. Buka kembali dan ulangi.');}
  stop.current=()=>abort();
  try{
   if(typeof MediaRecorder==='undefined'||!canvas.current?.captureStream)throw Error('Browser ini belum mendukung ekspor Canvas. Coba Chrome atau Edge di komputer.');
   paint(p,0);
   audio=await createAudioSession(p,assets.current.audio,false);
   stream=new MediaStream([...canvas.current.captureStream(p.fps).getVideoTracks(),...(audio?audio.stream.getAudioTracks():[])]);
   const mime=['video/mp4','video/webm;codecs=vp9,opus','video/webm;codecs=vp8,opus','video/webm'].find(x=>MediaRecorder.isTypeSupported(x));
   recorder=new MediaRecorder(stream,{...(mime?{mimeType:mime}:{}),videoBitsPerSecond:5000000});
   recorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};
   recorder.onerror=()=>abort('Encoder gagal. Coba resolusi yang lebih kecil.');
   recorder.onstop=()=>{cleanup();if(cancelled||!finished)return reject(Error('Render dibatalkan.'));const blob=new Blob(chunks,{type:recorder.mimeType||mime||chunks[0]?.type||'video/webm'});if(!blob.size)return reject(Error('Video kosong. Coba browser lain.'));resolve({blob,ext:blob.type.includes('mp4')?'mp4':'webm'});};
   document.addEventListener('visibilitychange',visibility);
   recorder.start(500);audio?.start(0);
   const start=performance.now();
   function frame(now){if(cancelled||!canvas.current)return;const t=audio?audio.time():(now-start)/1000;paint(p,t);setProgress(Math.min(99,Math.floor(100*t/p.total)));if(t>=p.total){finished=true;recorder.stop();}else raf=requestAnimationFrame(frame);}
   raf=requestAnimationFrame(frame);
  }catch(e){cancelled=true;cleanup();reject(e);}
 });}
 async function render(){
  if(stop.current)return;
  let p;try{p=validateComplete();}catch(e){setError(e.message);return;}
  stopPreview();setBusy(true);setProgress(0);setOutput(null);setError('');setStatus('');
  // Menunggu ukuran canvas mengikuti proyek sebelum merekam.
  await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
  try{
   let result=null;
   if(typeof VideoEncoder!=='undefined'&&typeof VideoFrame!=='undefined'){
    try{result=await renderOffline(p);}
    catch(e){if(/dibatalkan/i.test(e.message))throw e;setStatus('Render per frame tidak didukung ('+e.message+'). Beralih ke real-time.');}
   }
   if(!result){setStatus(s=>s||'Render real-time — jangan pindah tab.');result=await renderRealtime(p);}
   if(alive.current){setOutput({blob:result.blob,url:URL.createObjectURL(result.blob),ext:result.ext});setProgress(100);}
  }catch(e){if(alive.current&&!/dibatalkan/i.test(e.message))setError('Render gagal: '+e.message);}
  finally{stop.current=null;if(alive.current)setBusy(false);}
 }
 const assetRow=(kind,label,list)=>list.length>0&&<div className="stack" style={{gap:4}}><span className="small muted">{label}</span>{list.map(a=>{const n=a.name??a;return <div key={n} className="row between" style={{gap:8}}><span className="small" style={{overflowWrap:'anywhere',minWidth:0}}>{n}{a.duration?' · '+a.duration.toFixed(1)+' dtk':''}</span><button type="button" className="ghost" style={{minHeight:36}} disabled={busy} aria-label={'Hapus '+n} onClick={()=>removeAsset(kind,n)}>×</button></div>;})}</div>;
 return <div className="stack" style={{maxWidth:1050,margin:'0 auto'}}>
  <section className="panel"><div className="row between"><h2>Render Studio Pribadi</h2><span className="chip good">0 token AI</span></div><p className="small muted">Mesin animasi 2D lokal. File video dibuat di perangkat ini, bukan di server PRASARA.</p><Link href="/akun">← Kembali ke Akun</Link><button className="ghost" disabled={busy} onClick={on3D}>Buka mode 3D</button></section>
  <section className="panel" style={{alignItems:'center'}}><canvas ref={canvas} width={project.width} height={project.height} style={{display:'block',width:'auto',maxWidth:'100%',maxHeight:'48vh',height:'auto',background:'#112820',borderRadius:12}}/><span className="small muted">{project.width} × {project.height} · {project.fps} FPS · {(project.total||0).toFixed(1)} detik{project.audio?.length?' · '+project.audio.length+' klip audio':''}</span><div className="row" style={{flexWrap:'wrap',justifyContent:'center'}}><button type="button" className="ghost" disabled={busy||loading} onClick={()=>kitInput.current?.click()}>Impor kit (.zip)</button><button className="ghost" disabled={busy||loading||!raw.trim()} onClick={preview}>▶ Pratinjau</button><button className="primary" disabled={busy||loading||!raw.trim()} onClick={render}>Render video</button>{busy&&<button className="ghost danger" onClick={()=>stop.current?.()}>Batalkan</button>}</div>{busy&&<><progress value={progress} max="100" style={{width:'100%'}}/><span className="small">Rendering {progress}% — jangan tutup atau pindah tab.</span></>}{loading&&<span className="small" role="status">Membaca kit/aset…</span>}{status&&<span className="small muted" role="status">{status}</span>}{output&&<><video controls playsInline src={output.url} style={{maxWidth:'100%',maxHeight:'42vh'}}/><button className="primary" onClick={()=>download(output.blob,'prasara-render.'+output.ext)}>Unduh {output.ext.toUpperCase()}</button></>}{error&&<p role="alert" className="notice">{error}</p>}</section>
  <section className="panel"><h3>Aset lokal</h3><p className="small muted">Cara tercepat: tombol Impor kit (.zip) di atas — satu file ZIP berisi blueprint .json beserta gambar, font dan audionya; semuanya dimuat sekaligus. Atau impor satu per satu (nama file harus sama persis dengan blueprint). File hanya dibaca di perangkat ini dan tidak disimpan — impor ulang setelah halaman dimuat ulang.</p>
   <input ref={kitInput} type="file" accept=".zip,application/zip,application/x-zip-compressed" hidden onChange={e=>{const f=e.target.files?.[0];e.target.value='';void importKit(f);}}/>

   <input ref={imageInput} type="file" accept="image/png,image/jpeg,image/webp,image/gif" multiple hidden onChange={e=>{const fs=Array.from(e.target.files||[]);e.target.value='';void importFiles('images',fs);}}/>
   <input ref={fontInput} type="file" accept=".ttf,.otf,.woff,.woff2" multiple hidden onChange={e=>{const fs=Array.from(e.target.files||[]);e.target.value='';void importFiles('fonts',fs);}}/>
   <input ref={audioInput} type="file" accept="audio/*,.mp3,.wav,.m4a,.ogg,.aac" multiple hidden onChange={e=>{const fs=Array.from(e.target.files||[]);e.target.value='';void importFiles('audio',fs);}}/>
   <div className="row" style={{flexWrap:'wrap'}}><button type="button" className="ghost" disabled={busy||loading} onClick={()=>imageInput.current?.click()}>+ Impor gambar</button><button type="button" className="ghost" disabled={busy||loading} onClick={()=>fontInput.current?.click()}>+ Impor font</button><button type="button" className="ghost" disabled={busy||loading} onClick={()=>audioInput.current?.click()}>+ Impor audio</button></div>
   {assetRow('images','Gambar ('+assetList.images.length+'/30)',assetList.images)}{assetRow('fonts','Font ('+assetList.fonts.length+'/6)',assetList.fonts)}{assetRow('audio','Audio ('+assetList.audio.length+'/8)',assetList.audio)}
  </section>
  <section className="panel"><div className="row between" style={{flexWrap:'wrap'}}><h3>Production Blueprint</h3><div className="row" style={{flexWrap:'wrap'}}>{!raw&&cleared!==null&&<button type="button" className="ghost" disabled={busy} onClick={undoClear}>Urungkan</button>}<button type="button" className="ghost danger" style={{minHeight:44}} disabled={busy||!raw} onClick={clearBlueprint} aria-label="Kosongkan seluruh JSON 2D">× Clear all</button></div></div><p className="small muted">Tempel JSON dari GPT/Claude atau impor file. Hanya data scene, tidak menjalankan JavaScript bebas.</p><textarea placeholder="Tempel blueprint JSON baru…" aria-label="Blueprint JSON" value={raw} disabled={busy} spellCheck={false} onChange={e=>{setRaw(e.target.value);setReady(false);}} rows={15} style={{width:'100%',fontFamily:'monospace',fontSize:13,boxSizing:'border-box'}}/><input ref={file} type="file" accept=".json,application/json" hidden onChange={async e=>{const f=e.target.files?.[0];e.target.value='';if(f){if(f.size>2000000){setError('File terlalu besar.');return;}setRaw(await f.text());setReady(false);}}}/><div className="row" style={{flexWrap:'wrap'}}><button className="ghost" disabled={busy} onClick={()=>file.current?.click()}>Impor JSON</button><button className="ghost" disabled={busy} onClick={()=>{try{const p=validate();const m=missingAssets(p,assets.current);if(m.length)setError('Blueprint valid, tetapi aset belum diimpor: '+m.join(', '));}catch(e){setError(e.message);}}}>Validasi & simpan lokal</button><button className="ghost" disabled={busy} onClick={()=>download(new Blob([raw],{type:'application/json'}),'blueprint.json')}>Ekspor JSON</button><button className="ghost" disabled={busy} onClick={()=>{setRaw(sample);setReady(false);}}>Contoh</button></div>{ready&&<p className="small">Blueprint valid.</p>}<details><summary>Format blueprint</summary>
   <p>Kit: satu file .zip berisi tepat satu blueprint .json + gambar/font/audio yang dirujuk (folder di dalam ZIP diabaikan, maks. 80 MB, 80 file).</p>
   <p>Proyek: width, height, fps, scenes, audio (opsional), masterVolume. Durasi total 180 detik, hingga 60 scene dan 150 layer per scene (maks. 60 detik per scene), Full HD, 24/30 FPS. Untuk HP, mulai dengan 720 × 1280 agar memori lebih ringan.</p>
   <p>Scene: duration, background atau gradient ["#atas","#bawah"], crossfade (detik, transisi dari scene sebelumnya), layers.</p>
   <p>Layer: type text / rect / circle / line / image. Semua layer: x/y, color, opacity, rotation, delay, motion, fade, fromX/fromY/fromScale (gerak masuk), driftX/driftY/driftScale (gerak pelan sepanjang scene), until + fadeOut (keluar), pulse + pulseSpeed (kerlip), sway + swaySpeed (bergoyang, derajat), shadowBlur + shadowColor (bayangan/glow).</p>
   <p>image: asset (nama file gambar), w/h (salah satu cukup, rasio dijaga), flipX; x/y = titik tengah. text: text (baris baru dengan \n), size, font (sans / serif / mono / nama file font), weight, italic, spacing, lineHeight, maxWidth, align. rect: x/y = sudut kiri atas, w/h/radius. circle: r, soft (pendar memudar ke tepi). line: dx/dy/stroke.</p>
   <p>audio: [{"{"}asset, role music/voice/sfx, start, duration, offset, volume, fadeIn, fadeOut{"}"}]. Ekspor per frame ke MP4 bila WebCodecs tersedia; bila tidak, real-time ke MP4/WebM. Belum mendukung HTML bebas atau Remotion.</p>
  </details></section>
 </div>;
}
export default function RenderStudioPage(){
 const access=useRenderAccess();
 const [mode,setMode]=useState('2d');
 if(access.status==='loading')return <main className="wrap"><p role="status">Memeriksa akses pribadi…</p></main>;
 if(access.status!=='allowed')return <main className="wrap"><section className="panel"><h2>Akses terbatas</h2><p>{access.status==='error'?'Pemeriksaan akses gagal. Muat ulang dengan koneksi internet.':'Studio ini tidak tersedia untuk akun Anda.'}</p><Link href="/akun">Kembali ke akun</Link></section></main>;
 return <main className="wrap" style={{padding:'20px 12px 40px'}}>{mode==='3d'?<RenderStudio3D key={access.user} account={access.user} onBack={()=>setMode('2d')}/>:<Studio key={access.user} account={access.user} on3D={()=>setMode('3d')}/> }</main>;
}
