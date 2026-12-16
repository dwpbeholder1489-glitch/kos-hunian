'use client';
import {useEffect,useRef,useState} from 'react';
import dynamic from 'next/dynamic';
import {dashboardDefaults,dashboardHref,terminalKey} from '@/lib/owner-terminal-dashboard.mjs';

const PersonalCommandCenter=dynamic(()=>import('./PersonalCommandCenter'),{loading:()=> <p role="status">Memuat dashboard…</p>});
const endpoint='/api/owner-terminal/dashboard';
const MAX_CACHE=24, FRESH=20000;
const queryDefaults={period:'1M',metric:'revenue'};
const noData={series:[],overview:[],kpis:[],pulse:[],movers:[],activity:[],brief:[],shortcuts:[],currency:'IDR'};
async function request(token,path,{method='GET',body,signal}={}) {
  const r=await fetch(endpoint+path,{method,cache:'no-store',signal,headers:{Authorization:'Bearer '+token,
     ...(body?{'Content-Type':'application/json'}:{})},body:body?JSON.stringify(body):undefined});
  const data=await r.json().catch(()=>null);
  if(!r.ok||!data)throw Object.assign(new Error(data?.error||'Data gagal dimuat.'),{status:r.status,scope:data?.scope});
  return data;
}

export default function OwnerDashboardHost({token,workspace,active,privacy,locale,currency,onLoss,onNavigate,onShowFinancials,privacySaving,onChooseWorkspace}) {
  const [prefs,setPrefs]=useState(dashboardDefaults);
  const [query,setQuery]=useState(queryDefaults);
  const [view,setView]=useState(null);
  const [reload,setReload]=useState(0);
  const [prefsNotice,setPrefsNotice]=useState('');
  const requestSeq=useRef(0),prefSeq=useRef(0),prefWrite=useRef(Promise.resolve());
  const preferenceReady=useRef(false),dashboardCache=useRef(new Map()),lastWorkspace=useRef(null);
  const tokenRef=useRef(token),lost=useRef(onLoss),clicked=useRef(false);
  tokenRef.current=token;lost.current=onLoss;
  const workspaceKey=workspace.key;
  const key=workspaceKey+':'+query.period+':'+query.metric;
  const selectedRef=useRef(key);selectedRef.current=key;
  useEffect(()=>{
    const controller=new AbortController();
    if(preferenceReady.current||!token)return;
    request(token,'?view=preferences',{signal:controller.signal}).then(r=>{
      if(controller.signal.aborted||prefSeq.current!==0)return;
      preferenceReady.current=true;setPrefs(r.preferences);
      if(!clicked.current)setQuery({period:r.preferences.period,metric:r.preferences.metric});
    }).catch(e=>{if(!controller.signal.aborted&&(e.status===401||e.status===403))lost.current();});
    return()=>controller.abort();
  },[token]);
  useEffect(()=>{
    if(!active||!terminalKey(workspaceKey)||!token)return;
    const ctrl=new AbortController();
    const seq=++requestSeq.current;
    let busy=false;
    async function refresh(force) {
      if(busy||document.hidden)return;
      const cached=dashboardCache.current.get(key);
      if(!force&&cached&&Date.now()-cached.checked<FRESH){
        setView({key,data:cached.data,pending:false,error:null});return;
      }
      busy=true;
      setView({key,data:cached?.data,pending:true,error:null});
      try {
        const params=new URLSearchParams({workspace:workspaceKey,...query});
        const base=[...dashboardCache.current.entries()].find(([entry,c])=>entry.startsWith(workspaceKey+':'+query.period+':')&&Date.now()-c.checked<FRESH);
        if(!force&&base)params.set('view','series');
        const result=await request(tokenRef.current,'?'+params,{signal:ctrl.signal});
        if(ctrl.signal.aborted||selectedRef.current!==key||requestSeq.current!==seq)return;
        dashboardCache.current.delete(key);
        const data=params.get('view')==='series'?{...base[1].data,...result.data,kpis:base[1].data.kpis.map(({sparkline,...kpi})=>kpi)}:result.data;
        lastWorkspace.current={workspaceKey,data};
        dashboardCache.current.set(key,{data,checked:params.get('view')==='series'?base[1].checked:Date.now()});
        if(dashboardCache.current.size>MAX_CACHE)dashboardCache.current.delete(dashboardCache.current.keys().next().value);
        setView({key,data,pending:false,error:null});
      }catch(e){
        if(ctrl.signal.aborted||selectedRef.current!==key||requestSeq.current!==seq)return;
        if(e.status===401||e.status===403){
          if(e.scope==='workspace'){
            for(const stored of dashboardCache.current.keys())if(stored.startsWith(workspaceKey+':'))dashboardCache.current.delete(stored);
            if(lastWorkspace.current?.workspaceKey===workspaceKey)lastWorkspace.current=null;
            setView({key,data:null,pending:false,error:e.message});
          }else {dashboardCache.current.clear();setView(null);lost.current();}
        }else setView({key,data:cached?.data,pending:false,error:e.message});
      }finally{busy=false;}
    }
    refresh(reload>0);
    const onVisible=()=>{if(!document.hidden)refresh(true);};
    document.addEventListener('visibilitychange',onVisible);
    const timer=setInterval(onVisible,60000);
    return()=>{ctrl.abort();clearInterval(timer);document.removeEventListener('visibilitychange',onVisible);};
  },[active,workspaceKey,query.period,query.metric,reload,token,key]);

  async function savePrefs(next) {
    const version=++prefSeq.current,previous=prefs;
    setPrefs(next);setPrefsNotice('');
    try {
      const queued=prefWrite.current.then(()=>request(tokenRef.current,'',{method:'PATCH',body:next}));
      prefWrite.current=queued.then(()=>{},()=>{});
      const r=await queued;
      if(prefSeq.current===version)setPrefs(r.preferences);
    } catch(e) {
      if(prefSeq.current!==version)return;
      if(e.status===401||e.status===403){dashboardCache.current.clear();lost.current();return;}
      setPrefs(previous);setPrefsNotice('Preferensi dashboard belum tersimpan. Coba lagi.');
    }
  }

  if(!active)return null;
  const chosen=terminalKey(workspaceKey);
  const current=view?.key===key?view:null;
  const fromCache=dashboardCache.current.get(key)?.data;
  const stale=lastWorkspace.current?.workspaceKey===workspaceKey?{...lastWorkspace.current.data,series:[],chartStatus:null}:null;
  const data=chosen?(current?.data??fromCache??stale):{...noData,status:workspaceKey==='personal'?
    'Keuangan pribadi belum terhubung.' : 'Konsolidasi seluruh bisnis belum aktif di fase ini. Pilih satu bisnis dari pemilih workspace untuk membuka datanya.'};
  const changeQuery=next=>{clicked.current=true;setQuery(previous=>({...previous,...next}));};
  const go=href=>{const target=dashboardHref(typeof href==='string'?href:href?.href);if(target&&chosen)onNavigate(workspaceKey,target);};
  return <>
    {prefsNotice&&<p role="alert">{prefsNotice}</p>}
    <PersonalCommandCenter data={data} loading={chosen&&!data&&(!current||current.pending)}
      refreshing={Boolean(chosen&&data&&(!current||current.pending))} error={current?.error} retry={()=>setReload(n=>n+1)}
      workspace={workspace} privacy={privacy} locale={locale} currency={currency}
      onShowFinancials={onShowFinancials} privacySaving={privacySaving} onChooseWorkspace={onChooseWorkspace} prefs={prefs} onPrefs={savePrefs} onQuery={changeQuery} query={query} onQuickAction={go}/>
  </>;
}
