import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DAY,initial,summary,remaining,attendanceUsed,availability,sessionError,coachPay} from '../app/demo/kursus/model.mjs';
test('seed data fictional, totals reconcile and reset is independent',()=>{
 const s=initial();assert.equal(s.students.length,6);assert.ok(s.students.every(m=>m.name.endsWith('(Demo)')));
 assert.deepEqual(summary(s),{income:1650000,expense:195000,cash:2455000,receivable:400000,honor:75000,students:6});
 s.students[0].paid=0;assert.equal(initial().students[0].paid,350000);
});
test('payment updates cash and reduces outstanding bill',()=>{
 const s=initial(),m=s.students[1];assert.equal(remaining(s,m),150000);m.paid+=150000;
 assert.equal(remaining(s,m),0);assert.equal(summary(s).cash,2605000);
});
test('availability respects shift, scheduled sessions and back-to-back slots',()=>{
 const s=initial();const a=availability(s,DAY,'10:00','11:00');assert.equal(a.coaches.find(x=>x.id==='c2').available,false);assert.equal(a.coaches.find(x=>x.id==='c3').available,false);assert.equal(a.pools.find(x=>x.id==='k1').available,false);
 assert.equal(availability(s,DAY,'11:00','12:00').pools.find(x=>x.id==='k1').available,true);
});
test('validation rejects coach, pupil, pool overlap and capacity',()=>{
 const s=initial(),d={name:'Demo',date:DAY,start:'10:00',end:'11:00',coachId:'c2',poolId:'k2',members:['m1']};
 assert.match(sessionError(s,d),/bentrok/);
 assert.match(sessionError(s,{...d,coachId:'c1',members:['m3']}),/bentrok/);
 assert.match(sessionError(s,{...d,coachId:'c1',poolId:'k1'}),/bentrok/);
 assert.match(sessionError(s,{...d,start:'11:00',end:'12:00',coachId:'c1',members:s.students.map(m=>m.id)}),/kapasitas/);
 assert.equal(sessionError(s,{...d,start:'11:00',end:'12:00',coachId:'c1'}),'');
});
test('attendance and completed sessions affect remaining quota and honor',()=>{
 const s=initial();assert.equal(attendanceUsed(s,s.students[0]),1);
 s.attendance['s2:m3']='Hadir';s.sessions[1].status='Selesai';assert.equal(attendanceUsed(s,s.students[2]),1);assert.equal(coachPay(s,s.coaches[1]),85000);
 s.expenses.push({name:'Honor simulasi',amount:85000});assert.equal(summary(s).cash,2370000)
});
