'use client';
import { useParams, useSearchParams } from 'next/navigation';
import { useKos } from '@/components/KosProvider';
import { isEducation } from '@/lib/business';
import Catatan from '../page';
import Classes from './Classes';
import Schedule from './Schedule';
import Attendance from './Attendance';
import Materials from './Materials';
import Evaluation from './Evaluation';
import Graduation from './Graduation';
import Billing from './Billing';

export default function CatatanJenis() {
  const { jenis } = useParams();
  const { kos } = useKos();
  const query=useSearchParams();
  if (jenis === 'tagihan' && isEducation(kos)) return <Billing key={kos.id}/>;
  if (jenis === 'sertifikat' && isEducation(kos) && !query.has('lama')) return <Graduation key={kos.id}/>;
  if (jenis === 'evaluasi' && isEducation(kos) && !query.has('lama')) return <Evaluation key={kos.id}/>;
  if (jenis === 'materi_tugas' && isEducation(kos) && (!query.has('lama') || kos.edu_settings?.modules?.assignments===false || kos.edu_settings?.modules?.materials===false)) return <Materials key={kos.id}/>;
  if (jenis === 'kelas' && isEducation(kos)) return <Classes/>;
  if (jenis === 'absensi' && isEducation(kos)) return <Attendance key={kos.id}/>;
  if (jenis === 'sesi' && isEducation(kos)) return <Schedule/>;
  return <Catatan key={jenis}/>;
}
