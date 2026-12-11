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
