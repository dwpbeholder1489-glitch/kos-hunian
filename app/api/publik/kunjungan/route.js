import {createHmac} from 'node:crypto';
import {createClient} from '@supabase/supabase-js';

export async function POST(request) {
  const secret=process.env.SUPABASE_SECRET_KEY;
  const url=process.env.NEXT_PUBLIC_SUPABASE_URL;
  if(!secret||!url)return new Response(null,{status:503});
  const origin=request.headers.get('origin');
  if(origin&&origin!==new URL(request.url).origin&&!origin.endsWith('://'+request.headers.get('host')))return new Response(null,{status:403});
  let payload;
  try {
    const raw=await request.text();
    if(raw.length>200)return new Response(null,{status:400});
    payload=JSON.parse(raw);
  } catch {return new Response(null,{status:400});}
  const {slug,section}=payload||{};
  if(typeof slug!=='string'||!/^[-a-z0-9]{1,80}$/.test(slug)||!['portal','pendaftaran'].includes(section))return new Response(null,{status:400});
  const ip=request.headers.get('x-vercel-forwarded-for')?.split(',')[0]?.trim();
  if(!ip)return new Response(null,{status:204});
  const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Jakarta',dateStyle:'short'}).format(new Date());
  const agent=(request.headers.get('user-agent')||'').slice(0,220);
  const visitor=createHmac('sha256',secret).update(JSON.stringify([slug,today,ip,agent])).digest('hex');
  const db=createClient(url,secret,{auth:{persistSession:false}});
  const {error}=await db.rpc('business_portal_visit',{p_slug:slug,p_visitor:visitor,p_section:section});
  return new Response(null,{status:error?503:204});
}
