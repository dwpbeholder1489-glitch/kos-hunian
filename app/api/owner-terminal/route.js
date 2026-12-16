import { NextResponse } from 'next/server';
import { authorizedOwner, OWNER_COOKIE, terminalBusinesses } from '@/lib/owner-terminal-server';
import { preferences, resolvePreferences } from '@/lib/owner-terminal.mjs';

export const dynamic = 'force-dynamic';
const cookie = {httpOnly:true,secure:process.env.NODE_ENV==='production',sameSite:'strict',path:'/owner-terminal'};
const respond = (status,body={}) => NextResponse.json(body,{status,headers:{'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Vary':'Authorization'}});
const fail = (status) => respond(status,{error:status===503?'Layanan akses sedang tidak tersedia.':status===422?'Preferensi tidak valid.':'Akses tidak tersedia.'});
const bearer = (request) => request.headers.get('authorization')?.match(/^Bearer (\S+)$/i)?.[1];
async function run(request,work) {
  try {
    const token = bearer(request);
    const auth = await authorizedOwner(token);
    return auth.status === 200 ? await work(auth,token) : fail(auth.status);
  } catch {
    return fail(503);
  }
}

export function GET(request) {
  return run(request,async ({db,uid})=>{
    if (new URL(request.url).searchParams.get('check') === '1') return respond(200,{allowed:true});
    const [businesses, saved] = await Promise.all([
      terminalBusinesses(db),
      db.from('owner_terminal_preferences').select('settings').eq('user_id',uid).maybeSingle(),
    ]);
    if (businesses.error || saved.error) return fail(503);
    return respond(200,{businesses:businesses.data,preferences:resolvePreferences(saved.data?.settings,businesses.data)});
  });
}

export function POST(request) {
  return run(request,async ({db,uid},token)=>{
    // A client cannot choose an audit identity or include private data.
    const audit = await db.from('owner_terminal_access_audit').insert({user_id:uid,event:'open'});
    if (audit.error) return fail(503);
    const result = respond(200,{allowed:true});
    result.cookies.set(OWNER_COOKIE,token,{...cookie,maxAge:300});
    return result;
  });
}

export function PATCH(request) {
  return run(request,async ({db,uid})=>{
    if (!request.headers.get('content-type')?.startsWith('application/json')) return fail(422);
    const reader = request.body?.getReader();
    if (!reader) return fail(422);
    const decoder = new TextDecoder();
    let length = 0, raw = '';
    while (true) {
      const {value,done} = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > 2048) {await reader.cancel();return fail(422);}
      raw += decoder.decode(value,{stream:true});
    }
    raw += decoder.decode();
    let input;
    try {input = JSON.parse(raw);} catch {return fail(422);}
    const businesses = await terminalBusinesses(db);
    if (businesses.error) return fail(503);
    const settings = preferences(input,businesses.data);
    if (!settings) return fail(422);
    const saved = await db.from('owner_terminal_preferences').upsert({user_id:uid,settings,updated_at:new Date().toISOString()}).select('settings').single();
    if (saved.error) return fail(saved.error.code==='42501'?403:503);
    return respond(200,{preferences:saved.data.settings});
  });
}
