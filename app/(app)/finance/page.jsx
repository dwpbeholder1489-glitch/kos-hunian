'use client';
import { pushNavigationQuery, useNavigationState } from '@/components/NavigationBack';
import {useEffect,useMemo,useRef,useState} from 'react';
import Link from 'next/link';
import {useSearchParams} from 'next/navigation';
import {useKos} from '@/components/KosProvider';
import {Loading,Sheet,toast} from '@/components/ui';
import NavIcon from '@/components/NavIcon';
import {supabase} from '@/lib/supabase';
import {canArea,pathAllowed} from '@/lib/business';
import {bulan,monthEnd,reportMonth,today,tgl} from '@/lib/format';
import {SRC,srcHref} from '@/lib/journalSource';
import {FINANCE_SECTIONS,FINANCE_METRICS,METRIC_RATIO_KEYS,deriveFinance,knownNumber,budgetRows,buildFinanceIntelligence,formatFinanceNumber,financeExport} from '@/lib/finance-workspace.mjs';
import {FinanceOverview} from './FinanceOverview';
import {FinanceSections} from './FinanceSections';
import {useRouter} from 'next/navigation';
import {FinanceIntelligence} from './FinanceIntelligence';
import {useIntelligence,intelligenceExport} from './useIntelligence';
import {FinanceHealthRisk} from './FinanceHealthRisk';
import {useHealthRisk} from './useHealthRisk';
import {RISK_VIEWS,RISK_METRICS,formatRiskMetric,financeRiskExport} from '@/lib/finance-risk.mjs';
import {FinancePerformance} from './FinancePerformance';
import {FinanceBudgetPlanning} from './FinanceBudgetPlanning';
import {useBudgetPlanning} from './useBudgetPlanning';
import {BUDGET_VIEWS,budgetingExport} from '@/lib/finance-budgeting.mjs';
import {usePerformance} from './usePerformance';
import {PERFORMANCE_VIEWS,PERFORMANCE_METRICS,formatPerformance,performanceExport} from '@/lib/finance-performance.mjs';
import {CASH_VIEWS,FinanceCashCapital,useCashCapital} from './FinanceCashCapital';
import {CAPITAL_GROUPS,CAPITAL_INPUTS,CAPITAL_METRICS,capitalDetailValue,capitalExport,capitalMetric,projectedCash} from '@/lib/finance-capital.mjs';
import {ACCOUNTING_VIEWS,FinanceAccountingCenter} from './FinanceAccountingCenter';
import {accountingExport,collectAccounting} from '@/lib/finance-accounting.mjs';
import {FinanceStatementsViews} from './FinanceStatementsViews';
import {FinanceStatementHub,useStatementReview} from './FinanceStatementHub';
import {STATEMENT_VIEWS,statementDerived,statementExport} from '@/lib/finance-statements.mjs';
import {FinanceOverviewViews} from './FinanceOverviewViews';
import {FinanceRevenue} from './FinanceRevenue';
import {FinanceFollowUps} from './FinanceFollowUps';
import {financePeriod,FINANCE_PERIODS} from '@/lib/finance-overview-period.mjs';
import styles from './finance.module.css';

const shortcut='journal';
const OVERVIEW_VIEWS=[
  ['dashboard','Dashboard Kinerja'],['summary','Ringkasan Keuangan'],['cash','Arus Kas'],
  ['quality','Kualitas Laba'],['ratios','Rasio Keuangan'],['compare','Perbandingan Kinerja'],
  ['revenue','Detail Pendapatan'],['followup','Tindak Lanjut'],
];
const intelligenceViews=new Set(['home','executive','deep','prediction','opportunities','recommendations','benchmark','scorecard','alerts','reports']);
const isOverviewView=value=>OVERVIEW_VIEWS.some(([k])=>k===value);
const isStatementView=value=>value==='home'||STATEMENT_VIEWS.some(([k])=>k===value);
const stmtSpecial=new Set(['noncurrent_assets','noncurrent_liabilities','opening_cash','opening_cash_entries']);
const SOURCE_METRICS=new Set('journal revenue gross_profit net_income ebit ebitda cogs operating_expense other_income other_expense depreciation amortization interest tax operating_profit cash assets opening_assets liabilities equity current_assets current_liabilities working_capital operating_cash capex fcf investing_cash financing_cash cash_in cash_out'.split(' '));
const SOURCE_COMPONENTS={net_cash_change:['operating_cash','investing_cash','financing_cash'],operating_margin:['operating_profit','revenue'],
  roa:['net_income','opening_assets','assets'],roe:['net_income','opening_equity','equity'],asset_turnover:['revenue','opening_assets','assets'],
  opex_ratio:['operating_expense','revenue'],cash_ratio:['cash','current_liabilities'],cash_conversion:['operating_cash','net_income'],
  debt_to_equity:['liabilities','equity'],gross_margin:['gross_profit','revenue'],ebitda_margin:['ebitda','revenue'],net_margin:['net_income','revenue'],current_ratio:['current_assets','current_liabilities'],debt_to_assets:['liabilities','assets'],pretax_income:['net_income','tax'],opening_equity:['equity']};
