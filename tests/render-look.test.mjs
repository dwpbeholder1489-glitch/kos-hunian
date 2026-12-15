import test from 'node:test';
import assert from 'node:assert/strict';
import {validateLook,resolveLook,particlePositions} from '../lib/render-look.mjs';
test('quality tiers cap expensive effects and particle counts',()=>{
 const scene={effects:{dof:true,bloom:1,grain:.08},particles:{count:9999}};
 const low=resolveLook(scene,'low'),medium=resolveLook(scene,'medium'),high=resolveLook(scene,'high');
 assert.equal(low.effects.dof,false);assert.equal(low.effects.bloom,0);assert.equal(low.effects.grain,0);assert.equal(low.lighting.environment,0);assert.equal(low.particles.count,24);
 assert.equal(medium.effects.dof,false);assert.equal(medium.particles.count,96);
 assert.equal(high.effects.dof,true);assert.equal(high.particles.count,240);
});
test('cinematic presets and safe numeric bounds',()=>{
 const x=resolveLook({lighting:{preset:'night',exposure:100},fog:{near:100,far:2},effects:{contrast:9}},'high');
 assert.equal(x.lighting.key,'#9fc1ff');assert.equal(x.lighting.exposure,3);assert.ok(x.fog.far>x.fog.near);assert.equal(x.effects.contrast,1.6);
 for(const x of [{lighting:{preset:'unknown'}},{effects:{dof:'yes'}},{particles:{kind:'unknown'}},{fog:{mode:'invalid'}},{effects:[]}])assert.throws(()=>validateLook(x));
});
test('particle frame is deterministic and bounded on seek',()=>{
 for(const kind of ['dust','snow','sparks']){
  const c=resolveLook({particles:{kind,count:60,seed:91,spread:[4,6,8],center:[1,2,3]}},'high').particles;
  const a=new Float32Array(c.count*3),b=new Float32Array(c.count*3);
  particlePositions(c,12.5,a);particlePositions(c,2,b);particlePositions(c,12.5,b);
  assert.deepEqual(a,b);
  for(let i=0;i<a.length;i++){const j=i%3;assert.ok(Number.isFinite(a[i]));assert.ok(Math.abs(a[i]-c.center[j])<=c.spread[j]/2+1e-5);}
 }
});
