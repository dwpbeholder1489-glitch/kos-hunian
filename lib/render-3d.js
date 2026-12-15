import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {clone as cloneSkeleton} from 'three/addons/utils/SkeletonUtils.js';
import {WORLD_TYPES,validateWorld,makeWorld,createSubtitleOverlay} from './render-world';
import {validateGLBMetadata} from './render-quality.mjs';
import {validateMotion,keyValue,traveled,actionPose} from './render-motion.mjs';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';
import {validateAudio,validateFace,facialAt,voiceEnergy} from './render-audio.mjs';
import {validateLook,resolveLook} from './render-look.mjs';
import {makeEnvironment,lightScene,createPost,makeParticles} from './render-cinematic';

const n=(v,d=0)=>typeof v==='number'&&Number.isFinite(v)?v:d;
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const vec=(v,d)=>Array.isArray(v)&&v.length===3&&v.every(x=>typeof x==='number'&&Number.isFinite(x)&&Math.abs(x)<=1000)?v:d;
const hex=(v,d='#ffffff')=>typeof v==='string'&&/^#[0-9a-f]{6}$/i.test(v)?v:d;
const rad=Math.PI/180;
export const sample3D={version:1,title:'Toko miniatur — chibi berjalan',width:720,height:1280,fps:30,scenes:[
 {duration:8,background:'#b8c9c1',lighting:{preset:'golden',rimIntensity:.7},effects:{bloom:.18,vignette:.22,contrast:1.06,warmth:.035,grain:.018,dof:true},particles:{kind:'dust',count:50,opacity:.28},fog:{near:12,far:32},camera:{from:[7,4.5,10],to:[4.5,3.5,7.5],target:[0,1.5,0],fov:42},objects:[
 {type:'box',position:[0,-.15,0],size:[10,.3,7],color:'#bc9a77',texture:'wood'},
 {type:'box',position:[0,1.8,-3.2],size:[9,3.6,.3],color:'#d7dbc9'},
 {type:'box',position:[-3,1.3,-2.5],size:[2,2.6,.6],color:'#533c2c',texture:'wood'},
 ...[.5,1.2,1.9].flatMap(y=>Array.from({length:5},(_,i)=>({type:'box',position:[-3.7+i*.35,y,-2.05],size:[.28,.42,.24],color:i%2?'#d99c3e':'#64835b',texture:'paper'}))),
 {type:'box',position:[2,0.7,-1],size:[2,1.4,1.1],color:'#785236',texture:'wood'},
 {type:'box',position:[2,1.55,-1],size:[1,.5,.6],color:'#b37f45',texture:'paper'},
 {type:'box',position:[2,1.81,-1],size:[.18,.03,.63],color:'#26649e'},
 {type:'character',position:[-2,0,1],rotation:[0,90,0],motion:'walk',color:'#d5a43e',speed:1,keyframes:[{time:0,position:[-2,0,1]},{time:5,position:[1,0,1],rotation:[0,90,0],easing:'easeInOut'},{time:5.8,rotation:[0,0,0]}],motionTrack:[{time:4.8,action:'idle',blend:.35},{time:6,action:'wave',blend:.4}]},
 {type:'character',position:[2,0,-1.9],rotation:[0,0,0],motion:'idle',color:'#25624c',motionTrack:[{time:5.7,action:'point',blend:.5},{time:7.1,action:'nod',blend:.35}]}]},
 {duration:5,background:'#d8dbc6',lighting:{preset:'studio',rimIntensity:.8},effects:{bloom:.12,dof:true,aperture:.00018,vignette:.18,contrast:1.08},camera:{from:[4,3,6],to:[2.7,2.5,4],target:[0,0.8,0]},objects:[
 {type:'box',position:[0,-.15,0],size:[8,.3,8],color:'#bca07b',texture:'wood'},
 {type:'box',position:[0,.6,0],size:[2.6,1.2,1.7],bevel:.035,color:'#b9864e',texture:'paper',motion:'turn',speed:.25},
 {type:'box',position:[0,1.21,0],size:[.25,.025,1.72],color:'#315b99',motion:'turn',speed:.25},
 ...Array.from({length:8},(_,i)=>({type:'box',position:[-1.5+i*.43,.13,1.65],size:[.34,.25,.55],color:'#d9a735',texture:'paper'}))]}
]};
export function parse3D(raw){
 if(typeof raw!=='string'||raw.length>1000000)throw Error('JSON maksimal 1 juta karakter.');
 const p=JSON.parse(raw);
 if(!p||p.version!==1||![480,720,1080,1280,1920].includes(p.width)||![480,720,1080,1280,1920].includes(p.height)||p.width*p.height>2073600||![24,30,60].includes(p.fps))throw Error('Blueprint 3D version:1, maksimal Full HD, FPS 24/30/60.');
 if(!Array.isArray(p.scenes)||!p.scenes.length||p.scenes.length>60)throw Error('Gunakan 1–60 scene.');
 let total=0;for(const s of p.scenes){
  if(!s||typeof s.duration!=='number'||!Number.isFinite(s.duration)||s.duration<.5||s.duration>60||!Array.isArray(s.objects)||s.objects.length>150)throw Error('Scene 0,5–60 detik, maksimal 150 objek.');
  total+=s.duration;
  if(s.camera)validateMotion(s.camera,s.duration,'camera');
  validateLook(s);validateWorld(s);
  for(const o of s.objects){if(!o||!['box','sphere','cylinder','character','model',...WORLD_TYPES].includes(o.type))throw Error('Tipe objek 3D tidak dikenal: '+String(o?.type));
   if(o.type==='model'&&(typeof o.asset!=='string'||!o.asset||o.asset.length>250))throw Error('Model memerlukan nama file GLB lokal.');validateMotion(o,s.duration);validateFace(o,s.duration);}
 }
 if(total>180)throw Error('Durasi maksimum 180 detik.');
 validateAudio(p,total);
 return {...p,total};
}
function disposeScene(root,keep=new Set()){
 const geometries=new Set(),materials=new Set(),textures=new Set();
 root.traverse(o=>{if(o.geometry)geometries.add(o.geometry);for(const m of [].concat(o.material||[])){materials.add(m);for(const t of Object.values(m))if(t?.isTexture)textures.add(t);}});
 for(const x of [...geometries,...materials,...textures])if(!keep.has(x))x.dispose();
}
function texture(kind){
 if(!['wood','paper','fabric'].includes(kind))return null;
 const c=document.createElement('canvas');c.width=c.height=256;const ctx=c.getContext('2d');ctx.fillStyle='#d9d9d9';ctx.fillRect(0,0,256,256);
 let seed=27;const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
 if(kind==='wood'){for(let i=0;i<240;i++){ctx.strokeStyle='rgba(80,55,30,'+(0.02+random()*.13)+')';ctx.beginPath();const y=random()*256;ctx.moveTo(0,y);ctx.bezierCurveTo(80,y+random()*8,170,y-random()*9,256,y);ctx.stroke();}}
 else if(kind==='fabric'){ctx.strokeStyle='#b7b7b7';for(let i=0;i<256;i+=4){ctx.beginPath();ctx.moveTo(i,0);ctx.lineTo(i,256);ctx.moveTo(0,i);ctx.lineTo(256,i);ctx.stroke();}}
 else for(let i=0;i<2500;i++){ctx.fillStyle=random()>.5?'rgba(0,0,0,.07)':'rgba(255,255,255,.16)';ctx.fillRect(random()*256,random()*256,1+random()*2,1);}
 const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;t.wrapS=t.wrapT=THREE.RepeatWrapping;t.repeat.set(2,2);return t;
}
function material(o){
 const map=texture(o.texture);return new THREE.MeshPhysicalMaterial({color:hex(o.color),roughness:clamp(n(o.roughness,.7),0,1),metalness:clamp(n(o.metalness,0),0,1),clearcoat:clamp(n(o.clearcoat,0),0,1),clearcoatRoughness:clamp(n(o.clearcoatRoughness,.25),0,1),emissive:hex(o.emissive,'#000000'),emissiveIntensity:clamp(n(o.emissiveIntensity,0),0,5),map, ...(map?{bumpMap:map,bumpScale:clamp(n(o.bumpScale,.018),0,.2)}:{})});
}
function mesh(geometry,mat,parent,pos=[0,0,0]){
 const m=new THREE.Mesh(geometry,mat);m.position.set(...pos);m.castShadow=true;m.receiveShadow=true;parent.add(m);return m;
}
function character(o){
 const g=new THREE.Group(),body=new THREE.Group(),torso=new THREE.Group();
 g.add(body);body.add(torso);torso.position.y=.92;
 const skin=new THREE.MeshStandardMaterial({color:hex(o.skin,'#e8b68a'),roughness:.85}),shirt=material({...o,texture:'fabric'}),pants=new THREE.MeshStandardMaterial({color:'#26343a'}),hair=new THREE.MeshStandardMaterial({color:hex(o.hair,'#3b2923')}),shoe=new THREE.MeshStandardMaterial({color:'#47372d'}),eyesMat=new THREE.MeshStandardMaterial({color:'#25221f'});
 const ball=(parent,mat,pos,scale)=>{const b=mesh(new THREE.SphereGeometry(1,24,16),mat,parent,pos);b.scale.set(...scale);return b;};
 ball(torso,shirt,[0,0,0],[.34,.43,.25]);ball(body,pants,[0,.59,0],[.27,.14,.20]);
 const head=new THREE.Group();head.position.set(0,.63,0);torso.add(head);
 ball(head,skin,[0,0,0],[.36,.39,.34]);ball(head,hair,[0,.22,-.04],[.37,.21,.35]);
 ball(head,skin,[0,-.04,.32],[.055,.06,.055]);
 const eyeGroups=[],brows=[];
 for(const sign of [-1,1]){
  ball(head,skin,[sign*.34,-.035,0],[.065,.095,.05]);
  const eye=new THREE.Group();eye.position.set(sign*.13,.035,.298);head.add(eye);
  ball(eye,eyesMat,[0,0,0],[.035,.044,.026]);eyeGroups.push(eye);
  brows.push(ball(head,hair,[sign*.13,.12,.29],[.065,.018,.025]));
 }
 const mouth=ball(head,eyesMat,[0,-.135,.318],[.062,.018,.02]);
 const arms=[],elbows=[],legs=[],knees=[],ankles=[];
 for(const sign of [-1,1]){
  const arm=new THREE.Group();arm.position.set(sign*.36,.23,0);torso.add(arm);
  ball(arm,shirt,[0,-.135,0],[.10,.16,.10]);
  const elbow=new THREE.Group();elbow.position.y=-.27;arm.add(elbow);
  ball(elbow,skin,[0,-.12,0],[.078,.14,.078]);ball(elbow,skin,[0,-.25,0],[.085,.095,.07]);arms.push(arm);elbows.push(elbow);
  if(sign===1&&o.prop==='paper'){const paper=mesh(new THREE.BoxGeometry(.28,.012,.37),new THREE.MeshStandardMaterial({color:'#f5f0da',roughness:1}),elbow,[.045,-.29,.12]);paper.rotation.x=.25;}
  if(sign===1&&o.prop==='pencil'){const pencil=mesh(new THREE.CylinderGeometry(.012,.012,.26,8),new THREE.MeshStandardMaterial({color:'#4b9158'}),elbow,[.015,-.26,.10]);pencil.rotation.x=Math.PI/2;}
  const leg=new THREE.Group();leg.position.set(sign*.14,.60,0);body.add(leg);
  ball(leg,pants,[0,-.145,0],[.12,.17,.12]);
  const knee=new THREE.Group();knee.position.y=-.29;leg.add(knee);
  ball(knee,pants,[0,-.14,0],[.10,.16,.11]);
  const ankle=new THREE.Group();ankle.position.y=-.28;knee.add(ankle);
  ball(ankle,shoe,[0,0,.065],[.13,.09,.20]);legs.push(leg);knees.push(knee);ankles.push(ankle);
 }
 return {g,body,torso,head,eyeGroups,brows,mouth,arms,elbows,legs,knees,ankles};
}
function applyPose(rig,p){
 rig.body.position.y=p.body;rig.torso.rotation.set(...p.torso);rig.head.rotation.set(...p.head);
 for(let j=0;j<2;j++){
  rig.arms[j].rotation.set(...p.arms[j]);rig.elbows[j].rotation.x=p.elbows[j];
  rig.legs[j].rotation.x=p.legs[j][0];rig.knees[j].rotation.x=p.legs[j][1];rig.ankles[j].rotation.x=p.legs[j][2];
  rig.eyeGroups[j].scale.y=p.blink;
 }
}
function applyFace(rig,f){
 const [open,width]=f.mouth,[smile,brow,eyes]=f.face;
 rig.mouth.scale.set(.062*width,.008+.046*open,.021);rig.mouth.position.y=-.135+.014*smile;
 for(let i=0;i<2;i++){rig.brows[i].position.y=.12+brow*.12;rig.brows[i].rotation.z=(i?1:-1)*smile*.18;rig.eyeGroups[i].scale.y*=eyes;}
}
function applyMorph(r,weights){
 if(!r.o.morphMap)return;
 r.group.traverse(m=>{if(!m.morphTargetDictionary||!m.morphTargetInfluences)return;const sums=new Map();for(const [vis,name] of Object.entries(r.o.morphMap)){const idx=m.morphTargetDictionary[name];if(Number.isInteger(idx))sums.set(idx,(sums.get(idx)||0)+(weights[vis]||0));}for(const [idx,w] of sums)m.morphTargetInfluences[idx]=clamp(w,0,1);});
}
function makeObject(o,assets,quality){
 let group,rig=null,mixer=null,clip=null,world=null;
 if(o.type==='character'){rig=character(o);group=rig.g;}
 else if(o.type==='model'){
  const asset=assets.get(o.asset);if(!asset)throw Error('Model belum diimpor: '+o.asset);
  group=cloneSkeleton(asset.scene);group.traverse(m=>{if(m.isMesh){m.castShadow=true;m.receiveShadow=true;}});
  clip=asset.animations.find(a=>a.name===o.clip)||asset.animations[0];if(clip){mixer=new THREE.AnimationMixer(group);mixer.clipAction(clip).play();}
 }else if(WORLD_TYPES.includes(o.type)){world=makeWorld(o,quality);group=world.group;}
 else{
  group=new THREE.Group();const size=vec(o.size,[1,1,1]).map(x=>clamp(x,.01,100));
  const bevel=clamp(n(o.bevel,0),0,.2);
  const geometry=o.type==='sphere'?new THREE.SphereGeometry(.5,32,20):o.type==='cylinder'?new THREE.CylinderGeometry(.5,.5,1,32):bevel>0?new RoundedBoxGeometry(1,1,1,3,bevel):new THREE.BoxGeometry(1,1,1);
  mesh(geometry,material(o),group).scale.set(...size);
 }
 const position=vec(o.position,[0,0,0]),to=vec(o.to,position),rotation=vec(o.rotation,[0,0,0]).map(x=>x*rad),scale=vec(o.scale,[1,1,1]).map(x=>clamp(x,.01,100));
 group.scale.set(...scale);
 return {group,rig,mixer,clip,world,position,to,rotation,scale,o};
}
export async function readGLB(file){
 if(!file||!file.name.toLowerCase().endsWith('.glb')||file.size>25*1024*1024)throw Error('Pilih file GLB self-contained, maksimum 25 MB.');
 const buf=await file.arrayBuffer();const view=new DataView(buf);
 if(buf.byteLength<20||view.getUint32(0,true)!==0x46546c67||view.getUint32(4,true)!==2||view.getUint32(8,true)!==buf.byteLength||view.getUint32(16,true)!==0x4e4f534a)throw Error('GLB tidak valid.');
 const len=view.getUint32(12,true);if(len>buf.byteLength-20)throw Error('GLB tidak valid.');
 const doc=JSON.parse(new TextDecoder().decode(new Uint8Array(buf,20,len)));
 validateGLBMetadata(doc);
 for(const x of [...(doc.buffers||[]),...(doc.images||[])])if(x.uri)throw Error('Gunakan GLB dengan semua buffer dan tekstur tertanam.');
 const manager=new THREE.LoadingManager();manager.setURLModifier(url=>{if(url.startsWith('blob:')||url.startsWith('data:'))return url;throw Error('Aset eksternal tidak diizinkan.');});
 const model=await new GLTFLoader(manager).parseAsync(buf,'');
 try{let pixels=0;const seen=new Set();model.scene.traverse(o=>{for(const m of [].concat(o.material||[]))for(const t of Object.values(m))if(t?.isTexture&&!seen.has(t)){seen.add(t);const image=t.source?.data||t.image;const w=image?.width||0,h=image?.height||0;if(w>4096||h>4096)throw Error('Tekstur GLB maksimum 4096 × 4096.');pixels+=w*h;}});if(pixels>32*1024*1024)throw Error('Total tekstur GLB melampaui 32 juta piksel.');return model;}catch(e){releaseGLB(model);throw e;}
}
export function releaseGLB(asset){if(asset?.scene)disposeScene(asset.scene);}
export function createRenderer(canvas,p,assets,quality='medium',audioBuffers=new Map()){
 let renderer;
 const keep=new Set();for(const a of assets.values())a.scene.traverse(o=>{if(o.geometry)keep.add(o.geometry);for(const m of [].concat(o.material||[])){keep.add(m);for(const x of Object.values(m))if(x?.isTexture)keep.add(x);}});
 let scene=null,records=[],index=-1,camera,post=null,particles=null,environment=null,subtitles=null;
 const clear=()=>{index=-1;post?.dispose();post=null;particles=null;for(const r of records)if(r.mixer){r.mixer.stopAllAction();r.mixer.uncacheRoot(r.group);}records=[];if(scene){disposeScene(scene,keep);scene.traverse(o=>{if(o.isLight)o.shadow?.dispose?.();});scene.clear();scene=null;}};
 try{
 renderer=new THREE.WebGLRenderer({canvas,antialias:quality!=='low',preserveDrawingBuffer:true,alpha:false,powerPreference:'high-performance'});
 renderer.setPixelRatio(1);renderer.setSize(p.width,p.height,false);renderer.shadowMap.enabled=quality!=='low';renderer.shadowMap.type=THREE.PCFSoftShadowMap;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.15;
 }catch(e){renderer?.dispose();throw Error('WebGL2 tidak tersedia atau gagal diinisialisasi. Coba perangkat lain.');}
 try{if(p.scenes.some(s=>s.subtitles?.length))subtitles=createSubtitleOverlay(renderer,p);}catch(e){renderer.dispose();throw e;}
 const build=i=>{
  clear();const s=p.scenes[i],look=resolveLook(s,quality);scene=new THREE.Scene();scene.background=new THREE.Color(hex(s.background,'#c7d2c6'));
  camera=new THREE.PerspectiveCamera(clamp(n(s.camera?.fov,42),20,85),p.width/p.height,.05,150);
  renderer.toneMappingExposure=look.lighting.exposure;
  if(look.lighting.environment>0){if(!environment)environment=makeEnvironment(renderer);scene.environment=environment.texture;scene.environmentIntensity=look.lighting.environment;}
  lightScene(scene,look,quality);
  for(const o of s.objects){const r=makeObject(o,assets,quality);records.push(r);scene.add(r.group);}
  particles=makeParticles(scene,look.particles);
  post=createPost(renderer,scene,camera,p,look,quality);
  index=i;
 };
 return {draw(time){
  const globalTime=clamp(time,0,p.total-.00001);let t=globalTime,i=0;while(i<p.scenes.length-1&&t>=p.scenes[i].duration)t-=p.scenes[i++].duration;if(i!==index){try{build(i);}catch(e){clear();throw e;}}
  const s=p.scenes[i],u=clamp(t/s.duration,0,1),smooth=u*u*(3-2*u);
  const a=vec(s.camera?.from,[6,4,9]),b=vec(s.camera?.to,a),target=vec(s.camera?.target,[0,1,0]),ck=s.camera?.keyframes;
  camera.position.set(...keyValue(ck,'position',t,ck?.some(k=>k.position)?a:a.map((x,j)=>x+(b[j]-x)*smooth)));
  const focusTarget=keyValue(ck,'target',t,target);camera.lookAt(...focusTarget);
  const fov=keyValue(ck,'fov',t,clamp(n(s.camera?.fov,42),20,85));if(camera.fov!==fov){camera.fov=fov;camera.updateProjectionMatrix();}
  for(const r of records){
   const speed=clamp(n(r.o.speed,1),.1,4),keys=r.o.keyframes;
   const defaultPosition=r.position.map((x,j)=>x+(r.to[j]-x)*smooth);
   const pos=keyValue(keys,'position',t,keys?.some(k=>k.position)?r.position:defaultPosition);
   r.group.position.set(...pos);r.group.rotation.set(...keyValue(keys,'rotation',t,r.rotation.map(x=>x/rad)).map(x=>x*rad));
   r.group.scale.set(...keyValue(keys,'scale',t,r.scale));
   if(r.o.facePath===true){
    const at=x=>keyValue(keys,'position',x,keys?.some(k=>k.position)?r.position:r.position.map((v,j)=>v+(r.to[j]-v)*((q)=>q*q*(3-2*q))(clamp(x/s.duration,0,1))));
    const before=at(Math.max(0,t-.02)),after=at(Math.min(s.duration,t+.02));
    const dx=after[0]-before[0],dz=after[2]-before[2];if(Math.hypot(dx,dz)>.00001)r.group.rotation.y=Math.atan2(dx,dz);
   }
   if(r.rig){
    const moving=keys?.some(k=>k.position)||Math.hypot(r.to[0]-r.position[0],r.to[2]-r.position[2])>.001;
    const dist=moving?traveled(keys,t,r.position,r.to,s.duration)/Math.max(.01,Math.abs(r.group.scale.z)):null;
    const amplitude=moving?Math.min(1,t/.20,(s.duration-t)/.20):1;
    applyPose(r.rig,actionPose(r.o,t,dist,amplitude));
   }
   if(r.o.motion==='turn')r.group.rotation.y+=t*speed*.6;
   if(r.world)r.world.draw(t);
   if(r.mixer)r.mixer.setTime(t*speed);
   if(r.rig||r.o.morphMap){const energy=r.o.lipSync?voiceEnergy(p,audioBuffers,r.o.lipSync.asset,globalTime):0;const face=facialAt(r.o,t,energy);if(r.rig)applyFace(r.rig,face);else applyMorph(r,face.weights);}
  }particles?.draw(t);
  if(post)post.draw(t,new THREE.Vector3(...focusTarget));else renderer.render(scene,camera);
  subtitles?.draw(s,t);
 },dispose(){clear();subtitles?.dispose();environment?.dispose();environment=null;renderer.dispose();}};
}
