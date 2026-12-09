import test from 'node:test';
import assert from 'node:assert/strict';
import {buildVisualSignature as sig,visualDistance,matchLiveVisual as match} from '../lib/kasir-visual-match.mjs';
import {prepareWarmText} from '../lib/product-photo-ocr.js';

function frame(name='red', shift=0, exposure=1, w=96,h=96) {
  const data=new Uint8ClampedArray(w*h*4);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++) {
    const xx=x/w+shift,yy=y/h;
    const packageOn=xx>.19&&xx<.84&&yy>.12&&yy<.86;
    let rgb=packageOn?(name==='green'?[20,150,36]:name==='blue'?[18,46,190]:[175,22,37]):[235,229,220];
    if(packageOn&&((xx>.25&&xx<.72&&yy>.3&&yy<.53)||((yy>.63&&yy<.8&&xx>.4&&xx<.65)))) rgb=[247,220,147];
    if(packageOn&&name==='blue'&&yy>.60&&xx>.25&&xx<.72)rgb=[77,29,137];
    const i=(y*w+x)*4;
    for(let c=0;c<3;c++)data[i+c]=Math.min(255,Math.round(rgb[c]*exposure));
    data[i+3]=255;
  }
  return {width:w,height:h,data};
}
const red=sig(frame('red')), green=sig(frame('green')), blue=sig(frame('blue'));
const redMoved=sig(frame('red',.06,.85,160,128));
const products=[
  {id:'red',name:'Kecap Manis Sedaap Original Merah 77 gr',brand:'Sedaap'},
  {id:'green',name:'Kecap Manis Sedaap Spesial Hijau 77 g',brand:'Sedaap'},
  {id:'small',name:'Air Aqua 330 mL',brand:'Aqua'},
  {id:'big',name:'Air Aqua 600 ml',brand:'Aqua'},
  {id:'inactive',name:'Air Aqua 600 ml',brand:'Aqua',active:false},
];
const references={red,green,small:blue,big:blue,inactive:blue};
const view=(text,frameSignature=red,extra={})=>match({text,frameSignature,products,signatures:references,...extra});

test('signatures are JSON-safe, shift tolerant, normalized, and reject flat or missing frames',()=>{
  assert.ok(red);
  assert.equal(visualDistance(red,JSON.parse(JSON.stringify(red))),0);
  assert.equal(visualDistance(red,null),1);
  assert.equal(sig({width:32,height:32,data:new Uint8Array(32*32*4).fill(255)}),null);
  assert.ok(visualDistance(red,redMoved)<.23);
  assert.ok(Math.abs(visualDistance(red,redMoved)-visualDistance(redMoved,red))<1e-9);
  assert.ok(visualDistance(red,blue)>visualDistance(red,redMoved));
});

test('catalog CV plus explicit size and variant corroborates, noise does not create product',()=>{
  const r=view('KECAP MANIS SEDAP ORIGINAL MERAH   BERAT BERSIH 77 GR dan belum pernah dipindai',{...redMoved});
  assert.equal(r.kind,'certain');
  assert.equal(r.choices[0].productId,'red');
  assert.equal(view('merk asing tulisan tak ada',null).kind,'none');
});

test('no automatic selection if OCR, mandatory variant, or catalogue similarity is absent',()=>{
  assert.equal(view('').kind,'none');
  assert.equal(view('kecap manis sedaap 77gr').kind,'suggestions');
  assert.equal(view('kecap manis sedaap original merah 77gr',null).kind,'suggestions');
  assert.equal(view('kecap manis sedaap original merah 77gr',red,{signatures:{},learned:{red:[red]}}).kind,'suggestions');
  assert.notEqual(view('kecap manis sedaap original merah 77gr',blue,{signatures:{red}}).kind,'certain');
});

test('similar packaging with a different size needs specifically visible measure and margin',()=>{
  assert.equal(view('air Aqua',blue).kind,'suggestions');
  assert.equal(view('air Aqua 330 ml dan air Aqua 600ml',blue).kind,'suggestions');
  assert.equal(view('air Aqua 550 ml',blue).kind,'none');
  const exact=view('Air mineral Aqua 0,6 L',blue);
  assert.equal(exact.kind,'certain');
  assert.deepEqual(exact.choices.map(c=>c.productId),['big']);
});

test('confusable arbitrary variants block auto even if colors or layout favor a product',()=>{
  const vars=[
    {id:'one',name:'Roti Acme Galaxy 22,5 g',brand:'Acme'},
    {id:'two',name:'Roti Acme Aurora 22,5 g',brand:'Acme'},
  ];
  const ctx={products:vars,signatures:{one:[red],two:[green]}};
  assert.equal(view('Roti Acme 22,5 g',red,ctx).kind,'suggestions');
  assert.equal(view('Roti Acme Galaxy 22,5 g',red,ctx).kind,'certain');
  assert.equal(view('Roti Acme Galaxy 25 g',red,ctx).kind,'none');
  assert.notEqual(view('Roti Acme Galaxi 22,5 g',red,ctx).kind,'certain');
});

