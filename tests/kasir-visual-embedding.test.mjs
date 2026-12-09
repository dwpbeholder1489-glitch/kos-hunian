import assert from 'node:assert/strict';
import test from 'node:test';
import {
  VISUAL_EMBEDDING_MODEL, VISUAL_EMBEDDING_DIM, visualTensorData, normalizeVisualEmbedding, chooseVisualDetection, validateVisualCrop,
  createVisualEmbeddingRuntime,
} from '../lib/kasir-visual-embedding.js';

test('Visual input preserves RGB channel order and scales to [0,1]', () => {
  const image = {width:2,height:1,data:Uint8ClampedArray.of(255,0,64,255,0,255,128,255)};
  const v = visualTensorData(image,{x:0,y:0,width:2,height:1},2,1);
  assert.deepEqual([...v.slice(0,4)],[1,0,0,1]);
  assert.ok(Math.abs(v[4]-64/255)<1e-6 && Math.abs(v[5]-128/255)<1e-6);
});

test('embedding must really contain 768 finite entries and unit norm', () => {
  assert.equal(VISUAL_EMBEDDING_MODEL,'siglip2-base-p16-224-q8-v1');
  assert.throws(()=>normalizeVisualEmbedding(new Float32Array(768)),/kosong/);
  assert.throws(()=>normalizeVisualEmbedding([8]),/Dimensi/);
  const v = normalizeVisualEmbedding(Float32Array.from({length:VISUAL_EMBEDDING_DIM},(_,i)=>i-100));
  assert.ok(Math.abs(Math.hypot(...v)-1)<1e-6);
});

function detection(rows,b) {
  return chooseVisualDetection(
    {dims:[1,rows.length,4],data:Float32Array.from(rows.flat())},
    {dims:[1,b.length,4],data:Float32Array.from(b.flat())},
    320,240);
}
test('detector abstains on background, people and multiple indistinguishable foreground objects', () => {
  assert.equal(detection([[0,9,0,0],[0,0,0,9]],[[.5,.5,.5,.5],[.4,.4,.5,.5]]).status,'none');
  assert.equal(detection([[0,0,9,0],[0,0,9,0]],[[.32,.5,.31,.55],[.68,.5,.31,.55]]).status,'ambiguous');
  const out = detection([[0,0,9,0]],[[.5,.5,.4,.5]]);
  assert.equal(out.status,'detected');
  assert.ok(out.box.score>.9 && out.box.width>=128 && out.box.height===120);
});

test('already cancelled request never accesses runtime or network', async () => {
  const controller = new AbortController();
  controller.abort();
  let calls = 0;
  await assert.rejects(createVisualEmbeddingRuntime({signal:controller.signal,fetcher:()=>{calls++;}}), {name:'AbortError'});
  assert.equal(calls,0);
});

test('reuse crop is safely clamped to current image and rejects degenerate or non-finite boxes', () => {
  assert.deepEqual(validateVisualCrop({x:-10,y:5,width:150,height:101},128,80),{x:0,y:5,width:128,height:75});
  assert.equal(validateVisualCrop({x:500,y:500,width:40,height:40},100,100),null);
  assert.equal(validateVisualCrop({x:98,y:1,width:30,height:35},100,100),null);
  assert.equal(validateVisualCrop({x:0,y:0,width:NaN,height:35},100,100),null);
});


test('SigLIP2 scales source values to the canonical [-1, 1] range', () => {
  const image={width:1,height:1,data:Uint8ClampedArray.of(0,255,127,255)};
  const values=visualTensorData(image,{x:0,y:0,width:1,height:1},1,1,[.5,.5,.5],[.5,.5,.5]);
  assert.equal(values[0],-1);
  assert.equal(values[1],1);
  assert.ok(Math.abs(values[2]+1/255)<1e-6);
});
