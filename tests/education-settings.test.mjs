import test from 'node:test';
import assert from 'node:assert/strict';
import { EDU_DEFAULTS, EDU_PRESETS, applyEducationPreset, mergeEducationSettings, educationFeatureForPath, educationFeatureEnabled } from '../lib/education-settings.mjs';

test('presets work from common configuration without enabling an unavailable module or changing current business policies', () => {
  const existing = { ...EDU_DEFAULTS, academic_period:'2026/2027', require_guardian:false,
    modules:{...EDU_DEFAULTS.modules,attendance:false}, portal:{...EDU_DEFAULTS.portal,grades:false},
    extra_fields:[{key:'target',label:'Target belajar',kind:'text',required:false}] };
  for (const p of EDU_PRESETS) {
    const next=applyEducationPreset(existing,p.key);
    assert.equal(next.preset,p.key);
    assert.equal(next.academic_period,existing.academic_period);
    assert.deepEqual(next.modules,existing.modules);
    assert.deepEqual(next.portal,existing.portal);
    assert.deepEqual(next.extra_fields,existing.extra_fields);
    assert.equal(next.require_guardian,false);
  }
  assert.deepEqual(applyEducationPreset(existing,'online').methods,['Daring']);
  assert.equal(applyEducationPreset(existing,'musik').instructor_label,'Instruktur');
});

test('existing education workspaces keep defaults and feature links are scoped to their exact route', () => {
  assert.equal(educationFeatureEnabled({},'schedule'),true);
  assert.equal(educationFeatureEnabled({modules:{schedule:false}},'schedule'),false);
  assert.equal(educationFeatureEnabled({modules:{inventory:true}},'inventory'),false);
  assert.equal(mergeEducationSettings({}).require_guardian,true);
  assert.equal(educationFeatureForPath('/pendaftaran?baru=1'),'admissions');
  assert.equal(educationFeatureForPath('/catatan/tagihan/detail/abcd'),'billing');
  assert.equal(educationFeatureForPath('/catatan/sesi-lain'),null);
  assert.equal(educationFeatureForPath('/pengaturan#pendidikan'),null);
});
