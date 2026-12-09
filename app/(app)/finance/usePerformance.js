'use client';
import {useEffect,useMemo,useState} from 'react';
import {supabase} from '@/lib/supabase';
import {today} from '@/lib/format';
import {knownNumber} from '@/lib/finance-workspace.mjs';
import {buildPerformance,periodShift} from '@/lib/finance-performance.mjs';
const SIZE=25;
const byView={products:['product','category','service','unit'],customers:['customer','segment','tier'],ranking:['product','category','customer','branch','tier','segment','service','unit']};
const unsupported={
 service:'Pendapatan dan HPP layanan belum teratribusi melalui sumber jurnal yang sama. Pilih bisnis layanan lewat filter Unit bisnis.',
 unit:'Unit bisnis di bagian atas memakai pembukuan terpisah. Pilih unitnya untuk melihat kinerja tanpa mencampur data antar bisnis.',
};
const initialComparison={};
const n=knownNumber;
export function usePerformance({enabled,kosId,from,to,branch,period,revision,view,data}){
 const [loaded,setLoaded]=useState(null),[selection,setSelection]=useState(null),[table,setTable]=useState(null);
 const [query,setQuery]=useState(null),[config,setConfig]=useState(null),[rule,setRule]=useState(null);
 const scope=[kosId,from,to,branch,revision].join(':');
 const args=useMemo(()=>({p_kos:kosId,p_from:from,p_to:to,p_branch:branch||null}),[kosId,from,to,branch]);
 const parameters=config?.scope===scope?config.values:{};
 const allocation=rule?.scope===scope?rule.value:'direct';
 const advanced=data?.advanced===true;
 useEffect(()=>{
   if(!enabled||!advanced)return;
   let keep=true;
   const monthly=period==='month',prior=data?.prior;
   const past=q=>!q?Promise.resolve(null):prior?.from===q.from&&prior?.to===q.to?Promise.resolve({data:{current:prior}}):supabase.rpc('finance_workspace_overview',{...args,p_from:q.from,p_to:q.to,p_compare_mode:'elapsed'});
   const m=periodShift(from,to,-1,{monthly,today:today()}),y=periodShift(from,to,-12,{monthly,today:today()});
   const bounds=supabase.rpc('finance_performance_balances',args);
   Promise.allSettled([bounds,past(m),past(y)]).then(results=>{
     if(!keep)return;
     const val=i=>results[i].status==='fulfilled'&&!results[i].value?.error?results[i].value?.data:null;
     const accept=(res,range)=>res?.current&&res.current.from===range?.from&&res.current.to===range?.to?res.current:null;
     setLoaded({scope,balances:val(0),mom:accept(val(1),m),yoy:accept(val(2),y),
        available:{mom:m,yoy:y},error:!val(0)?'Saldo aset dan persediaan belum dapat diverifikasi untuk cakupan ini.':null});
   });
   return()=>{keep=false};
 },[enabled,advanced,args,scope,period,from,to,data?.prior]);
 const active=loaded?.scope===scope?loaded:initialComparison;
 const performance=useMemo(()=>({...buildPerformance({data,...active,parameters,from,to}),
   balanceError:active.error,recordedCosts:active.balances?.costs,loading:enabled&&advanced&&loaded?.scope!==scope,
 }),[data,active,parameters,from,to,enabled,advanced,loaded?.scope,scope]);
 const valid=byView[view]??[];
 const dimension=selection?.view===view&&valid.includes(selection.value)?selection.value:valid[0];
 const key=scope+':'+dimension;
 const offset=query?.key===key?query.offset:0;
 const retry=query?.key===key?query.retry??0:0;
 useEffect(()=>{
   if(!enabled||!dimension||unsupported[dimension]||!advanced)return;
   let keep=true;
   supabase.rpc('finance_sales_profitability',{...args,p_dimension:dimension,p_limit:SIZE,p_offset:offset}).then(({data:d,error})=>{
     if(!keep)return;
     if(error||!d){setTable(prev=>({key,offset,retry,error:'Rincian kinerja belum dapat dimuat.',rows:prev?.key===key?prev.rows:[]}));return;}
     const rows=(d.rows??[]).map(r=>({...r,dimension,gross_margin:n(r.gross_margin),share:n(r.share)}));
     setTable(prev=>({...d,key,offset,retry,rows:offset>0&&prev?.key===key?[...prev.rows,...rows.filter(r=>!prev.rows.some(p=>p.key===r.key))]:rows}));
   }).catch(()=>{if(keep)setTable({key,offset,retry,error:'Rincian kinerja belum dapat dimuat.',rows:[]})});
   return()=>{keep=false};
 },[args,enabled,dimension,advanced,key,offset,retry]);
 const result=table?.key===key?table:null;
 const basis=allocation==='revenue'?'revenue':allocation==='gross'?'gross_profit':null;
 const totalBasis=basis?n(result?.totals?.[basis]):null;
 const complete=result?.coverage?.allocation_eligible===true;
 const pool=n(performance.metrics.opex);
 const rows=(result?.rows??[]).map(r=>{
   const amount=basis?n(r[basis]):null,value=n(r.gross_profit);
   const allocated=complete&&totalBasis>0&&amount!=null&&amount>=0&&pool!=null&&pool>=0&&value!=null?pool*amount/totalBasis:null;
   return {...r,allocated_opex:allocated,scenario_profit:allocated==null?null:value-allocated};
 });
 const segments={...result,rows,dimension,allocation,allocationUnavailable:Boolean(basis&&!complete),
   loading:Boolean(enabled&&advanced&&dimension&&!unsupported[dimension]&&(result?.offset!==offset||result?.retry!==retry)),
   error:unsupported[dimension]??(dimension&&!advanced?'Rincian ini memerlukan akses Laporan Lanjutan.':result?.error),
   onDimension:value=>{if(valid.includes(value))setSelection({view,value});},
   onAllocate:value=>{if(['direct','revenue','gross'].includes(value))setRule({scope,value})},
   onMore:()=>{if(result?.next_offset!=null||result?.error)setQuery({key,offset:result?.error?offset:result.next_offset,retry:result?.error?retry+1:0})}};
 return {performance,segments,parameters,onParameters:values=>setConfig({scope,values}),targets:data?.budget??[]};
}

