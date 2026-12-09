'use client';
import { BackLink } from '@/components/NavigationBack';
import { useState } from 'react';
import { AdmissionActions, AdmissionForm, EducationPanel, registrationNumber, useAdmissionForm } from '@/components/Education';
import { compressImage } from '@/lib/image';
import { rp } from '@/lib/format';
import styles from '@/components/Education.module.css';

export default function OnlineAdmission({ slug,catalog,initialPackage,initialSession,sessionUnavailable,preferences }) {
  const [result,setResult] = useState(null);
  const [photo,setPhoto]=useState(null);
  const [photoBusy,setPhotoBusy]=useState(false);
  const [photoError,setPhotoError]=useState('');
  async function choosePhoto(event) {
    const file=event.target.files?.[0];
    event.target.value='';
    if(!file)return;
    setPhoto(null);setPhotoError('');setPhotoBusy(true);
    try {
      const preview=await compressImage(file,1000,0.85);
      const blob=await (await fetch(preview)).blob();
      if(blob.size>1024*1024)throw new Error('Foto terlalu besar.');
      setPhoto({preview,blob});
    } catch {setPhotoError('Foto tidak bisa dipakai. Pilih gambar JPG, PNG, atau WebP.');}
    finally {setPhotoBusy(false);}
  }
  const form = useAdmissionForm(catalog,async (input) => {
    if(!photo)throw new Error('Foto calon peserta wajib diisi.');
    const body=new FormData();
    body.set('data',JSON.stringify({...input,slug}));
    body.set('photo',photo.blob,'foto-calon-peserta.jpg');
    const response=await fetch('/api/publik/pendaftaran',{method:'POST',body});
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Pendaftaran belum tersimpan.');
    setResult(data);
  }, initialPackage, initialSession, ()=>photo?'':'Foto calon peserta wajib diisi.', preferences);
  return <main className={`${styles.portal} ${styles.screen}`}>
    <BackLink href={`/b/${slug}`}>← {catalog.business}</BackLink>
    <h1>Pendaftaran {form.participantLabel}</h1>
    {sessionUnavailable&&!result&&<p className="notice" role="status">Jadwal tersebut tidak tersedia. Anda dapat memilih sesi lain pada langkah Program & Paket.</p>}
    {initialSession&&!result&&<p>Permintaan booking {initialSession.name} akan ditinjau oleh pengelola.</p>}
    {result ? <EducationPanel title="Pendaftaran terkirim" icon="/persetujuan">
      {result.number && <b>{registrationNumber(result.number)} · {rp(result.price)}</b>}
      <p>Pengelola akan meninjau pendaftaran dan menghubungi {form.requireGuardian?'wali':'Anda'} melalui nomor yang diberikan.</p>
    </EducationPanel> : catalog.packages.length ? <>
      <AdmissionForm id="online-admission" form={form} catalog={catalog} portal photoInput={
        <div className={styles.requiredPhoto}>
          <label>
            <b>Foto calon peserta *</b>
            {photo&&<img src={photo.preview} alt="Pratinjau foto calon peserta"/>}
            <input type="file" accept="image/jpeg,image/png,image/webp,image/heic,image/heif" aria-required="true"
              onChange={choosePhoto} disabled={photoBusy} aria-describedby="photo-hint"/>
          </label>
          <small id="photo-hint">Gunakan foto wajah yang jelas. Foto hanya dapat dilihat oleh petugas yang berwenang.</small>
          {photoBusy&&<small role="status">Menyiapkan foto…</small>}
          {photoError&&<small role="alert">{photoError}</small>}
        </div>
      }/>
      <AdmissionActions id="online-admission" form={form} portal disabled={photoBusy}/>
    </> : <EducationPanel title="Belum ada paket tersedia"><p>Hubungi pengelola untuk informasi pendaftaran.</p></EducationPanel>}
  </main>;
}
