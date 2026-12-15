import test from 'node:test';
import assert from 'node:assert/strict';
import {framePlan,outputBudget,makeRenderControl} from '../lib/render-frame-plan.mjs';
test('frame plan is deterministic and exactly spans duration',()=>{
 for(const [total,fps] of [[88,30],[180,60],[.52,24],[13.01,30]]){
  const p=framePlan(total,fps);
  let duration=0;for(let i=0;i<p.count;i++){const f=p.at(i);assert.equal(f.time,i/fps);assert.ok(f.duration>0);duration+=f.duration;}
  assert.ok(Math.abs(duration-total)<1e-8);
 }
 assert.equal(framePlan(88,30).count,2640);assert.equal(framePlan(180,60).count,10800);
});
test('invalid timeline and frame indices rejected',()=>{
 assert.throws(()=>framePlan(181,30));assert.throws(()=>framePlan(5,25));assert.throws(()=>framePlan(0,30));assert.throws(()=>framePlan(1,30).at(30));
});
test('quality controls budget and excessive outputs rejected',()=>{
 const lo=outputBudget(10,720,1280,30,'low'),hi=outputBudget(10,720,1280,30,'high');assert.ok(hi.bitrate>lo.bitrate);
 assert.throws(()=>outputBudget(180,1080,1920,60,'high'));
});
test('pause, resume and irreversible cancel',()=>{
 const c=makeRenderControl();assert.equal(c.paused,false);c.pause();assert.equal(c.paused,true);c.resume();assert.equal(c.paused,false);c.cancel();assert.equal(c.cancelled,true);assert.equal(c.paused,false);
});
