'use client';
import Link from 'next/link';
import { useState } from 'react';
import { AdmissionActions, AdmissionForm, EducationPanel, registrationNumber, useAdmissionForm } from '@/components/Education';
import { rp } from '@/lib/format';
import styles from '@/components/Education.module.css';

export default function OnlineAdmission({ slug,catalog,initialPackage }) {
  const [result,setResult] = useState(null);
  const form = useAdmissionForm(catalog,async (input) => {
    const response = await fetch('/api/publik/pendaftaran',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({...input,slug})});
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Pendaftaran belum tersimpan.');
    setResult(data);
  }, initialPackage);
  return <main className={`${styles.portal} ${styles.screen}`}>
    <Link href={`/b/${slug}`}>← {catalog.business}</Link>
    <h1>Pendaftaran Peserta</h1>
    {result ? <EducationPanel title="Pendaftaran terkirim" icon="/persetujuan">
      {result.number && <b>{registrationNumber(result.number)} · {rp(result.price)}</b>}
      <p>Pengelola akan meninjau pendaftaran dan menghubungi wali melalui nomor yang Anda berikan.</p>
    </EducationPanel> : catalog.packages.length ? <>
      <AdmissionForm id="online-admission" form={form} catalog={catalog} portal/>
      <AdmissionActions id="online-admission" form={form} portal/>
    </> : <EducationPanel title="Belum ada paket tersedia"><p>Hubungi pengelola untuk informasi pendaftaran.</p></EducationPanel>}
  </main>;
}
