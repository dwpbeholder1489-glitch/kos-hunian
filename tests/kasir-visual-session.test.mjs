import assert from 'node:assert/strict';
import test from 'node:test';
import { createVisualReviewGate, liveVisualFrameMarker, createVisualSessionGate, liveVisualCrop } from '../lib/kasir-visual-session.mjs';
import {directVisualReview} from '../lib/kasir-visual-session.mjs';

const rect = (left,top,width,height) => ({left,top,width,height,right:left+width,bottom:top+height});
const choice = id => ({productId:id,product:{id}});
const result = (kind,...ids) => ({kind,choices:ids.map(choice)});
const distance = (a,b) => Math.abs(a.n-b.n);
const sign = n => ({n});

test('camera guide crop honors centered object-fit cover and clamps to guide', () => {
  assert.deepEqual(liveVisualCrop(800,400,rect(0,0,300,300),rect(75,75,150,150)),{x:300,y:100,width:200,height:200});
  assert.equal(liveVisualCrop(800,400,rect(0,0,300,300),rect(400,80,100,140)),null);
  assert.ok(liveVisualCrop(800,400));
});

test('certain needs separate frames and a single native marker cannot re-add', () => {
  const g = createVisualSessionGate(distance);
  assert.equal(g.evaluate(result('certain','a'),sign(.1),1),null);
  assert.equal(g.evaluate(result('certain','a'),sign(.1),1),null);
  assert.equal(g.evaluate(result('certain','a'),sign(.11),2).kind,'certain');
  assert.equal(g.evaluate(result('certain','a'),sign(.105),3),null);
  assert.equal(g.evaluate(result('certain','a'),sign(.09),4),null);
});

test('OCR flicker does not rearm visually stationary package', () => {
  const g = createVisualSessionGate(distance);
  g.lock('a',sign(.1));
  for (let i=1;i<8;i++) assert.equal(g.evaluate(result('none'),sign(.12),i),null);
  assert.equal(g.evaluate(result('certain','a'),sign(.11),8),null);
});

test('moving away on independent distant frames rearms the same package', () => {
  const g = createVisualSessionGate(distance);
  g.lock('a',sign(.1));
  assert.equal(g.evaluate(result('none'),sign(.8),1).kind,'none');
  assert.equal(g.evaluate(result('none'),sign(.81),2).kind,'none');
  assert.equal(g.evaluate(result('none'),sign(.7),3).kind,'none');
  assert.equal(g.evaluate(result('certain','a'),sign(.1),4),null);
  assert.equal(g.evaluate(result('certain','a'),sign(.11),5).kind,'certain');
});

test('uncertain catalogue candidates never become automatic by repetition or invalid image evidence', () => {
  const g = createVisualSessionGate(distance);
  assert.deepEqual(g.evaluate(result('suggestions','a'),sign(.1),1),result('suggestions','a'));
  assert.equal(g.evaluate(result('suggestions','a'),sign(.11),2).kind,'suggestions');
  assert.equal(g.evaluate(result('certain','a'),null,3).kind,'suggestions');
});

test('first OCR waits for candidate thumbnails and a second scan before allowing suggestions', () => {
  const gate = createVisualReviewGate();
  const suggestion = result('suggestions','a','b');
  assert.equal(gate.allow(suggestion,true,1),false);
  assert.equal(gate.allow(suggestion,true,2),false);
  assert.equal(gate.allow(suggestion,false,3),false);
  assert.equal(gate.allow(suggestion,false,3),false);
  assert.equal(gate.allow(suggestion,false,4),true);
  assert.equal(gate.allow(result('certain','a'),false,5),true);
});

test('alternating unreadable OCR frame does not discard a real near-term candidate',()=>{
 const gate=createVisualReviewGate();
 assert.equal(gate.allow(result('suggestions','a'),false,1),false);
 assert.equal(gate.allow(result('none'),false,2),true);
 assert.equal(gate.allow(result('suggestions','a'),false,3),true);
 gate.reset();
 assert.equal(gate.allow(result('suggestions','a'),false,4),false);
 for(let i=5;i<8;i++)gate.allow(result('none'),false,i);
 assert.equal(gate.allow(result('suggestions','a'),false,8),false);
});
test('Safari media time still advances when its decoded frame count is frozen',()=>{
 const video={currentTime:1,getVideoPlaybackQuality:()=>({totalVideoFrames:1})};
 const a=liveVisualFrameMarker(video);
 assert.equal(liveVisualFrameMarker(video),a);
 video.currentTime=1.45;
 assert.notEqual(liveVisualFrameMarker(video),a);
});


test('a single identifying OCR read offers review before thumbnail loads and never auto-adds',()=>{
 const reviewed=directVisualReview({kind:'suggestions',choices:[{productId:'a',reviewEvidence:'identifying_text'},{productId:'b',reviewEvidence:'normal'}]});
 assert.deepEqual(reviewed,{kind:'suggestions',choices:[{productId:'a',reviewEvidence:'identifying_text'}]});
 assert.equal(directVisualReview({kind:'certain',choices:reviewed.choices}),null);
 const gate=createVisualSessionGate((a,b)=>Math.abs(a.x-b.x));
 const gated=gate.evaluate(reviewed,{x:.1},'first');
 assert.equal(gated.kind,'suggestions');
 gate.lock('a',{x:.1});
 assert.equal(gate.evaluate(reviewed,{x:.11},'next'),null);
});
