import assert from 'node:assert/strict';
import test from 'node:test';
import {
  educationDuration, educationEndTime, educationEvaluationDefaults, educationMethods,
  educationPaymentMethods, educationQuota,
} from '../lib/education-defaults.mjs';

test('existing values stay available after changing institutional method preferences',()=>{
  assert.deepEqual(educationMethods({methods:['Daring','Hybrid']},'Tatap muka'),['Online','Hibrida','Tatap muka']);
  assert.deepEqual(educationMethods({}),['Tatap muka','Online','Hibrida']);
});
test('new duration and quota use safe defaults and stay within existing form limits',()=>{
  assert.equal(educationDuration({session_minutes:45}),45);
  assert.equal(educationDuration({session_minutes:721}),60);
  assert.equal(educationQuota({session_quota:30}),30);
  assert.equal(educationQuota({session_quota:0}),12);
  assert.equal(educationQuota({session_quota:501}),12);
  assert.equal(educationEndTime('08:00',45,'09:00'),'08:45');
  assert.equal(educationEndTime('23:00',90,'23:59'),'23:59');
  assert.deepEqual(educationPaymentMethods({payment_methods:['Transfer bank','Transfer Bank','QRIS','x']}),['Transfer Bank','QRIS']);
});
test('new evaluations map grading settings to supported indicators with validated weights',()=>{
  const rubric=educationEvaluationDefaults({assessment_mode:'Rubrik',rubric_enabled:true,
    weighting:{attendance:10,assignments:20,exams:30,practice:40}});
  assert.equal(rubric.method,'Rubrik');
  assert.equal(rubric.max,4);
  assert.deepEqual(rubric.indicators.map(({weight})=>weight),[10,20,30,40]);
  const noRubric=educationEvaluationDefaults({assessment_mode:'Rubrik',rubric_enabled:false,grading_scale:'0–10',weighting:{attendance:99}});
  assert.equal(noRubric.method,'Angka');
  assert.equal(noRubric.max,10);
  assert.equal(noRubric.indicators.length,1);
});
