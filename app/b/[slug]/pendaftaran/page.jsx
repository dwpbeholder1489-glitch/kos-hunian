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
  const selected=(await searchParams)?.paket;
  return <><PortalVisit slug={slug} section="pendaftaran"/><OnlineAdmission slug={slug} catalog={data} initialPackage={data.packages.some((p)=>p.id===selected)?selected:''}/></>;
}
