'use client';
import {useEffect,useMemo,useState} from 'react';
import {supabase} from '@/lib/supabase';
import {today} from '@/lib/format';
import {buildRiskHealth,DEFAULT_HEALTH_CONFIG,normalizeHealthConfig,riskPriority,stressRisk} from '@/lib/finance-risk.mjs';
import {knownNumber} from '@/lib/finance-workspace.mjs';
const rdate=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d);
const terms=(e,b)=>({
 ...e,coverage:{...e?.coverage,customer_complete:e?.coverage?.customer_complete??e?.concentration?.customer?.complete??(
   knownNumber(e?.concentration?.customer?.share)!=null&&knownNumber(e?.concentration?.customer?.unknown)===0&&e?.concentration?.customer?.unknown_identities!==true)},
 metrics:{
  financing_debt:e?.debt?.financing_balance??b?.closing?.debt,
  dscr:e?.debt?.dscr??null,customer_concentration:e?.concentration?.customer?.share??null,
  supplier_concentration:e?.concentration?.supplier?.share??null,slow_inventory:e?.inventory?.inactive_value??null,
 },
 reasons:{...e?.reasons,
   dscr:e?.debt?.reason,
   customer_concentration:e?.concentration?.customer?.reason,
   supplier_concentration:e?.concentration?.supplier?.reason,slow_inventory:e?.inventory?.reason},
});
export function useHealthRisk({enabled,kosId,branch,from,to,revision,data}){
 const [records,setRecords]=useState(null),[raw,setRaw]=useState(null),[readSeq,reload]=useState(0);
 const [profile,setProfile]=useState(null),[assumptions,setAssumptions]=useState(null);
 const dateNow=today(),request=[kosId,branch,from,to,revision].join(':');
 const configKey='prasara:internal-health-v1:'+kosId+':'+(branch||'business');
 const config=profile?.key===configKey?profile.value:DEFAULT_HEALTH_CONFIG;
 const stressKey=[kosId,branch,from,to].join(':');
 const stress=assumptions?.key===stressKey?assumptions.value:{};
 useEffect(()=>{
   if(!enabled)return;
   try{
    const saved=JSON.parse(localStorage.getItem(configKey)||'null');
    const result=saved&&normalizeHealthConfig(saved);
    if(result&&!result.errors.length)setProfile({key:configKey,value:result.config});
   }catch{}
 },[enabled,configKey]);
 const onConfig=value=>{
  const r=normalizeHealthConfig(value);
  setProfile({key:configKey,value:r.errors.length?value:r.config});
  if(!r.errors.length)try{localStorage.setItem(configKey,JSON.stringify(r.config));}catch{}
  return r;
 };
 const stopped=enabled&&(!rdate(from)||!rdate(to));
 useEffect(()=>{
  if(!enabled||stopped)return;
  let keep=true;const scope={p_kos:kosId,p_from:from,p_to:to,p_branch:branch||null};
  const commit=data?.advanced&&to===dateNow?supabase.rpc('finance_cash_commitments',{p_kos:kosId,p_branch:branch||null,p_as_of:to}):null;
  const finance=data?.advanced===true;
  Promise.allSettled([
   finance?supabase.rpc('finance_working_capital',scope):null,
   commit,
   supabase.rpc('finance_accounting_diagnostics',scope),
   finance?supabase.rpc('finance_risk_evidence',scope):null,
   finance?supabase.rpc('finance_performance_balances',scope):null,
   finance?supabase.rpc('finance_budget_planning',scope):null,
  ]).then(a=>{
   if(!keep)return;const v=i=>a[i].status==='fulfilled'&&!a[i].value?.error?a[i].value?.data:null;
   setRaw({request,working:v(0),aging:v(1),diagnostics:v(2),evidence:terms(v(3),v(4)),budget:v(5)});
  });
  return()=>{keep=false};
 },[enabled,stopped,kosId,branch,from,to,dateNow,request,data?.advanced]);
 const regScope=[kosId,branch,readSeq].join(':');
 useEffect(()=>{
  if(!enabled)return;
  let keep=true;
  supabase.rpc('finance_risk_register',{p_kos:kosId,p_branch:branch||null}).then(({data,error})=>{
   if(keep)setRecords({regScope,data,error:error?.message??null});
  }).catch(()=>{if(keep)setRecords({regScope,error:'Daftar risiko belum dapat dimuat.'})});
  return()=>{keep=false};
 },[enabled,kosId,branch,regScope]);
 const rawValue=raw?.request===request?raw:null;
 const regData=records?.regScope===regScope?records?.data:null;
 const list=(regData?.risks??[]).map(r=>({...r,owner_id:r.owner_user,owner_name:r.owner_label,
  history:r.history??r.log??r.events??r.logs??[],priority:riskPriority(r.likelihood,r.impact).priority,priorityLabel:riskPriority(r.likelihood,r.impact).label}));
 const amountHealth=useMemo(()=>({...buildRiskHealth({data,...(rawValue??{}),config,from,to}),loading:enabled&&!rawValue,
  diagnostics:rawValue?.diagnostics??null,asOf:rawValue?.aging?.as_of??null}),[data,rawValue,config,from,to,enabled]);
 const results=useMemo(()=>stressRisk({data,health:amountHealth,stress,from,to}),[data,amountHealth,stress,from,to]);
 const health=results.active&&knownNumber(results.cash)<0?{...amountHealth,warnings:[...amountHealth.warnings,{
   key:'stress_cash_shortfall',title:'Saldo kas negatif dalam uji ketahanan',detail:'Ini berasal dari asumsi skenario. Uji ulang penjualan, biaya, dan keterlambatan pembayaran atau siapkan cadangan.',impact:-results.cash,severity:'high',href:'/finance?m=risk&risk=resilience',basis:'projected',
 }]}:amountHealth;
 const write=async(key,args)=>{
   if(!regData?.manager)throw Error('Akses pengelola risiko diperlukan.');
   const {data,error}=await supabase.rpc(key,args);
   if(error)throw Error(error.message||'Perubahan belum disimpan.');
   reload(x=>x+1);return data;
 };
 const ownerKeys=['title','description','category','likelihood','impact','owner_user','due_date','mitigation','strategy','review_days','status','source','res_likelihood','res_impact','effectiveness','followup_code'];
 const register={rows:list,members:regData?.members??[],manager:regData?.manager===true,active:regData?.aktif===true,scope:regData?.branch_id??branch??null,
  loading:enabled&&records?.regScope!==regScope,error:records?.regScope===regScope?records?.error:null,href:'/risiko',onReload:()=>reload(x=>x+1),
  onSave:(id,p={})=>{
   const r=list.find(x=>x.id===id)??{};
   const v={...r,...p};
   if(Object.hasOwn(p,'owner_id'))v.owner_user=p.owner_id;
   const payload=Object.fromEntries(ownerKeys.filter(k=>Object.hasOwn(v,k)).map(k=>[k,v[k]]));
   return write('finance_risk_save',{p_kos:kosId,p_branch:branch||null,p_id:id||null,p:payload});
  },
  onReview:(id,p={})=>write('risk_review',{p_kos:kosId,p_id:id,p_likelihood:Number(p.likelihood),p_impact:Number(p.impact),p_note:p.note??''}),
  onProgress:(id,status,note)=>write('risk_progress',{p_kos:kosId,p_id:id,p_status:status,p_note:note??''}),
 };
 return {health,register,config,onConfig,stress,onStress:value=>setAssumptions({key:stressKey,value:{...value,__run:true}}),results};
}

