import test from 'node:test';
import assert from 'node:assert/strict';
import { interpretSmartVoice as voice, voiceAliasKey, rankCatalogTranscripts, resolveCashierSpeech } from '../lib/kasir-smart-match.mjs';

const products = [
  {id:'red',name:'Kecap Manis Sedaap Original 77 gr (Merah)',base_unit:'pcs'},
  {id:'green',name:'Kecap Manis Sedaap Spesial 77g (Hijau)',base_unit:'pcs'},
  {id:'500',name:'Aqua 500 mL',base_unit:'botol'},
  {id:'600',name:'Aqua 600mL',base_unit:'botol'},
  {id:'c',name:'Chocolatos Wafer Roll Keju',base_unit:'pcs'},
  {id:'m',name:'Marimas Mangga',base_unit:'saset'},
  {id:'inactive',name:'Aqua 600mL',base_unit:'botol',active:false}
];
const u=(product_id,name,qty)=>({product_id,name,qty,price:1000});
const units=[u('red','pcs',1),u('red','1 dus = 48 pcs',48),u('green','pcs',1),u('500','botol',1),u('600','botol',1),
  u('600','dus',24),u('c','pcs',1),u('c','box',24),u('m','saset',1),u('m','rtg',10),u('inactive','botol',1)];
const red={key:'red|pcs',product_id:'red',unit:'pcs',qty:48};
const green={key:'green|pcs',product_id:'green',unit:'pcs',qty:2};
const redPack={key:'red|1 dus = 48 pcs',product_id:'red',unit:'1 dus = 48 pcs',qty:1};
const resolve=(text,extra={})=>voice(text,{products,units,cart:[red,green],...extra});

test('unambiguous name + variant + quantity + unit uses registered product',()=>{
  const result=resolve('Tolong tambah Kecap Sedap merah tiga pe ce es.');
  assert.equal(result.kind,'resolved');
  assert.equal(result.action,'add');
  assert.equal(result.qty,3);
  assert.equal(result.choices[0].product.id,'red');
  assert.equal(result.choices[0].unit.name,'pcs');
  const pack=resolve('Kecap merah satu dus');
  assert.equal(pack.choices[0].unit.name,'1 dus = 48 pcs');
  assert.equal(resolve('dua puluh tiga renteng Marimas mangga').qty,23);
  assert.equal(resolve('Marimas mangga seratus dua puluh tiga saset').qty,123);
});

test('ambiguous name never chooses a variant just because the unit is available',()=>{
  const result=resolve('kecap tiga pcs');
  assert.equal(result.kind,'suggestions');
  assert.deepEqual(new Set(result.choices.map(x=>x.product.id)),new Set(['red','green']));
  assert.equal(resolve('kecap dua dus').kind,'suggestions');
});

test('even a strong single typo remains a selectable suggestion',()=>{
  const result=resolve('chokolatos wafer keju satu box');
  assert.equal(result.kind,'suggestions');
  assert.equal(result.corrected,false);
  assert.equal(result.choices[0].product.id,'c');
  assert.notEqual(resolve('chokolatos satu box').kind,'resolved');
  assert.notEqual(resolve('chocolatos wafer cokelat satu box').kind,'resolved');
  assert.ok(resolve('chocolatos wafer cokelat satu box').choices.length);
});

test('sizes and package units are separate; no silent substitutions',()=>{
  assert.equal(voiceAliasKey('AQUA 0,6 liter'),'aqua 600ml');
  assert.equal(resolve('Aqua 600 ml satu karton').choices[0].product.id,'600');
  assert.equal(resolve('Aqua 600 ml satu karton').choices[0].unit.name,'dus');
  assert.equal(resolve('Aqua 600 ml').kind,'suggestions');
  assert.notEqual(resolve('Aqua 550 ml 1 botol').kind,'resolved');
  assert.equal(resolve('Aqua 600 ml 1 botol').choices.length,1);
  assert.equal(resolve('Aqua 600 ml 1 box').kind,'suggestions');
});

