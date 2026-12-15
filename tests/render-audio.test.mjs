import test from 'node:test';
import assert from 'node:assert/strict';
import {validateAudio,checkAudioAssets,clipWindow,gainAt,validateFace,facialAt,voiceEnergy} from '../lib/render-audio.mjs';

const voice={asset:'voice.wav',role:'voice',start:2,duration:3,volume:.8};
test('clip timing and offset remain correct when seeking',()=>{
 const clip={...voice,offset:1};
 assert.deepEqual(clipWindow(clip,3,10,10),{start:3,end:5,offset:2,duration:2});
 assert.equal(clipWindow(clip,6,10,10),null);
 assert.deepEqual(clipWindow(clip,0,4,10),{start:2,end:4,offset:1,duration:2});
});
test('validate audio and reject missing assets, invalid duration and fade',()=>{
 validateAudio({audio:[voice]},8);
 assert.throws(()=>validateAudio({audio:[{...voice,duration:7}]},8));
 assert.throws(()=>validateAudio({audio:[{...voice,fadeIn:2,fadeOut:2}]},8));
 assert.throws(()=>checkAudioAssets({audio:[voice]},new Map()));
 assert.throws(()=>checkAudioAssets({audio:[voice]},new Map([['voice.wav',{duration:1}]])));
 checkAudioAssets({audio:[voice]},new Map([['voice.wav',{duration:4}]]));
});
test('gain, fades and voice-driven music ducking',()=>{
 const m={asset:'music.wav',role:'music',start:0,duration:8,volume:.5,fadeIn:1,fadeOut:1};
 assert.equal(gainAt(m,0,[voice]),0);
 assert.equal(gainAt(m,.5,[voice]),.25);
 assert.equal(gainAt(m,3,[voice],.35),.175);
 assert.equal(gainAt(m,6,[voice],.35),.5);
 assert.equal(gainAt(m,8,[voice]),0);
});
test('facial timeline deterministic, manual cues override energy',()=>{
 const o={type:'character',visemes:[{time:1,value:'A',blend:.2},{time:2,value:'M',blend:0}],expressions:[{time:1,value:'happy',blend:.2}],lipSync:{asset:'voice.wav'}};
 validateFace(o,8);
 assert.ok(Math.abs(facialAt(o,1.1).mouth[0]-.56)<1e-7);
 assert.equal(facialAt(o,2.5,1).mouth[0],.05);
 assert.equal(facialAt(o,1.5).face[0],.55);
 assert.deepEqual(facialAt(o,1.1),facialAt(o,1.1));
 assert.throws(()=>validateFace({type:'character',visemes:[{time:2,value:'bad'}]},8));
});
test('energy uses global clip timing and source offset',()=>{
 const data=new Float32Array(1000).fill(.2);
 const buffers=new Map([['voice.wav',{sampleRate:100,duration:10,getChannelData:()=>data}]]);
 assert.equal(voiceEnergy({audio:[voice]},buffers,'voice.wav',0),0);
 const e=voiceEnergy({audio:[voice]},buffers,'voice.wav',3);
 assert.ok(e>.79&&e<.81);
 assert.ok(facialAt({lipSync:{asset:'voice.wav'}},0,e).mouth[0]>.8);
});
