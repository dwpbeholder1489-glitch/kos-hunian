'use client';
import {useEffect,useState} from 'react';
import {supabase} from '@/lib/supabase';
import Link from 'next/link';
export async function renderAccess(token){
  if(!token) return false;
  const r=await fetch('/api/render-studio/access',{headers:{Authorization:'Bearer '+token},cache:'no-store'});
  return r.ok && (await r.json()).allowed===true;
}
export function useRenderAccess(){
  const [state,setState]=useState({status:'loading'});
  useEffect(()=>{
    let live=true, seq=0;
    const check=async(session)=>{
      const n=++seq;
      if(live) setState(prev=>prev.status==='allowed'&&prev.user===session?.user?.id?prev:{status:'loading'});
      try {
        const ok=await renderAccess(session?.access_token);
        if(live && n===seq) setState({status:ok?'allowed':'denied',user:ok?session.user.id:null});
      } catch {if(live && n===seq) setState({status:'error'});}
    };
    if(!supabase){setState({status:'denied'});return;}
    const {data}=supabase.auth.onAuthStateChange((event,session)=>{void check(session);});
    return ()=>{live=false;data.subscription.unsubscribe();};
  },[]);
  return state;
}
export default function RenderStudioLink(){
  const access=useRenderAccess();
  if(access.status!=='allowed') return null;
  return <Link href="/render-studio" className="modrow"><span className="modic" aria-hidden="true">▶</span><span className="t"><b>Render Studio Pribadi</b><small>Video lokal tanpa token AI</small></span></Link>;
}
