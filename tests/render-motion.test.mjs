import test from 'node:test';
import assert from 'node:assert/strict';
import {validateMotion,keyValue,traveled,solveLeg,footPath,actionPose} from '../lib/render-motion.mjs';
test('two-segment IK reconstructs reachable foot coordinates and keeps shoe level',()=>{
 for(const [z,y] of [[.14,-.51],[-.14,-.51],[0,-.48]]){
  const [hip,knee,ankle]=solveLeg(z,y);
  assert.ok(Math.abs(-.29*Math.sin(hip)-.28*Math.sin(hip+knee)-z)<1e-6);
  assert.ok(Math.abs(-.29*Math.cos(hip)-.28*Math.cos(hip+knee)-y)<1e-6);
  assert.ok(Math.abs(hip+knee+ankle)<1e-8);
 }
});
test('keyframes interpolate, hold, and support independent property tracks',()=>{
 const keys=[{time:1,rotation:[0,90,0]},{time:2,position:[2,4,6],easing:'linear'}];
 assert.deepEqual(keyValue(keys,'position',1,[0,0,0]),[1,2,3]);
 assert.deepEqual(keyValue(keys,'position',3,[0,0,0]),[2,4,6]);
 assert.equal(traveled([],2,[0,0,0],[4,0,0],4),2);
});
test('stance keeps a planted foot fixed along a straight path',()=>{
 const cycle=.48;
 const [a,ay]=footPath(.01,cycle,0,false);
 const [b,by]=footPath(.05,cycle,0,false);
 assert.ok(Math.abs(a+.01-b-.05)<1e-8);
 assert.equal(ay,0);assert.equal(by,0);
});
test('pose evaluation is deterministic over 150 frames and blends gesture cues',()=>{
 const o={motion:'walk',motionTrack:[{time:2,action:'wave',blend:.4}]};
 for(let i=0;i<150;i++){const t=i/30;const p=actionPose(o,t,t*.5);assert.ok(Object.values(p).flat(3).every(Number.isFinite));assert.deepEqual(p,actionPose(o,t,t*.5));}
 assert.deepEqual(actionPose(o,2,1),actionPose({motion:'walk'},2,1));
});
test('reject invalid cues and unordered keyframes',()=>{
 assert.throws(()=>validateMotion({type:'character',motionTrack:[{time:1,action:'fly'}]},5));
 assert.throws(()=>validateMotion({keyframes:[{time:2,position:[1,1,1]},{time:1,position:[0,0,0]}]},5));
 assert.throws(()=>validateMotion({keyframes:[{time:1,scale:[0,1,1]}]},5));
});
