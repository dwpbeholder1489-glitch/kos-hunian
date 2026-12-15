// Pure audio timeline and facial cue evaluation. Project audio uses global seconds;
// facial cues use local scene seconds. No AI service or network access.
const finite=x=>typeof x==='number'&&Number.isFinite(x);
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const between=(v,a,b)=>finite(v)&&v>=a&&v<=b;
export const VISEMES={rest:[0.12,1],A:[1,1],E:[.45,1.4],I:[.3,1.55],O:[.8,.65],U:[.38,.55],M:[.05,1],F:[.18,1.15]};
export const EXPRESSIONS={neutral:[0,0,1],happy:[.55,.12,.95],surprised:[0,.23,1.2],sad:[-.45,.15,.85],angry:[-.3,-.18,.85]};
export function validateAudio(p,total){
 if(p.audio!==undefined&&(!Array.isArray(p.audio)||p.audio.length>100))throw Error('Audio: maksimal 100 klip.');
 if(p.masterVolume!==undefined&&!between(p.masterVolume,0,1))throw Error('masterVolume 0–1.');
 if(p.duckMusic!==undefined&&!between(p.duckMusic,0,1))throw Error('duckMusic 0–1.');
 for(const c of p.audio||[]){
  if(!c||typeof c.asset!=='string'||!c.asset||c.asset.length>250||!['voice','music','sfx'].includes(c.role)||!between(c.start,0,total)||!between(c.duration,.01,total)||c.start+c.duration>total+.000001)throw Error('Klip audio: asset, role voice/music/sfx, start dan duration dalam timeline.');
  if(c.offset!==undefined&&!between(c.offset,0,180))throw Error('Offset audio 0–180 detik.');
  if(c.volume!==undefined&&!between(c.volume,0,1))throw Error('Volume klip 0–1.');
  for(const k of ['fadeIn','fadeOut'])if(c[k]!==undefined&&!between(c[k],0,c.duration))throw Error('Fade harus berada dalam klip.');
  if((c.fadeIn||0)+(c.fadeOut||0)>c.duration+.000001)throw Error('Jumlah fade melebihi durasi klip.');
 }
}
export function clipWindow(c,from,total,bufferDuration){
 const end=Math.min(c.start+c.duration,total,c.start+bufferDuration-(c.offset||0)),start=Math.max(c.start,from);
 if(start>=end)return null;
 return {start,end,offset:(c.offset||0)+start-c.start,duration:end-start};
}
export function checkAudioAssets(p,buffers){
 for(const c of p.audio||[]){
  const b=buffers.get(c.asset);
  if(!b)throw Error('Impor audio terlebih dahulu: '+c.asset);
  if((c.offset||0)+c.duration>b.duration+.015)throw Error('Klip melampaui panjang file audio: '+c.asset);
 }
}
export function gainAt(c,t,voice=[],duck=.35){
 const local=t-c.start,end=c.duration-local;
 if(local<0||end<0)return 0;
 let v=c.volume??1;
 if(c.fadeIn)v*=clamp(local/c.fadeIn,0,1);
 if(c.fadeOut)v*=clamp(end/c.fadeOut,0,1);
 if(c.role==='music'){
  let factor=1;
  for(const a of voice){
   const start=a.start,end=a.start+a.duration;
   if(t>=start&&t<=end)factor=Math.min(factor,duck);
   else if(t>=start-.12&&t<start)factor=Math.min(factor,1-(1-duck)*(t-start+.12)/.12);
   else if(t>end&&t<end+.25)factor=Math.min(factor,duck+(1-duck)*(t-end)/.25);
  }v*=factor;
 }return v;
}
export function validateFace(o,duration){
 for(const [key,values] of [['visemes',VISEMES],['expressions',EXPRESSIONS]]){
  if(o[key]===undefined)continue;
  if(!['character','model'].includes(o.type)||!Array.isArray(o[key])||o[key].length>500)throw Error(key+': maksimal 500 cue khusus karakter/model.');
  let prev=-1;
  for(const c of o[key]){
   if(!c||!between(c.time,0,duration)||c.time<=prev||typeof c.value!=='string'||!Object.hasOwn(values,c.value)||(c.blend!==undefined&&!between(c.blend,0,2)))throw Error('Cue '+key+' harus unik, urut, dan valid.');
   prev=c.time;
  }
 }
 if(o.lipSync!==undefined&&(!['character','model'].includes(o.type)||!o.lipSync||typeof o.lipSync.asset!=='string'||!o.lipSync.asset||o.lipSync.asset.length>250))throw Error('lipSync.asset harus nama audio lokal.');
 if(o.morphMap!==undefined){
  if(o.type!=='model'||!o.morphMap||typeof o.morphMap!=='object'||Array.isArray(o.morphMap))throw Error('morphMap hanya untuk GLB.');
  for(const [key,v] of Object.entries(o.morphMap))if(!Object.hasOwn(VISEMES,key)||typeof v!=='string'||!v||v.length>120)throw Error('morphMap: viseme -> nama morph target.');
 }
}
function cueWeights(track,t,base){
 let last=null,prior=base;
 for(const cue of track||[]){if(cue.time>t)break;prior=last?.value||base;last=cue;}
 if(!last)return {[base]:1};
 const u=clamp((t-last.time)/Math.max(.000001,last.blend??.08),0,1),w=last.blend===0?1:u*u*(3-2*u);
 return prior===last.value?{[prior]:1}:{[prior]:1-w,[last.value]:w};
}
export function facialAt(o,t,energy=0){
 const weights=cueWeights(o.visemes,t,'rest'),expression=cueWeights(o.expressions,t,'neutral');
 if(!o.visemes?.length&&o.lipSync){const v=clamp(energy,0,1);weights.rest=1-v;weights.A=v;}
 const mouth=[0,0],face=[0,0,0];
 for(const [key,w] of Object.entries(weights))VISEMES[key].forEach((v,i)=>mouth[i]+=v*w);
 for(const [key,w] of Object.entries(expression))EXPRESSIONS[key].forEach((v,i)=>face[i]+=v*w);
 return {mouth,face,weights};
}
export function voiceEnergy(p,buffers,asset,t){
 let e=0;
 for(const c of p.audio||[]){
  if(c.role!=='voice'||c.asset!==asset||t<c.start||t>=c.start+c.duration)continue;
  const b=buffers.get(asset);if(!b)continue;
  const data=b.getChannelData(0),center=Math.floor(((c.offset||0)+t-c.start)*b.sampleRate),radius=Math.ceil(b.sampleRate*.025);
  let sum=0,count=0;
  for(let i=Math.max(0,center-radius);i<Math.min(data.length,center+radius);i+=4){sum+=data[i]*data[i];count++;}
  if(count)e=Math.max(e,clamp(Math.sqrt(sum/count)*5*gainAt(c,t),0,1));
 }return e;
}
