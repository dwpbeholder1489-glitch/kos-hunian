'use client';
import {useEffect,useMemo,useState} from 'react';
import {supabase} from '@/lib/supabase';
import {deriveFinance,knownNumber} from '@/lib/finance-workspace.mjs';
import {buildFinanceIntelligence,normalizeIntelligenceSettings} from '@/lib/finance-intelligence.mjs';

const n=knownNumber;
const money=[['revenue','Pendapatan','IDR'],['net_income','Laba Bersih','IDR'],['operating_cash','Kas Operasi','IDR'],['gross_margin','Margin Kotor','%']];
const allowedTasks=['revenue','gross_profit','net_income','operating_cash','cash','working_capital','fcf','operating_expense','opex','operating_margin','net_margin','gross_margin'];

const read=(x,key)=>{
 if(!(x?.journal_count>0))return null;
 const value=n(x[key]);
 if(!key.endsWith('_margin')&&key!=='net_income')return value;
 const missing=n(x.coverage?.no_cost_sales??x.no_cost_sales);
 if(missing!==0)return null;
 return value==null?null:key.endsWith('_margin')?value*100:value;
};

export function useIntelligence({enabled,data,kos,kosId,userId,branch,from,to,compareMode,revision,cashState,plan,risk,perf,view}) {
 const accountScope=[userId,kosId,branch||'all'].join(':');
 const preferenceKey='prasara:finance-intelligence:thresholds:v1:'+accountScope;
 const [pref,setPref]=useState(null),[chosen,setChosen]=useState(null),[comp,setComp]=useState(null);
 const [alert,setAlert]=useState(null),[segments,setSegments]=useState(null),[segmentQuery,setSegmentQuery]=useState(null);
 const [follow,setFollow]=useState(null),[reload,setReload]=useState(0);
 const choices=(!branch||!kos?.locs?.locked)&&data?.advanced?(kos?.locs?.list??[]).filter(x=>x.id&&x.id!==branch):[];
 const branchId=choices.some(x=>x.id===chosen?.id)&&chosen?.scope===accountScope?chosen.id:'';
 const comparisonKey=[revision,branchId].join(':');
 const workflowKey=[accountScope,revision,reload].join(':');
 const alertState=alert?.scope===accountScope?alert:null;
 const settings=normalizeIntelligenceSettings({...alertState?.value,...(pref?.scope===accountScope?pref.values:{})});
 const segKey=[revision,branch].join(':');
 const segState=segments?.key===segKey?segments.values:{};
 const query=segmentQuery?.scope===segKey?segmentQuery:null;
 useEffect(()=>{
  if(!enabled||view!=='deep'||data?.advanced!==true)return;
  let keep=true;const size=25;
  const dims=query?[query.dimension]:['category','product','customer'];
  for(const d of dims){
   const offset=query?.offset??0;
   supabase.rpc('finance_sales_profitability',{p_kos:kosId,p_branch:branch||null,p_from:from,p_to:to,p_dimension:d,p_limit:size,p_offset:offset})
    .then(({data:r,error})=>{if(keep)setSegments(prev=>{
      const old=prev?.key===segKey?prev.values:{};
      const all=offset>0?(old[d]?.rows??[]):[];
      const known=new Set(all.map(x=>x.key));
      const rows=[...all,...(r?.rows??[]).filter(x=>!known.has(x.key)).map(x=>({...x,dimension:d}))];
      return {key:segKey,values:{...old,[d]:{...r,dimension:d,rows,error:error?'Data kelompok belum dapat dimuat.':null}}};
    });}).catch(()=>{if(keep)setSegments(prev=>({key:segKey,values:{...(prev?.key===segKey?prev.values:{}),[d]:{error:'Data kelompok belum dapat dimuat.'}}}));});
  }
  return ()=>{keep=false;};
 },[enabled,view,kosId,from,to,branch,segKey,query,data?.advanced]);
 const sectionSegment=d=>({...segState[d],loading:enabled&&view==='deep'&&data?.advanced===true&&!segState[d],
   onMore:()=>{if(segState[d]?.next_offset!=null)setSegmentQuery({scope:segKey,dimension:d,offset:segState[d].next_offset});}});
 useEffect(()=>{
  if(!enabled)return;
  let keep=true;
  supabase.rpc('finance_intelligence_alert_state',{p_kos:kosId,p_branch:branch||null})
    .then(({data:d,error})=>{if(keep)setAlert({scope:accountScope,value:d,error:error?'Pengaturan notifikasi belum tersedia.':null});})
    .catch(()=>{if(keep)setAlert({scope:accountScope,error:'Pengaturan notifikasi belum tersedia.'});});
  return ()=>{keep=false;};
 },[enabled,kosId,branch,accountScope]);
 const alertsConfig={enabled:alertState?.value?.enabled===true,schedulerAvailable:alertState?.value?.scheduler_available===true,
   loading:enabled&&!alertState,error:alertState?.error, onSave:alertState?.value?.available===true?async(enabled,config)=>{
    const {data:d,error}=await supabase.rpc('finance_intelligence_alert_state',{p_kos:kosId,p_branch:branch||null,
      p_settings:{...normalizeIntelligenceSettings(config),enabled:Boolean(enabled)}});
    if(error)throw Error(error.message||'Pengaturan notifikasi belum tersimpan.');
    setAlert({scope:accountScope,value:d});return d;
   }:null};
 
 useEffect(()=>{
  if(!enabled||!userId)return;
  try{
   const v=JSON.parse(localStorage.getItem(preferenceKey)||'null');
   if(v&&typeof v==='object'&&!Array.isArray(v))setPref({scope:accountScope,values:v});
  }catch{}
 },[enabled,preferenceKey,accountScope,userId]);
 const onSettings=values=>{
   if(!values||typeof values!=='object'||Array.isArray(values))return;
   const input=Object.fromEntries(Object.keys(normalizeIntelligenceSettings()).map(k=>[k,n(typeof values[k]==='string'?values[k].replace(',','.'):values[k])]));
   const safe=normalizeIntelligenceSettings(input);
   if(Object.keys(input).some(k=>input[k]===null||input[k]!==safe[k]))throw Error('Isi ambang dengan angka dalam batas yang berlaku.');
   setPref({scope:accountScope,values:safe});if(userId)try{localStorage.setItem(preferenceKey,JSON.stringify(safe));}catch{}
 };
 useEffect(()=>{
  if(!enabled||!branchId)return;
  let keep=true;
  supabase.rpc('finance_workspace_overview',{p_kos:kosId,p_from:from,p_to:to,p_branch:branchId,p_compare_mode:compareMode})
    .then(({data:d,error})=>{if(keep)setComp({key:comparisonKey,value:!error&&d?.branch_id===branchId&&d?.current?deriveFinance(d.current):null});})
    .catch(()=>{if(keep)setComp({key:comparisonKey,value:null});});
  return ()=>{keep=false;};
 },[enabled,branchId,kosId,from,to,compareMode,comparisonKey]);
 useEffect(()=>{
  if(!enabled)return;
  let keep=true;
  supabase.rpc('finance_insight_followup_list',{p_kos:kosId,p_branch:branch||null})
   .then(({data:d,error})=>{if(keep)setFollow({key:workflowKey,scope:accountScope,value:d,error:error?'Tindak Lanjut Keuangan tidak tersedia untuk akses ini.':null});})
   .catch(()=>{if(keep)setFollow({key:workflowKey,scope:accountScope,error:'Tindak Lanjut Keuangan belum dapat dimuat.'});});
  return ()=>{keep=false;};
 },[enabled,kosId,branch,workflowKey,accountScope]);
 const result=follow?.scope===accountScope?follow:null;
 const w=result?.value;
 const submit=async(name,args)=>{
  const {data:d,error}=await supabase.rpc(name,args);
  if(error)throw new Error(error.message||'Tindak lanjut belum tersimpan.');
  setReload(v=>v+1);return d;
 };
 const workflow={...w,items:(w?.items??[]).map(x=>({...x,href:'/tindak-lanjut/keuangan?id='+encodeURIComponent(x.id)})),members:w?.members??[],
    loading:enabled&&result?.key!==workflowKey,error:result?.error,eligible:allowedTasks,
    onCreate:!result||result.error||w?.can_create===false?null:async p=>{
       if(!allowedTasks.includes(p?.metric))throw Error('Indikator ini belum bisa dievaluasi sebagai tugas keuangan.');
       return submit('finance_insight_followup_create',{p_kos:kosId,p_branch:branch||null,p_from:from,p_to:to,p_metric:p.metric,
         p_title:p.title,p_goal:p.goal,p_pic:p.pic??null,p_due:p.due??null});
    },
    onUpdate:(id,p={})=>submit('finance_insight_followup_update',{p_kos:kosId,p_id:id,p_status:p.status,p_note:p.note??'',p_from:p.from??null,p_to:p.to??null})};
 const base=useMemo(()=>enabled?buildFinanceIntelligence({overview:data,workingCapital:cashState.working,budget:plan.budget,
    forecast:plan.forecast,risk:risk.health,performance:perf.performance,segments:segState.category?.next_offset===null?segState.category:perf.segments,from,to,branchId:branch||null,settings}):null,
    [enabled,data,cashState.working,plan.budget,plan.forecast,risk.health,perf.performance,perf.segments,from,to,branch,settings,segState.category]);
 const hc=risk.health;
 const compare=branchId?(comp?.key===comparisonKey?comp.value:null):data?.prior;
 const benchmark={choices,branchId,onBranch:id=>setChosen({scope:accountScope,id}),loading:Boolean(branchId&&comp?.key!==comparisonKey),
   method:branchId?'Cabang dipasangkan pada rentang yang sama. Ukuran usaha bisa berbeda.':'Dibandingkan dengan periode sepadan dari mesin akuntansi.',
   industryReason:'Belum ada sumber industri terverifikasi yang sebanding untuk bisnis ini.',
   rows:money.map(([metric,label,unit])=>({label,metric,value:read(data?.current,metric),benchmark:read(compare,metric),unit,
      date:branchId?from+' – '+to:data?.priorTitle,source:branchId?'Jurnal terposting · cabang pembanding':'Jurnal terposting · periode pembanding'}))};

 const stat=(metric,label,unit,source,value=read(data?.current,metric),target=null)=>({metric,label,value,unit,source,target});
 const salesPlan=plan.budget?.rows?.find(r=>r.key==='revenue');
 const diag=hc?.diagnostics;
 const scorecard={perspectives:[
   {label:'Keuangan',items:[stat('revenue','Pendapatan','IDR','Jurnal terposting dan anggaran disetujui',read(data?.current,'revenue'),salesPlan?.reconciled?n(salesPlan.planned):null),
      stat('net_margin','Margin bersih','%','Laba bersih ÷ pendapatan')]},
   {label:'Pelanggan',items:[stat('customer_concentration','Porsi pelanggan terbesar','%','Jurnal penjualan dan identitas pelanggan terverifikasi',n(hc?.metrics?.customer_concentration))]},
   {label:'Proses Internal',items:[stat(null,'Penjualan tanpa HPP tercatat','baris','Validasi biaya pada mesin akuntansi',
      data?.current?.journal_count>0?n(data?.current?.coverage?.no_cost_sales??data?.coverage?.no_cost_sales):null),
      stat(null,'Jurnal tidak seimbang','jurnal','Diagnostik Accounting Center',diag?.coverage?.journals>0?n(diag.items?.find(x=>x.key==='unbalanced_journal')?.count)??0:null)]},
   {label:'Pembelajaran & Pertumbuhan',items:[stat(null,'Pencapaian pengembangan tim','%','Belum ada target dan hasil pengembangan tim yang terhubung.',null)]},
 ]};
 const opportunityIds=new Set(['verified-gross-opportunity','inactive-stock-review','customer-diversification']);
 const model={...base,benchmark,scorecard,opportunities:(base?.prescriptive??[]).filter(x=>opportunityIds.has(x.id)),executive:{score:n(hc?.score),grade:hc?.label,reason:hc?.score==null?'Skor internal belum dapat dihitung dari bukti yang tersedia.':'Skor internal dari Financial Health & Risk; bukan peringkat resmi.',href:'/finance?m=risk&risk=health'}};
 return {model,workflow,settings,onSettings,alertsConfig,segments:{category:sectionSegment('category'),product:sectionSegment('product'),customer:sectionSegment('customer')},loading:Boolean(enabled&&(plan.forecast?.loading||risk.health?.loading||cashState.loading||perf.performance?.loading))};
}

