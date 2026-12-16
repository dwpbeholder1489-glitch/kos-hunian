import 'server-only';
import { createClient } from '@supabase/supabase-js';

export const OWNER_COOKIE = 'prasara_owner_terminal';

export async function authorizedOwner(token) {
  if (typeof token !== 'string' || !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(token) || token.length > 3500) return {status:401};
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return {status:503};
  const uncachedFetch = (input,init) => fetch(input,{...init,cache:'no-store'});
  const db = createClient(url,key,{
    auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},
    global:{headers:{Authorization:'Bearer '+token},fetch:uncachedFetch},
  });
  const {data,error} = await db.auth.getUser(token);
  if (error || !data?.user) return {status: error?.status >= 500 || error?.name === 'AuthRetryableFetchError' ? 503 : 401};
  if (data.user.is_anonymous) return {status:403};
  const grant = await db.from('owner_terminal_access').select('user_id').eq('user_id',data.user.id).is('revoked_at',null).maybeSingle();
  if (grant.error) return {status:503};
  if (!grant.data) return {status:403};
  return {status:200,uid:data.user.id,db};
}

export async function terminalBusinesses(db) {
  return db.from('kos').select('id,name,business_type').is('suspended_at',null).order('name');
}
