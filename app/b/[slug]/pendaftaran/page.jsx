import { getPublicEducation } from '@/lib/publicPage';
import { notFound } from 'next/navigation';
import OnlineAdmission from './OnlineAdmission';

export const dynamic = 'force-dynamic';
export const metadata = { title:'Pendaftaran Peserta · PRASARA', robots:{index:false,follow:false} };

export default async function PortalPendaftaran({ params }) {
  const {slug} = await params;
  const data = await getPublicEducation(slug);
  if (!data) notFound();
  return <OnlineAdmission slug={slug} catalog={data}/>;
}
