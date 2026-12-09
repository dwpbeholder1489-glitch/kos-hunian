#!/usr/bin/env node
// Calibrate a candidate auto-add rule without reading or retaining any images.
import { readFile } from 'node:fs/promises';

const path=process.argv[2];
if(!path){
  console.log('Usage: node scripts/calibrate-visual-auto.mjs results.json');
  process.exit(2);
}
const report=JSON.parse(await readFile(path,'utf8'));
const {fit,validation}=report;
const validateRows=(rows,split)=>{
  if(!Array.isArray(rows)||!rows.length)throw Error(`Missing ${split}`);
  for(const row of rows){
    if(!row?.captureId||!row?.physicalCamera||!row?.sessionId||
       (row.expectedId!==null&&typeof row.expectedId!=='string')||
       typeof row.ocrStrong!=='boolean'||typeof row.multiFrame!=='boolean'||typeof row.indexComplete!=='boolean'||
       !Number.isFinite(row.similarity)||row.similarity < -1||row.similarity > 1||
       !Number.isFinite(row.margin)||row.margin < -2||row.margin > 2)
      throw Error(`Invalid or non-physical row in ${split}`);
  }
};
validateRows(fit,'fit');
validateRows(validation,'validation');
if(new Set([...fit,...validation].map(row=>row.captureId)).size!==fit.length+validation.length)throw Error('Duplicate capture between/within splits');
const ids=rows=>new Set(rows.map(row=>row.expectedId).filter(Boolean));
const fitIds=ids(fit),validationIds=ids(validation),sessions=new Set(fit.map(row=>row.sessionId));
if([...validationIds].some(id=>fitIds.has(id))||validation.some(row=>sessions.has(row.sessionId)))throw Error('Product and capture session must be independent between splits');
if(fitIds.size+validationIds.size<30||fitIds.size<15||validationIds.size<15)
  throw Error('Need at least 30 distinct real products, at least 15 per split');
for(const [key,rows] of Object.entries({fit,validation})){
  const conditions=new Set(rows.map(row=>row.condition));
  if(!['lighting','distance','angle'].every(condition=>conditions.has(condition))||
      rows.filter(row=>row.expectedId===null).length<5)
    throw Error(`Both splits need variation and at least 5 out-of-catalog negative examples: ${key}`);
}
const qualifies=(row,minimum,margin)=>row.ocrStrong&&row.multiFrame&&row.indexComplete&&row.predictedId&&
  row.similarity>=minimum&&row.margin>=margin;
const score=(rows,minimum,margin)=>{
  let correct=0,wrong=0,abstained=0;
  for(const row of rows){
    if(!qualifies(row,minimum,margin)){abstained++;continue;}
    if(row.expectedId===row.predictedId)correct++;else wrong++;
  }
  return {correct,wrong,abstained,total:rows.length};
};
const minimumValues=[...new Set(fit.map(row=>row.similarity).filter(value=>value>=0))];
const marginValues=[...new Set(fit.map(row=>row.margin).filter(value=>value>0&&value<=1))];
let winner=null;
for(const minimum of minimumValues)for(const margin of marginValues){
  const outcome=score(fit,minimum,margin);
  if(!outcome.wrong&&outcome.correct>0&&(!winner||outcome.correct>winner.fit.correct||
      (outcome.correct===winner.fit.correct&&minimum+margin>winner.minimum+winner.margin)))
    winner={minimum,margin,fit:outcome};
}
const heldOut=winner?score(validation,winner.minimum,winner.margin):null;
const passes=Boolean(heldOut&&!heldOut.wrong&&heldOut.correct>=5);
console.log(JSON.stringify({passes,winner,validation:heldOut,fitProducts:fitIds.size,validationProducts:validationIds.size,
  note:'Only a candidate rule; verify scanner end-to-end on target devices before enabling live.'},null,2));
if(!passes) process.exitCode=1;
