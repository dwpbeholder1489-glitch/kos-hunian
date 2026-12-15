import test from 'node:test';
import assert from 'node:assert/strict';
import {File} from 'node:buffer';
import {inspectProject,packProject,unpackProject,validateManifest} from '../lib/render-project.mjs';
globalThis.File??=File;
test('preflight reports missing assets, scene ranges and frame count',()=>{
 const p={fps:30,width:1080,height:1920,scenes:[{duration:2,objects:[{type:'model',asset:'a.glb'}]},{duration:3,objects:[{type:'character',lipSync:{asset:'voice.wav'}}]}],audio:[{asset:'music.wav'}]};
 const r=inspectProject(p,[],['music.wav']);assert.deepEqual(r.missingModels,['a.glb']);assert.deepEqual(r.missingAudio,['voice.wav']);assert.equal(r.frames,150);assert.equal(r.scenes[1].start,2);assert.equal(r.scenes[1].end,5);
});
test('portable package restores exact asset bytes and metadata',async()=>{
 const files=[{kind:'model',file:new File([new Uint8Array([1,2,3])],'a.glb')},{kind:'audio',file:new File(['audio'],'voice.wav',{type:'audio/wav'})}];
 const packed=packProject({title:'Test project',raw:'{"version":1}',quality:'high',files});
 const p=await unpackProject(packed);assert.equal(p.title,'Test project');assert.equal(p.raw,'{"version":1}');assert.equal(p.quality,'high');assert.equal(p.files[0].file.name,'a.glb');assert.deepEqual(new Uint8Array(await p.files[0].file.arrayBuffer()),new Uint8Array([1,2,3]));assert.equal(await p.files[1].file.text(),'audio');
 await assert.rejects(unpackProject(packed.slice(0,packed.size-1)));await assert.rejects(unpackProject(new Blob(['not a package'])));
});
test('reject duplicates, invalid names and oversized assets',()=>{
 const asset={kind:'model',name:'a.glb',size:3,mime:''};
 const base={version:1,title:'Test',raw:'{}',quality:'medium'};
 assert.throws(()=>validateManifest({...base,assets:[asset,asset]}));
 assert.throws(()=>validateManifest({...base,assets:[{...asset,name:'../a.glb'}]}));
 assert.throws(()=>validateManifest({...base,assets:[{...asset,size:26*1024*1024}]}));
});
