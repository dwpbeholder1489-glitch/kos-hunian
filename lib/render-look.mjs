// Cinematic look parameters; deterministic and independent of WebGL.
const PRESETS={"natural":{"key":"#fff0d1","fill":"#9dc3ff","sky":"#fff5e0","ground":"#7b8b89","keyIntensity":3,"fillIntensity":1.2,"ambient":1.8,"exposure":1.15,"environment":0.55},"studio":{"key":"#ffffff","fill":"#c8e1ff","sky":"#ffffff","ground":"#a5a7ae","keyIntensity":3.4,"fillIntensity":1.8,"ambient":1.4,"exposure":1.05,"environment":1},"golden":{"key":"#ffca83","fill":"#a2bfff","sky":"#ffe4bc","ground":"#77776e","keyIntensity":3.8,"fillIntensity":0.8,"ambient":1.25,"exposure":1.12,"environment":0.5},"night":{"key":"#9fc1ff","fill":"#f2a45f","sky":"#a0b7e8","ground":"#33334c","keyIntensity":1.8,"fillIntensity":1.3,"ambient":0.65,"exposure":0.95,"environment":0.35}};
function number(v,def,lo,hi){return typeof v==='number'&&Number.isFinite(v)?Math.min(hi,Math.max(lo,v)):def}

function color(v,def){return typeof v==='string'&&/^#[0-9a-f]{6}$/i.test(v)?v:def}

function vector(v,def){return Array.isArray(v)&&v.length===3&&v.every(x=>typeof x==='number'&&Number.isFinite(x)&&Math.abs(x)<=1000)?v:def}

function validateLook(s){
 for(const name of ['lighting','effects','particles','fog'])if(s[name]!==undefined&&(!s[name]||typeof s[name]!=='object'||Array.isArray(s[name])))throw Error('Konfigurasi '+name+' harus objek.');
 if(s.lighting?.preset!==undefined&&!Object.hasOwn(PRESETS,s.lighting.preset))throw Error('Preset cahaya: natural, studio, golden, night.');
 if(s.effects?.dof!==undefined&&typeof s.effects.dof!=='boolean')throw Error('dof harus boolean.');
 if(s.particles?.kind!==undefined&&!['dust','snow','sparks'].includes(s.particles.kind))throw Error('Partikel: dust, snow, sparks.');
 if(s.fog?.mode!==undefined&&!['linear','exp'].includes(s.fog.mode))throw Error('Fog: linear atau exp.');
}

function resolveLook(s,quality='medium'){
 validateLook(s);
 const l=s.lighting||{},e=s.effects||{},p=s.particles||{},f=s.fog,base=PRESETS[l.preset||'natural'],low=quality==='low',high=quality==='high';
 const near=number(f?.near,5,.1,100);
 return {lighting:{...base,key:color(l.key,base.key),fill:color(l.fill,base.fill),keyIntensity:number(l.keyIntensity,base.keyIntensity,0,10),fillIntensity:number(l.fillIntensity,base.fillIntensity,0,6),ambient:number(l.ambient,base.ambient,0,5),exposure:number(l.exposure,base.exposure,.2,3),environment:low?0:number(l.environment,base.environment,0,2),keyPosition:vector(l.keyPosition,[5,9,5]),fillPosition:vector(l.fillPosition,[-5,4,-4]),rimIntensity:number(l.rimIntensity,0,0,5),rim:color(l.rim,'#ffdfaa')},
 effects:{bloom:low?0:number(e.bloom,0,0,1.5),threshold:number(e.threshold,.8,0,2),radius:number(e.radius,.35,0,1),dof:high&&e.dof===true,focus:number(e.focus,0,0,100),aperture:number(e.aperture,.00012,0,.003),maxblur:number(e.maxblur,.005,0,.025),vignette:low?0:number(e.vignette,0,0,.8),grain:low?0:number(e.grain,0,0,.12),saturation:number(e.saturation,1,0,1.8),contrast:number(e.contrast,1,.5,1.6),warmth:number(e.warmth,0,-.3,.3)},
 particles:{kind:p.kind||'dust',count:Math.floor(number(p.count,0,0,low?24:high?240:96)),seed:Math.floor(number(p.seed,27,0,2147483647)),size:number(p.size,.055,.005,.3),color:color(p.color,p.kind==='sparks'?'#ffc574':'#fff4d2'),spread:vector(p.spread,[8,5,8]).map(x=>Math.min(40,Math.max(.1,Math.abs(x)))),center:vector(p.center,[0,2,0]),speed:number(p.speed,.18,0,4),opacity:number(p.opacity,.45,0,1)},
 fog:f?{mode:f.mode||'linear',color:color(f.color,color(s.background,'#c7d2c6')),near,far:Math.max(near+.1,number(f.far,25,.2,150)),density:number(f.density,.035,0,.3)}:null};
}

function particlePositions(cfg,t,out){
 let seed=cfg.seed>>>0;const rand=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296};
 const wrap=(v,w)=>((v%w)+w)%w;
 for(let i=0;i<cfg.count;i++){
  const x=rand(),y=rand(),z=rand(),phase=rand()*Math.PI*2,v=.65+rand()*.7,dy=cfg.kind==='snow'?-1:cfg.kind==='sparks'?1:.15;
  out[3*i]=cfg.center[0]+wrap(x*cfg.spread[0]+Math.sin(t*.45+phase)*.35,cfg.spread[0])-cfg.spread[0]/2;
  out[3*i+1]=cfg.center[1]+wrap(y*cfg.spread[1]+t*cfg.speed*v*dy,cfg.spread[1])-cfg.spread[1]/2;
  out[3*i+2]=cfg.center[2]+wrap(z*cfg.spread[2]+Math.cos(t*.35+phase)*.22,cfg.spread[2])-cfg.spread[2]/2;
 }return out;
}
export {validateLook,resolveLook,particlePositions};
