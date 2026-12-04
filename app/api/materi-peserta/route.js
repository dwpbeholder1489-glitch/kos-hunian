import { adminDb } from '@/lib/reminders';

const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const json=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'private, no-store'}});

export async function POST(request) {
  const body=await request.json().catch(()=>null);
  if (!uuid.test(body?.token || '') || !uuid.test(body?.lesson || '')) return json({error:'Permintaan tidak valid'},400);
  const db=adminDb();
  if (!db) return json({error:'Penyimpanan sedang tidak tersedia'},503);
  const {data,error}=await db.rpc('edu_material_files',{p_token:body.token,p_lesson:body.lesson});
  if (error) return json({error:'Lampiran materi tidak tersedia'},403);
  if (!data.length) return json({items:[]});
  const result=await db.storage.from('lampiran').createSignedUrls(data.map((item)=>item.path),300);
  if (result.error) return json({error:'Lampiran belum dapat dibuka'},502);
  return json({items:data.map(({name,mime},i)=>({name,mime,url:result.data[i]?.signedUrl || null}))});
}
