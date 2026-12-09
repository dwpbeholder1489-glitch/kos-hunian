import { createHmac } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import sharp from 'sharp';

const json=(body,status=200)=>Response.json(body,{status});
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const maxPhoto=1024*1024;
const known=/^(Batas pendaftaran|Batas unggahan|Pendaftaran|Periksa identitas|Paket aktif|Kelas tidak|Sesi tidak|Kuota kelas|Tarif paket|Foto calon peserta|Ruang foto|Isi kolom |Periksa isi kolom |Isi angka yang valid untuk |Isi tanggal yang valid untuk |Pilih Ya atau Tidak untuk |Jawaban kolom tambahan)/;
const failure=(error)=>json({error:known.test(error?.message)?error.message:'Pendaftaran belum tersimpan. Periksa isian dan coba lagi.'},400);

export async function POST(request) {
  const secret=process.env.SUPABASE_SECRET_KEY;
  const url=process.env.NEXT_PUBLIC_SUPABASE_URL;
  if(!secret||!url)return json({error:'Pendaftaran online belum tersedia.'},503);
  if(!request.headers.get('content-type')?.startsWith('multipart/form-data')) {
    return json({error:'Foto calon peserta wajib diunggah. Muat ulang formulir.'},400);
  }
  if(Number(request.headers.get('content-length'))>maxPhoto+16000)return json({error:'Foto terlalu besar.'},413);
  let body,photo;
  try {
    const form=await request.formData();
    const raw=form.get('data');
    if(typeof raw!=='string'||raw.length>8000)return json({error:'Data pendaftaran tidak valid.'},400);
    body=JSON.parse(raw);
    photo=form.get('photo');
  } catch { return json({error:'Permintaan tidak valid.'},400); }
  if(typeof body?.slug!=='string'||!/^[a-z0-9-]{1,80}$/.test(body.slug)||!uuid.test(body.request_key||'')||body.consent!==true) {
    return json({error:'Lengkapi data dan persetujuan.'},400);
  }
  if(body.website)return json({ok:true});
  if(!photo?.size||typeof photo.arrayBuffer!=='function')return json({error:'Foto calon peserta wajib diunggah.'},400);
  if(photo.size>maxPhoto)return json({error:'Foto terlalu besar.'},413);

  let image;
  try {
    const pipeline=sharp(Buffer.from(await photo.arrayBuffer()),{limitInputPixels:4000000});
    const source=await pipeline.metadata();
    if(!['jpeg','png','webp'].includes(source.format))throw new Error('Format foto tidak didukung');
    image=await pipeline
      .rotate().resize({width:1000,height:1000,fit:'inside',withoutEnlargement:true}).jpeg({quality:85}).toBuffer();
  } catch { return json({error:'Foto tidak bisa dibaca. Pilih foto yang lain.'},400); }
  const ip=(request.headers.get('x-vercel-forwarded-for')||request.headers.get('x-real-ip')||'unknown').split(',')[0].trim();
  const hash=createHmac('sha256',secret).update(ip).digest('hex');
  const db=createClient(url,secret,{auth:{persistSession:false,autoRefreshToken:false}});
  const {data:staged,error:prepareError}=await db.rpc('edu_admission_photo_prepare',{
    p_slug:body.slug,p_request:body.request_key,p_hash:hash,p_size:image.length,
  });
  if(prepareError)return failure(prepareError);
  const {error:uploadError}=await db.storage.from('lampiran').upload(staged.path,image,{contentType:'image/jpeg'});
  if(uploadError)return json({error:'Foto belum bisa diunggah. Coba lagi.'},503);
  const {data,error}=await db.rpc('edu_admission_public',{
    p_slug:body.slug,p:{...body,photo_id:staged.id},p_hash:hash,
  });
  if(error)return failure(error);
  return json({ok:true,number:data.number,price:data.price});
}
