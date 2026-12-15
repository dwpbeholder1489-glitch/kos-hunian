import { userDb } from '@/lib/serverAuth';
export const dynamic = 'force-dynamic';
const result = (allowed, status) => Response.json({allowed}, {status, headers:{'Cache-Control':'private, no-store'}});
export async function GET(req) {
  const header=req.headers.get('authorization') || '';
  if (!header.startsWith('Bearer ')) return result(false,401);
  try {
    const db=userDb(req);
    if(!db) return result(false,401);
    const {data,error}=await db.auth.getUser(header.slice(7));
    if(error || !data?.user) return result(false,401);
    return data.user.app_metadata?.prasara_render_studio === true ? result(true,200) : result(false,403);
  } catch { return result(false,503); }
}