test('OCR from the submitted Good Day frame still produces actual catalogue suggestions',()=>{
 const coffee=[
  {id:'moca',name:'GOOD DAY FREEZE MOCAFRIO'},
  {id:'hazel',name:'Good Day Freeze Hazelnut Macchiato 30 g'},
 ];
 const ctx={products:coffee,signatures:{}};
 for(const captured of ['GoodDay)', '(Good|Dau}+', 'MOCAFRIO']){
   const out=view(captured,null,ctx);
   assert.equal(out.kind,'suggestions',captured);
   assert.ok(out.choices.some(c=>c.productId==='moca'),captured);
 }
 assert.equal(view('Good Dau Freeze Mocafrio',red,{...ctx,signatures:{moca:red}}).kind,'suggestions');
 assert.equal(view('warna merah tanpa tulisan produk', null,ctx).kind,'none');
});

test('photo similarity cannot promote Coolin Coffee when the written product is Mocafrio 30 g',()=>{
 const coffee=[
  {id:'moca',name:'GOOD DAY FREEZE MOCAFRIO'},
  {id:'coolin',name:'Good Day Coolin’ Coffee 20 g'},
  {id:'hazel',name:'Good Day Freeze Hazelnut Macchiato 30 g'},
 ];
 const ctx={products:coffee,signatures:{moca:[blue],coolin:[red],hazel:[green]}};
 for(const read of ['Good Day Freeze 30g','Good Day Freeze Mocafrio','MOCAFRIO 30 g']){
   const picked=view(read,red,ctx);
   assert.ok(picked.choices.some(c=>c.productId==='moca'),read);
   assert.equal(picked.choices.some(c=>c.productId==='coolin'),false,read);
   assert.notEqual(picked.kind,'certain',read);
 }
 const visualOnly=view('',red,ctx);
 assert.equal(visualOnly.kind,'none');
});

test('warm text OCR pass keeps yellow letter strokes and removes red ribbon or white outline',()=>{
 const px=new Uint8ClampedArray([224,173,48,255, 211,45,44,255, 240,230,216,255, 80,100,175,255]);
 assert.equal(prepareWarmText(px),true);
 assert.deepEqual([...px],[0,0,0,255,255,255,255,255,255,255,255,255,255,255,255,255]);
 assert.equal(prepareWarmText(new Uint8ClampedArray([255,255,255,255])),false);
});

test('split or one-letter-off Mocafrio text yields only a reviewed product',()=>{
  const goodDay=[
    {id:'mocafrio',name:'GOOD DAY FREEZE MOCAFRIO'},
    {id:'coolin',name:'Good Day Coolin Coffee 20 g'},
  ];
  for(const word of ['MOCA T RIO','MOCAT RIO','MOC AFRIO','M OCAFRIO']){
    const result=view(word,null,{products:goodDay,signatures:{}});
    assert.equal(result.kind,'suggestions',word);
    assert.deepEqual(result.choices.map(c=>[c.productId,c.reviewEvidence]),[['mocafrio','identifying_text']]);
  }
  assert.equal(view('cokelat tanpa merek',null,{products:goodDay,signatures:{}}).kind,'none');
});

test('hybrid raw cosine candidates are preserved before OCR filtering and isolated to active catalogue',()=>{
  const result=view('KECAP MANIS SEDAP ORIGINAL MERAH 77 G',red,{hybrid:{vectorAvailable:true,matches:[
    {productId:'green',distance:.05},{productId:'red',distance:.19},{productId:'other-business',distance:0},
    {productId:'inactive',distance:0},
  ]}});
  assert.equal(result.kind,'suggestions');
  assert.deepEqual(result.rawTop.map(row=>row.productId),['green','red']);
  assert.equal(result.choices[0].productId,'red');
  assert.equal(result.rawTop[0].similarity,.95);
});

test('hybrid can propose five visual neighbors without OCR, but never auto-adds on visuals alone',()=>{
  const catalogue=Array.from({length:7},(_,id)=>({id:`p${id}`,name:`Produk Kemasan ${id}`}));
  const raw=view('',red,{products:catalogue,signatures:{},hybrid:{vectorAvailable:true,calibration:{validated:true,minimum:.8,margin:.05},
    matches:catalogue.map((p,i)=>({productId:p.id,distance:.02+i*.09}))}});
  assert.equal(raw.kind,'suggestions');
  assert.deepEqual(raw.choices.map(c=>c.productId),catalogue.slice(0,5).map(p=>p.id));
});

test('learned views improve suggestions but only corroborated catalogue score and validated margin can auto-add',()=>{
  const options={vectorAvailable:true,indexComplete:true,calibration:{validated:true,minimum:.8,margin:.08},matches:[
    {productId:'red',distance:.09,learnedDistance:.01},{productId:'green',distance:.23},
  ]};
  const scan=hybrid=>view('KECAP MANIS SEDAP ORIGINAL MERAH 77 GR',red,{hybrid});
  assert.equal(scan(options).kind,'certain');
  assert.equal(scan({...options,calibration:null}).kind,'suggestions');
  assert.equal(scan({...options,matches:[{productId:'red',learnedDistance:.001},{productId:'green',distance:.23}]}).kind,'suggestions');
  assert.equal(scan({...options,matches:[{productId:'red',distance:.09},{productId:'green',distance:.11}]}).kind,'suggestions');
  assert.equal(view('Sedaap',null,{signatures:{},hybrid:{}}).kind,'suggestions');
});
