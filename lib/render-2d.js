// Penggambar Canvas 2D untuk blueprint Render Studio. Dipakai pratinjau, render per frame
// dan render real-time agar hasilnya sama. Aset hanya dari memori perangkat:
// assets.images = Map(nama file -> ImageBitmap), assets.fonts = Map(nama file -> family).
import {sceneAt,layerState,BUILTIN_FONTS} from './render-blueprint.mjs';

const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const num=(v,d=0)=>typeof v==='number'&&Number.isFinite(v)?v:d;
const color=(v,d)=>typeof v==='string'&&/^#[0-9a-f]{6}$/i.test(v)?v:d;
const NONE={images:new Map(),fonts:new Map()};

function background(ctx,p,s){
 if(Array.isArray(s.gradient)){const g=ctx.createLinearGradient(0,0,0,p.height);g.addColorStop(0,color(s.gradient[0],'#101c19'));g.addColorStop(1,color(s.gradient[1],'#101c19'));ctx.fillStyle=g;}
 else ctx.fillStyle=color(s.background,'#101c19');
 ctx.fillRect(0,0,p.width,p.height);
}
function fontOf(l,assets){
 const family=BUILTIN_FONTS[l.font]||(l.font&&assets.fonts.get(l.font)?'"'+assets.fonts.get(l.font)+'",'+BUILTIN_FONTS.sans:BUILTIN_FONTS.sans);
 return (l.italic?'italic ':'')+clamp(Math.round(num(l.weight,700)),100,900)+' '+clamp(num(l.size,48),8,300)+'px '+family;
}
function layer(ctx,p,l,st,assets){
 ctx.save();ctx.globalAlpha=st.alpha;
 ctx.translate(st.x,st.y);ctx.rotate(st.rotation*Math.PI/180);ctx.scale(st.scale,st.scale);
 ctx.fillStyle=color(l.color,'#ffffff');ctx.strokeStyle=ctx.fillStyle;
 if(num(l.shadowBlur)>0){ctx.shadowBlur=l.shadowBlur;ctx.shadowColor=color(l.shadowColor,'#000000');}
 if(l.type==='text'){
  ctx.font=fontOf(l,assets);ctx.textAlign=['left','center','right'].includes(l.align)?l.align:'center';ctx.textBaseline='middle';
  if('letterSpacing' in ctx)ctx.letterSpacing=clamp(num(l.spacing),-20,100)+'px';
  const lines=String(l.text??'').slice(0,300).split('\n').slice(0,12),size=clamp(num(l.size,48),8,300),lh=size*clamp(num(l.lineHeight,1.2),0.5,4);
  const max=l.maxWidth!==undefined?clamp(l.maxWidth,10,4000):p.width*0.95;
  lines.forEach((line,i)=>ctx.fillText(line,0,(i-(lines.length-1)/2)*lh,max));
 }
 if(l.type==='circle'){
  const r=clamp(num(l.r,50),0,2000);
  // soft = pendar: warna penuh di tengah memudar ke transparan di tepi (cahaya lampu, glow).
  if(l.soft&&r>0){const g=ctx.createRadialGradient(0,0,0,0,0,r);g.addColorStop(0,ctx.fillStyle);g.addColorStop(1,ctx.fillStyle+'00');ctx.fillStyle=g;}
  ctx.beginPath();ctx.arc(0,0,r,0,Math.PI*2);ctx.fill();
 }
 if(l.type==='rect'){const w=clamp(num(l.w,100),0,3000),h=clamp(num(l.h,100),0,3000);if(ctx.roundRect){ctx.beginPath();ctx.roundRect(0,0,w,h,clamp(num(l.radius),0,Math.min(w,h)/2));ctx.fill();}else ctx.fillRect(0,0,w,h);}
 if(l.type==='line'){ctx.lineWidth=clamp(num(l.stroke,4),1,100);ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(num(l.dx,100),num(l.dy));ctx.stroke();}
 if(l.type==='image'){
  const img=assets.images.get(l.asset);
  if(img){
   const iw=img.width||1,ih=img.height||1;
   let w=l.w,h=l.h;if(w===undefined&&h===undefined){w=iw;h=ih;}else if(w===undefined)w=h*iw/ih;else if(h===undefined)h=w*ih/iw;
   if(l.flipX)ctx.scale(-1,1);
   ctx.drawImage(img,-w/2,-h/2,w,h);
  }
 }
 ctx.restore();
}
function scene(ctx,p,s,t,assets){
 background(ctx,p,s);
 for(const l of s.layers){const st=layerState(l,t,s.duration);if(st)layer(ctx,p,l,st,assets);}
}
export function draw(canvas,p,time,assets=NONE){
 const ctx=canvas.getContext('2d'),at=sceneAt(p,time);
 ctx.save();ctx.globalAlpha=1;
 if(at.prev){scene(ctx,p,at.prev,at.prevT,assets);ctx.globalAlpha=at.mix;}
 // Scene baru digambar di atas scene lama dengan opasitas crossfade.
 if(at.prev){const off=offscreen(p);const o=off.getContext('2d');o.clearRect(0,0,p.width,p.height);scene(o,p,at.scene,at.t,assets);ctx.drawImage(off,0,0);}
 else scene(ctx,p,at.scene,at.t,assets);
 ctx.restore();
}
let buffer=null;
function offscreen(p){
 if(!buffer||buffer.width!==p.width||buffer.height!==p.height){
  buffer=typeof OffscreenCanvas!=='undefined'?new OffscreenCanvas(p.width,p.height):Object.assign(document.createElement('canvas'),{width:p.width,height:p.height});
 }
 return buffer;
}

/** Impor gambar lokal: maksimal 30 file, 15 MB/file, 4096 px per sisi, total 48 juta piksel. */
export const IMAGE_LIMITS={files:30,bytes:15*1024*1024,side:4096,pixels:48*1024*1024};
export async function readImage(file,current){
 if(!/^image\/(png|jpeg|webp|gif)$/.test(file.type)&&!/\.(png|jpe?g|webp|gif)$/i.test(file.name))throw Error('Gambar harus PNG, JPG, WebP atau GIF: '+file.name);
 if(file.size>IMAGE_LIMITS.bytes)throw Error('Gambar maksimal 15 MB: '+file.name);
 if(current.size>=IMAGE_LIMITS.files)throw Error('Maksimal 30 gambar per sesi.');
 const bmp=await createImageBitmap(file);
 if(bmp.width>IMAGE_LIMITS.side||bmp.height>IMAGE_LIMITS.side){bmp.close?.();throw Error('Gambar maksimal 4096 × 4096 px: '+file.name);}
 const used=[...current.values()].reduce((a,b)=>a+b.width*b.height,0);
 if(used+bmp.width*bmp.height>IMAGE_LIMITS.pixels){bmp.close?.();throw Error('Batas memori gambar tercapai (48 juta piksel). Perkecil gambar.');}
 return bmp;
}
/** Impor font lokal (TTF/OTF/WOFF/WOFF2): maksimal 6 file, 5 MB/file. Mengembalikan nama family internal. */
export async function readFont(file,current){
 if(!/\.(ttf|otf|woff2?)$/i.test(file.name))throw Error('Font harus TTF, OTF, WOFF atau WOFF2: '+file.name);
 if(file.size>5*1024*1024)throw Error('Font maksimal 5 MB: '+file.name);
 if(current.size>=6)throw Error('Maksimal 6 font per sesi.');
 const family='rs2d-font-'+(current.size+1)+'-'+Date.now().toString(36);
 const face=new FontFace(family,await file.arrayBuffer());
 await face.load();document.fonts.add(face);
 return family;
}
