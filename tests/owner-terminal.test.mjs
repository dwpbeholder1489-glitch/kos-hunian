import test from 'node:test';
import assert from 'node:assert/strict';
import {defaults,preferences,resolvePreferences,financialText,isSection,sections,hrefFor} from '../lib/owner-terminal.mjs';
const business={id:'01111111-1111-1111-1111-111111111111',name:'Fixture'};
test('workspace restricted to the server verified list',()=>{
  assert.equal(preferences({...defaults,workspace:business.id},[]),null);
  assert.equal(preferences({...defaults,workspace:business.id},[business]).workspace,business.id);
  assert.equal(resolvePreferences({...defaults,workspace:business.id},[]).workspace,'all');
  assert.equal(preferences({...defaults,workspace:'personal'},[]).workspace,'personal');
});
test('preferences reject malformed or unknown fields',()=>{
  for (const patch of [{theme:'neon'},{density:'large'},{hideValues:'false'},{collapsed:0},{landing:'../kasir'},{currency:'INVALID'},{user_id:'intruder'},{locale:null}]) {
    assert.equal(preferences({...defaults,...patch},[]),null);
  }
  assert.equal(preferences({},[]),null);
  assert.equal(preferences(null,[]),null);
  assert.deepEqual(preferences({...defaults},[]),defaults);
});
test('deep links only correspond to Phase 01 sections',()=>{
  assert.equal(sections.length,6);
  assert.equal(hrefFor(''),'/owner-terminal');
  assert.equal(hrefFor('settings'),'/owner-terminal/settings');
  assert.equal(isSection('kasir'),false);
  for(const [key] of sections)assert.equal(isSection(key),true);
});
test('privacy never stringifies a hidden value or treats missing as zero',()=>{
  assert.equal(financialText(123456,{...defaults}),'••••');
  assert.equal(financialText(null,{...defaults,hideValues:false}),'—');
  assert.match(financialText(123456,{...defaults,hideValues:false}),/123[.,]456/);
});
