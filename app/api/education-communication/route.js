import {adminDb} from '@/lib/reminders';
import {CHAT_BUCKET,readChatBody,signedChatUrl,storeChatFile} from '@/lib/customerExperience';

const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const response=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'private, no-store'}});

export async function POST(request) {
  const db=adminDb();
  if(!db)return response({error:'Penyimpanan chat belum tersedia.'},503);
  let parsed;
  try{parsed=await readChatBody(request);}catch{return response({error:'Permintaan tidak valid.'},400);}
  if(parsed.tooLarge)return response({error:'Lampiran maksimal 3 MB.'},413);
  const p=parsed.body||{};
  if(!uuid.test(p.token||'')||!uuid.test(p.id||'')||!['send','file','announcement'].includes(p.op))return response({error:'Permintaan tidak valid.'},400);
  const rpc=(operation,file=null)=>db.rpc('edu_comm_portal_file',{p_token:p.token,p_op:operation,p_id:p.id,p_file:file});
  if(p.op==='announcement'){
    const {data,error}=await db.rpc('edu_comm_announcement_files',{p_token:p.token,p_id:p.id});
    if(error)return response({error:'Lampiran pengumuman tidak tersedia.'},404);
    if(!data?.length)return response({items:[]});
    const signed=await db.storage.from('lampiran').createSignedUrls(data.map((item)=>item.path),300);
    if(signed.error)return response({error:'Lampiran belum bisa dibuka.'},502);
    return response({items:data.map(({name,mime},i)=>({name,mime,url:signed.data[i]?.signedUrl||null}))});
  }
  if(p.op==='file'){
    const {data,error}=await rpc('file');
    if(error||!data)return response({error:'Lampiran tidak tersedia.'},404);
    const url=await signedChatUrl(db,data);
    return url?response({url}):response({error:'Lampiran belum bisa dibuka.'},502);
  }
  if(!parsed.file)return response({error:'Pilih lampiran.'},400);
  const check=await rpc('check');
  if(check.error||!check.data?.kos)return response({error:'Percakapan tidak tersedia.'},403);
  const stored=await storeChatFile(db,parsed.file,check.data.kos);
  if(stored.error)return response({error:stored.error},400);
  const {data,error}=await rpc('send',stored);
  if(error||!data?.ok||data.duplicate)await db.storage.from(CHAT_BUCKET).remove([stored.path]).catch(()=>{});
  return !error&&data?.ok?response(data):response({error:data?.error||'Lampiran belum bisa dikirim.'},400);
}
