import {framePlan,outputBudget} from './render-frame-plan.mjs';
import {checkAudioAssets,clipWindow,gainAt} from './render-audio.mjs';

const tick=()=>new Promise(r=>setTimeout(r,0));
async function mixOffline(p,buffers){
 if(!p.audio?.length)return null;
 checkAudioAssets(p,buffers);
 const C=window.OfflineAudioContext||window.webkitOfflineAudioContext;
 if(!C)throw Error('Offline Web Audio tidak tersedia.');
 const rate=48000,ctx=new C(2,Math.ceil(p.total*rate),rate),master=ctx.createGain(),limiter=ctx.createDynamicsCompressor();
 master.gain.value=p.masterVolume??.9;limiter.threshold.value=-3;limiter.knee.value=3;limiter.ratio.value=12;limiter.attack.value=.003;limiter.release.value=.15;master.connect(limiter);limiter.connect(ctx.destination);
 const voices=p.audio.filter(c=>c.role==='voice');
 for(const c of p.audio){
  const buffer=buffers.get(c.asset),w=clipWindow(c,0,p.total,buffer.duration);if(!w)continue;
  const src=ctx.createBufferSource(),gain=ctx.createGain();src.buffer=buffer;src.connect(gain);gain.connect(master);
  const steps=Math.max(2,Math.ceil(w.duration*60)+1),curve=new Float32Array(steps);
  for(let j=0;j<steps;j++)curve[j]=gainAt(c,w.start+w.duration*j/(steps-1),voices,p.duckMusic??.35);
  gain.gain.setValueCurveAtTime(curve,w.start,w.duration);src.start(w.start,w.offset,w.duration);
 }
 return ctx.startRendering();
}
export async function renderFrames({canvas,p,renderer,quality,buffers,control,onProgress,onStatus}){
 if(typeof VideoEncoder==='undefined'||typeof VideoFrame==='undefined')throw Error('WebCodecs tidak tersedia. Gunakan Render real-time.');
 const {Output,BufferTarget,CanvasSource,AudioBufferSource,Mp4OutputFormat,WebMOutputFormat,canEncodeVideo,canEncodeAudio}=await import('mediabunny');
 const plan=framePlan(p.total,p.fps),{bitrate}=outputBudget(p.total,p.width,p.height,p.fps,quality);
 const hasAudio=!!p.audio?.length;
 checkAudioAssets(p,buffers);
 const choices=[{ext:'mp4',mime:'video/mp4',v:'avc',a:'aac',format:()=>new Mp4OutputFormat()},{ext:'webm',mime:'video/webm',v:'vp9',a:'opus',format:()=>new WebMOutputFormat()},{ext:'webm',mime:'video/webm',v:'vp8',a:'opus',format:()=>new WebMOutputFormat()}];
 let selected;
 for(const c of choices){
  if(control.cancelled)throw Error('Render dibatalkan.');
  if(await canEncodeVideo(c.v,{width:p.width,height:p.height,frameRate:p.fps,bitrate})&&(!hasAudio||await canEncodeAudio(c.a,{numberOfChannels:2,sampleRate:48000,bitrate:128000}))){selected=c;break;}
 }
 if(!selected)throw Error('Encoder video/audio tidak mendukung konfigurasi ini. Turunkan resolusi/FPS atau gunakan Render real-time.');
 onStatus?.(hasAudio?'Mixing audio lokal':'Menyiapkan encoder');
 const mixed=await mixOffline(p,buffers);
 if(control.cancelled)throw Error('Render dibatalkan.');
 const target=new BufferTarget(),output=new Output({format:selected.format(),target});
 const video=new CanvasSource(canvas,{codec:selected.v,bitrate});
 output.addVideoTrack(video);
 const audio=mixed?new AudioBufferSource({codec:selected.a,bitrate:128000}):null;if(audio)output.addAudioTrack(audio);
 let finished=false,contextLost=false;
 const lost=()=>{contextLost=true;control.cancel();void output.cancel().catch(()=>{});};
 canvas.addEventListener('webglcontextlost',lost);
 const check=()=>{if(control.cancelled)throw Error(contextLost?'Konteks GPU hilang. Turunkan kualitas.':'Render dibatalkan.');};
 try{
  await output.start();check();onStatus?.('Rendering per frame · '+selected.ext.toUpperCase());
  const videoTask=(async()=>{
   for(let i=0;i<plan.count;i++){
    check();
    while(control.paused||document.hidden){check();await new Promise(r=>setTimeout(r,150));}
    const f=plan.at(i);renderer.draw(f.time);
    await video.add(f.time,f.duration,{keyFrame:i%Math.max(1,p.fps*2)===0});check();
    if(i%Math.max(1,Math.floor(p.fps/5))===0||i===plan.count-1){onProgress?.(Math.min(99,Math.floor(100*(i+1)/plan.count)),i+1,plan.count);await tick();}
   }
   video.close();
  })();
  const audioTask=(async()=>{if(audio){await audio.add(mixed);audio.close();}})();
  await Promise.all([videoTask,audioTask]);check();
  onStatus?.('Finalisasi '+selected.ext.toUpperCase());await output.finalize();check();
  if(!target.buffer?.byteLength)throw Error('Encoder menghasilkan file kosong.');
  finished=true;return {blob:new Blob([target.buffer],{type:selected.mime}),ext:selected.ext,frames:plan.count};
 }finally{canvas.removeEventListener('webglcontextlost',lost);if(!finished){control.cancel();await output.cancel().catch(()=>{});}}
}
