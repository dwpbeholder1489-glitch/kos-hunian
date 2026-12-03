'use client';
import { useParams } from 'next/navigation';
import { useKos } from '@/components/KosProvider';
import { isEducation } from '@/lib/business';
import Catatan from '../page';
import Classes from './Classes';
import Schedule from './Schedule';

export default function CatatanJenis() {
  const { jenis } = useParams();
  const { kos } = useKos();
  if (jenis === 'kelas' && isEducation(kos)) return <Classes/>;
  if (jenis === 'sesi' && isEducation(kos)) return <Schedule/>;
  return <Catatan key={jenis}/>;
}
