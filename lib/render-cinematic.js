import * as THREE from 'three';
import {EffectComposer} from 'three/addons/postprocessing/EffectComposer.js';
import {RenderPass} from 'three/addons/postprocessing/RenderPass.js';
import {UnrealBloomPass} from 'three/addons/postprocessing/UnrealBloomPass.js';
import {BokehPass} from 'three/addons/postprocessing/BokehPass.js';
import {ShaderPass} from 'three/addons/postprocessing/ShaderPass.js';
import {OutputPass} from 'three/addons/postprocessing/OutputPass.js';
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js';
import {particlePositions} from './render-look.mjs';

export function makeEnvironment(renderer){
 const gen=new THREE.PMREMGenerator(renderer),room=new RoomEnvironment();
 try{return gen.fromScene(room,.04);}finally{room.dispose();gen.dispose();}
}
export function lightScene(scene,look,quality){
 const c=look.lighting;
 const hemi=new THREE.HemisphereLight(c.sky,c.ground,c.ambient);scene.add(hemi);
 const sun=new THREE.DirectionalLight(c.key,c.keyIntensity);sun.position.set(...c.keyPosition);sun.castShadow=quality!=='low';
 const size=quality==='high'?2048:1024;sun.shadow.mapSize.set(size,size);
 Object.assign(sun.shadow.camera,{left:-10,right:10,top:10,bottom:-10,near:.5,far:60});sun.shadow.camera.updateProjectionMatrix();sun.shadow.normalBias=.025;sun.shadow.bias=-.00015;scene.add(sun);
 const fill=new THREE.DirectionalLight(c.fill,c.fillIntensity);fill.position.set(...c.fillPosition);scene.add(fill);
 if(c.rimIntensity){const rim=new THREE.DirectionalLight(c.rim,c.rimIntensity);rim.position.set(-3,4,-5);scene.add(rim);}
 const f=look.fog;if(f)scene.fog=f.mode==='exp'?new THREE.FogExp2(f.color,f.density):new THREE.Fog(f.color,f.near,f.far);
}
const gradeShader={
 uniforms:{tDiffuse:{value:null},vignette:{value:0},grain:{value:0},saturation:{value:1},contrast:{value:1},warmth:{value:0},frame:{value:0},aspect:{value:1}},
 vertexShader:'varying vec2 vUv; void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
 fragmentShader:'uniform sampler2D tDiffuse;uniform float vignette,grain,saturation,contrast,warmth,frame,aspect;varying vec2 vUv;void main(){vec4 src=texture2D(tDiffuse,vUv);vec3 c=src.rgb;float lum=dot(c,vec3(0.2126,0.7152,0.0722));c=mix(vec3(lum),c,saturation);c=max(vec3(0.0),(c-0.18)*contrast+0.18);c*=vec3(1.0+warmth,1.0,1.0-warmth);vec2 q=vUv-0.5;q.x*=min(aspect,1.6);float v=smoothstep(0.22,0.78,length(q));c*=1.0-vignette*v;float noise=fract(sin(dot(gl_FragCoord.xy+frame*0.071,vec2(12.9898,78.233)))*43758.5453)-0.5;c=max(vec3(0.0),c+noise*grain);gl_FragColor=vec4(c,src.a);}'
};
export function createPost(renderer,scene,camera,p,look,quality){
 const e=look.effects;renderer.toneMappingExposure=look.lighting.exposure;
 const needed=e.bloom>0||e.dof||e.vignette>0||e.grain>0||e.saturation!==1||e.contrast!==1||e.warmth!==0;
 if(!needed)return null;
 let composer;const passes=[];let bokeh=null,grade=null;
 try{
  composer=new EffectComposer(renderer);
  composer.setPixelRatio(1);composer.setSize(p.width,p.height);
  const add=pass=>{passes.push(pass);composer.addPass(pass);return pass};
  add(new RenderPass(scene,camera));
  if(e.dof)bokeh=add(new BokehPass(scene,camera,{focus:e.focus||5,aperture:e.aperture,maxblur:e.maxblur}));
  if(e.bloom)add(new UnrealBloomPass(new THREE.Vector2(p.width,p.height),e.bloom,e.radius,e.threshold));
  grade=add(new ShaderPass(gradeShader));for(const k of ['vignette','grain','saturation','contrast','warmth'])grade.uniforms[k].value=e[k];grade.uniforms.aspect.value=p.width/p.height;
  add(new OutputPass());
  return {draw(t,target){if(bokeh)bokeh.uniforms.focus.value=e.focus||Math.max(.1,camera.position.distanceTo(target));grade.uniforms.frame.value=Math.floor(t*p.fps);composer.render(0);},dispose(){for(const pass of passes)pass.dispose?.();composer.dispose();}};
 }catch(err){for(const pass of passes)pass.dispose?.();composer?.dispose();throw err;}
}
export function makeParticles(scene,cfg){
 if(!cfg.count||!cfg.opacity)return null;
 const positions=new Float32Array(cfg.count*3),geo=new THREE.BufferGeometry();
 geo.setAttribute('position',new THREE.BufferAttribute(positions,3).setUsage(THREE.DynamicDrawUsage));
 const c=document.createElement('canvas');c.width=c.height=32;const ctx=c.getContext('2d'),gradient=ctx.createRadialGradient(16,16,0,16,16,15);gradient.addColorStop(0,'rgba(255,255,255,1)');gradient.addColorStop(.4,'rgba(255,255,255,.6)');gradient.addColorStop(1,'rgba(255,255,255,0)');ctx.fillStyle=gradient;ctx.fillRect(0,0,32,32);
 const tex=new THREE.CanvasTexture(c);
 const mat=new THREE.PointsMaterial({color:cfg.color,size:cfg.size,map:tex,transparent:true,opacity:cfg.opacity,depthWrite:false,blending:cfg.kind==='sparks'?THREE.AdditiveBlending:THREE.NormalBlending,sizeAttenuation:true});
 const points=new THREE.Points(geo,mat);points.frustumCulled=false;scene.add(points);
 return {draw(t){particlePositions(cfg,t,positions);geo.attributes.position.needsUpdate=true;}};
}
