'use client';
import {useParams} from 'next/navigation';
import {useKos} from '@/components/KosProvider';
import {isEducation} from '@/lib/business';
import Billing from '../Billing';

export default function EducationRecordPage() {
  const {jenis,view}=useParams();
  const {kos}=useKos();
  if(jenis==='tagihan'&&isEducation(kos))return <Billing key={kos.id+'/'+view.join('/')} view={view}/>;
  return <p>Halaman tidak tersedia untuk bisnis ini.</p>;
}
