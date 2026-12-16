import * as THREE from 'three';

export const WORLD_TYPES=['house','tree','fence','table','prism','lightBeam','wave','moleculeBubble','planet','starfield','solarPanel'];
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const n=(x,d,a,b)=>typeof x==='number'&&Number.isFinite(x)?clamp(x,a,b):d;
const hex=(x,d)=>typeof x==='string'&&/^#[0-9a-f]{6}$/i.test(x)?x:d;
function rng(seed){let s=seed>>>0;return()=>{s=(Math.imul(s,1664525)+1013904223)>>>0;return s/4294967296;};}
export function validateWorld(scene){
 const heavy=scene.objects.filter(o=>WORLD_TYPES.includes(o?.type));
 if(heavy.length>24)throw Error('Maksimum 24 objek procedural kompleks per scene.');
 for(const o of heavy){
  if(o.type==='wave'&&o.wavelength!==undefined&&(!Number.isFinite(o.wavelength)||o.wavelength<.15||o.wavelength>20))throw Error('wavelength harus 0,15–20 unit.');
  if(o.type==='lightBeam'&&o.end!==undefined&&(!Array.isArray(o.end)||o.end.length!==3||!o.end.every(v=>typeof v==='number'&&Number.isFinite(v)&&Math.abs(v)<=100)))throw Error('lightBeam.end harus XYZ lokal.');
 }
 if(scene.subtitles!==undefined){
  if(!Array.isArray(scene.subtitles)||scene.subtitles.length>100)throw Error('Maksimum 100 subtitle per scene.');
  let end=0;
  for(const c of scene.subtitles){if(!c||typeof c.text!=='string'||!c.text.trim()||c.text.length>160||!Number.isFinite(c.start)||!Number.isFinite(c.end)||c.start<end||c.end<=c.start||c.end>scene.duration)throw Error('Subtitle harus urut, tidak tumpang tindih, maksimum 160 karakter dan dalam durasi scene.');end=c.end;}
 }
}
export function makeWorld(o,quality){
 const g=new THREE.Group(),anim=[],low=quality==='low',seed=n(o.seed,17,0,2147483647),random=rng(seed);
 const std=(color,roughness=.8,extra={})=>new THREE.MeshStandardMaterial({color,roughness,...extra});
 const mesh=(geo,mat,pos=[0,0,0],rot=[0,0,0])=>{const m=new THREE.Mesh(geo,mat);m.position.set(...pos);m.rotation.set(...rot);m.castShadow=true;m.receiveShadow=true;g.add(m);return m;};
 const box=(size,pos,mat,rot)=>mesh(new THREE.BoxGeometry(...size),mat,pos,rot);
 const sphere=(r,pos,mat)=>mesh(new THREE.SphereGeometry(r,low?12:24,low?8:16),mat,pos);
 const cyl=(rt,rb,h,pos,mat,rot)=>mesh(new THREE.CylinderGeometry(rt,rb,h,low?8:16),mat,pos,rot);
 const wood=()=>std('#79543a'),wall=()=>std(hex(o.color,'#d8b999'));
 const line=(a,b,r,mat)=>{const d=new THREE.Vector3(...b).sub(new THREE.Vector3(...a));if(d.length()<.001)return;const m=cyl(r,r,d.length(),a.map((v,i)=>(v+b[i])/2),mat);m.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),d.normalize());return m;};
 if(o.type==='house'){
  const w=wall(),roof=std('#9b4936'),dark=wood(),glass=std('#365563',.35),base=std('#a36b4f');
  box([4,.28,3],[0,.14,0],base);box([4,2.5,3],[0,1.53,0],w);
  const tilt=.48;
  for(const side of [-1,1]){box([4.4,.14,1.84],[0,3.22,side*.8],roof,[side*tilt,0,0]);for(let i=0;i<(low?10:20);i++){box([.045,.045,1.84],[-2.1+i*(low?.46:.22),3.30,side*.8],dark,[side*tilt,0,0]);}}
  box([.85,1.8,.08],[0,1.18,1.54],dark);for(const x of [-1.3,1.3]){box([.8,.85,.1],[x,1.65,1.54],dark);box([.65,.7,.12],[x,1.65,1.6],glass);box([.04,.7,.13],[x,1.65,1.67],dark);box([.65,.04,.13],[x,1.65,1.67],dark);}
  box([4.2,.11,1.12],[0,2.52,2.04],roof);for(const x of [-1.95,1.95])box([.12,2.4,.12],[x,1.2,2.55],dark);
 }else if(o.type==='tree'){
  const trunk=wood(),leaf=std(hex(o.color,'#557c36'));cyl(.12,.25,2.5,[0,1.25,0],trunk);
  for(let i=0;i<(low?6:12);i++){const angle=i*2.39996,r=.35+random()*.55,y=2.1+random()*1.1;line([0,1.6,0],[Math.cos(angle)*r,y,Math.sin(angle)*r],.045,trunk);const m=sphere(.58+random()*.4,[Math.cos(angle)*r,y,Math.sin(angle)*r],leaf);m.scale.set(1,.8,1);anim.push(t=>{m.rotation.z=Math.sin(t*.9+i)*.04;});}
 }else if(o.type==='fence'){
  const mat=std(hex(o.color,'#aa8956'));const count=Math.floor(n(o.count,12,3,24)),span=4;
  for(let i=0;i<count;i++)box([.075,1.15,.08],[-span/2+i*span/(count-1),.575,0],mat);
  for(const y of [.35,.85])box([span+.12,.08,.10],[0,y,0],mat);
 }else if(o.type==='table'){
  const mat=std(hex(o.color,'#8b5c35'));box([1.8,.12,.9],[0,.85,0],mat);
  for(const x of [-.78,.78])for(const z of [-.35,.35])box([.11,.85,.11],[x,.425,z],mat);
 }else if(o.type==='prism'){
  const shape=new THREE.Shape();shape.moveTo(-.55,-.4);shape.lineTo(.55,-.4);shape.lineTo(0,.6);shape.closePath();
  const geo=new THREE.ExtrudeGeometry(shape,{depth:.65,bevelEnabled:false});geo.translate(0,0,-.325);
  mesh(geo,new THREE.MeshPhysicalMaterial({color:hex(o.color,'#d4f7ff'),metalness:0,roughness:.08,transparent:true,opacity:.38,side:THREE.DoubleSide,depthWrite:false})).castShadow=false;
 }else if(o.type==='lightBeam'){
  const end=o.end||[0,2,0],r=n(o.radius,.035,.008,.3),color=hex(o.color,'#ffffff');
  const core=new THREE.MeshBasicMaterial({color,transparent:true,opacity:.95}),glow=new THREE.MeshBasicMaterial({color,transparent:true,opacity:.13,depthWrite:false,blending:THREE.AdditiveBlending});
  for(const [w,mat] of [[r,core],[r*3,glow]]){const m=line([0,0,0],end,w,mat);if(m){m.castShadow=false;m.receiveShadow=false;}}
 }else if(o.type==='wave'){
  const length=n(o.length,4,.2,20),amp=n(o.amplitude,.18,.01,2),wl=n(o.wavelength,.7,.15,20),speed=n(o.frequency,1,0,12);
  const count=low?80:160,points=new Float32Array((count+1)*3),geo=new THREE.BufferGeometry(),attr=new THREE.BufferAttribute(points,3).setUsage(THREE.DynamicDrawUsage);geo.setAttribute('position',attr);
  const m=new THREE.Line(geo,new THREE.LineBasicMaterial({color:hex(o.color,'#62a9ff')}));m.frustumCulled=false;g.add(m);
  anim.push(t=>{for(let i=0;i<=count;i++){const x=i/count*length-length/2;points[i*3]=x;points[i*3+1]=amp*Math.sin(2*Math.PI*(x/wl-t*speed));points[i*3+2]=0;}attr.needsUpdate=true;});
 }else if(o.type==='moleculeBubble'){
  const mat=new THREE.MeshPhysicalMaterial({color:'#a8d3ff',roughness:.15,transparent:true,opacity:.12,side:THREE.DoubleSide,depthWrite:false});sphere(1.7,[0,0,0],mat).castShadow=false;
  const atom=std('#e4efff',.24),count=Math.floor(n(o.count,16,4,32));
  for(let i=0;i<count;i++){const angle=random()*Math.PI*2,r=Math.sqrt(random())*1.35,y=Math.cos(angle)*r,x=Math.sin(angle)*r,z=(random()-.5)*.5;const m=sphere(.10+random()*.09,[x,y,z],atom);anim.push(t=>{m.position.y=y+Math.sin(t*1.1+i)*.055;m.position.x=x+Math.cos(t*.8+i)*.05;});}
 }else if(o.type==='planet'){
  const c=document.createElement('canvas');c.width=512;c.height=256;const ctx=c.getContext('2d');ctx.fillStyle='#245f92';ctx.fillRect(0,0,512,256);
  for(let i=0;i<26;i++){const x=random()*512,y=18+random()*220,rx=12+random()*38,ry=8+random()*22;ctx.fillStyle=['#668451','#9f9b63','#54774a'][i%3];ctx.beginPath();for(let j=0;j<16;j++){const a=j/16*Math.PI*2,r=.7+random()*.45;const px=x+Math.cos(a)*rx*r,py=y+Math.sin(a)*ry*r;j?ctx.lineTo(px,py):ctx.moveTo(px,py);}ctx.closePath();ctx.fill();}
  ctx.fillStyle='#d4e4e9';ctx.fillRect(0,0,512,9);ctx.fillRect(0,247,512,9);
  const tex=new THREE.CanvasTexture(c);tex.colorSpace=THREE.SRGBColorSpace;
  const planet=sphere(1.5,[0,0,0],std('#ffffff',.83,{map:tex}));const air=sphere(1.55,[0,0,0],new THREE.MeshBasicMaterial({color:'#8dcaff',transparent:true,opacity:.10,side:THREE.BackSide,depthWrite:false}));air.castShadow=false;anim.push(t=>planet.rotation.y=t*n(o.frequency,.16,0,2));
 }else if(o.type==='starfield'){
  const count=low?220:600,arr=new Float32Array(count*3);for(let i=0;i<count;i++){const a=random()*Math.PI*2,z=random()*2-1,r=35+random()*20,q=Math.sqrt(1-z*z);arr[i*3]=r*q*Math.cos(a);arr[i*3+1]=r*z;arr[i*3+2]=r*q*Math.sin(a);}
  const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.BufferAttribute(arr,3));g.add(new THREE.Points(geo,new THREE.PointsMaterial({color:'#e7f1ff',size:.06,sizeAttenuation:true})));
 }else if(o.type==='solarPanel'){
  const frame=std('#aeb8c4',.4,{metalness:.6}),cells=std('#194c85',.28,{metalness:.25});box([2,.06,3],[0,0,0],frame);
  for(let y=0;y<8;y++)for(let x=0;x<5;x++)box([.35,.025,.33],[-.76+x*.38,.045,-1.31+y*.375],cells);
 }
 return {group:g,draw:t=>{for(const f of anim)f(t);}};
}
// Orthographic subtitle overlay, rendered after scene post-processing. Single reusable texture.
export function createSubtitleOverlay(renderer,p){
 const c=document.createElement('canvas');c.width=1024;c.height=320;const ctx=c.getContext('2d'),tex=new THREE.CanvasTexture(c);tex.colorSpace=THREE.SRGBColorSpace;
 const scene=new THREE.Scene(),camera=new THREE.OrthographicCamera(-1,1,1,-1,.1,10);camera.position.z=2;
 const mat=new THREE.MeshBasicMaterial({map:tex,transparent:true,depthTest:false,depthWrite:false,toneMapped:false});
 const h=Math.min(.45,2*(p.width/p.height)*.9*320/1024),geo=new THREE.PlaneGeometry(1.8,h),mesh=new THREE.Mesh(geo,mat);mesh.position.y=-.73;scene.add(mesh);
 let prev='';
 return {draw(s,t){const cue=s.subtitles?.find(x=>t>=x.start&&t<x.end),text=cue?.text||'';if(!text)return;
  if(text!==prev){prev=text;ctx.clearRect(0,0,1024,320);ctx.font='bold 56px system-ui,sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';ctx.lineJoin='round';ctx.lineWidth=10;ctx.strokeStyle='rgba(0,0,0,.9)';ctx.fillStyle='#fff';const lines=[];let line='';for(const word of text.split(/\s+/)){const next=line?line+' '+word:word;if(ctx.measureText(next).width>930&&line){lines.push(line);line=word;}else line=next;}if(line)lines.push(line);const font=Math.min(56,Math.floor(240/Math.max(1,lines.length)));ctx.font='bold '+font+'px system-ui,sans-serif';lines.forEach((l,i)=>{const y=160+(i-(lines.length-1)/2)*font*1.18;ctx.strokeText(l,512,y,930);ctx.fillText(l,512,y,930);});tex.needsUpdate=true;}
  const old=renderer.autoClear;try{renderer.autoClear=false;renderer.clearDepth();renderer.render(scene,camera);}finally{renderer.autoClear=old;}
 },dispose(){geo.dispose();mat.dispose();tex.dispose();}};
}
