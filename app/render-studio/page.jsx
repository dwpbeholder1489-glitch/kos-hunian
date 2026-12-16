'use client';
import {useEffect,useRef,useState} from 'react';
import Link from 'next/link';
import dynamic from 'next/dynamic';
const RenderStudio3D = dynamic(() => import('@/components/RenderStudio3D'), {ssr:false,loading:()=> <p role="status">Memuat mesin 3D…</p>});
import {useRenderAccess} from '@/components/RenderStudioAccess';
import {parse} from '@/lib/render-blueprint.mjs';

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
const num=(v,d=0)=>typeof v==='number'&&Number.isFinite(v)?v:d;
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const ease=x=>1-Math.pow(1-clamp(x,0,1),3);
const color=(v,d)=>typeof v==='string'&&/^#[0-9a-f]{6}$/i.test(v)?v:d;
function draw(canvas,p,time){
 const ctx=canvas.getContext('2d');let t=Math.max(0,Math.min(time,p.total-0.0001)),s=p.scenes[0];
 for(const scene of p.scenes){s=scene;if(t<scene.duration)break;t-=scene.duration;}
 ctx.fillStyle=color(s.background,'#101c19');ctx.fillRect(0,0,p.width,p.height);
 for(const l of s.layers){
  const local=t-clamp(num(l.delay),0,60);if(local<0)continue;
  const progress=ease(local/clamp(num(l.motion,0.8),0.05,60));
  const x=num(l.x)+num(l.fromX)*(1-progress),y=num(l.y)+num(l.fromY)*(1-progress);
  ctx.save();ctx.globalAlpha=clamp(num(l.opacity,1),0,1)*(num(l.fade)>0?clamp(local/l.fade,0,1):1);
  ctx.translate(x,y);ctx.rotate(num(l.rotation)*Math.PI/180);
  ctx.scale(1+(clamp(num(l.fromScale,1),0.01,10)-1)*(1-progress),1+(clamp(num(l.fromScale,1),0.01,10)-1)*(1-progress));
  ctx.fillStyle=color(l.color,'#ffffff');ctx.strokeStyle=ctx.fillStyle;
  if(l.type==='text'){ctx.font='bold '+clamp(num(l.size,48),8,300)+'px system-ui,sans-serif';ctx.textAlign=['left','center','right'].includes(l.align)?l.align:'center';ctx.textBaseline='middle';ctx.fillText(String(l.text??'').slice(0,300),0,0,p.width*0.95);}
  if(l.type==='circle'){ctx.beginPath();ctx.arc(0,0,clamp(num(l.r,50),0,2000),0,Math.PI*2);ctx.fill();}
  if(l.type==='rect'){const w=clamp(num(l.w,100),0,3000),h=clamp(num(l.h,100),0,3000);if(ctx.roundRect){ctx.beginPath();ctx.roundRect(0,0,w,h,clamp(num(l.radius),0,Math.min(w,h)/2));ctx.fill();}else ctx.fillRect(0,0,w,h);}
  if(l.type==='line'){ctx.lineWidth=clamp(num(l.stroke,4),1,100);ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(num(l.dx,100),num(l.dy));ctx.stroke();}
  ctx.restore();
 }
}
function download(blob,name){const u=URL.createObjectURL(blob);const a=document.createElement('a');a.href=u;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),60000);}
function Studio({account,on3D}){
 const [raw,setRaw]=useState(sample),[cleared,setCleared]=useState(null),[project,setProject]=useState(EXAMPLE),[ready,setReady]=useState(false),[error,setError]=useState(''),[busy,setBusy]=useState(false),[progress,setProgress]=useState(0),[output,setOutput]=useState(null);
 const canvas=useRef(null),stop=useRef(null),run=useRef(null),file=useRef(null);
 useEffect(()=>{try{setRaw(localStorage.getItem('prasara.render.'+account)??sample);}catch{}},[account]);
 useEffect(()=>{const p=parse(sample);setProject(p);if(canvas.current)draw(canvas.current,p,0);},[]);
 useEffect(()=>{if(project.total&&canvas.current&&!busy)draw(canvas.current,project,0);},[project,busy]);
 useEffect(()=>()=>{stop.current?.();if(run.current)cancelAnimationFrame(run.current);},[]);
 useEffect(()=>()=>{if(output?.url)URL.revokeObjectURL(output.url);},[output]);
 function clearBlueprint(){if(busy||stop.current||!raw)return;if(run.current)cancelAnimationFrame(run.current);run.current=null;setCleared(raw);setRaw('');setReady(false);setError('');try{localStorage.setItem('prasara.render.'+account,'');}catch{}}
 function undoClear(){if(busy||cleared===null)return;setRaw(cleared);setCleared(null);setReady(false);setError('');try{localStorage.setItem('prasara.render.'+account,cleared);}catch{}}
 function validate(){const p=parse(raw);setProject(p);setReady(true);setError('');try{localStorage.setItem('prasara.render.'+account,raw);}catch{}return p;}
 function preview(){try{const p=validate();if(run.current)cancelAnimationFrame(run.current);const start=performance.now();function frame(now){if(!canvas.current)return;const t=(now-start)/1000;draw(canvas.current,p,t);if(t<p.total)run.current=requestAnimationFrame(frame);}run.current=requestAnimationFrame(frame);}catch(e){setError(e.message);}}
 async function render(){
  if(stop.current)return;
  let p;try{p=validate();}catch(e){setError(e.message);return;}
  if(typeof MediaRecorder==='undefined'||!canvas.current?.captureStream){setError('Browser ini belum mendukung ekspor Canvas. Coba Chrome atau Edge di komputer.');return;}
  if(run.current)cancelAnimationFrame(run.current);
  setBusy(true);setProgress(0);setOutput(null);
  // Menunggu ukuran canvas mengikuti proyek sebelum mengambil stream.
  await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
  if(!canvas.current){setBusy(false);return;}
  let stream,recorder,chunks=[],raf=0,cancelled=false,finished=false;
  const cleanup=()=>{cancelAnimationFrame(raf);stream?.getTracks().forEach(t=>t.stop());document.removeEventListener('visibilitychange',visibility);stop.current=null;};
  function abort(reason){cancelled=true;if(reason)setError(reason);if(recorder?.state==='recording')recorder.stop();else{cleanup();setBusy(false);}}
  function visibility(){if(document.hidden)abort('Render dihentikan karena tab tidak aktif. Buka kembali dan ulangi.');}
  stop.current=()=>abort();
  try {
    draw(canvas.current,p,0);
    stream=canvas.current.captureStream(p.fps);
    const mime=['video/mp4','video/webm;codecs=vp9','video/webm;codecs=vp8','video/webm'].find(x=>MediaRecorder.isTypeSupported(x));
    recorder=new MediaRecorder(stream,{...(mime?{mimeType:mime}:{}),videoBitsPerSecond:5000000});
    recorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};
    recorder.onerror=()=>abort('Encoder gagal. Coba resolusi yang lebih kecil.');
    recorder.onstop=()=>{cleanup();setBusy(false);if(cancelled||!finished)return;const blob=new Blob(chunks,{type:recorder.mimeType||mime||chunks[0]?.type||'video/webm'});if(!blob.size){setError('Video kosong. Coba browser lain.');return;}const ext=blob.type.includes('mp4')?'mp4':'webm';setOutput({blob,url:URL.createObjectURL(blob),ext});setProgress(100);};
    document.addEventListener('visibilitychange',visibility);
    recorder.start(500);
    const start=performance.now();
    function frame(now){if(cancelled||!canvas.current)return;const t=(now-start)/1000;draw(canvas.current,p,t);setProgress(Math.min(99,Math.floor(100*t/p.total)));if(t>=p.total){finished=true;recorder.stop();}else raf=requestAnimationFrame(frame);}
    raf=requestAnimationFrame(frame);
  }catch(e){cancelled=true;cleanup();setBusy(false);setError('Render gagal: '+e.message);}
 }
 return <div className="stack" style={{maxWidth:1050,margin:'0 auto'}}>
  <section className="panel"><div className="row between"><h2>Render Studio Pribadi</h2><span className="chip good">0 token AI</span></div><p className="small muted">Mesin animasi 2D lokal. File video dibuat di perangkat ini, bukan di server PRASARA.</p><Link href="/akun">← Kembali ke Akun</Link><button className="ghost" disabled={busy} onClick={on3D}>Buka mode 3D</button></section>
  <section className="panel" style={{alignItems:'center'}}><canvas ref={canvas} width={project.width} height={project.height} style={{display:'block',width:'auto',maxWidth:'100%',maxHeight:'48vh',height:'auto',background:'#112820',borderRadius:12}}/><span className="small muted">{project.width} × {project.height} · {project.fps} FPS · {(project.total||0).toFixed(1)} detik</span><div className="row" style={{flexWrap:'wrap'}}><button className="ghost" disabled={busy||!raw.trim()} onClick={preview}>▶ Pratinjau</button><button className="primary" disabled={busy||!raw.trim()} onClick={render}>Render video</button>{busy&&<button className="ghost danger" onClick={()=>stop.current?.()}>Batalkan</button>}</div>{busy&&<><progress value={progress} max="100" style={{width:'100%'}}/><span className="small">Rendering {progress}% — jangan tutup atau pindah tab.</span></>}{output&&<><video controls playsInline src={output.url} style={{maxWidth:'100%',maxHeight:'42vh'}}/><button className="primary" onClick={()=>download(output.blob,'prasara-render.'+output.ext)}>Unduh {output.ext.toUpperCase()}</button></>}{error&&<p role="alert" className="notice">{error}</p>}</section>
  <section className="panel"><div className="row between" style={{flexWrap:'wrap'}}><h3>Production Blueprint</h3><div className="row" style={{flexWrap:'wrap'}}>{!raw&&cleared!==null&&<button type="button" className="ghost" disabled={busy} onClick={undoClear}>Urungkan</button>}<button type="button" className="ghost danger" style={{minHeight:44}} disabled={busy||!raw} onClick={clearBlueprint} aria-label="Kosongkan seluruh JSON 2D">× Clear all</button></div></div><p className="small muted">Tempel JSON dari GPT/Claude atau impor file. Hanya data scene, tidak menjalankan JavaScript bebas.</p><textarea placeholder="Tempel blueprint JSON baru…" aria-label="Blueprint JSON" value={raw} disabled={busy} spellCheck={false} onChange={e=>{setRaw(e.target.value);setReady(false);}} rows={15} style={{width:'100%',fontFamily:'monospace',fontSize:13,boxSizing:'border-box'}}/><input ref={file} type="file" accept=".json,application/json" hidden onChange={async e=>{const f=e.target.files?.[0];e.target.value='';if(f){if(f.size>2000000){setError('File terlalu besar.');return;}setRaw(await f.text());setReady(false);}}}/><div className="row" style={{flexWrap:'wrap'}}><button className="ghost" disabled={busy} onClick={()=>file.current?.click()}>Impor JSON</button><button className="ghost" disabled={busy} onClick={()=>{try{validate();}catch(e){setError(e.message);}}}>Validasi & simpan lokal</button><button className="ghost" disabled={busy} onClick={()=>download(new Blob([raw],{type:'application/json'}),'blueprint.json')}>Ekspor JSON</button><button className="ghost" disabled={busy} onClick={()=>{setRaw(sample);setReady(false);}}>Contoh</button></div>{ready&&<p className="small">Blueprint valid.</p>}<details><summary>Format blueprint</summary><p>Scene: duration, background, layers. Layer: type text / rect / circle / line, x/y, color, text/size, w/h/r, fromX/fromY/fromScale, motion, fade, delay, rotation, opacity. Durasi total 180 detik, hingga 60 scene dan 150 layer per scene (maks. 60 detik per scene), Full HD, 24/30 FPS. Untuk HP, mulai dengan 720 × 1280 agar penggunaan memori lebih ringan. Ekspor MP4 bila encoder mendukung, selain itu WebM. Belum mendukung audio, HTML bebas atau Remotion.</p></details></section>
 </div>;
}
export default function RenderStudioPage(){
 const access=useRenderAccess();
 const [mode,setMode]=useState('2d');
 if(access.status==='loading')return <main className="wrap"><p role="status">Memeriksa akses pribadi…</p></main>;
 if(access.status!=='allowed')return <main className="wrap"><section className="panel"><h2>Akses terbatas</h2><p>{access.status==='error'?'Pemeriksaan akses gagal. Muat ulang dengan koneksi internet.':'Studio ini tidak tersedia untuk akun Anda.'}</p><Link href="/akun">Kembali ke akun</Link></section></main>;
 return <main className="wrap" style={{padding:'20px 12px 40px'}}>{mode==='3d'?<RenderStudio3D key={access.user} account={access.user} onBack={()=>setMode('2d')}/>:<Studio key={access.user} account={access.user} on3D={()=>setMode('3d')}/> }</main>;
}