test('incomplete and chained commands cannot add',()=>{
  const r=resolve('kecap merah');
  assert.equal(r.kind,'suggestions');
  assert.equal(r.qty,null);
  for (const t of ['kecap merah 0 pcs','kecap merah 3 pcs dan aqua 2 botol','kecap merah tiga pcs lalu aqua dua botol','kecap merah 0,5 pcs'])
    assert.notEqual(resolve(t).kind,'resolved',t);
});

test('subtract/remove/unit changes resolve only real cart lines and target units',()=>{
  assert.equal(resolve('kurangi satu pcs kecap merah').choices[0].line,red);
  assert.equal(resolve('kurangi kecap merah').qty,1);
  assert.equal(resolve('kurangi kecap merah').kind,'resolved');
  assert.equal(resolve('kurangi kecap merah 0').kind,'error');
  assert.equal(resolve('kurangi kecap').kind,'suggestions');
  assert.equal(resolve('hapus kecap hijau').action,'remove');
  assert.equal(resolve('hapus aqua 600 ml').kind,'error');
  assert.equal(resolve('hapus 2 pcs kecap merah').action,'subtract');
  const move=resolve('ubah satuan kecap merah dari pcs ke dus',{cart:[red,redPack,green]});
  assert.equal(move.kind,'resolved');
  assert.equal(move.choices[0].line,red);
  assert.equal(move.choices[0].unit.name,'1 dus = 48 pcs');
});

test('total and confirmation commands are non-mutations',()=>{
  assert.equal(resolve('cek total belanja').kind,'total');
  assert.equal(resolve('berapa total sekarang').kind,'total');
  assert.equal(resolve('ya').index,null);
  assert.equal(resolve('pilih yang kedua').index,1);
  assert.equal(resolve('nomor 2').index,1);
  assert.equal(resolve('pilih nomor satu').index,0);
  assert.equal(resolve('pilih sepuluh').index,9);
  assert.equal(resolve('batal').kind,'cancel');
});

test('user corrections rank suggestions but cannot replace an explicit conflicting variant',()=>{
  const q=voiceAliasKey('kecap');
  const r=resolve('kecap 3 pcs',{aliases:{[q]:{productId:'green',unit:'pcs',count:7}}});
  assert.equal(r.kind,'suggestions');
  assert.equal(r.choices[0].product.id,'green');
  const conflict=resolve('aqua 550 ml 2 botol',{aliases:{[voiceAliasKey('aqua 550 ml')]:{productId:'600',unit:'botol',count:8}}});
  assert.notEqual(conflict.kind,'resolved');
});

test('phrase-based measurements normalize to the catalog size',()=>{
  assert.equal(voiceAliasKey('Aqua enam ratus mili'),'aqua 600ml');
  assert.equal(voiceAliasKey('Aqua setengah liter'),'aqua 500ml');
  const x=resolve('Aqua enam ratus mili dua botol');
  assert.equal(x.kind,'resolved');
  assert.equal(x.qty,2);
  assert.equal(x.choices[0].product.id,'600');
  const partial=resolve('chocol satu box');
  assert.equal(partial.kind,'suggestions');
  assert.equal(partial.choices[0].product.id,'c');
});

test('partial add and search-only utterances expose different outcomes',()=>{
  assert.equal(resolve('kecap merah').incomplete,true);
  assert.equal(resolve('totally unknown').incomplete,true);
  assert.equal(resolve('kecap merah 3 pcs').incomplete,false);
  assert.deepEqual(resolve('tampilkan roti'),{kind:'search',query:'roti',choices:[]});
  assert.equal(resolve('tampilkan total').kind,'total');
});

