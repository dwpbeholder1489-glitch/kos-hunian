import test from 'node:test';
import assert from 'node:assert/strict';
import {qualityReport,validateGLBMetadata,assessVideo} from '../lib/render-quality.mjs';
test('quality report distinguishes heavy projects',()=>{
 const p={width:1080,height:1920,total:10,fps:60,scenes:[{objects:Array.from({length:110},()=>({type:'model'})),effects:{bloom:1}}]};
 const a=qualityReport(p,'high'),b=qualityReport(p,'low');assert.equal(a.frames,600);assert.equal(a.peakObjects,110);assert.ok(a.estimatedTargetsMiB>b.estimatedTargetsMiB);assert.ok(a.warnings.length>=3);
});
test('GLB geometry metadata validation',()=>{
 const doc={asset:{version:'2.0'},accessors:[{count:100},{count:300}],meshes:[{primitives:[{attributes:{POSITION:0},indices:1}]}]};
 assert.deepEqual(validateGLBMetadata(doc),{vertices:100,indices:300,primitives:1});
 assert.throws(()=>validateGLBMetadata({...doc,asset:{version:'1.0'}}));
 assert.throws(()=>validateGLBMetadata({...doc,accessors:[{count:2000000},{count:300}]}));
 assert.throws(()=>validateGLBMetadata({...doc,images:Array(65).fill({})}));
});
test('output metadata verification reports duration, dimensions and decode errors',()=>{
 const p={total:10,fps:30,width:720,height:1280};
 assert.equal(assessVideo({duration:10.01,width:720,height:1280,firstFrame:true},p).ok,true);
 const bad=assessVideo({duration:8,width:480,height:720,firstFrame:false},p);assert.equal(bad.ok,false);assert.equal(bad.issues.length,3);
 assert.equal(assessVideo({duration:Infinity,width:720,height:1280,firstFrame:true},p).ok,false);
});
