import test from 'node:test';
import assert from 'node:assert/strict';
import { rankVisualFrame, inspectVisualFrame } from '../lib/kasir-visual-hybrid.mjs';
import { DIMENSIONS, normalizeVisualVector, visualCosine } from '../lib/kasir-visual-embedding.mjs';

const products = [
  { id:'mint',name:'Sabun Selaras Mint 75 g',variant_label:'Mint',variant_group_id:'selaras' },
  { id:'lemon',name:'Sabun Selaras Lemon 75 g',variant_label:'Lemon',variant_group_id:'selaras' },
  { id:'large',name:'Sabun Selaras Mint 120 g',variant_label:'Mint',variant_group_id:'selaras' },
  { id:'disabled',name:'Sabun Selaras Mint 75 g',active:false },
];

test('vector candidates are independent of OCR and restricted to active products', () => {
  const similarities = new Map([['disabled',1],['mint',.89],['lemon',.85],['large',.83],['different-business',1]]);
  const result = rankVisualFrame({ products, text:'', similarities });
  assert.equal(result.kind,'suggestions');
  assert.deepEqual(result.choices.map(candidate => candidate.productId), ['mint','lemon','large']);
  assert.equal(result.choices[0].ocrScore,0);
});

test('written variant and weight reject conflicting photos even with better cosine', () => {
  const similarities = new Map([['large',.99],['lemon',.96],['mint',.87]]);
  const result = rankVisualFrame({ products, text:'Selaras mint 75 g', similarities });
  assert.deepEqual(result.choices.map(candidate => candidate.productId), ['mint']);
  assert.equal(result.choices[0].textStrong,true);
});

test('without a calibrated policy agreeing visual and text evidence requires review', () => {
  const similarities = new Map([['mint',.99]]);
  const input = { products, text:'Selaras mint 75 g', similarities };
  assert.equal(rankVisualFrame(input).confidence,'medium');
  const calibration = { visual:.95,score:.85,margin:.1 };
  assert.equal(rankVisualFrame({ ...input, calibration }).confidence,'high');
  assert.equal(rankVisualFrame({ ...input, text:'Selaras', calibration }).confidence,'medium');
});

test('earlier evidence and learned scores cannot reintroduce a conflicting or unsupported product', () => {
  const result = rankVisualFrame({
    products,text:'Selaras mint 75 g',similarities:new Map([['mint',.75]]),
    history:[new Map([['lemon',.99],['large',.99],['mint',.69]])],
    learned:new Map([['lemon',1],['large',1],['disabled',1]]),
  });
  assert.deepEqual(result.choices.map(candidate => candidate.productId), ['mint']);
  assert.equal(rankVisualFrame({ products,text:'',similarities:new Map(),learned:new Map([['mint',1]]) }).kind,'none');
});

test('normalization rejects malformed embeddings and keeps cosine scale', () => {
  const a = new Float32Array(DIMENSIONS);
  const b = new Float32Array(DIMENSIONS);
  a[0] = 12;
  b[1] = 5;
  assert.equal(normalizeVisualVector(new Float32Array(DIMENSIONS)),null);
  assert.equal(normalizeVisualVector([2,3]),null);
  assert.equal(visualCosine(normalizeVisualVector(a),normalizeVisualVector(a)),1);
  assert.equal(visualCosine(normalizeVisualVector(a),normalizeVisualVector(b)),0);
});

test('quality diagnostics distinguish a dark frame, glare and low detail', () => {
  const frame = value => ({ width:8,height:8,data:new Uint8ClampedArray(8*8*4).fill(value) });
  assert.equal(inspectVisualFrame(frame(5)).reason,'dark');
  assert.equal(inspectVisualFrame(frame(255)).reason,'glare');
  assert.equal(inspectVisualFrame(frame(120)).reason,'low_detail');
});

test('a distinctive partially read label can be reviewed before its photo is indexed', () => {
  const catalog = [
    { id:'empal', name:'Indomie empal gentong' },
    { id:'soto', name:'Indomie soto ayam' },
  ];
  const result = rankVisualFrame({
    products:catalog, text:'A hy > aL Mi Instan oe ai AL GENTON 4 dain BARAT ZV',
    similarities:new Map(),
  });
  assert.deepEqual(result.referencePriority,['empal']);
  assert.equal(result.earlyReview,true);
  assert.deepEqual(result.choices.map(candidate=>candidate.productId),['empal']);
  assert.equal(result.kind,'suggestions');
  const ambiguous = rankVisualFrame({
    products:[...catalog,{ id:'other',name:'Mie kuah gentong' }],
    text:'GENTON',similarities:new Map(),
  });
  assert.deepEqual(ambiguous.referencePriority,[]);
  assert.equal(ambiguous.kind,'none');
});
