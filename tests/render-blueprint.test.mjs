import test from 'node:test';
import assert from 'node:assert/strict';
import {parse,requiredAssets,missingAssets,sceneAt,layerState} from '../lib/render-blueprint.mjs';

const base=(scenes,extra={})=>JSON.stringify({width:720,height:1280,fps:30,scenes,...extra});
const OLD={title:'Animasi contoh',width:720,height:1280,fps:30,scenes:[
 {duration:4,background:'#123c30',layers:[{type:'circle',x:360,y:390,r:120,color:'#a7e8a9',fromY:-200,fade:0.8},{type:'text',text:'PRASARA',x:360,y:650,size:68,color:'#ffffff',fromY:100,fade:0.7}]},
 {duration:4,background:'#f3f7ef',layers:[{type:'rect',x:90,y:330,w:540,h:540,color:'#185d46',radius:30,fromX:-700,fade:0.6}]}]};

test('blueprint lama tetap valid dan geraknya sama seperti sebelumnya',()=>{
 const p=parse(JSON.stringify(OLD));
 assert.equal(p.total,8);
 const circle=OLD.scenes[0].layers[0];
 // rumus lama: y + fromY*(1-ease(local/0.8)), alpha = local/fade
 assert.equal(layerState(circle,0,4),null); // alpha 0 = tidak digambar (sama dengan lama)
 const mid=layerState(circle,0.4,4);
 assert.ok(Math.abs(mid.y-(390-200*(1-(1-Math.pow(0.5,3)))))<1e-9);
 assert.ok(Math.abs(mid.alpha-0.5)<1e-9);
 assert.deepEqual(layerState(circle,3.9,4),{x:360,y:390,scale:1,rotation:0,alpha:1});
 assert.equal(sceneAt(p,5).index,1);
 assert.equal(sceneAt(p,99).index,1);
});

test('layer image, font lokal dan audio menghasilkan daftar aset yang wajib diimpor',()=>{
 const raw=base([{duration:5,gradient:['#0f1b33','#f7f4ed'],layers:[
  {type:'image',asset:'wayang.webp',x:360,y:640,w:400,flipX:true},
  {type:'image',asset:'wayang.webp',x:200,y:640,w:300},
  {type:'text',text:'Ratri\n& Gilang',x:360,y:300,font:'Pinyon.ttf',weight:400,italic:false,spacing:2,lineHeight:1.1},
  {type:'text',text:'Serif',x:360,y:400,font:'serif'}]}],
  {audio:[{asset:'lagu.mp3',role:'music',start:0,duration:5,fadeIn:.5,fadeOut:1}]});
 const p=parse(raw);
 assert.deepEqual(requiredAssets(p),{images:['wayang.webp'],fonts:['Pinyon.ttf'],audio:['lagu.mp3']});
 assert.deepEqual(missingAssets(p,{images:new Map([['wayang.webp',{}]]),fonts:new Map(),audio:new Map()}),['Pinyon.ttf','lagu.mp3']);
 assert.deepEqual(missingAssets(p,{images:new Set(['wayang.webp']),fonts:new Set(['Pinyon.ttf']),audio:new Set(['lagu.mp3'])}),[]);
});

test('menolak data baru yang salah dengan pesan jelas',()=>{
 const one=l=>base([{duration:4,layers:[l]}]);
 assert.throws(()=>parse(one({type:'image',x:1,y:1})),/asset wajib/);
 assert.throws(()=>parse(one({type:'image',asset:'a.png',w:0})),/w harus/);
 assert.throws(()=>parse(one({type:'video',x:1})),/Layer yang didukung/);
 assert.throws(()=>parse(one({type:'text',text:'x',weight:950})),/weight/);
 assert.throws(()=>parse(one({type:'rect',until:1,delay:2})),/until/);
 assert.throws(()=>parse(one({type:'rect',shadowColor:'red'})),/shadowColor/);
 assert.throws(()=>parse(one({type:'rect',soft:true})),/soft/);
 parse(one({type:'circle',r:300,soft:true}));
 assert.throws(()=>parse(base([{duration:4,crossfade:1,layers:[]}])),/Scene 1/);
 assert.throws(()=>parse(base([{duration:2,layers:[]},{duration:4,crossfade:3,layers:[]}])),/crossfade/);
 assert.throws(()=>parse(base([{duration:4,gradient:['#000000'],layers:[]}])),/gradient/);
 assert.throws(()=>parse(base([{duration:4,layers:[]}],{audio:[{asset:'a.mp3',role:'music',start:0,duration:5}]})),/Klip audio/);
});

test('crossfade memberi scene sebelumnya dengan waktu yang terus berjalan',()=>{
 const p=parse(base([{duration:3,layers:[]},{duration:4,crossfade:1,layers:[]}]));
 const a=sceneAt(p,3.25);
 assert.equal(a.index,1);assert.equal(a.prev,p.scenes[0]);
 assert.ok(Math.abs(a.prevT-3.25)<1e-9);assert.ok(Math.abs(a.mix-0.25)<1e-9);
 assert.equal(sceneAt(p,4.5).prev,null);
});

test('drift, until/fadeOut, pulse dan sway',()=>{
 const l={type:'image',asset:'a',x:100,y:100,driftX:50,driftScale:0.1,until:3,fadeOut:1};
 const s0=layerState(l,0,4),s2=layerState(l,2,4);
 assert.equal(s0.x,100);assert.equal(s2.x,125);assert.ok(Math.abs(s2.scale-1.05)<1e-9);
 assert.equal(layerState(l,2.5,4).alpha,0.5);
 assert.equal(layerState(l,3,4),null);
 const noFade={type:'rect',until:2};
 assert.equal(layerState(noFade,1.9,4).alpha,1);assert.equal(layerState(noFade,2.1,4),null);
 const p={type:'circle',pulse:1,pulseSpeed:1};
 assert.ok(Math.abs(layerState(p,0,4).alpha-0.5)<1e-9);
 assert.equal(layerState(p,0.25,4),null);
 const w={type:'rect',sway:10,swaySpeed:1,rotation:5};
 assert.ok(Math.abs(layerState(w,0.25,4).rotation-15)<1e-9);
 // layer tanpa until tetap terlihat saat scene ini dipakai sebagai latar crossfade (t > durasi)
 assert.equal(layerState({type:'rect'},4.5,4).alpha,1);
});
