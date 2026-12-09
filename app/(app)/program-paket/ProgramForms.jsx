'use client';
import { useState } from 'react';
import { supabase } from '@/lib/supabase';
import { useKos } from '@/components/KosProvider';
import { educationDuration, educationQuota } from '@/lib/education-defaults.mjs';
import { errMsg } from '@/lib/format';
import { Field, Sheet } from '@/components/ui';
import { EducationPanel, EducationSteps } from '@/components/Education';
import styles from '@/components/Education.module.css';

const programDefaults = {name:'',description:'',level:'',sessions:12,minutes:60,capacity:10,requirements:'',outcome:'',evaluation:'',curriculum:'',active:true};
const packageDefaults = {name:'',kind:'Bulanan',price:'',sessions:12,valid_days:30,promo_price:'',promo_until:'',active:true};
function PackageFields({ value, onChange }) {
  const set = (field) => (event) => onChange({...value,[field]:event.target.value});
  return <>
    <Field label="Nama paket *"><input required value={value.name} minLength={2} maxLength={100} onChange={set('name')}/></Field>
    <div className={styles.pair}><Field label="Jenis paket"><select value={value.kind} onChange={set('kind')}>{['Bulanan','Per sesi','Privat','Kelompok'].map((item) => <option key={item}>{item}</option>)}</select></Field>
      <Field label="Tarif (Rp) *"><input required type="number" min="0" max="999999999" step="1" value={value.price} onChange={set('price')}/></Field></div>
    <div className={styles.pair}><Field label="Jumlah sesi *"><input required type="number" min="1" max="500" value={value.sessions} onChange={set('sessions')}/></Field>
      <Field label="Masa berlaku (hari) *"><input required type="number" min="1" max="3650" value={value.valid_days} onChange={set('valid_days')}/></Field></div>
    <div className={styles.pair}><Field label="Harga promosi"><input type="number" min="0" max={value.price || undefined} value={value.promo_price ?? ''} onChange={set('promo_price')}/></Field>
      <Field label="Promosi sampai"><input type="date" value={value.promo_until || ''} onChange={set('promo_until')} required={value.promo_price != null && value.promo_price !== ''}/></Field></div>
    <label className="row"><input type="checkbox" checked={value.active} onChange={(e) => onChange({...value,active:e.target.checked})}/> Paket aktif</label>
  </>;
}

