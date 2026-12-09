import test from 'node:test';
import assert from 'node:assert/strict';
import { interpretSmartVoice as voice, voiceAliasKey } from '../lib/kasir-smart-match.mjs';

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
  for (const phrase of ['halo kak','halo kak tiga pcs','a o k a 3 pcs']) {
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
