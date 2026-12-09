'use client';
import {useEffect,useMemo,useState} from 'react';
import {supabase} from '@/lib/supabase';
import {today,monthEnd} from '@/lib/format';
import {knownNumber} from '@/lib/finance-workspace.mjs';
import {budgetOverview,buildBudgetForecast,moveMonth} from '@/lib/finance-budgeting.mjs';

const SUMMARY=[
 ['revenue','Pendapatan','revenue','revenue'],
 ['opex','Biaya Operasional','opex','opex'],
 ['capex','CAPEX Terverifikasi','capex','capex'],
 ['other_cost','Biaya Nonoperasional','other_cost','other_cost'],
];
const n=knownNumber;
const kindMap={operasional:'opex',modal:'capex',non_operasional:'other_cost'};
function mapBudget(report,data,foundation,workflow,branch,from,to){
 const t=report?.totals??{};
 const raw=report?.months??[];
 const editable=!branch&&!report?.branch_id&&report?.advanced!==false;
 const actualComplete=(key)=>n(report?.coverage?.actual_months?.[key])===(report?.coverage?.selected_months??-1);
 const rows=SUMMARY.map(([key,label,kind,metric])=>({
   key,label,kind,metric,planned:n(t.budget?.[key]),actual:actualComplete(key)?n(t.actual?.[key]):null,reconciled:n(t.variance?.[key])!=null,
 }));
 const groups=(report?.groups??[]).map(g=>({
  key:g.key,label:g.label,kind:kindMap[g.kind]??g.kind,metric:g.key,planned:n(g.budget),actual:n(g.actual),
  reconciled:n(g.variance)!=null,coverage:g.coverage,category_id:g.category_id
 }));
 const normalized=budgetOverview(rows,data,foundation);
 const history=raw.map(m=>({month:m.month,from:m.from,to:m.to,full_month:m.full_month,
   rows:budgetOverview(SUMMARY.map(([key,label,kind,metric])=>({key,label,kind,metric,planned:m.budget?.[key],actual:m.actual?.[key],reconciled:n(m.variance?.[key])!=null}))).rows,
   approved:m.approved_monthly,configured:m.configured_monthly,workflow:m.workflow
 }));
 const latest=raw.at(-1),month=(to??'').slice(0,7);
 const native=editable?{...(latest?.workflow??{}),...workflow,href:'/anggaran?bulan='+month+'&tab=rencana'}:null;
 const approved=raw.length===1?latest?.approved_monthly:null;
 const planValues=approved&&Object.values(approved).some(v=>v!=null)?approved:t.budget??{};
 const configured=raw.length===1?latest?.configured_monthly:null;
 const singleDraft=configured&&Object.values(configured).some(v=>v!=null)&&!Object.values(planValues).some(v=>v!=null);
 const amounts=singleDraft?configured:planValues;
 const planRows=rows.map(r=>({...r,planned:n(amounts[r.key])}));
 const expenseKeys=['opex','other_cost'];
 const complete=expenseKeys.every(k=>n(amounts[k])!=null);
 return {rows:normalized.rows,planRows,draftPlan:singleDraft,groups:budgetOverview(groups).rows,history,workflow:native,
  totals:{revenue:n(amounts.revenue),expenses:complete?expenseKeys.reduce((s,k)=>s+Number(amounts[k]),0):null,
    profit:null,opex:n(amounts.opex),capex:n(amounts.capex),budget:t.budget,actual:t.actual,variance:t.variance},
  coverage:{...report?.coverage,note:report?.coverage?.note??(branch?
    'Anggaran native hanya setingkat bisnis. Cabang menampilkan aktual teratribusi tanpa anggaran rekaan.':
    raw.some(x=>x.full_observed===false)?'Realisasi periode parsial tidak dibandingkan dengan anggaran sebulan penuh. Buka Rencana untuk melihat angka bulan penuh.':
    'Selisih hanya dihitung atas anggaran disetujui dengan periode dan sumber aktual yang sepadan.')},
  insights:normalized.insights};
}
export function useBudgetPlanning({enabled,kosId,from,to,branch,revision,data}){
 const [loaded,setLoaded]=useState(null),[retry,setRetry]=useState(0),[edit,setEdit]=useState(null),
  [scenario,setScenario]=useState('moderate'),[horizon,setHorizon]=useState(3);
 const scope=[kosId,branch,from,to,revision,retry].join(':');
 const dateNow=today(),selection=to?.slice(0,7),monthNow=dateNow.slice(0,7);
 const start=moveMonth(selection,1),exact=Boolean(selection&&to===monthEnd(selection)&&to<dateNow);
 const anchor=(exact?start:selection)>monthNow?monthNow:(exact?start:selection);
 const assumptions=edit?.key===scope?edit.value:{};
 useEffect(()=>{
  if(!enabled||!from||!to||!anchor)return;
  let active=true;
  const args={p_kos:kosId,p_from:from,p_to:to,p_branch:branch||null};
  const plan=supabase.rpc('finance_budget_planning',args);
  const history=data?.advanced?supabase.rpc('finance_budget_forecast_history',{p_kos:kosId,p_before_month:anchor+'-01',p_branch:branch||null,p_months:24}):null;
  const due=data?.advanced&&to===dateNow?supabase.rpc('finance_cash_commitments',{p_kos:kosId,p_as_of:to,p_branch:branch||null}):null;
  const balance=data?.advanced&&exact?supabase.rpc('finance_working_capital',args):null;
  const workflow=!branch?supabase.rpc('finance_budget_workflow',{p_kos:kosId,p_month:selection+'-01'}):null;
  Promise.allSettled([plan,history,due,balance,workflow]).then(a=>{
   if(!active)return;
   const read=i=>a[i].status==='fulfilled'&&!a[i].value?.error?a[i].value?.data:null;
   const r=read(0),h=read(1),w=read(4);
   const fallback=(data?.series??[]).filter(x=>x.month?.slice(0,7)<anchor);
   setLoaded({scope,report:r,history:h?.rows??fallback,commitments:read(2),balance:read(3),workflow:w,
    error:r?null:'Anggaran dan realisasi belum dapat dimuat. Coba lagi.',
    historyError:!h&&data?.advanced?'Riwayat panjang belum tersedia; proyeksi memakai bulan yang dapat diverifikasi.':null});
  });
  return()=>{active=false};
 },[enabled,kosId,from,to,branch,scope,anchor,exact,selection,dateNow,data]);
 const v=loaded?.scope===scope?loaded:null;
 const opening=v?.balance?.balances?.closing;
 const forecast=useMemo(()=>({...buildBudgetForecast({history:v?.history??[],anchor,start,assumptions,scenario,horizon,
   currentCash:exact?n(data?.current?.cash):null,workingCapital:exact?n(v?.balance?.metrics?.working_capital):null,
   receivables:exact?n(opening?.trade_ar):null,commitments:v?.commitments??null}),
   loading:enabled&&!v,historyError:v?.historyError,
 }),[v,anchor,start,assumptions,scenario,horizon,exact,data?.current?.cash,opening?.trade_ar,enabled]);
 const budget={...mapBudget(v?.report,data,forecast,v?.workflow,branch,from,to),loading:enabled&&!v,error:v?.error,onRetry:()=>setRetry(x=>x+1)};
 return {budget,forecast,assumptions,onAssumptions:value=>setEdit({key:scope,value}),scenario,onScenario:setScenario,horizon,onHorizon:setHorizon};
}