export function PackageForm({kosId,item,programs,onClose,onSaved}) {
  const {kos}=useKos();
  const [value,setValue] = useState(()=>({...packageDefaults,sessions:educationQuota(kos?.edu_settings,packageDefaults.sessions),...item,program_id:item.program_id || ''}));
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const save = async (event) => {
    event.preventDefault();
    if (busy) return;
    setBusy(true); setError('');
    const {error} = await supabase.rpc('edu_package_save',{p_kos:kosId,p_id:item.id || null,p:value});
    setBusy(false);
    if (error) return setError(errMsg(error));
    onSaved();
  };
  return <Sheet screen title={item.id ? 'Ubah Paket & Tarif' : 'Tambah Paket'} onClose={onClose}
    footer={<div className={styles.actions}><button className="primary" type="submit" form="package-form" disabled={busy}>{busy ? 'Menyimpan…' : 'Simpan paket'}</button></div>}>
    <form id="package-form" onSubmit={save} className={styles.screen}><EducationPanel title="Paket & Tarif" icon="/tagihan">
      <Field label="Program *"><select required disabled={Boolean(item.id || item.program_id)} value={value.program_id} onChange={(e) => setValue({...value,program_id:e.target.value})}>
        <option value="">Pilih program</option>{programs.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
      <PackageFields value={value} onChange={setValue}/>
    </EducationPanel>{error && <div role="alert" className="notice bad">{error}</div>}</form>
  </Sheet>;
}

export function ProgramForm({kosId,program,onClose,onSaved}) {
  const {kos}=useKos();
  const settings=kos?.edu_settings;
  const unit=String(settings?.learning_unit || 'Sesi').toLowerCase();
  const [value,setValue] = useState(()=>({...programDefaults,sessions:educationQuota(settings,programDefaults.sessions),minutes:educationDuration(settings,programDefaults.minutes),...program}));
  const [packageData,setPackage] = useState(()=>({...packageDefaults,sessions:educationQuota(settings,packageDefaults.sessions)}));
  const [addPackage,setAddPackage] = useState(false);
  const [step,setStep] = useState(0);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const input = (key,label,props = {}) => <Field label={label}><input {...props} value={value[key]} onChange={(e) => setValue({...value,[key]:e.target.value})}/></Field>;
  const text = (key,label,props = {}) => <Field label={label}><textarea {...props} value={value[key]} onChange={(e) => setValue({...value,[key]:e.target.value})}/></Field>;
  const advance = async (event) => {
    event.preventDefault();
    if (busy) return;
    if (step < 2) {setStep(step+1);return;}
    setError('');
    setBusy(true);
    const {data,error} = await supabase.rpc('edu_program_save',{p_kos:kosId,p_id:program?.id || null,p:{...value,initial_package:addPackage ? packageData : null}});
    setBusy(false);
    if (error) return setError(errMsg(error));
    onSaved(data);
  };
  return <Sheet screen title={program ? 'Ubah Program' : 'Tambah Program'} onClose={onClose}
    footer={<div className={styles.actions}>{step > 0 && <button type="button" disabled={busy} onClick={() => setStep(step-1)}>Kembali</button>}
      <button className="primary" type="submit" form="program-form" disabled={busy}>{busy ? 'Menyimpan…' : step < 2 ? 'Lanjutkan →' : 'Simpan program'}</button></div>}>
    <form id="program-form" onSubmit={advance} className={styles.screen}>
      <EducationSteps labels={['Informasi','Kurikulum','Tarif & Paket']} step={step}/>
      {step === 0 && <>
        <EducationPanel title="Informasi Program" icon="/layanan">{input('name','Nama program *',{required:true,maxLength:120})}{input('level','Level / tingkatan',{maxLength:80})}{text('description','Deskripsi program *',{required:true,rows:3,maxLength:3000})}</EducationPanel>
        <EducationPanel title="Pengaturan Program">
          <div className={styles.pair}>{input('sessions','Jumlah '+unit+' *',{required:true,type:'number',min:1,max:500})}{input('minutes','Durasi per '+unit+' (menit) *',{required:true,type:'number',min:1,max:720})}</div>
          {input('capacity','Kapasitas per kelas *',{required:true,type:'number',min:1,max:10000})}
          {text('requirements','Target usia & persyaratan',{rows:2,maxLength:2000})}
          <label className="row"><input type="checkbox" checked={value.active} onChange={(e) => setValue({...value,active:e.target.checked})}/> Status program aktif</label>
        </EducationPanel>
      </>}
      {step === 1 && <EducationPanel title="Kurikulum & Evaluasi" icon="/analisis">
        {text('outcome','Target kompetensi',{rows:2,maxLength:2000})}
        {text('curriculum','Kurikulum (satu materi per baris)',{rows:7,maxLength:12000,placeholder:'Orientasi dan tujuan belajar\nKonsep dasar\nLatihan terarah'})}
        {text('evaluation','Sistem evaluasi',{rows:3,maxLength:2000})}
      </EducationPanel>}
      {step === 2 && <EducationPanel title="Tarif & Paket" icon="/tagihan">
        <p>Satu program dapat memiliki beberapa paket. Tambahkan paket pertama sekarang atau atur tarif setelah program disimpan.</p>
        <label className="row"><input type="checkbox" checked={addPackage} onChange={(e) => setAddPackage(e.target.checked)}/> Tambahkan paket sekarang</label>
        {addPackage && <PackageFields value={packageData} onChange={setPackage}/>}
      </EducationPanel>}
      {error && <div role="alert" className="notice bad">{error}</div>}
    </form>
  </Sheet>;
}
