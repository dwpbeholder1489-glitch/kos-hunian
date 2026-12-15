'use client';
import {useEffect,useRef,useState} from 'react';
import {createRenderer,parse3D,sample3D,readGLB,releaseGLB} from '@/lib/render-3d';
const SAMPLE=JSON.stringify(sample3D,null,2);
const save=(blob,name)=>{const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);};

export default function RenderStudio3D({account,onBack}){
 const [raw,setRaw]=useState(SAMPLE),[quality,setQuality]=useState('medium'),[status,setStatus]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false),[loading,setLoading]=useState(false),[progress,setProgress]=useState(0),[output,setOutput]=useState(null),[names,setNames]=useState([]),[playhead,setPlayhead]=useState(0),[playing,setPlaying]=useState(false),[spec,setSpec]=useState({width:720,height:1280,total:13,fps:30});
 const renderKey=useRef(''),canvas=useRef(null),render=useRef(null),cancel=useRef(null),raf=useRef(0),assets=useRef(new Map()),alive=useRef(true),locked=useRef(false),jsonInput=useRef(null),modelInput=useRef(null);
 useEffect(()=>{alive.current=true;try{setRaw(localStorage.getItem('prasara.render3d.'+account)||SAMPLE);}catch{}return()=>{alive.current=false;cancel.current?.();cancelAnimationFrame(raf.current);render.current?.dispose();render.current=null;for(const a of assets.current.values())releaseGLB(a);assets.current.clear();};},[account]);
 useEffect(()=>()=>{if(output?.url)URL.revokeObjectURL(output.url);},[output]);
 function prepare(){
  const p=parse3D(raw);for(const s of p.scenes)for(const o of s.objects)if(o.type==='model'&&!assets.current.has(o.asset))throw Error('Impor dulu model '+o.asset);
  cancelAnimationFrame(raf.current);render.current?.dispose();render.current=null;
  const r=createRenderer(canvas.current,p,assets.current,quality);render.current=r;renderKey.current=raw+'\n'+quality;setSpec(p);setError('');
  try{localStorage.setItem('prasara.render3d.'+account,raw);}catch{}return {p,r};
 }
 function stopPreview(){cancelAnimationFrame(raf.current);setPlaying(false);}
 function seek(value){
  if(locked.current)return;stopPreview();
  try{let p=parse3D(raw),r=render.current;if(!r||renderKey.current!==raw+'\n'+quality){const next=prepare();p=next.p;r=next.r;}
   const t=Math.max(0,Math.min(p.total,Number(value)));r.draw(t);setPlayhead(t);setStatus('Frame '+Math.round(t*p.fps)+' / '+Math.round(p.total*p.fps));
  }catch(e){setError(e.message);}
 }
 function preview(){
  if(locked.current)return;stopPreview();
  try{const {p,r}=prepare();const offset=playhead>=p.total-.05?0:Math.min(playhead,p.total);const start=performance.now();let shown=-1;setPlaying(true);setStatus('Pratinjau 3D');
   function frame(now){try{const t=Math.min(p.total,offset+(now-start)/1000);r.draw(t);if(Math.floor(t*10)!==shown){shown=Math.floor(t*10);setPlayhead(t);}if(t<p.total)raf.current=requestAnimationFrame(frame);else{setPlaying(false);setPlayhead(p.total);setStatus('Pratinjau selesai');}}catch(e){setPlaying(false);setError(e.message);setStatus('');}}
   raf.current=requestAnimationFrame(frame);
  }catch(e){setError(e.message);}
 }
 function record(){
  if(locked.current)return;
  stopPreview();setPlayhead(0);
  if(typeof MediaRecorder==='undefined'||!canvas.current?.captureStream){setError('Browser ini belum mendukung ekspor video WebGL.');return;}
  let stream,recorder,chunks=[],finished=false,aborted=false,settled=false,draw;
  function cleanup(){if(settled)return;settled=true;cancelAnimationFrame(raf.current);stream?.getTracks().forEach(t=>t.stop());document.removeEventListener('visibilitychange',hidden);canvas.current?.removeEventListener('webglcontextlost',lost);cancel.current=null;locked.current=false;if(alive.current)setBusy(false);}
  function abort(message){aborted=true;if(message&&alive.current)setError(message);if(recorder&&recorder.state!=='inactive')recorder.stop();else cleanup();}
  function hidden(){if(document.hidden)abort('Render dibatalkan: tab tidak aktif.');}
  function lost(){abort('GPU kehilangan konteks. Coba kualitas rendah atau perangkat lain.');}
  try{const {p,r}=prepare();locked.current=true;setBusy(true);setOutput(null);setProgress(0);setStatus('Rendering 3D');draw=r.draw;r.draw(0);stream=canvas.current.captureStream(p.fps);
   const mime=['video/mp4','video/webm;codecs=vp9','video/webm;codecs=vp8','video/webm'].find(m=>MediaRecorder.isTypeSupported(m));
   recorder=new MediaRecorder(stream,{...(mime?{mimeType:mime}:{}),videoBitsPerSecond:quality==='high'?8000000:4000000});recorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};recorder.onerror=()=>abort('Encoder gagal.');
   recorder.onstop=()=>{cleanup();if(!alive.current)return;if(aborted||!finished){setStatus('Render berhenti');return;}const blob=new Blob(chunks,{type:recorder.mimeType||mime||'video/webm'});if(!blob.size){setError('Video kosong.');return;}setOutput({blob,url:URL.createObjectURL(blob),ext:blob.type.includes('mp4')?'mp4':'webm'});setProgress(100);setStatus('Render selesai');};
   cancel.current=()=>abort();document.addEventListener('visibilitychange',hidden);canvas.current.addEventListener('webglcontextlost',lost);recorder.start(500);const start=performance.now();
   function frame(now){if(aborted)return;try{const t=(now-start)/1000;draw(t);setProgress(Math.min(99,Math.floor(100*t/p.total)));if(t>=p.total){finished=true;recorder.stop();}else raf.current=requestAnimationFrame(frame);}catch(e){abort(e.message);}}
   raf.current=requestAnimationFrame(frame);
  }catch(e){abort(e.message);setStatus('Render gagal');}
 }
 async function importModels(files){if(locked.current||loading)return;setLoading(true);setError('');stopPreview();render.current?.dispose();render.current=null;
  try{for(const f of files){if(assets.current.has(f.name))throw Error('Nama model sudah ada: '+f.name);if(assets.current.size>=8)throw Error('Maksimal 8 model per sesi.');const model=await readGLB(f);if(!alive.current){releaseGLB(model);return;}assets.current.set(f.name,model);setNames([...assets.current.keys()]);}}
  catch(e){if(alive.current)setError(e.message);}finally{if(alive.current)setLoading(false);}
 }
 return <div className="stack" style={{maxWidth:1050,margin:'0 auto'}}>
  <section className="panel"><div className="row between"><h2>Render Studio 3D</h2><span className="chip good">WebGL · 0 token AI</span></div><button className="ghost" disabled={busy||loading} onClick={onBack}>← Mode 2D</button><p className="small muted">3D nyata di GPU perangkat. PBR, pencahayaan studio, refleksi lingkungan, model GLB lokal, animasi klip, kamera dan efek sinematik. Ini renderer real-time, bukan Blender.</p></section>
  <section className="panel" style={{alignItems:'center'}}>
   <canvas ref={canvas} width={720} height={1280} style={{maxWidth:'100%',width:'auto',maxHeight:'48vh',height:'auto',background:'#10251d',borderRadius:12}}/>
   <p className="small muted">{spec.width} × {spec.height} · {spec.fps} FPS target · {spec.total} detik</p>
   <label>Kualitas <select value={quality} disabled={busy||loading} onChange={e=>setQuality(e.target.value)}><option value="low">Ringan · tanpa shadow/bloom/DOF</option><option value="medium">Standar · shadow 1024, bloom & partikel</option><option value="high">Tinggi · shadow 2048, DOF opsional</option></select></label>
   <div className="row" style={{flexWrap:'wrap'}}><button className="ghost" disabled={busy||loading} onClick={preview}>{playing?'Ulangi pratinjau':'▶ Pratinjau 3D'}</button>{playing&&<button className="ghost" onClick={stopPreview}>Jeda</button>}<button className="primary" disabled={busy||loading} onClick={record}>Render video 3D</button>{busy&&<button className="ghost danger" onClick={()=>cancel.current?.()}>Batalkan</button>}</div>
   <label style={{width:'100%'}}>Timeline · {playhead.toFixed(2)} / {spec.total} dtk<input type="range" aria-label="Posisi timeline" min="0" max={spec.total||0} step={1/(spec.fps||30)} value={Math.min(playhead,spec.total||0)} disabled={busy||loading} onChange={e=>seek(e.target.value)} style={{width:'100%'}}/></label>{busy&&<progress value={progress} max="100" style={{width:'100%'}}/>}{status&&<p role="status" className="small">{status}{busy?' · '+progress+'%':''}</p>}{error&&<p className="notice" role="alert">{error}</p>}{output&&<><video controls playsInline src={output.url} style={{maxWidth:'100%',maxHeight:'40vh'}}/><button className="primary" onClick={()=>save(output.blob,'prasara-3d.'+output.ext)}>Unduh {output.ext.toUpperCase()}</button></>}
  </section>
  <section className="panel"><h3>Cinematic Look</h3><p className="small muted">Preset diterapkan ke semua scene dalam blueprint. Klik pratinjau setelah mengganti preset. DOF hanya pada kualitas tinggi; kualitas rendah membatasi partikel dan bloom.</p><div className="row" style={{flexWrap:'wrap'}}>{[['natural','Natural'],['studio','Studio'],['golden','Golden hour'],['night','Night']].map(([preset,label])=><button key={preset} className="ghost" disabled={busy||loading} onClick={()=>{try{stopPreview();const p=parse3D(raw);delete p.total;for(const s of p.scenes)s.lighting={...s.lighting,preset};setRaw(JSON.stringify(p,null,2));setStatus('Preset '+label+' diterapkan');setError('');}catch(e){setError(e.message);}}}>{label}</button>)}</div></section>
  <section className="panel"><h3>Asset Library lokal</h3><p className="small muted">Impor GLB v2 self-contained (maks. 25 MB per file, 8 model). Model dan tekstur tidak diunggah ke server; perlu diimpor ulang jika halaman ditutup. Referensikan nama file persis pada objek type model, asset dan clip.</p><input ref={modelInput} type="file" accept=".glb" multiple hidden onChange={e=>{const fs=Array.from(e.target.files||[]);e.target.value='';void importModels(fs);}}/><button className="ghost" disabled={busy||loading} onClick={()=>modelInput.current?.click()}>{loading?'Memuat model…':'+ Impor model GLB'}</button>{names.map(name=><div key={name} className="small">{name}</div>)}</section>
  <section className="panel"><h3>Production Blueprint 3D</h3><textarea rows={18} style={{width:'100%',fontFamily:'monospace',fontSize:13}} spellCheck={false} aria-label="Blueprint 3D JSON" disabled={busy||loading} value={raw} onChange={e=>setRaw(e.target.value)}/><input ref={jsonInput} type="file" accept=".json,application/json" hidden onChange={async e=>{const f=e.target.files?.[0];e.target.value='';if(!f)return;try{if(f.size>2000000)throw Error('JSON terlalu besar');setRaw(await f.text());}catch(err){setError(err.message);}}}/><div className="row" style={{flexWrap:'wrap'}}><button className="ghost" disabled={busy||loading} onClick={()=>jsonInput.current?.click()}>Impor JSON</button><button className="ghost" disabled={busy||loading} onClick={()=>{try{const p=parse3D(raw);setSpec(p);setError('');setStatus('Struktur valid');}catch(e){setError(e.message);}}}>Validasi</button><button className="ghost" disabled={busy||loading} onClick={()=>setRaw(SAMPLE)}>Contoh toko 3D</button><button className="ghost" onClick={()=>save(new Blob([raw],{type:'application/json'}),'blueprint-3d.json')}>Ekspor JSON</button></div><details><summary>Kontrak data</summary><p>version:1, width, height, fps, scenes. Scene: duration, background, camera (from, to, target, fov), objects. Objek: box, sphere, cylinder, character, model; position/to/rotation/scale vektor XYZ; size XYZ, color, roughness, metalness, texture wood/paper/fabric, motion idle/walk/run/wave/point/carry/reach/nod/turn, speed. Keyframes: time (detik), position, rotation (derajat), scale, easing. Kamera: keyframes time, position, target, fov. Karakter: motionTrack [{time, action, blend}], facePath: true (opsional). GLB: asset (nama file), clip (nama klip opsional). 180 detik total, 60 scene, 150 objek per scene. Karakter bawaan memakai sendi siku, lutut, pergelangan kaki, kepala, kedipan, IK kaki dua segmen dan blending gesture. IK tidak otomatis diterapkan ke semua rig GLB; belum ada retargeting atau simulasi tumbukan. Look: lighting.preset natural/studio/golden/night; key/fill, keyIntensity/fillIntensity, ambient, exposure, environment, rimIntensity. Effects: bloom, threshold, radius, dof (boolean, kualitas tinggi), focus (0 = target kamera), aperture, maxblur, vignette, grain, saturation, contrast, warmth. Fog: mode linear/exp, color, near/far, density. Particles: kind dust/snow/sparks, count, seed, color, size, opacity, spread/center XYZ, speed. Material: bevel (box), clearcoat, clearcoatRoughness, emissive, emissiveIntensity, bumpScale. Kualitas rendah membatasi efek berat. Ekspor real-time dapat kehilangan frame jika GPU lambat, tanpa audio.</p></details></section>
 </div>;
}
