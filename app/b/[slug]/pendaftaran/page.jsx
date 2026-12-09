import { getPublicEducation } from '@/lib/publicPage';
import { notFound } from 'next/navigation';
import PortalVisit from '@/components/PortalVisit';
import OnlineAdmission from './OnlineAdmission';

export const dynamic = 'force-dynamic';
export const metadata = { title:'Pendaftaran Peserta · PRASARA', robots:{index:false,follow:false} };

async function admissionSettings(slug) {
  const url=process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key=process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if(!url||!key)return undefined;
  try {
    const response=await fetch(`${url}/rest/v1/rpc/edu_admission_settings`,{
      method:'POST',headers:{apikey:key,'Content-Type':'application/json'},body:JSON.stringify({p_slug:slug}),cache:'no-store',
    });
    // Missing helper on the previous release retains the existing guardian-required form.
    return response.ok?await response.json():undefined;
  } catch {return undefined;}
}

export default async function PortalPendaftaran({ params,searchParams }) {
  const {slug} = await params;
  const [data,preferences] = await Promise.all([getPublicEducation(slug),admissionSettings(slug)]);
  if (!data||data.admissions_enabled===false||preferences===null) notFound();
  const query=await searchParams;
  const session=data.sessions.find((s)=>s.id===query?.sesi&&s.available>0);
  const selected=data.packages.find((p)=>p.id===query?.paket);
  const initialPackage=session
    ? (selected?.program_id===session.program_id?selected:data.packages.find((p)=>p.program_id===session.program_id))
    : selected;
  return <><PortalVisit slug={slug} section="pendaftaran"/><OnlineAdmission slug={slug} catalog={data} preferences={preferences}
    initialPackage={initialPackage?.id||''} initialSession={initialPackage?session:null} sessionUnavailable={Boolean(query?.sesi)&&(!session||!initialPackage)}/></>;
}
