import { createHmac } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';

export async function POST(request) {
  const secret = process.env.SUPABASE_SECRET_KEY;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!secret || !url) return Response.json({ error: 'Pendaftaran online belum tersedia.' }, { status: 503 });
  let body;
  try {
    const raw = await request.text();
    if (raw.length > 8000) return Response.json({ error: 'Data terlalu panjang.' }, { status: 413 });
    body = JSON.parse(raw);
  } catch { return Response.json({ error: 'Permintaan tidak valid.' }, { status: 400 }); }
  if (!body || typeof body !== 'object' || typeof body.slug !== 'string' || !/^[a-z0-9-]{1,80}$/.test(body.slug) || body.consent !== true) {
    return Response.json({ error: 'Lengkapi data dan persetujuan.' }, { status: 400 });
  }
  if (body.website) return Response.json({ ok: true });
  const ip = (request.headers.get('x-vercel-forwarded-for') || request.headers.get('x-real-ip') || 'unknown').split(',')[0].trim();
  const hash = createHmac('sha256', secret).update(ip).digest('hex');
  const db = createClient(url, secret, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await db.rpc('edu_admission_public', { p_slug: body.slug, p: body, p_hash: hash });
  if (error) {
    const known = /^(Batas pendaftaran|Pendaftaran|Periksa identitas|Paket aktif|Kelas tidak|Sesi tidak|Kuota kelas|Tarif paket)/.test(error.message);
    return Response.json({ error: known ? error.message : 'Pendaftaran belum tersimpan. Periksa isian dan coba lagi.' }, { status: 400 });
  }
  return Response.json({ ok: true, number: data.number, price: data.price });
}
