// Blueprint 2D Render Studio: data deklaratif saja (tanpa eval). Batas: 3 menit per proyek,
// 60 detik per scene, 150 layer per scene, Full HD. Gambar, font dan audio dirujuk dengan NAMA
// FILE yang diimpor di perangkat; file tidak pernah dikirim ke server.
import {validateAudio} from './render-audio.mjs';

export const LAYER_TYPES=['text','rect','circle','line','image'];
export const BUILTIN_FONTS={sans:'system-ui,-apple-system,"Segoe UI",Roboto,sans-serif',serif:'Georgia,"Times New Roman",serif',mono:'ui-monospace,Menlo,Consolas,monospace'};
const finite=v=>typeof v==='number'&&Number.isFinite(v);
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const num=(v,d=0)=>finite(v)?v:d;
const HEX=/^#[0-9a-f]{6}$/i;
const name=v=>typeof v==='string'&&v.length>0&&v.length<=250;
function range(o,key,a,b,where){if(o[key]!==undefined&&!(finite(o[key])&&o[key]>=a&&o[key]<=b))throw Error(where+': '+key+' harus angka '+a+'–'+b+'.');}

// Hanya kolom baru yang diperiksa ketat; kolom lama tetap dijepit saat menggambar
// agar blueprint lama yang sudah berjalan tidak tiba-tiba ditolak.
function checkLayer(l,i){
 const where='Scene '+(i+1)+' layer '+l.type;
 for(const k of ['driftX','driftY'])range(l,k,-4000,4000,where);
 range(l,'driftScale',-0.9,5,where);range(l,'fadeOut',0,60,where);range(l,'until',0,60,where);
 range(l,'pulse',0,1,where);range(l,'pulseSpeed',0,30,where);range(l,'sway',0,180,where);range(l,'swaySpeed',0,30,where);
 range(l,'shadowBlur',0,200,where);
 if(l.shadowColor!==undefined&&!HEX.test(l.shadowColor))throw Error(where+': shadowColor harus #rrggbb.');
 if(l.until!==undefined&&l.until<=num(l.delay))throw Error(where+': until harus lebih besar dari delay.');
 if(l.soft!==undefined&&(l.type!=='circle'||typeof l.soft!=='boolean'))throw Error(where+': soft (true/false) hanya untuk circle.');
 if(l.type==='image'){
  if(!name(l.asset))throw Error(where+': asset wajib berisi nama file gambar yang diimpor.');
  range(l,'w',1,4000,where);range(l,'h',1,4000,where);
  if(l.flipX!==undefined&&typeof l.flipX!=='boolean')throw Error(where+': flipX true/false.');
 }
 if(l.type==='text'){
  if(l.font!==undefined&&!name(l.font))throw Error(where+': font harus sans, serif, mono atau nama file font yang diimpor.');
  range(l,'weight',100,900,where);range(l,'spacing',-20,100,where);range(l,'lineHeight',0.5,4,where);range(l,'maxWidth',10,4000,where);
  if(l.italic!==undefined&&typeof l.italic!=='boolean')throw Error(where+': italic true/false.');
 }
}

export function parse(raw){
 if(raw.length>1000000)throw Error('Blueprint terlalu besar (maks. 1.000.000 karakter).');
 const p=JSON.parse(raw);
 if(!p || ![480,720,1080,1280,1920].includes(p.width)||![480,720,1080,1280,1920].includes(p.height)||p.width*p.height>2073600||![24,30].includes(p.fps))throw Error('Resolusi harus 480–1920 px, maksimal Full HD; FPS 24 atau 30.');
 if(!Array.isArray(p.scenes)||!p.scenes.length||p.scenes.length>60)throw Error('Gunakan 1–60 scene.');
 let total=0;
 p.scenes.forEach((s,i)=>{
  if(!s||typeof s.duration!=='number'||!Number.isFinite(s.duration)||s.duration<0.5||s.duration>60||!Array.isArray(s.layers)||s.layers.length>150)throw Error('Scene: durasi 0,5–60 detik, maksimal 150 layer.');
  if(s.gradient!==undefined&&!(Array.isArray(s.gradient)&&s.gradient.length===2&&s.gradient.every(c=>typeof c==='string'&&HEX.test(c))))throw Error('Scene '+(i+1)+': gradient = ["#atas","#bawah"].');
  if(s.crossfade!==undefined){
   if(i===0)throw Error('Scene 1 tidak bisa crossfade (belum ada scene sebelumnya).');
   if(!finite(s.crossfade)||s.crossfade<0||s.crossfade>Math.min(s.duration,p.scenes[i-1].duration))throw Error('Scene '+(i+1)+': crossfade 0 sampai durasi scene ini dan scene sebelumnya.');
  }
  total+=s.duration;
  for(const l of s.layers){
   if(!l||!LAYER_TYPES.includes(l.type))throw Error('Layer yang didukung: '+LAYER_TYPES.join(', ')+'.');
   checkLayer(l,i);
  }
 });
 if(total>180)throw Error('Durasi total maksimal 180 detik.');
 validateAudio(p,total);
 return {...p,total};
}