test('Aoka transcript failures never add automatically and only suggest actual Aoka products',()=>{
  const catalog=[
    {id:'aoka-c',name:'Roti Aoka Cokelat',base_unit:'pcs'},
    {id:'aoka-k',name:'Roti Aoka Keju',base_unit:'pcs'},
    {id:'other',name:'Roti Merek Lain',base_unit:'pcs'},
  ];
  const options=catalog.map(p=>u(p.id,'pcs',1));
  const env={products:catalog,units:options};
  for (const phrase of ['halo kak tiga pcs','a o k a 3 pcs']) {
    const r=voice(phrase,env);
    assert.equal(r.kind,'suggestions',phrase);
    assert.equal(r.soundHint,'aoka');
    assert.deepEqual(new Set(r.choices.map(c=>c.product.id)),new Set(['aoka-c','aoka-k']));
  }
  assert.equal(voice('halo kak 3 pcs',{products:[catalog[2]],units:[options[2]]}).kind,'error');
  assert.equal(voice('Aoka Cokelat tiga pcs',env).kind,'resolved');
  const flavored=voice('halo kak cokelat tiga pcs',env);
  assert.equal(flavored.kind,'suggestions');
  assert.equal(flavored.choices.length,1);
  assert.equal(flavored.choices[0].product.id,'aoka-c');
  assert.equal(voice('roti 3 pcs',{products:[catalog[2]],units:[options[2]]}).kind,'suggestions');
  const learned={chokolatos:{productId:'c',unit:'box',count:9}};
  assert.equal(resolve('chokolatos satu box',{aliases:learned}).kind,'suggestions');
  assert.equal(voice('ya',env).explicit,false);
  assert.equal(voice('konfirmasi',env).explicit,true);
});

const asr=(primary, alternatives=[], extra={})=>rankCatalogTranscripts(primary,alternatives,{products,units,cart:[red,green],...extra});
const heard=(transcript,confidence=.98)=>({transcript,confidence});

test('plain greeting is ignored even when browser proposes a complete purchase',()=>{
  const env={products:[{id:'a',name:'Roti Aoka Cokelat',base_unit:'pcs'}],units:[u('a','pcs',1)]};
  for (const t of ['halo kak','Halo kak selamat siang','hai','terima kasih']) {
    const result=asr(t,[heard('Aoka Cokelat 3 pcs')],env);
    assert.equal(result.kind,'ignore',t);
    assert.deepEqual(result.choices,[]);
  }
  const result=asr('halo kak cokelat 3 pcs',[heard('Aoka Cokelat 3 pcs')],{
    ...env,aliases:{'halo kak cokelat':{productId:'a',unit:'pcs',count:9}}});
  assert.equal(result.kind,'suggestions');
  assert.equal(result.qty,3);
  assert.equal(result.choices[0].product.id,'a');
  assert.equal(result.chosenTranscript,'Aoka Cokelat 3 pcs');
});

test('credible conflicting exact results require a choice; a corroborated alternative can repair typo',()=>{
  const exact=asr('kecap merah 3 pcs',[heard('kecap hijau 3 pcs',.3)]);
  assert.equal(exact.kind,'resolved');
  assert.equal(exact.choices[0].product.id,'red');
  assert.equal(exact.chosenTranscript,exact.primaryTranscript);
  const conflict=asr('kecap merah 3 pcs',[heard('kecap hijau 3 pcs')]);
  assert.equal(conflict.kind,'suggestions');
  assert.equal(conflict.conflictingIdentity,true);
  assert.deepEqual(conflict.choices.map(c=>c.product.id),['red','green']);
  assert.equal(asr('kecap merah 3 pcs',[heard('kecap merah 2 pcs')]).kind,'error');
  const resolved=asr('chokolatos wafer keju 1 box',[heard('Chocolatos Wafer Keju 1 box')]);
  assert.equal(resolved.kind,'resolved');
  assert.equal(resolved.corrected,true);
  assert.equal(resolved.primaryTranscript,'chokolatos wafer keju 1 box');
  assert.equal(resolved.chosenTranscript,'Chocolatos Wafer Keju 1 box');
  assert.equal(resolved.choices[0].product.id,'c');
  assert.equal(asr('chokolatos wafer keju 1 box',[heard('Chocolatos Wafer Keju 1 box',.8)]).kind,'suggestions');
});

