import {checkAudioAssets,clipWindow,gainAt} from './render-audio.mjs';
const AudioCtor=()=>window.AudioContext||window.webkitAudioContext;
export async function readAudio(file){
 if(!file||file.size>25*1024*1024)throw Error('Audio maksimum 25 MB per file.');
 const C=AudioCtor();if(!C)throw Error('Web Audio tidak tersedia.');
 const ctx=new C();
 try{const b=await ctx.decodeAudioData(await file.arrayBuffer());if(b.duration>180||b.numberOfChannels>2)throw Error('Audio maksimum 180 detik, mono/stereo.');return b;}
 finally{await ctx.close().catch(()=>{});}
}
export async function createAudioSession(p,buffers,monitor=true){
 if(!p.audio?.length)return null;
 checkAudioAssets(p,buffers);
 const C=AudioCtor();if(!C)throw Error('Web Audio tidak tersedia.');
 const ctx=new C(),master=ctx.createGain(),limiter=ctx.createDynamicsCompressor(),dest=ctx.createMediaStreamDestination(),sources=[];
 master.gain.value=p.masterVolume??.9;limiter.threshold.value=-3;limiter.knee.value=3;limiter.ratio.value=12;limiter.attack.value=.003;limiter.release.value=.15;
 master.connect(limiter);limiter.connect(dest);if(monitor)limiter.connect(ctx.destination);
 let base=0,offset=0,started=false,closed=false;
 try{await ctx.resume();if(ctx.state!=='running')throw Error('Audio belum diizinkan oleh browser. Tekan pratinjau kembali.');}
 catch(e){await ctx.close().catch(()=>{});throw e;}
 return {stream:dest.stream,start(from=0){
  if(started||closed)throw Error('Audio session sudah digunakan.');
  started=true;offset=from;base=ctx.currentTime+.05;
  const voices=p.audio.filter(c=>c.role==='voice');
  for(const c of p.audio){
   const b=buffers.get(c.asset),w=clipWindow(c,from,p.total,b.duration);if(!w)continue;
   const src=ctx.createBufferSource(),gain=ctx.createGain();src.buffer=b;src.connect(gain);gain.connect(master);sources.push(src);
   const when=base+w.start-from;
   const steps=Math.max(2,Math.ceil(w.duration*60)+1),curve=new Float32Array(steps);
   for(let j=0;j<steps;j++)curve[j]=gainAt(c,w.start+w.duration*j/(steps-1),voices,p.duckMusic??.35);
   gain.gain.setValueCurveAtTime(curve,when,w.duration);
   src.start(when,w.offset,w.duration);
  }
 },time(){return offset+Math.max(0,ctx.currentTime-base);},stop(){if(closed)return;closed=true;for(const src of sources){try{src.stop();}catch{}src.disconnect();}dest.stream.getTracks().forEach(t=>t.stop());void ctx.close().catch(()=>{});}};
}