export function intelligenceExport(data,model,forecast,{from,to,business,branch}){
 const levels=[['descriptive','Aktual'],['diagnostic','Diagnosis'],['predictive','Perkiraan'],['prescriptive','Rekomendasi']];
 const notes=[
   'Angka aktual dari jurnal terposting. Proyeksi bukan transaksi dan tidak mengubah buku besar.',
   'Dampak indikatif tidak boleh dijumlahkan antar insight; beberapa temuan bisa berbagi transaksi sumber.',
   'Ketidakpastian yang ditampilkan merupakan batas model, bukan jaminan hasil.',
   'Benchmark industri belum dimuat apabila sumber pembanding belum terverifikasi.',
   ...Object.values(model?.coverage?.reasons??{}),
   ...(data?.notes??[]),
 ];
 const t=v=>typeof v==='string'?v:Array.isArray(v)?v.filter(x=>typeof x==='string').join('; '):'';
 return {title:'PRASARA Finance · Financial Intelligence',business,subtitle:from+' s.d. '+to+' · '+branch,period:from+' s.d. '+to+' · '+branch,sheets:[
   ...levels.map(([key,name])=>({name,cols:['Temuan','Penjelasan','Satuan','Nilai','Pembanding','Perubahan','Dampak IDR','Dasar','Sumber','Ketidakpastian','Tindakan'],
    types:['s','s','s','n','n','n','r','s','s','s','s'],
    rows:(model?.[key]??[]).map(x=>[x.title,t(x.summary??x.detail),x.unit??'',n(x.value),n(x.prior),n(x.delta),n(x.impact),t(x.formula),t(x.source),t(x.uncertainty??x.confidence),t(x.action)])})),
   {name:'Proyeksi Bukan Aktual',cols:['Periode','Pendapatan','Laba bersih','FCF','Status'],types:['s','r','r','r','s'],
    rows:(forecast?.rows??[]).map(r=>[r.month,n(r.revenue),n(r.net_profit??r.net_income??r.profit),n(r.fcf),'Proyeksi'])},
   {name:'Peta Kinerja',cols:['Perspektif','Indikator','Nilai','Target','Satuan','Sumber'],types:['s','s','n','n','s','s'],
    rows:(model?.scorecard?.perspectives??[]).flatMap(p=>p.items.map(x=>[p.label,x.label,n(x.value),n(x.target),x.unit,x.source]))},
   {name:'Catatan dan cakupan',cols:['Keterangan'],types:['s'],rows:notes.map(x=>[x])},
 ]};
}
