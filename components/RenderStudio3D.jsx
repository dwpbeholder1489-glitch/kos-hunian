'use client';
import {useEffect,useRef,useState,useMemo} from 'react';
import {createRenderer,parse3D,sample3D,readGLB,releaseGLB} from '@/lib/render-3d';
import {checkAudioAssets} from '@/lib/render-audio.mjs';
import {readAudio,createAudioSession} from '@/lib/render-audio-browser';
import {makeRenderControl} from '@/lib/render-frame-plan.mjs';
import {inspectProject,packProject,unpackProject} from '@/lib/render-project.mjs';
import {listProjects,loadProject,saveProject,deleteProject} from '@/lib/render-project-store';
import {qualityReport} from '@/lib/render-quality.mjs';
import {probeVideo,deviceCapabilities} from '@/lib/render-quality-browser';
import {educationSample} from '@/lib/render-education-sample';
const SAMPLE=JSON.stringify(sample3D,null,2);
const save=(blob,name)=>{const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);};

export default function RenderStudio3D({account,onBack}){
 const [raw,setRaw]=useState(SAMPLE),[cleared,setCleared]=useState(null),[projectTitle,setProjectTitle]=useState('Proyek animasi 3D'),[projects,setProjects]=useState([]),[projectId,setProjectId]=useState(''),[quality,setQuality]=useState('medium'),[status,setStatus]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false),[loading,setLoading]=useState(false),[progress,setProgress]=useState(0),[output,setOutput]=useState(null),[qc,setQC]=useState(null),[device,setDevice]=useState(null),[names,setNames]=useState([]),[audioNames,setAudioNames]=useState([]),[playhead,setPlayhead]=useState(0),[playing,setPlaying]=useState(false),[offline,setOffline]=useState(false),[paused,setPaused]=useState(false),[frameStatus,setFrameStatus]=useState(''),[spec,setSpec]=useState({width:720,height:1280,total:13,fps:30});
 const verifyId=useRef(0),originals=useRef(new Map()),projectInput=useRef(null),frameControl=useRef(null),audioFiles=useRef(new Map()),audioSession=useRef(null),audioInput=useRef(null),generation=useRef(0),renderKey=useRef(''),canvas=useRef(null),render=useRef(null),cancel=useRef(null),raf=useRef(0),assets=useRef(new Map()),alive=useRef(true),locked=useRef(false),jsonInput=useRef(null),modelInput=useRef(null);
 useEffect(()=>{alive.current=true;listProjects(account).then(v=>{if(alive.current)setProjects(v);}).catch(()=>{});try{setRaw(localStorage.getItem('prasara.render3d.'+account)??SAMPLE);}catch{}return()=>{alive.current=false;generation.current++;cancel.current?.();audioSession.current?.stop();audioSession.current=null;audioFiles.current.clear();originals.current.clear();cancelAnimationFrame(raf.current);render.current?.dispose();render.current=null;for(const a of assets.current.values())releaseGLB(a);assets.current.clear();};},[account]);
  useEffect(()=>{setDevice(deviceCapabilities());},[]);
 useEffect(()=>{
  const id=++verifyId.current;setQC(null);
  if(!output?.url)return;
  probeVideo(output.blob,output.expected).then(result=>{if(alive.current&&verifyId.current===id)setQC(result);}).catch(e=>{if(alive.current&&verifyId.current===id)setQC({ok:false,issues:[e.message]});});
  return()=>{verifyId.current++;URL.revokeObjectURL(output.url);};
 },[output]);
 function prepare(){
  const p=parse3D(raw);const pre=inspectProject(p,[...assets.current.keys()],[...audioFiles.current.keys()]);if(pre.missingModels.length||pre.missingAudio.length)throw Error('Aset belum lengkap: '+[...pre.missingModels,...pre.missingAudio].join(', '));for(const s of p.scenes)for(const o of s.objects)if(o.type==='model'&&!assets.current.has(o.asset))throw Error('Impor dulu model '+o.asset);
  cancelAnimationFrame(raf.current);render.current?.dispose();render.current=null;
  const r=createRenderer(canvas.current,p,assets.current,quality,audioFiles.current);render.current=r;renderKey.current=raw+'\n'+quality;setSpec(p);setError('');
  try{localStorage.setItem('prasara.render3d.'+account,raw);}catch{}return {p,r};
 }
 function stopPreview(){generation.current++;cancelAnimationFrame(raf.current);audioSession.current?.stop();audioSession.current=null;setPlaying(false);}
 function clearBlueprint(){if(locked.current||busy||loading||!raw)return;stopPreview();setCleared(raw);setRaw('');setError('');setStatus('Editor JSON dikosongkan');setPlayhead(0);try{localStorage.setItem('prasara.render3d.'+account,'');}catch{}}
 function undoClear(){if(locked.current||busy||loading||cleared===null)return;setRaw(cleared);setCleared(null);setError('');setStatus('JSON dipulihkan');try{localStorage.setItem('prasara.render3d.'+account,cleared);}catch{}}
 function seek(value){
  if(locked.current)return;stopPreview();
  try{let p=parse3D(raw),r=render.current;if(!r||renderKey.current!==raw+'\n'+quality){const next=prepare();p=next.p;r=next.r;}
   const t=Math.max(0,Math.min(p.total,Number(value)));r.draw(t);setPlayhead(t);setStatus('Frame '+Math.round(t*p.fps)+' / '+Math.round(p.total*p.fps));
  }catch(e){setError(e.message);}
 }
 async function preview(){
  if(locked.current)return;stopPreview();const id=generation.current;
  try{const {p,r}=prepare();checkAudioAssets(p,audioFiles.current);const offset=playhead>=p.total-.05?0:Math.min(playhead,p.total);
   // Unlock audio from the click before GPU work.
   const audio=await createAudioSession(p,audioFiles.current,true);
   if(!alive.current||id!==generation.current){audio?.stop();return;}
   audioSession.current=audio;r.draw(offset);audio?.start(offset);
   const start=performance.now();let shown=-1;setPlaying(true);setStatus('Pratinjau 3D');
   function frame(now){if(id!==generation.current)return;try{if(document.hidden){stopPreview();setStatus('Pratinjau dijeda');return;}const t=Math.min(p.total,audio?audio.time():offset+(now-start)/1000);r.draw(t);if(Math.floor(t*10)!==shown){shown=Math.floor(t*10);setPlayhead(t);}if(t<p.total)raf.current=requestAnimationFrame(frame);else{stopPreview();setPlayhead(p.total);setStatus('Pratinjau selesai');}}catch(e){stopPreview();setError(e.message);setStatus('');}}
   raf.current=requestAnimationFrame(frame);
  }catch(e){if(alive.current&&id===generation.current){stopPreview();setError(e.message);}}
 }
 async function record(){
  if(locked.current)return;
  stopPreview();setPlayhead(0);
  if(typeof MediaRecorder==='undefined'||!canvas.current?.captureStream){setError('Browser ini belum mendukung ekspor video WebGL.');return;}
  let stream,recorder,chunks=[],finished=false,aborted=false,settled=false,audio=null;
  function cleanup(){if(settled)return;settled=true;cancelAnimationFrame(raf.current);stream?.getTracks().forEach(t=>t.stop());audio?.stop();document.removeEventListener('visibilitychange',hidden);canvas.current?.removeEventListener('webglcontextlost',lost);cancel.current=null;locked.current=false;if(alive.current)setBusy(false);}
  function abort(message){aborted=true;if(message&&alive.current)setError(message);if(recorder&&recorder.state!=='inactive')recorder.stop();else cleanup();}
  function hidden(){if(document.hidden)abort('Render dibatalkan: tab tidak aktif.');}
  function lost(){abort('GPU kehilangan konteks. Coba kualitas rendah atau perangkat lain.');}
  locked.current=true;setBusy(true);setOutput(null);setProgress(0);setStatus('Menyiapkan render');cancel.current=()=>abort();document.addEventListener('visibilitychange',hidden);canvas.current.addEventListener('webglcontextlost',lost);
  try{const {p,r}=prepare();checkAudioAssets(p,audioFiles.current);
   audio=await createAudioSession(p,audioFiles.current,false);
   if(aborted||!alive.current){audio?.stop();return;}
   r.draw(0);stream=canvas.current.captureStream(p.fps);
   if(audio){const tracks=audio.stream.getAudioTracks();if(!tracks.length)throw Error('Browser gagal menyediakan track audio.');for(const track of tracks)stream.addTrack(track);}
   const types=audio?['video/mp4;codecs=avc1.42001f,mp4a.40.2','video/mp4','video/webm;codecs=vp9,opus','video/webm;codecs=vp8,opus','video/webm']:['video/mp4','video/webm;codecs=vp9','video/webm;codecs=vp8','video/webm'];
   const mime=types.find(m=>MediaRecorder.isTypeSupported(m));
   recorder=new MediaRecorder(stream,{...(mime?{mimeType:mime}:{}),videoBitsPerSecond:quality==='high'?8000000:4000000});let recordedBytes=0;recorder.ondataavailable=e=>{if(e.data.size){recordedBytes+=e.data.size;if(recordedBytes>220*1024*1024){abort('Output melampaui batas buffer lokal 220 MiB.');return;}chunks.push(e.data);}};recorder.onerror=()=>abort('Encoder video/audio gagal.');
   recorder.onstop=()=>{cleanup();if(!alive.current)return;if(aborted||!finished){setStatus('Render berhenti');return;}const blob=new Blob(chunks,{type:recorder.mimeType||mime||chunks[0]?.type||'video/webm'});if(!blob.size){setError('Video kosong.');return;}setOutput({blob,url:URL.createObjectURL(blob),ext:blob.type.includes('mp4')?'mp4':'webm',expected:{total:p.total,width:p.width,height:p.height,fps:p.fps}});setProgress(100);setStatus('Render selesai');};
   recorder.start(500);audio?.start(0);const start=performance.now();setStatus(audio?'Rendering video + audio':'Rendering 3D');
   function frame(now){if(aborted)return;try{const t=audio?audio.time():(now-start)/1000;r.draw(t);setProgress(Math.min(99,Math.floor(100*t/p.total)));if(t>=p.total){finished=true;recorder.stop();}else raf.current=requestAnimationFrame(frame);}catch(e){abort(e.message);}}
   raf.current=requestAnimationFrame(frame);
  }catch(e){abort(e.message);if(alive.current)setStatus('Render gagal');}
 }
 async function recordFrames(){
  if(locked.current)return;stopPreview();setPlayhead(0);
  const control=makeRenderControl();frameControl.current=control;
  locked.current=true;setBusy(true);setOffline(true);setPaused(false);setOutput(null);setProgress(0);setFrameStatus('');setStatus('Menyiapkan render per frame');setError('');
  cancel.current=()=>{control.cancel();if(alive.current)setStatus('Membatalkan render');};
  try{
   const {p,r}=prepare();checkAudioAssets(p,audioFiles.current);
   const {renderFrames}=await import('@/lib/render-offline');
   if(control.cancelled||!alive.current)return;
   const result=await renderFrames({canvas:canvas.current,p,renderer:r,quality,buffers:audioFiles.current,control,
    onProgress:(pct,frame,count)=>{if(alive.current){setProgress(pct);setFrameStatus(frame+' / '+count+' frame');}},
    onStatus:msg=>{if(alive.current)setStatus(msg);}});
   if(!alive.current||control.cancelled)return;
   setOutput({blob:result.blob,url:URL.createObjectURL(result.blob),ext:result.ext,expected:{total:p.total,width:p.width,height:p.height,fps:p.fps}});setProgress(100);setStatus('Render per frame selesai · '+result.frames+' frame');
  }catch(e){if(alive.current){setError(e.message);setStatus('Render berhenti');}}
  finally{frameControl.current=null;cancel.current=null;locked.current=false;if(alive.current){setBusy(false);setOffline(false);setPaused(false);}}
 }
 async function importAudio(files){
  if(locked.current||loading)return;stopPreview();setLoading(true);setError('');
  try{for(const file of files){
   if(audioFiles.current.has(file.name))throw Error('Nama audio sudah ada: '+file.name);
   if(audioFiles.current.size>=8)throw Error('Maksimal 8 file audio per sesi.');
   const buffer=await readAudio(file);if(!alive.current)return;
   const size=b=>b.length*b.numberOfChannels*4;
   if([...audioFiles.current.values()].reduce((a,b)=>a+size(b),0)+size(buffer)>96*1024*1024)throw Error('Batas memori audio 96 MB. Gunakan file lebih pendek/mono.');
   audioFiles.current.set(file.name,buffer);originals.current.set('audio:'+file.name,{kind:'audio',file});setAudioNames([...audioFiles.current.entries()].map(([name,b])=>({name,duration:b.duration})));
  }}catch(e){if(alive.current)setError(e.message);}finally{if(alive.current)setLoading(false);}
 }
 function addAudio(name,role){
  try{stopPreview();const p=parse3D(raw),buffer=audioFiles.current.get(name);const start=Math.min(Math.max(0,playhead),p.total-.01),duration=Math.floor(Math.min(buffer.duration,p.total-start)*100)/100;
   if(duration<.01)throw Error('Klip terlalu pendek atau timeline sudah selesai.');
   p.audio=[...(p.audio||[]),{asset:name,role,start,duration,volume:role==='music'?.4:.9,fadeIn:Math.min(.05,duration/2),fadeOut:Math.min(.15,duration/2)}];delete p.total;const text=JSON.stringify(p,null,2);parse3D(text);setRaw(text);setStatus('Klip '+role+' ditambahkan di '+start.toFixed(2)+' dtk');setError('');
  }catch(e){setError(e.message);}
 }
 async function importModels(files){if(locked.current||loading)return;setLoading(true);setError('');stopPreview();render.current?.dispose();render.current=null;
  try{for(const f of files){if(assets.current.has(f.name))throw Error('Nama model sudah ada: '+f.name);if(assets.current.size>=8)throw Error('Maksimal 8 model per sesi.');const model=await readGLB(f);if(!alive.current){releaseGLB(model);return;}assets.current.set(f.name,model);originals.current.set('model:'+f.name,{kind:'model',file:f});setNames([...assets.current.keys()]);}}
  catch(e){if(alive.current)setError(e.message);}finally{if(alive.current)setLoading(false);}
 }
 const preflight=useMemo(()=>{if(!raw.trim())return {};try{const p=parse3D(raw);return {data:inspectProject(p,names,audioNames.map(a=>a.name)),quality:qualityReport(p,quality)};}catch(e){return {error:e.message};}},[raw,names,audioNames,quality]);
 function packageCurrent(){parse3D(raw);return packProject({title:projectTitle.trim(),raw,quality,files:[...originals.current.values()]});}
 async function projectAction(action,id){
  if(locked.current||loading)return;stopPreview();locked.current=true;setLoading(true);setError('');
  try{
   if(action==='save'||action==='new'){
    const blob=packageCurrent(),key=action==='new'||!id?crypto.randomUUID():id;
    await saveProject(account,key,projectTitle.trim(),blob);if(!alive.current)return;setProjectId(key);setStatus('Proyek tersimpan di perangkat.');
   }else if(action==='delete'){
    if(!id||!window.confirm('Hapus proyek lokal yang dipilih?'))return;
    await deleteProject(account,id);if(!alive.current)return;setProjectId('');setStatus('Proyek lokal dihapus.');
   }else if(action==='open'){
    if(!id)throw Error('Pilih proyek terlebih dahulu.');if(!window.confirm('Buka proyek tersimpan dan ganti proyek aktif?'))return;const entry=await loadProject(account,id);await restorePackage(entry.blob,id);
   }
   const list=await listProjects(account);if(alive.current)setProjects(list);
  }catch(e){if(alive.current)setError(e.message);}finally{locked.current=false;if(alive.current)setLoading(false);}
 }
 async function restorePackage(blob,id=''){
  const p=await unpackProject(blob);parse3D(p.raw);
  const models=new Map(),audio=new Map(),source=new Map();let bytes=0,installed=false;
  try{
   for(const item of p.files){if(!alive.current)return;const {kind,file}=item;
    if(kind==='model')models.set(file.name,await readGLB(file));
    else{const b=await readAudio(file);bytes+=b.length*b.numberOfChannels*4;if(bytes>96*1024*1024)throw Error('Audio proyek melampaui batas memori 96 MiB.');audio.set(file.name,b);}
    source.set(kind+':'+file.name,item);
   }
   if(!alive.current)return;render.current?.dispose();render.current=null;
   for(const model of assets.current.values())releaseGLB(model);
   assets.current=models;audioFiles.current=audio;originals.current=source;installed=true;
   setNames([...models.keys()]);setAudioNames([...audio].map(([name,b])=>({name,duration:b.duration})));setRaw(p.raw);setQuality(p.quality);setProjectTitle(p.title);setProjectId(id);setPlayhead(0);setSpec(parse3D(p.raw));setOutput(null);
   setStatus('Proyek dan aset lokal dibuka. Jalankan preflight sebelum render.');
  }finally{if(!installed)for(const model of models.values())releaseGLB(model);}
 }
 async function importPackage(file){
  if(!file||locked.current||loading)return;stopPreview();locked.current=true;setLoading(true);setError('');
  try{if(!window.confirm('Buka paket dan ganti proyek aktif? Simpan dahulu jika perlu.'))return;await restorePackage(file);}
  catch(e){if(alive.current)setError(e.message);}finally{locked.current=false;if(alive.current)setLoading(false);}
 }
 return <div className="stack" style={{maxWidth:1050,margin:'0 auto'}}>
  <section className="panel"><div className="row between"><h2>Render Studio 3D</h2><span className="chip good">WebGL · 0 token AI</span></div><button className="ghost" disabled={busy||loading} onClick={onBack}>← Mode 2D</button><p className="small muted">3D nyata di GPU perangkat. PBR, pencahayaan studio, refleksi lingkungan, model GLB lokal, animasi klip, kamera dan efek sinematik. Dukung render real-time dan frame-by-frame WebCodecs jika encoder tersedia. Bukan Blender.</p></section>
  <section className="panel"><h3>Production Workspace</h3><p className="small muted">Simpan blueprint, model dan audio dalam satu proyek. Penyimpanan lokal browser (maksimal 20 proyek / 300 MiB per akun); tidak terenkripsi atau tersinkron. Ekspor paket untuk cadangan.</p>
   <label>Nama proyek<input value={projectTitle} maxLength={100} disabled={busy||loading} onChange={e=>setProjectTitle(e.target.value)}/></label>
   <div className="row" style={{flexWrap:'wrap'}}><button className="primary" disabled={busy||loading} onClick={()=>projectAction('save',projectId)}>Simpan proyek</button><button className="ghost" disabled={busy||loading} onClick={()=>projectAction('new')}>Simpan salinan</button><button className="ghost" disabled={busy||loading} onClick={()=>{try{save(packageCurrent(),'prasara-production.prasara3d');setError('');}catch(e){setError(e.message);}}}>Ekspor paket</button><button className="ghost" disabled={busy||loading} onClick={()=>projectInput.current?.click()}>Impor paket</button></div>
   <input ref={projectInput} type="file" accept=".prasara3d,application/octet-stream" hidden onChange={e=>{const f=e.target.files?.[0];e.target.value='';void importPackage(f);}}/>
   {projects.map(p=><div key={p.id} className="row" style={{flexWrap:'wrap',borderTop:'1px solid var(--line,#ddd)',paddingTop:6}}><span style={{flex:1}}>{p.title}{p.id===projectId?' · aktif':''} <small>{(p.bytes/1048576).toFixed(1)} MiB</small></span><button className="ghost" disabled={busy||loading} onClick={()=>projectAction('open',p.id)}>Buka</button><button className="ghost" disabled={busy||loading} onClick={()=>projectAction('delete',p.id)}>Hapus</button></div>)}
  </section>
  <section className="panel"><h3>Production Preflight & Scene Index</h3>{!raw.trim()?<p className="small muted">Tempel atau impor JSON untuk memulai.</p>:preflight.error?<p role="alert">{preflight.error}</p>:<><p className="small">{preflight.data.scenes.length} scene · {preflight.data.objects} objek · {preflight.data.frames} frame</p>{(preflight.data.missingModels.length+preflight.data.missingAudio.length)>0?<p role="alert">Aset belum lengkap: {[...preflight.data.missingModels,...preflight.data.missingAudio].join(', ')}</p>:<p className="small">Referensi aset lengkap. Codec/GPU diperiksa saat render.</p>}{preflight.data.warnings.map(w=><p className="small muted" key={w}>{w}</p>)}<div className="stack">{preflight.data.scenes.map(scene=><button className="ghost" key={scene.index} disabled={busy||loading} onClick={()=>seek(scene.start)}>{scene.title} · {scene.start.toFixed(1)}–{scene.end.toFixed(1)} dtk · {scene.objects} objek</button>)}</div></>}</section>
  <section className="panel"><h3>Quality Control & Device Check</h3>{device?<><p className="small">WebCodecs: {device.webcodecs?'tersedia':'tidak tersedia'} · AudioEncoder: {device.audioEncoder?'tersedia':'tidak tersedia'} · MediaRecorder: {device.mediaRecorder?'tersedia':'tidak tersedia'} · Offline Audio: {device.offlineAudio?'tersedia':'tidak tersedia'} · IndexedDB: {device.indexedDB?'tersedia':'tidak tersedia'}</p><p className="small muted">Ketersediaan API tidak menjamin codec/resolusi tertentu. Dukungan encoder diperiksa ketika render.</p></>:<p className="small muted">Memeriksa perangkat…</p>}{preflight.quality&&<><p className="small">Puncak {preflight.quality.peakObjects} objek / {preflight.quality.peakModels} model per scene. Estimasi buffer grafis: {preflight.quality.estimatedTargetsMiB} MiB (belum termasuk tekstur/model/encoder).</p>{preflight.quality.warnings.map(w=><p className="small muted" key={w}>{w}</p>)}</>}{output&&<div role="status"><h4>Pemeriksaan hasil video</h4>{qc?<><p>{qc.ok?'Metadata dan frame awal terverifikasi.':'Perlu diperiksa sebelum publikasi.'}</p>{qc.issues.map(issue=><p key={issue} className="small">{issue}</p>)}{qc.meta&&<p className="small">{qc.meta.width} × {qc.meta.height} · {Number.isFinite(qc.meta.duration)?qc.meta.duration.toFixed(2)+' detik':'durasi belum terbaca'} · {(output.blob.size/1048576).toFixed(1)} MiB</p>}<p className="small muted">Ini bukan pemeriksaan semua frame, kualitas visual atau sinkronisasi audio.</p></>:<p>Memeriksa metadata dan frame awal…</p>}</div>}</section>
  <section className="panel" style={{alignItems:'center'}}>
   <canvas ref={canvas} width={720} height={1280} style={{maxWidth:'100%',width:'auto',maxHeight:'48vh',height:'auto',background:'#10251d',borderRadius:12}}/>
   <p className="small muted">{spec.width} × {spec.height} · {spec.fps} FPS target · {spec.total} detik</p>
   <label>Kualitas <select value={quality} disabled={busy||loading} onChange={e=>setQuality(e.target.value)}><option value="low">Ringan · tanpa shadow/bloom/DOF</option><option value="medium">Standar · shadow 1024, bloom & partikel</option><option value="high">Tinggi · shadow 2048, DOF opsional</option></select></label>
   <div className="row" style={{flexWrap:'wrap'}}><button className="ghost" disabled={busy||loading||!raw.trim()} onClick={preview}>{playing?'Ulangi pratinjau':'▶ Pratinjau 3D'}</button>{playing&&<button className="ghost" onClick={stopPreview}>Jeda</button>}<button className="primary" disabled={busy||loading||!raw.trim()} onClick={record}>Render real-time</button><button className="primary" disabled={busy||loading||!raw.trim()} onClick={recordFrames}>Render per frame</button>{busy&&offline&&<button className="ghost" onClick={()=>{const c=frameControl.current;if(c){if(c.paused)c.resume();else c.pause();setPaused(c.paused);}}}>{paused?'Lanjutkan':'Jeda render'}</button>}{busy&&<button className="ghost danger" onClick={()=>cancel.current?.()}>Batalkan</button>}</div>
   <label style={{width:'100%'}}>Timeline · {playhead.toFixed(2)} / {spec.total} dtk<input type="range" aria-label="Posisi timeline" min="0" max={spec.total||0} step={1/(spec.fps||30)} value={Math.min(playhead,spec.total||0)} disabled={busy||loading||!raw.trim()} onChange={e=>seek(e.target.value)} style={{width:'100%'}}/></label>{busy&&<progress value={progress} max="100" style={{width:'100%'}}/>}{busy&&offline&&<p className="small muted">{frameStatus} {paused?'· Dijeda':''} · Jangan tutup halaman. Jeda/lanjut hanya selama sesi aktif.</p>}{status&&<p role="status" className="small">{status}{busy?' · '+progress+'%':''}</p>}{error&&<p className="notice" role="alert">{error}</p>}{output&&<><video controls playsInline src={output.url} style={{maxWidth:'100%',maxHeight:'40vh'}}/><button className="primary" onClick={()=>save(output.blob,'prasara-3d.'+output.ext)}>Unduh {output.ext.toUpperCase()}</button></>}
  </section>
  <section className="panel"><h3>Cinematic Look</h3><p className="small muted">Preset diterapkan ke semua scene dalam blueprint. Klik pratinjau setelah mengganti preset. DOF hanya pada kualitas tinggi; kualitas rendah membatasi partikel dan bloom.</p><div className="row" style={{flexWrap:'wrap'}}>{[['natural','Natural'],['studio','Studio'],['golden','Golden hour'],['night','Night']].map(([preset,label])=><button key={preset} className="ghost" disabled={busy||loading} onClick={()=>{try{stopPreview();const p=parse3D(raw);delete p.total;for(const s of p.scenes)s.lighting={...s.lighting,preset};setRaw(JSON.stringify(p,null,2));setStatus('Preset '+label+' diterapkan');setError('');}catch(e){setError(e.message);}}}>{label}</button>)}</div></section>
  <section className="panel"><h3>Audio & Sound Design</h3><p className="small muted">Impor file audio milikmu (maks. 25 MB/file, 8 file, 180 detik/file). Pilih posisi timeline lalu tambahkan sebagai narasi, musik atau SFX. Mixer menurunkan musik ketika narasi aktif. Audio bisa disimpan bersama proyek atau paket; JSON saja tidak menyertakan file.</p><input ref={audioInput} type="file" accept="audio/*,.mp3,.wav,.m4a,.ogg,.aac" multiple hidden onChange={e=>{const fs=Array.from(e.target.files||[]);e.target.value='';void importAudio(fs);}}/><button className="ghost" disabled={busy||loading} onClick={()=>audioInput.current?.click()}>+ Impor audio</button>{audioNames.map(a=><div key={a.name} className="stack"><span className="small">{a.name} · {a.duration.toFixed(1)} dtk</span><div className="row" style={{flexWrap:'wrap'}}>{[['voice','Narasi'],['music','Musik'],['sfx','SFX']].map(([role,label])=><button key={role} className="ghost" disabled={busy||loading} onClick={()=>addAudio(a.name,role)}>+ {label}</button>)}</div></div>)}<p className="small muted">Edit start, duration, offset, volume, fadeIn dan fadeOut di JSON. Untuk lip sync: gunakan visemes manual atau lipSync.asset yang merujuk file narasi. Gerakan berbasis energi suara bukan pengenal fonem otomatis.</p></section>
  <section className="panel"><h3>Asset Library lokal</h3><p className="small muted">Impor GLB v2 self-contained (maks. 25 MB per file, 8 model). Model dan tekstur tidak diunggah ke server; simpan proyek atau paket untuk memuat ulang aset. Referensikan nama file persis pada objek type model, asset dan clip.</p><input ref={modelInput} type="file" accept=".glb" multiple hidden onChange={e=>{const fs=Array.from(e.target.files||[]);e.target.value='';void importModels(fs);}}/><button className="ghost" disabled={busy||loading} onClick={()=>modelInput.current?.click()}>{loading?'Memuat model…':'+ Impor model GLB'}</button>{names.map(name=><div key={name} className="small">{name}</div>)}</section>
  <section className="panel"><div className="row between" style={{flexWrap:'wrap'}}><h3>Production Blueprint 3D</h3><div className="row" style={{flexWrap:'wrap'}}>{!raw&&cleared!==null&&<button type="button" className="ghost" disabled={busy||loading} onClick={undoClear}>Urungkan</button>}<button type="button" className="ghost danger" style={{minHeight:44}} disabled={busy||loading||!raw} onClick={clearBlueprint} aria-label="Kosongkan seluruh JSON 3D">× Clear all</button></div></div><textarea placeholder="Tempel blueprint JSON baru…" rows={18} style={{width:'100%',fontFamily:'monospace',fontSize:13}} spellCheck={false} aria-label="Blueprint 3D JSON" disabled={busy||loading} value={raw} onChange={e=>setRaw(e.target.value)}/><input ref={jsonInput} type="file" accept=".json,application/json" hidden onChange={async e=>{const f=e.target.files?.[0];e.target.value='';if(!f)return;try{if(f.size>2000000)throw Error('JSON terlalu besar');setRaw(await f.text());}catch(err){setError(err.message);}}}/><div className="row" style={{flexWrap:'wrap'}}><button className="ghost" disabled={busy||loading} onClick={()=>jsonInput.current?.click()}>Impor JSON</button><button className="ghost" disabled={busy||loading} onClick={()=>{try{const p=parse3D(raw);setSpec(p);setError('');setStatus('Struktur valid');}catch(e){setError(e.message);}}}>Validasi</button><button className="ghost" disabled={busy||loading} onClick={()=>setRaw(SAMPLE)}>Contoh toko 3D</button><button className="ghost" disabled={busy||loading} onClick={()=>{stopPreview();setRaw(JSON.stringify(educationSample,null,2));setSpec(parse3D(JSON.stringify(educationSample)));setPlayhead(0);setStatus('Contoh edukasi siap dipratinjau');}}>Contoh edukasi 3D</button><button className="ghost" onClick={()=>save(new Blob([raw],{type:'application/json'}),'blueprint-3d.json')}>Ekspor JSON</button></div><details><summary>Kontrak data</summary><p>{"version:1, width, height, fps, scenes. Scene: duration, background, camera (from, to, target, fov), objects. Objek: box, sphere, cylinder, character, model, house, tree, fence, table, prism, lightBeam (end XYZ), wave (length, amplitude, wavelength, frequency), moleculeBubble (count), planet (ilustrasi), starfield, solarPanel; position/to/rotation/scale vektor XYZ; size XYZ, color, roughness, metalness, texture wood/paper/fabric, motion idle/walk/run/wave/point/carry/reach/nod/sit/draw/lookUp/explain/turn, speed; prop paper/pencil pada karakter. Scene subtitles: daftar cue start, end, text (detik lokal). Keyframes: time (detik), position, rotation (derajat), scale, easing. Kamera: keyframes time, position, target, fov. Karakter: motionTrack [{time, action, blend}], facePath: true (opsional). GLB: asset (nama file), clip (nama klip opsional). 180 detik total, 60 scene, 150 objek per scene; Full HD maksimum, FPS 24/30/60 jika perangkat mendukung. Karakter bawaan memakai sendi siku, lutut, pergelangan kaki, kepala, kedipan, IK kaki dua segmen dan blending gesture. IK tidak otomatis diterapkan ke semua rig GLB; belum ada retargeting atau simulasi tumbukan. Look: lighting.preset natural/studio/golden/night; key/fill, keyIntensity/fillIntensity, ambient, exposure, environment, rimIntensity. Effects: bloom, threshold, radius, dof (boolean, kualitas tinggi), focus (0 = target kamera), aperture, maxblur, vignette, grain, saturation, contrast, warmth. Fog: mode linear/exp, color, near/far, density. Particles: kind dust/snow/sparks, count, seed, color, size, opacity, spread/center XYZ, speed. Material: bevel (box), clearcoat, clearcoatRoughness, emissive, emissiveIntensity, bumpScale. Kualitas rendah membatasi efek berat. Audio global: audio [{asset,role: voice/music/sfx,start,duration,offset,volume,fadeIn,fadeOut}], masterVolume, duckMusic (0–1). Face lokal per scene: expressions [{time,value,blend}] neutral/happy/surprised/sad/angry; visemes [{time,value,blend}] rest/A/E/I/O/U/M/F; lipSync {asset} untuk gerak mulut berbasis energi narasi bila tidak ada viseme manual; GLB morphMap {A: namaTarget,...} jika model menyediakan morph target. Ekspor real-time dengan audio dapat kehilangan frame jika GPU lambat. Render per frame menggunakan timestamp tetap, mixing audio offline dan encoder MP4/WebM yang didukung perangkat. Jeda/lanjut dalam sesi aktif, bukan pemulihan setelah reload. Batas output berdasarkan estimasi memori."}</p></details></section>
 </div>;
}
