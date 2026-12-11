import assert from 'node:assert/strict';
import test from 'node:test';
import {quickVisualCandidates, packagingColorDistance} from '../lib/kasir-visual-match.mjs';

const products = [
  {id:'empal',name:'Indomie empal gentong'},
  {id:'small',name:'Minuman Rimbun 200 ml',sku:'8881234567890'},
  {id:'large',name:'Minuman Rimbun 500 ml',sku:'8881234567891'},
  {id:'inactive',name:'Bubuk Harmoni',active:false,sku:'9991234567890'},
];

test('quick scan accepts a distinctive package word without a photo or code',()=>{
  assert.deepEqual(quickVisualCandidates('MI INSTAN AL GENTON 4 BARAT',products).map(choice=>choice.productId),['empal']);
  assert.deepEqual(quickVisualCandidates('MI INSTAN BARAT',products),[]);
});

test('package size excludes the other variant and exact numeric codes are optional',()=>{
  assert.deepEqual(quickVisualCandidates('Rimbun 500 ml',products).map(choice=>choice.productId),['large']);
  assert.deepEqual(quickVisualCandidates('8881234567890',products).map(choice=>choice.productId),['small']);
  assert.deepEqual(quickVisualCandidates('9991234567890',products),[]);
});

test('color distance compares package hue distributions',()=>{
  const red = {h:[144,...Array(12).fill(0)]};
  const green = {h:[0,0,0,0,144,...Array(8).fill(0)]};
  assert.equal(packagingColorDistance(red,red),0);
  assert.equal(packagingColorDistance(red,green),1);
});

test('weak readings need a second matching frame within the retry window', async()=>{
  const {createQuickVisualEvidence} = await import('../lib/kasir-visual-match.mjs');
  const guard = createQuickVisualEvidence();
  const choices = quickVisualCandidates('MI INSTAN AL GENTON 4 BARAT',products);
  const sig = {v:1,n:12,l:Array(144).fill(128),a:Array(144).fill(128),b:Array(144).fill(128),h:Array(13).fill(0),m:128,s:24};
  assert.deepEqual(guard.accept(choices,sig,0),[]);
  assert.deepEqual(guard.accept(choices,sig,600),choices);
  guard.reset();
  assert.deepEqual(guard.accept(choices,sig,900),[]);
  assert.deepEqual(guard.accept(choices,sig,6500),[]);
});

test('two adjacent exact words uniquely identify the sachet despite missing type and size',async()=>{
  const {createQuickVisualEvidence} = await import('../lib/kasir-visual-match.mjs');
  const catalog = [
    {id:'active',name:'So Klin Softener Active 12 ml'},
    {id:'pink',name:'So Klin Softener CC Pink 12 ml'},
    {id:'liquid',name:'So Klin Liquid Soft 20 ml'},
  ];
  const choices = quickVisualCandidates('ED (= B13 Klin Active a! + MOC,',catalog);
  assert.deepEqual(createQuickVisualEvidence().accept(choices,null,0).map(choice=>choice.productId),['active']);
  const ambiguous = quickVisualCandidates('Klin Active',[...catalog,{id:'larger',name:'So Klin Softener Active 20 ml'}]);
  assert.deepEqual(createQuickVisualEvidence().accept(ambiguous,null,0),[]);
  assert.deepEqual(quickVisualCandidates('Klin',catalog),[]);
});