/** Nama file yang harus diimpor sebelum pratinjau/render. */
export function requiredAssets(p){
 const images=new Set(),fonts=new Set(),audio=new Set();
 for(const s of p.scenes)for(const l of s.layers){
  if(l.type==='image')images.add(l.asset);
  if(l.type==='text'&&l.font&&!Object.hasOwn(BUILTIN_FONTS,l.font))fonts.add(l.font);
 }
 for(const c of p.audio||[])audio.add(c.asset);
 return {images:[...images],fonts:[...fonts],audio:[...audio]};
}
export function missingAssets(p,have){
 const need=requiredAssets(p);
 return [...need.images.filter(n=>!have.images?.has(n)),...need.fonts.filter(n=>!have.fonts?.has(n)),...need.audio.filter(n=>!have.audio?.has(n))];
}

/** Scene aktif pada waktu global; saat crossfade juga scene sebelumnya (waktunya terus berjalan). */
export function sceneAt(p,time){
 let t=clamp(time,0,Math.max(0,p.total-0.0001)),i=0;
 for(;i<p.scenes.length-1;i++){if(t<p.scenes[i].duration)break;t-=p.scenes[i].duration;}
 const scene=p.scenes[i],cf=num(scene.crossfade);
 if(i>0&&cf>0&&t<cf){const prev=p.scenes[i-1];return {index:i,scene,t,prev,prevT:prev.duration+t,mix:t/cf};}
 return {index:i,scene,t,prev:null,prevT:0,mix:1};
}

export const ease=x=>1-Math.pow(1-clamp(x,0,1),3);
/** Posisi, skala, rotasi dan opasitas layer pada detik lokal scene t (null = belum/tidak tampil). */
export function layerState(l,t,duration){
 const delay=clamp(num(l.delay),0,60),local=t-delay;if(local<0)return null;
 const end=l.until!==undefined?l.until:duration;
 const progress=ease(local/clamp(num(l.motion,0.8),0.05,60));
 const span=Math.max(0.05,duration-delay),travel=clamp(local/span,0,1.5);
 const from=clamp(num(l.fromScale,1),0.01,10);
 let alpha=clamp(num(l.opacity,1),0,1)*(num(l.fade)>0?clamp(local/l.fade,0,1):1);
 if(num(l.fadeOut)>0)alpha*=clamp((end-t)/l.fadeOut,0,1);else if(l.until!==undefined&&t>end)alpha=0;
 if(num(l.pulse)>0)alpha*=1-l.pulse*(0.5+0.5*Math.sin(2*Math.PI*num(l.pulseSpeed,1)*local));
 if(alpha<=0)return null;
 const sway=num(l.sway)>0?l.sway*Math.sin(2*Math.PI*num(l.swaySpeed,0.5)*local):0;
 return {
  x:num(l.x)+num(l.fromX)*(1-progress)+num(l.driftX)*travel,
  y:num(l.y)+num(l.fromY)*(1-progress)+num(l.driftY)*travel,
  scale:(1+(from-1)*(1-progress))*(1+num(l.driftScale)*travel),
  rotation:num(l.rotation)+sway,alpha,
 };
}
