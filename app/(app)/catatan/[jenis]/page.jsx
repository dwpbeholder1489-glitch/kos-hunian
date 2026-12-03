'use client';
// Menu per jenis data bisnis kustom (mis. /catatan/acara, /catatan/klien) — memakai halaman Catatan yang sama.
import { useParams } from 'next/navigation';
import Catatan from '../page';

export default function CatatanJenis() {
  const { jenis } = useParams();
  return <Catatan key={jenis} />;
}