test('alternatives cannot change quantity, unit, or explicit size/variant',()=>{
  for (const alt of ['Chocolatos Wafer Keju 2 box','Chocolatos Wafer Keju 1 pcs','Chocolatos Wafer Keju 1 dus']) {
    const result=asr('chokolatos wafer keju 1 box',[heard(alt)]);
    assert.notEqual(result.kind,'resolved',alt);
    assert.equal(result.qty,1);
    assert.equal(result.chosenTranscript,result.primaryTranscript);
  }
  const size=asr('akwa 550 ml 1 botol',[heard('Aqua 600 ml 1 botol')]);
  assert.notEqual(size.kind,'resolved');
  assert.equal(size.chosenTranscript,size.primaryTranscript);
  const variant=asr('kecap ungu 2 pcs',[heard('Kecap merah 2 pcs')]);
  assert.notEqual(variant.kind,'resolved');
  assert.equal(variant.chosenTranscript,variant.primaryTranscript);
});

test('alternate candidate union stays ambiguous and missing count stays missing',()=>{
  const both=asr('kecap 3 pcs',[heard('kecap merah 3 pcs'),heard('Kecap Merah 3 PCS'),heard('kecap hijau 3 pcs')]);
  assert.equal(both.kind,'suggestions');
  assert.deepEqual(new Set(both.choices.map(x=>x.product.id)),new Set(['red','green']));
  assert.equal(both.choices.length,2);
  const incomplete=asr('Aqua 600ml',[heard('Aqua 600ml 2 botol')]);
  assert.equal(incomplete.kind,'suggestions');
  assert.equal(incomplete.incomplete,true);
  assert.equal(incomplete.qty,null);
});

test('learned alias cannot add without browser alternative and other product evidence',()=>{
  const env = {aliases:{chokolatos:{productId:'c',unit:'box',count:7}}};
  assert.equal(asr('chokolatos 1 box',[],env).kind,'suggestions');
  assert.equal(asr('tidak mirip 1 box',[heard('Chocolatos Wafer Keju 1 box'),heard('Chocolatos Wafer Roll Keju satu box')],{
    aliases:{'tidak mirip':{productId:'c',unit:'box',count:7}}
  }).kind,'suggestions');
  assert.equal(asr('chokolatos 1 box',[heard('Chocolatos Wafer Keju 1 box')],env).kind,'resolved');
});

test('non-transaction speech is ignored and unsupported variant tokens block automatic sound correction',()=>{
  assert.equal(asr('apa kabar',[heard('Kecap merah 3 pcs')]).kind,'ignore');
  assert.equal(asr('tes suara',[heard('Kecap merah 3 pcs')]).kind,'ignore');
  const confidence=asr('Chocolatos Wafer Roll Galaxy 1 box',[heard('Chocolatos Wafer Roll Keju 1 box')],{
    aliases:{'chocolatos wafer roll galaxy':{productId:'c',unit:'box',count:9}}
  });
  assert.equal(confidence.kind,'suggestions');
});

test('business can switch automatic correction off without disabling exact voice or ordinary suggestions',()=>{
  const env={products:[...products,{id:'aoka',name:'Aoka Cokelat',base_unit:'pcs'}],
    units:[...units,u('aoka','pcs',1)],cart:[red,green],
    aliases:{chokolatos:{productId:'c',unit:'box',count:7}}};
  const typo=resolveCashierSpeech('Chokolatos wafer keju satu box.',
    [heard('Chocolatos Wafer Keju 1 box')],env,false);
  assert.equal(typo.kind,'suggestions');
  assert.equal(typo.chosenTranscript,'Chokolatos wafer keju satu box.');
  assert.equal(typo.corrected,false);
  assert.equal(resolveCashierSpeech('Halo kak dua pcs',[heard('Aoka cokelat dua pcs')],env,false).kind,'error');
  assert.equal(resolveCashierSpeech('Aoka cokelat dua pcs',[],env,false).kind,'resolved');
  assert.equal(resolveCashierSpeech('kecap tiga pcs',[],env,false).kind,'suggestions');
  assert.equal(resolveCashierSpeech('Chokolatos wafer keju satu box',[heard('Chocolatos Wafer Keju 1 box')],env,true).kind,'resolved');
});