const noteList=(value)=>value&&typeof value==='object'?Object.values(value).filter(x=>typeof x==='string'):[];
const pageSize=25;
const rangeName=(a,b)=>{
  if(!a||!b)return 'Periode pembanding';
  const ym=b.slice(0,7);
  if(a===b)return tgl(b);
  if(a.slice(0,7)!==ym)return tgl(a)+' – '+tgl(b);
  if(a===ym+'-01'&&b===monthEnd(ym))return bulan(ym);
  return Number(a.slice(8,10))+'–'+tgl(b);
};
const budgetsOf=(x)=>budgetRows(x);
const sourceHref=(row,kos)=>{
  const sourceId=row.source_id;
  if(!sourceId || !/^[0-9a-f-]{36}$/i.test(sourceId))return null;
  const path=srcHref(row.source_type,sourceId,kos.business_type!=='properti');
  return path && pathAllowed(kos,path.split('?')[0]) ? path : null;
};
export default function FinancePage(){
  const {kos,kosId,list,pickKos,ver,user}=useKos();
  const search=useSearchParams();
  if(!kos||!kosId)return <Loading/>;
  if(!pathAllowed(kos,'/finance'))return <div className="empty"><h2>Keuangan tidak tersedia</h2><p>Hubungi pemilik bisnis untuk akses Pembukuan.</p></div>;
  return <FinanceWorkspace key={kosId} {...{kos,kosId,list,pickKos,ver}} initial={search.get('m')} initialMonth={search.get('bulan')} initialView={search.get('view')} initialStatement={search.get('report')} initialAccounting={search.get('accounting')} initialLedgerCode={search.get('account')} initialCapital={search.get('capital')} initialPerformance={search.get('performance')} initialBudget={search.get('budget')} initialRisk={search.get('risk')} initialIntelligence={search.get('intelligence')} userId={user?.id}/>;
}
function FinanceWorkspace({kos,kosId,list,pickKos,ver,initial,initialMonth,initialView,initialStatement,initialAccounting,initialLedgerCode,initialCapital,initialPerformance,initialBudget,initialRisk,initialIntelligence,userId}){
  const router=useRouter();
  const section=FINANCE_SECTIONS.some(([k])=>k===initial)?initial:'overview';
  const [month,setMonth]=useNavigationState('finance.month', ()=>reportMonth(initialMonth), { carry:true });
  const [period,setPeriod]=useNavigationState('finance.period', 'month', { carry:true });
  const intelligenceView=intelligenceViews.has(initialIntelligence)?initialIntelligence:'home';
  const riskView=RISK_VIEWS.some(([k])=>k===initialRisk)?initialRisk:'home';
  const budgetView=BUDGET_VIEWS.some(([k])=>k===initialBudget)?initialBudget:'home';
  const performanceView=PERFORMANCE_VIEWS.some(([k])=>k===initialPerformance)?initialPerformance:'home';
  const capitalView=CASH_VIEWS.some(([k])=>k===initialCapital)?initialCapital:'home';
  const accountingView=ACCOUNTING_VIEWS.some(([k])=>k===initialAccounting)||['core','workflow','inventory','subledger','tax'].includes(initialAccounting)?initialAccounting:'home';
  const statementView=isStatementView(initialStatement)?initialStatement:'home';
  const [share,setShare]=useState(null);
  const statementFocus=useRef(null);
  const view=isOverviewView(initialView)?initialView:'dashboard';
  const [anchor,setAnchor]=useNavigationState('finance.anchor', today, { carry:true });
  const [customFrom,setCustomFrom]=useNavigationState('finance.customFrom', ()=>today().slice(0,7)+'-01', { carry:true });
  const [customTo,setCustomTo]=useNavigationState('finance.customTo', today, { carry:true });
  const loc=kos.locs??{};
  const [savedBranch,setSavedBranch]=useNavigationState('finance.savedBranch', '', { carry:true });
  const branch=loc.locked?(loc.current??''):savedBranch;
  const dateNow=today();
  const upperMonth=dateNow.slice(0,7);
  const {from,to,compareMode,ym:effectiveMonth,error:rangeError}=financePeriod({
    mode:period,month,date:anchor,customFrom,customTo,today:dateNow,
  });
  const datePicker=period==='day'||period==='week';
  const [loadKey,setLoadKey]=useState(0);
  const [state,setState]=useState(null);
  const [detail,setDetail]=useState(null);
  const [busy,setBusy]=useState('');
  const exportLock=useRef(false);
  const focus=useRef(null);
  const isIntel=section==='intelligence';
  const legacyBudget=section!=='budget'&&!isIntel;
  const requestKey=[kosId,branch,period,from,to,compareMode,ver,loadKey,legacyBudget].join(':');
  useEffect(()=>{
    let active=true;
    if(rangeError||loc.locked&&!branch)return;
    const request=supabase.rpc('finance_workspace_overview',{p_kos:kosId,p_from:from,p_to:to,p_branch:branch||null,p_compare_mode:compareMode});
    request.then(async r=>{
      // Do not even request all-business budgets when the server narrowed the scope.
      const b=legacyBudget&&!r.error&&r.data?.current&&!r.data.branch_id&&!branch&&period==='month'
        ? await supabase.rpc('budget_summary',{p_kos:kosId,p_month:from}) : null;
      if(!active)return;
      if(r.error || !r.data?.current)return setState({key:requestKey,error:r.error||{message:'Jawaban laporan tidak lengkap.'}});
      const x=r.data;
      const wrap=(value)=>{
        const m=statementDerived(deriveFinance(value||{}));
        return {...m,pretax_income:knownNumber(m.net_income)!=null&&knownNumber(m.tax)!=null?Number(m.net_income)+Number(m.tax):null};
      };
      const series=(x.series??[]).map(row=>({...wrap(row),month:row.month??row.from}));
      const current=wrap(x.current),prior=wrap(x.prior);
      const notes=[
        'Angka bersumber dari jurnal terposting, bukan data simulasi. Tanda — berarti angka belum dapat ditentukan atau tidak tersedia untuk akses dan cakupan ini.',
        ...(x.branch_id?['Filter cabang hanya memakai jurnal yang bisa ditelusuri ke cabang; jangan bandingkan dengan total perusahaan tanpa menyelaraskan cakupan.']:[]),
        ...(x.advanced===false?['Pengelompokan arus kas lanjutan mengikuti akses laporan serta paket bisnis.']:[]),
        ...(b?.error?['Anggaran tidak tersedia untuk akses atau periode ini.']:[]),
        ...noteList(x.notes),
      ];
      const before=new Date(from+'T00:00:00Z');before.setUTCDate(before.getUTCDate()-1);
      const openingEnd=before.toISOString().slice(0,10);
      const opening=knownNumber(current.opening_equity)??(prior.to===openingEnd?knownNumber(prior.equity):null);
      const equityMoves=x.equityMovements??(opening!=null&&knownNumber(current.equity)!=null&&knownNumber(current.net_income)!=null?[
        {key:'opening_equity',label:'Ekuitas pembukaan',amount:opening},
        {key:'net_income',label:'Laba bersih periode',amount:Number(current.net_income)},
        {key:'equity',label:'Perubahan ekuitas selain laba (selisih jurnal)',amount:Math.round((Number(current.equity)-opening-Number(current.net_income))*100)/100},
        {key:'equity',label:'Ekuitas penutupan',amount:Number(current.equity)},
      ]:[]);
      if(equityMoves.length)notes.push('Ringkasan ekuitas dihitung dari saldo jurnal. Buka rincian akun untuk menjelaskan perubahan selain laba.');
      const reportBudgets=budgetsOf(b?.data);
      const priorFrom=x.prior_from??x.comparison?.from??prior.from,priorTo=x.prior_to??x.comparison?.to??prior.to;
      const unitMonth=period==='month'?effectiveMonth:null;
      setState({key:requestKey,data:{...x,current,prior,series,
        budget:reportBudgets,month:effectiveMonth,period:unitMonth,prior_period:period==='month'?priorTo?.slice(0,7):null,
        periodTitle:period==='month'?bulan(effectiveMonth):tgl(from)+' – '+tgl(to),priorTitle:priorFrom&&priorTo?rangeName(priorFrom,priorTo):null,
        notes,equityMovements:equityMoves,closedMonths:series.filter(row=>row.closed===true).map(row=>({...row,month:row.month?.slice(0,7)})),
      }});
    }).catch(()=>{if(active)setState({key:requestKey,error:{message:'Tidak dapat terhubung ke PRASARA.'}})});
    return()=>{active=false;};
  },[requestKey,kosId,branch,from,to,period,effectiveMonth,loc.locked,rangeError,compareMode,legacyBudget]);
  const data=state?.key===requestKey?state.data:null;
  const error=state?.key===requestKey?state.error:null;
  const model=useMemo(()=>buildFinanceIntelligence(data?.current,data?.prior,data?.budget),[data]);
  const activeName=FINANCE_SECTIONS.find(([k])=>k===section)?.[1]??'Financial Overview';
  const appliedBranch=data?.branch_id??branch;
  const branchLabel=loc.list?.find(x=>x.id===appliedBranch)?.name??(appliedBranch?'Cabang aktif':'Semua cabang');
  const cashState=useCashCapital({enabled:(section==='cash'||isIntel)&&Boolean(data),kosId,from,to,branch:appliedBranch,priorFrom:data?.prior?.from,priorTo:data?.prior?.to,revision:requestKey});
  const risk=useHealthRisk({enabled:(section==='risk'||isIntel)&&Boolean(data),data,kosId,branch:appliedBranch,from,to,revision:requestKey});
  const plan=useBudgetPlanning({enabled:(section==='budget'||isIntel)&&Boolean(data),data,kosId,branch:appliedBranch,from,to,revision:requestKey});
  const perf=usePerformance({enabled:(section==='performance'||isIntel)&&Boolean(data),data,view:isIntel?null:performanceView,kosId,branch:appliedBranch,from,to,period,revision:requestKey});
  const intelligence=useIntelligence({enabled:isIntel&&Boolean(data),data,kos,kosId,userId,branch:appliedBranch,from,to,compareMode,revision:requestKey,cashState,plan,risk,perf,view:intelligenceView});
  const openIntelligence=k=>{
    if(!intelligenceViews.has(k))return;pushNavigationQuery({m:'intelligence',intelligence:k});setDetail(null);
    requestAnimationFrame(()=>focus.current?.scrollIntoView({block:'start',behavior:'instant'}));
  };
  const intelligenceNavigate=href=>{
    if(typeof href!=='string'||!/^\/(?!\/)[a-z-]+(?:\/[a-z-]+)*(?:[?][a-z0-9_%=&-]*)?$/i.test(href))return;
    const path=href.split('?')[0];
    if(pathAllowed(kos,path)||path==='/tindak-lanjut/keuangan'&&pathAllowed(kos,'/tindak-lanjut'))router.push(href);
  };
  const openPerformance=k=>{if(PERFORMANCE_VIEWS.some(([key])=>key===k)){pushNavigationQuery({m:'performance',performance:k});setDetail(null);}};
  const reviewState=useStatementReview({enabled:section==='statements'&&Boolean(data),kosId,from,to,branch:appliedBranch,ver});
  const shareKey=[requestKey,reviewState.review?.fingerprint??'',reviewState.review?.status??''].join(':');
  useEffect(()=>()=>{if(share?.url)URL.revokeObjectURL(share.url);},[share?.url]);
  useEffect(()=>{setShare(current=>current?.key===shareKey?current:null);},[shareKey,section]);
  const openStatement=(key)=>{if(!isStatementView(key))return;pushNavigationQuery({m:'statements',report:key});setDetail(null);requestAnimationFrame(()=>statementFocus.current?.focus({preventScroll:true}));};
  const navigate=(s)=>{if(!FINANCE_SECTIONS.some(([key])=>key===s))return;pushNavigationQuery({m:s,view:null,report:null,accounting:null,account:null,capital:null,performance:null,budget:null,risk:null,intelligence:null});setDetail(null);requestAnimationFrame(()=>{focus.current?.scrollIntoView({block:'start'});focus.current?.focus({preventScroll:true});});};
  const viewFocus=useRef(null);
  const onView=(key)=>{if(!isOverviewView(key))return;pushNavigationQuery({m:'overview',view:key});setDetail(null);requestAnimationFrame(()=>{viewFocus.current?.scrollIntoView({block:'nearest'});viewFocus.current?.focus({preventScroll:true});});};
  const onDetail=(metric,trendDate,options)=>{
    if (!data) return;
    if(options?.daily||options?.range){
      const a=options.daily?trendDate:options.range.from,b=options.daily?trendDate:options.range.to;
      if(![a,b].every(d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d))||a<from||b>to||a>b)return;
      setDetail({metric,from:a,to:b,value:knownNumber(options.value),openKey:requestKey});return;
    }
    const pick=typeof trendDate==='string'?(data.series??[]).find(x=>(x.month??'').slice(0,7)===trendDate.slice(0,7)):null;
    const info=pick??data.current;
    const budgetRow=section==='budget'?(data.budget??[]).find(x=>x.key===metric):null;
    const individual=metric==='statement_account'&&typeof options?.account==='string'&&options.account.length>0&&options.account.length<=128&&['income','balance','flow_equity'].includes(options.scope);
    if(metric==='statement_account'&&!individual)return;
    const statementScope=individual?options.scope:stmtSpecial.has(metric)?metric:null;
    const cashRecon=reviewState.validation?.reconciliation?.cash;
    const statementValue=metric==='opening_cash'?cashRecon?.opening:metric==='opening_cash_entries'?cashRecon?.opening_entries:individual?options.value:undefined;
    const capGroup=section==='cash'?Object.hasOwn(CAPITAL_INPUTS,metric)?[metric]:CAPITAL_GROUPS[metric]:null;
    const point=pick&&capGroup&&['capital_trade_ar','capital_trade_ap'].includes(metric)?
      cashState.working?.series?.find(row=>row.month?.slice(0,7)===String(trendDate).slice(0,7)):null;
    const value=point?knownNumber(point[CAPITAL_INPUTS[metric][2]]):capGroup?capitalDetailValue(cashState.working,metric):statementValue??budgetRow?.actual??info?.[metric];
    setDetail({metric,from:point?.from??pick?.from??from,to:point?.to??pick?.to??to,value,budgetRow,openKey:requestKey,
      capitalGroup:capGroup,capitalReason:capGroup?cashState.working?.reasons?.[metric]:null,
      statementScope,account:individual?options.account:null,accountName:individual?options.accountName:null});
  };
  const riskDetail=(key,row)=>{
    if(!data||!Object.hasOwn(RISK_METRICS,key))return;
    const info=risk.health.evidence,records=key==='slow_inventory'?info?.inventory?.rows:null;
    const top=key==='customer_concentration'?info?.concentration?.customer?.top:key==='supplier_concentration'?info?.concentration?.supplier?.top:null;
    setDetail({metric:key,riskTrace:true,from,to,value:risk.health.metrics[key],riskReason:risk.health.reasons[key],
      riskRecords:Array.isArray(records)?records:null,riskTop:top,openKey:requestKey});
  };
  const budgetDetail=(key,row)=>{
    if(!data||typeof key!=='string')return;
    const when=typeof row==='string'?row:row?.month;
    const historical=key==='history_revenue'&&when&&plan.forecast.history.find(x=>x.month===String(when).slice(0,7));
    if(historical){
      setDetail({metric:'revenue',from:historical.month+'-01',to:monthEnd(historical.month),value:knownNumber(historical.revenue),openKey:requestKey});return;
    }
    const forecastRow=when&&plan.forecast.rows.find(x=>x.month===String(when).slice(0,7));
    if(forecastRow&&['forecast','forecast_revenue','forecast_net_profit','forecast_fcf','funding','revenue','net_profit','fcf','ebitda','working_capital','cash'].includes(key)){
      const pre=key.replace(/^forecast_/,'');
      const field=pre==='forecast'?'revenue':pre;
      const values={revenue:'Pendapatan Proyeksi',net_profit:'Laba Bersih Proyeksi',fcf:'Arus Kas Bebas Proyeksi',ebitda:'EBITDA Proyeksi',working_capital:'Modal Kerja Skenario',cash:'Saldo Kas Proyeksi',funding:'Kebutuhan Pendanaan Skenario'};
      setDetail({metric:key,forecast:true,value:forecastRow[field],from:forecastRow.month+'-01',to:monthEnd(forecastRow.month),title:values[field],openKey:requestKey});return;
    }
    const monthly=when&&plan.budget.history.find(m=>m.month?.slice(0,7)===String(when).slice(0,7));
    const matched=(monthly?.rows??[...plan.budget.rows,...plan.budget.groups]).find(x=>x.key===key||x.metric===key);
    if(!matched&&!['unverified_capex','revenue','opex','capex','other_cost'].includes(key))return;
    setDetail({metric:key,budgetTrace:true,budgetEntry:matched,from:monthly?.from??from,to:monthly?.to??to,
      value:knownNumber(matched?.actual),openKey:requestKey});
  };
  const performanceDetail=(metric,row)=>{
    if(!data)return;
    if(metric==='segment'){
      if(!row?.key||!row.dimension)return;
      setDetail({metric,segment:row,from,to,value:knownNumber(row.gross_profit),openKey:requestKey});return;
    }
    if(metric==='target'||metric==='target_revenue'||metric==='target_expense'){
      const rowKey=typeof row==='string'?row:row?.key??(metric==='target_expense'?'operating_expense':'revenue');
      const budgetRow=perf.targets.find(r=>r.key===rowKey);
      if(budgetRow)setDetail({metric:rowKey,from,to,value:budgetRow.actual,budgetRow,openKey:requestKey});
      return;
    }
    if(!Object.hasOwn(PERFORMANCE_METRICS,metric))return;
    const when=typeof row==='string'?row:row?.month;
    const trend=when&&perf.performance.trend.find(x=>x.month===when);
    const v=trend?.metrics??perf.performance.metrics;
    setDetail({metric,from:trend?.from??from,to:trend?.to??to,value:v[metric],performance:true,
      performanceBasis:perf.performance.basis[metric],performanceReason:trend?null:perf.performance.reasons[metric],openKey:requestKey});
  };
  const handleExport=async(format)=>{
    if(!data||exportLock.current||section==='statements'&&reviewState.loading||section==='cash'&&cashState.loading||section==='performance'&&perf.performance.loading||section==='budget'&&plan.budget.loading||section==='risk'&&(risk.health.loading||risk.register.loading)||isIntel&&intelligence.loading)return;
    exportLock.current=true;setBusy(format);
    try{
      const isStatement=section==='statements',isAccounting=section==='accounting',isCapital=section==='cash';
      let report;
      if(isAccounting){
        const args={p_kos:kosId,p_from:from,p_to:to,p_branch:appliedBranch||null};
        const page=(kind,offset)=>supabase.rpc('finance_accounting_read',{...args,p_view:kind,p_filter:kind==='trial'?'after':'all',p_offset:offset});
        const [journal,trial,diagnostics]=await Promise.all([collectAccounting(page,'journal'),
          data.advanced?collectAccounting(page,'trial'):null,supabase.rpc('finance_accounting_diagnostics',args)]);
        report=accountingExport({business:kos.name,branch:branchLabel,from,to,journal,trial,diagnostics:diagnostics.data});
      }else if(isCapital){
        const {working,aging}=cashState;
        report=capitalExport(data,{from,to,business:kos.name,branch:branchLabel,working,aging,projection:projectedCash(data.current.cash,to,aging)});
      }else if(section==='performance')report=performanceExport(perf.performance,data,perf.segments,perf.targets,{from,to},kos.name,branchLabel);
      else if(section==='budget')report=budgetingExport(plan.budget,plan.forecast,{from,to,business:kos.name,branch:branchLabel});
      else if(isIntel)report=intelligenceExport(data,intelligence.model,plan.forecast,{from,to,business:kos.name,branch:branchLabel});
      else if(section==='risk')report=financeRiskExport(risk.health,risk.register,risk.results,{from,to,business:kos.name,branch:branchLabel});
      else report=isStatement?statementExport(data,{from,to,business:kos.name,branch:branchLabel,review:reviewState.review,validation:reviewState.validation}):financeExport(data,{from,to},kos.name,branchLabel);
      const ext=format==='xlsx'?'xlsx':'pdf';
      const file=ext==='pdf'?await (await import('@/lib/pdfExport')).makePdf(report):(await import('@/lib/xlsx')).makeXlsx(report.sheets);
      const {error:limit}=await supabase.rpc('export_take',{p_kos:kosId,p_kind:(isStatement?'prasara_statements_':isAccounting?'prasara_accounting_':isCapital?'prasara_cash_capital_':section==='performance'?'prasara_performance_':section==='budget'?'prasara_budgeting_':section==='risk'?'prasara_finance_risk_':isIntel?'prasara_finance_intelligence_':'prasara_finance_')+ext});
      if(limit)throw limit;
      const name=(isStatement?'PRASARA-Statements-':isAccounting?'PRASARA-Accounting-':isCapital?'PRASARA-Cash-Capital-':section==='performance'?'PRASARA-Performance-':section==='budget'?'PRASARA-Budgeting-':section==='risk'?'PRASARA-Risk-':isIntel?'PRASARA-Intelligence-':'PRASARA-Finance-')+from+'_'+to+'.'+ext;
      if(format==='prepare')setShare({name,blob:file,url:URL.createObjectURL(file),key:shareKey});
      else (await import('@/lib/zip')).download(file,name);
    }catch(e){toast(e?.message||'Ekspor gagal. Coba kembali.');}finally{exportLock.current=false;setBusy('');}
  };
  return <div className={styles.workspace}>
    <aside className={styles.rail} aria-label="Submodul Finance">
      <div className={styles.railTitle}><NavIcon name="/pembukuan" size={24}/><div><b>Finance</b><small>Financial Management</small></div></div>
      {FINANCE_SECTIONS.map(([k,title,desc,icon])=><button key={k} className={styles.railItem} type="button" onClick={()=>navigate(k)} aria-current={section===k?'page':undefined}><NavIcon name={icon} size={20}/><span>{title}</span></button>)}
    </aside>
    <div className={styles.body}>
      <div className={styles.command}>
      <header className={styles.heading}>
        <span className={styles.heroTag}>PRASARA Finance</span>
        <div className={styles.export} role="group" aria-label="Ekspor laporan">
          <button type="button" onClick={()=>handleExport('pdf')} disabled={!data||Boolean(busy)||section==='statements'&&reviewState.loading||section==='cash'&&cashState.loading||section==='performance'&&perf.performance.loading||section==='budget'&&plan.budget.loading||section==='risk'&&(risk.health.loading||risk.register.loading)||isIntel&&intelligence.loading} aria-busy={busy==='pdf'}><NavIcon name="credit" size={16}/>PDF</button>
          <button type="button" onClick={()=>handleExport('xlsx')} disabled={!data||Boolean(busy)||section==='statements'&&reviewState.loading||section==='cash'&&cashState.loading||section==='performance'&&perf.performance.loading||section==='budget'&&plan.budget.loading||section==='risk'&&(risk.health.loading||risk.register.loading)||isIntel&&intelligence.loading} aria-busy={busy==='xlsx'}><svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M5 3h11l3 3v15H5zM16 3v4h3M9 11l6 6m0-6-6 6"/></svg>Excel</button>
        </div>
        <div className={styles.heroCopy}><h1 ref={focus} tabIndex={-1}>{section==='overview'?'Dashboard Keuangan':section==='accounting'?'Pembukuan Perusahaan':activeName}</h1><p>{section==='accounting'?'Jurnal, laporan, dan pengendalian periode dari satu sumber pembukuan.':'Ringkasan kinerja, kesehatan, dan arah keuangan bisnis Anda.'}</p></div>
        <div className={styles.heroArt} aria-hidden="true"/>
      </header>
      <div className={styles.filters} aria-label="Filter laporan">
        <label className={styles.business}><span>Unit bisnis</span><span className={styles.filterIcon}><NavIcon name="/layanan" size={18}/></span><select aria-label="Unit bisnis" value={kosId} onChange={e=>pickKos(e.target.value)}>
          {(list??[kos]).filter(x=>x.id===kosId||(!x.closed_at&&!x.suspended_at&&canArea(x,'finance')&&pathAllowed(x,'/finance'))).map(x=><option key={x.id} value={x.id}>{x.name}</option>)}
        </select></label>
        {period!=='custom'&&<label><span>{datePicker?(period==='week'?'Tanggal acuan':'Tanggal'):'Periode akhir'}</span><span className={styles.filterIcon}><NavIcon name="calendar" size={18}/></span>{datePicker?
          <input aria-label={period==='week'?'Tanggal acuan':'Tanggal'} type="date" min="1900-01-08" max={dateNow} value={anchor} onChange={e=>{if(e.target.value&&e.target.validity.valid){setAnchor(e.target.value);setDetail(null);}}}/>:
          <input aria-label="Periode akhir" type="month" min="1900-01" value={effectiveMonth??upperMonth} max={upperMonth} onChange={e=>{if(e.target.validity.valid&&e.target.value){setMonth(e.target.value);setDetail(null);}}}/>}
        </label>}
        <label><span>Rentang</span><span className={styles.filterIcon}><NavIcon name="/tutup-hari" size={18}/></span><select value={period} onChange={e=>{setPeriod(e.target.value);setDetail(null);}}>{FINANCE_PERIODS.map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>
        {(loc.list?.length>0||loc.locked)&&<label><span>Cabang</span><span className={styles.filterIcon}><NavIcon name="/alur" size={18}/></span><select value={branch} disabled={Boolean(loc.locked)} onChange={e=>{setSavedBranch(e.target.value);setDetail(null);}}>
          {!loc.locked&&<option value="">Semua cabang</option>}{(loc.list??[]).map(b=><option key={b.id} value={b.id}>{b.name}</option>)}
        </select></label>}
        {period==='custom'&&<>
          <label><span>Tanggal awal</span><span className={styles.filterIcon}><NavIcon name="calendar" size={18}/></span><input type="date" min="1900-01-01" max={dateNow} value={customFrom} onChange={e=>{setCustomFrom(e.target.value);setDetail(null);}}/></label>
          <label><span>Tanggal akhir</span><span className={styles.filterIcon}><NavIcon name="calendar" size={18}/></span><input type="date" min="1900-01-01" max={dateNow} value={customTo} onChange={e=>{setCustomTo(e.target.value);setDetail(null);}}/></label>
        </>}
        <label className={styles.mobileMenu}><span>Submodul Finance</span><span className={styles.filterIcon}><NavIcon name="/layers" size={18}/></span><select aria-label="Submodul Finance" value={section} onChange={e=>navigate(e.target.value)}>
          {FINANCE_SECTIONS.map(([k,title])=><option key={k} value={k}>{title}</option>)}
        </select></label>
      </div>
      </div>
      {!rangeError&&<div className={styles.scope}><span>{tgl(from)} – {tgl(to)} · {branchLabel}</span>{data?.priorTitle&&<span>Pembanding: {data.priorTitle}</span>}</div>}
      {section==='overview'&&<div className={styles.overviewArea}>
        <h2 ref={viewFocus} tabIndex={-1}>{OVERVIEW_VIEWS.find(([k])=>k===view)?.[1]}</h2>
        <div className={styles.viewNav} role="group" aria-label="Tampilan Financial Overview">
          {OVERVIEW_VIEWS.map(([key,title])=><button key={key} type="button" aria-pressed={view===key} onClick={()=>onView(key)}>{title}</button>)}
        </div>
      </div>}
      {rangeError?<div className={styles.notice} role="alert">{rangeError}</div>:loc.locked&&!branch ? <div className={styles.notice}>Lokasi kerja belum tersedia. Laporan tidak dibuka di luar cabang yang ditetapkan.</div>:
      error?<div className={styles.notice} role="alert"><strong>Laporan belum dapat dimuat</strong><p>{String(error.message??'').includes('finance_workspace')?'Modul Finance belum terhubung ke basis data. Hubungi pengelola.':error.message}</p><button type="button" onClick={()=>setLoadKey(x=>x+1)}>Coba lagi</button></div>:
      !data?<div className={styles.loading}><Loading/></div>:<>
        {data.current.journal_count===0&&<p className={styles.notice}>Belum ada jurnal terposting pada periode ini. Saldo awal yang tersedia tetap dapat dibuka dari Neraca.</p>}
        {section==='overview'?(view==='dashboard'?<FinanceOverview data={data} {...model} onDetail={onDetail} onNavigate={navigate} onView={onView}/>:
          view==='revenue'?<FinanceRevenue kos={kos} kosId={kosId} branch={appliedBranch} from={from} to={to} data={data} onDetail={onDetail}/>:
          view==='followup'?<FinanceFollowUps kos={kos} kosId={kosId} data={data} insights={model.insights} onNavigate={navigate} onDetail={onDetail}/>:
          <FinanceOverviewViews key={view} view={view} data={data} onDetail={onDetail} onView={onView}/>):section==='statements'?<>
            <div className={styles.overviewArea}><h2 ref={statementFocus} tabIndex={-1}>{statementView==='home'?'Pusat Laporan Keuangan':STATEMENT_VIEWS.find(([k])=>k===statementView)?.[1]}</h2>
             <div className={styles.viewNav} role="group" aria-label="Jenis laporan keuangan"><button type="button" aria-pressed={statementView==='home'} onClick={()=>openStatement('home')}>Pusat Laporan</button>
              {STATEMENT_VIEWS.map(([k,title])=><button key={k} type="button" aria-pressed={statementView===k} onClick={()=>openStatement(k)}>{title}</button>)}
             </div>
            </div>
            {statementView!=='home'&&<FinanceStatementsViews key={statementView} view={statementView} data={data} onDetail={onDetail} onView={openStatement} validation={reviewState.validation}/>}
            <FinanceStatementHub kos={kos} kosId={kosId} from={from} to={to} month={effectiveMonth} branch={appliedBranch} view={statementView} onView={openStatement} report={data} reviewState={reviewState}
             prepared={share?.key===shareKey?share:null} onPrepare={()=>handleExport('prepare')} onClear={()=>setShare(null)} preparing={Boolean(busy)||reviewState.loading}/>
          </>:section==='accounting'?<FinanceAccountingCenter {...{kos,kosId,from,to,data,onDetail}} branch={appliedBranch} view={accountingView} initialLedgerCode={initialLedgerCode} onOpenLedgerAccount={code=>{pushNavigationQuery({m:'accounting',accounting:'ledger',account:code});setDetail(null);}} onView={k=>{pushNavigationQuery({m:'accounting',accounting:k,account:null});setDetail(null);}} onStatement={openStatement} onIntelligence={()=>openIntelligence('home')} onFinanceView={(m,key,value)=>{pushNavigationQuery({m,[key]:value});setDetail(null);}} revision={requestKey} onPosted={()=>setLoadKey(x=>x+1)}/>:
           section==='cash'?<FinanceCashCapital {...{data,kos,kosId,from,to,onDetail,cashState}} branch={appliedBranch} view={capitalView} onView={k=>pushNavigationQuery({m:'cash',capital:k})} onToday={()=>{setAnchor(today());setPeriod('day');setDetail(null);}}/>:
           section==='performance'?<FinancePerformance {...{data,kos,from,to}} {...perf} comparison={perf.performance.comparison} branch={appliedBranch} view={performanceView} onView={openPerformance} onDetail={performanceDetail}/>:
           section==='budget'?<FinanceBudgetPlanning {...{data,kos,from,to}} {...plan} branch={appliedBranch} view={budgetView} onView={k=>{if(BUDGET_VIEWS.some(([key])=>key===k)){pushNavigationQuery({m:'budget',budget:k});setDetail(null);}}} onDetail={budgetDetail}/>:
           section==='risk'?<FinanceHealthRisk {...{data,kos,from,to}} {...risk} branch={appliedBranch} view={riskView} onView={k=>{if(RISK_VIEWS.some(([key])=>key===k)){pushNavigationQuery({m:'risk',risk:k});setDetail(null);}}} onDetail={riskDetail}/>:
           isIntel?<FinanceIntelligence {...{data,kos,from,to,plan}} {...intelligence} branch={appliedBranch} forecast={plan.forecast} view={intelligenceView} onView={openIntelligence}
             onNavigate={intelligenceNavigate} onSegmentDetail={r=>performanceDetail('segment',r)} onDetail={(metric,date)=>{if(metric==='opex')metric='operating_expense';if(metric==='customer_concentration'||metric==='current_ratio'){riskDetail(metric);return;}if(SOURCE_METRICS.has(metric)||Object.hasOwn(SOURCE_COMPONENTS,metric))onDetail(metric,date);}}
             onExport={handleExport} exportReady={!busy&&!intelligence.loading} onReportPeriod={next=>{if(FINANCE_PERIODS.some(([key])=>key===next)){setPeriod(next);setDetail(null);}}} reportPeriod={period}/>:
           <FinanceSections section={section} data={data} {...model} onDetail={onDetail} onNavigate={navigate}/>}
      </>}
    </div>
    {data&&detail?.openKey===requestKey&&<FinanceDetail key={detail.metric+':'+detail.from+':'+detail.to+':'+(detail.account??'')+':'+(detail.statementScope??'')+':'+(detail.segment?.key??'')} {...{detail,kosId,branch:appliedBranch,kos}} onClose={()=>setDetail(null)}/>}
  </div>;
}
function FinanceDetail({detail,kosId,branch,kos,onClose}){
  const metric=detail.metric??shortcut;
  const perfMeta=detail.performance?PERFORMANCE_METRICS[metric]:null;
  const riskMeta=detail.riskTrace?RISK_METRICS[metric]:null;
  const sources=riskMeta?riskMeta[3]:detail.forecast?[]:detail.budgetTrace?[metric]:detail.segment?['segment']:perfMeta?perfMeta[3]:detail.budgetRow?[]:detail.statementScope?[metric]:detail.capitalGroup??SOURCE_COMPONENTS[metric]??(SOURCE_METRICS.has(metric)?[metric]:[]);
  const [component,setComponent]=useState(sources[0]);
  const [page,setPage]=useState(0);
  const [res,setRes]=useState(null);
  const [err,setErr]=useState(null);
  const [label,method]=riskMeta?[riskMeta[0],riskMeta[1]]:detail.forecast?[detail.title,'Ini hasil proyeksi, bukan transaksi. Gunakan Proyeksi untuk meninjau historis dan asumsi.']:detail.budgetTrace?[detail.budgetEntry?.label??'Rincian realisasi','Realisasi bersumber dari jurnal terposting; anggaran mengikuti rencana yang dapat dibandingkan.']:detail.segment?[detail.segment.label??'Profitabilitas grup','Laba kotor teratribusi. Biaya operasional bersama bukan bagian laba aktual grup.']:perfMeta?[perfMeta[0],perfMeta[1]]:detail.capitalGroup?
    [CAPITAL_INPUTS[metric]?.[0]??CAPITAL_METRICS[metric]??metric,detail.capitalReason??CAPITAL_INPUTS[metric]?.[1]??'Pilih komponen untuk melihat jurnal penyusun rasio atau saldo modal kerja.']:
    detail.statementScope?
    [detail.accountName||FINANCE_METRICS[metric]?.[0]||(metric==='opening_cash_entries'?'Entri Saldo Awal Kas':'Saldo Awal Kas'),'Penelusuran khusus akun atau kelompok laporan, bersumber hanya dari jurnal terposting.']:detail.budgetRow?[detail.budgetRow.label,'Realisasi dan target yang dicatat di Anggaran. Ini bukan saldo buku besar.']:FINANCE_METRICS[metric]??(metric==='journal'?['Jurnal sumber','Baris jurnal terposting pada periode dan cakupan terpilih.']:[metric,'Rincian menggunakan jurnal sesuai cakupan laporan.']);
  useEffect(()=>{
    let active=true;setRes(null);setErr(null);
    if(!component)return;
    const scope={p_kos:kosId,p_from:detail.from,p_to:detail.to,p_branch:branch||null,p_limit:pageSize,p_offset:page*pageSize};
    const job=detail.budgetTrace?supabase.rpc('finance_budget_planning_sources',{...scope,p_key:metric}):detail.segment?supabase.rpc('finance_sales_profitability_sources',{...scope,p_dimension:detail.segment.dimension,p_key:detail.segment.key}):detail.statementScope?
      supabase.rpc('finance_statement_account_rows',{...scope,p_scope:detail.statementScope,p_code:detail.account||null}):
      supabase.rpc(Object.hasOwn(CAPITAL_INPUTS,component)?'finance_capital_sources':'finance_source_rows',{...scope,p_metric:component});
    job.then(({data,error})=>{
      if(!active)return;
      if(error)setErr(error.message);else setRes(data);
    }).catch(()=>{if(active)setErr('Gagal memuat jurnal.');});
    return()=>{active=false;};
  },[kosId,detail.from,detail.to,branch,component,page,detail.statementScope,detail.account,detail.segment,detail.budgetTrace,metric]);
  const rows=Array.isArray(res)?res:res?.rows??[];
  const count=Number(res?.total??res?.count??0);
  const more=res&&Object.hasOwn(res,'next_offset')?res.next_offset!=null:res?.has_more??(count>0?(page+1)*pageSize<count:rows.length===pageSize);
  const journal='/pembukuan?tab=jurnal&bulan='+encodeURIComponent(detail.to.slice(0,7));
  return <Sheet title={label} onClose={onClose}>
    <div className={styles.detail}>
      <strong>{riskMeta?formatRiskMetric(detail.value,metric):perfMeta?formatPerformance(detail.value,metric):detail.capitalGroup?capitalMetric(metric,detail.value):formatFinanceNumber(detail.value,metric)}</strong><p>{method}</p>{detail.riskReason&&<p className="muted">{detail.riskReason}</p>}{detail.budgetTrace&&<p className="muted">Anggaran pembanding: {formatFinanceNumber(detail.budgetEntry?.planned,'entry')}</p>}{detail.performanceBasis==='configured'&&<p className="muted">Skenario berdasarkan parameter pilihan, bukan angka aktual.</p>}{detail.performanceReason&&<p className="muted">{detail.performanceReason}</p>}<p className="muted">{tgl(detail.from)} – {tgl(detail.to)}</p>
      {riskMeta&&detail.riskTop&&<p>Kontributor terbesar teridentifikasi: {detail.riskTop.label} · {formatFinanceNumber(detail.riskTop.amount,'entry')}</p>}
      {riskMeta&&detail.riskRecords?.length>0&&pathAllowed(kos,'/barang')&&<ul>{detail.riskRecords.slice(0,12).map((r,i)=><li key={r.product_id??r.id??i}><div><b>{r.product_name??r.name??r.label??'Produk terverifikasi'}</b><small>Persediaan dalam cakupan observasi</small><Link href={'/barang'+(r.product_id?'?produk='+encodeURIComponent(r.product_id):'')}>Buka Barang & Stok</Link></div><span>{formatFinanceNumber(r.value??r.stock_value,'entry')}</span></li>)}</ul>}
      {riskMeta&&!sources.length?<div>{metric==='customer_concentration'&&pathAllowed(kos,'/finance')&&<Link className="btn" href="/finance?m=performance&performance=customers">Buka Profitabilitas Pelanggan</Link>}{metric==='supplier_concentration'&&pathAllowed(kos,'/belanja')&&<Link className="btn" href="/belanja">Buka Pembelian Sumber</Link>}</div>:detail.forecast?null:detail.budgetRow?<><p>Target {formatFinanceNumber(detail.budgetRow.target,metric)}</p>{pathAllowed(kos,'/anggaran')&&<Link className="btn" href={'/anggaran?bulan='+detail.to.slice(0,7)}>Buka anggaran sumber</Link>}</>:<><h3>Penelusuran jurnal</h3>
      {sources.length>1&&<div className={styles.pagination}>{sources.map(key=><button key={key} type="button" aria-pressed={key===component} onClick={()=>{setComponent(key);setPage(0);}}>{CAPITAL_INPUTS[key]?.[0]??FINANCE_METRICS[key]?.[0]??key}</button>)}</div>}
      {!component?<p className="muted">Belum ada penelusuran otomatis untuk angka ini. Buka laporan asal di submodul terkait.</p>:err?<p className={styles.notice}>{err}</p>:!res?<Loading/>:rows.length===0?<p className="muted">Tidak ada baris sumber untuk cakupan ini.</p>:<ul>{rows.map((row,i)=>{
        const href=sourceHref(row,kos),date=row.entry_date??row.date,account=row.account_name??row.account??row.name;
        return <li key={(row.line_id??row.id??'row')+'-'+i}><div><b>{row.description||row.memo||row.number||account||'Jurnal terposting'}</b>
          <small>{[date?tgl(date):'',row.number,account,SRC[row.source_type]].filter(Boolean).join(' · ')}</small>
          {detail.segment&&<small>HPP teratribusi: {row.unknown_cost?'belum lengkap':formatFinanceNumber(row.cogs,'entry')}</small>}{href&&<Link href={href}>Buka transaksi sumber</Link>}</div><span>{formatFinanceNumber(row.amount??row.value??row.revenue??null,detail.capitalGroup||perfMeta||riskMeta||metric==='segment'||metric==='journal'||METRIC_RATIO_KEYS.has(metric)?'entry':metric)}</span></li>;
      })}</ul>}
      {(page>0||more)&&<div className={styles.pagination}><button type="button" disabled={page===0} onClick={()=>setPage(p=>p-1)}>Sebelumnya</button><span>Halaman {page+1}</span><button type="button" disabled={!more} onClick={()=>setPage(p=>p+1)}>Berikutnya</button></div>}
      {!kos.locs?.locked&&pathAllowed(kos,'/pembukuan')&&<Link className="btn" href={journal}>Buka pembukuan lengkap</Link>}</>}
    </div>
  </Sheet>;
}
