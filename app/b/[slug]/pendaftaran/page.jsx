import { getPublicEducation } from '@/lib/publicPage';
import { notFound } from 'next/navigation';
import PortalVisit from '@/components/PortalVisit';
import OnlineAdmission from './OnlineAdmission';

export const dynamic = 'force-dynamic';
export const metadata = { title:'Pendaftaran Peserta · PRASARA', robots:{index:false,follow:false} };

export default async function PortalPendaftaran({ params,searchParams }) {
  const {slug} = await params;
  const data = await getPublicEducation(slug);
  if (!data) notFound();
  const query=await searchParams;
  const session=data.sessions.find((s)=>s.id===query?.sesi&&s.available>0);
  const selected=data.packages.find((p)=>p.id===query?.paket);
  const initialPackage=session
    ? (selected?.program_id===session.program_id?selected:data.packages.find((p)=>p.program_id===session.program_id))
    : selected;
  return <><PortalVisit slug={slug} section="pendaftaran"/><OnlineAdmission slug={slug} catalog={data}
    initialPackage={initialPackage?.id||''} initialSession={initialPackage?session:null} sessionUnavailable={Boolean(query?.sesi)&&(!session||!initialPackage)}/></>;
}
