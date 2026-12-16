import { NextResponse } from 'next/server';
import { authorizedOwner } from '@/lib/owner-terminal-server';
import { chartMetrics, dashboardDefaults, dashboardPrefs, dateRange, terminalKey } from '@/lib/owner-terminal-dashboard.mjs';
import { ownerDashboard } from '@/lib/owner-terminal-dashboard-server';

export const dynamic='force-dynamic';
const out=(body,status=200)=>NextResponse.json(body,{status,headers:{'Cache-Control':'private, no-store','Vary':'Authorization','X-Content-Type-Options':'nosniff'}});
const fail=(status)=>out({error:status===422?'Permintaan tidak valid.':status===503?'Data belum dapat diperbarui.':'Akses tidak tersedia.'},status);
async function scoped(request,work) {
  try{
    const token=request.headers.get('authorization')?.match(/^Bearer (\S+)$/i)?.[1];
    const auth=await authorizedOwner(token);
    if(auth.status!==200)return fail(auth.status);
    return await work(auth);
  }catch{return fail(503);}
}
export function GET(request) {
  return scoped(request,async({db,uid})=>{
    const q=new URL(request.url).searchParams;
    if(q.get('view')==='preferences'){
      const r=await db.from('owner_terminal_preferences').select('dashboard_settings').eq('user_id',uid).maybeSingle();
      if(r.error)return fail(503);
      return out({preferences:dashboardPrefs(r.data?.dashboard_settings)??dashboardDefaults});
    }
    const workspace=q.get('workspace'),period=q.get('period'),metric=q.get('metric');
    const range=dateRange(period);
    if(!terminalKey(workspace)||!range||!chartMetrics.includes(metric))return fail(422);
    const matched=await db.from('kos').select('id,name,business_type,closed_at,owner_id').eq('id',workspace).is('suspended_at',null).maybeSingle();
    if(matched.error)return fail(503);
    if(!matched.data)return out({error:'Workspace tidak dapat diakses.',scope:'workspace'},403);
    const data=await ownerDashboard(db,matched.data,range,metric,uid,q.get('view'));
    return out({data});
  });
}
export function PATCH(request) {
  return scoped(request,async({db})=>{
    if(!request.headers.get('content-type')?.startsWith('application/json'))return fail(422);
    const reader=request.body?.getReader();
    if(!reader)return fail(422);
    let size=0,raw='';
    const decoder=new TextDecoder();
    while(true){const {value,done}=await reader.read();if(done)break;size+=value.byteLength;
      if(size>2048){await reader.cancel();return fail(422);}raw+=decoder.decode(value,{stream:true});}
    raw+=decoder.decode();
    let preferences;
    try{preferences=dashboardPrefs(JSON.parse(raw));}catch{return fail(422);}
    if(!preferences)return fail(422);
    const r=await db.rpc('owner_terminal_save_dashboard',{p_dashboard:preferences});
    if(r.error)return fail(r.error.code==='42501'?403:503);
    return out({preferences:dashboardPrefs(r.data)??dashboardDefaults});
  });
}
