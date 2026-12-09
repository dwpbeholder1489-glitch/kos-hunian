'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import NavIcon from '@/components/NavIcon';
import { pathAllowed } from '@/lib/business';
import { SITE_URL } from '@/lib/plan';
import { supabase } from '@/lib/supabase';
import styles from './EducationAccessPanel.module.css';

const ROLES = [
  ['owners','Pemilik / Owner','Akses penuh untuk mengelola lembaga.','/karyawan','/karyawan','gold'],
  ['admins','Admin / Pengelola','Operasional mengikuti hak akses yang diberikan.','/karyawan','/sdm','blue'],
  ['teachers','Pelatih / Instruktur','Kelola kegiatan belajar sesuai penugasan.','/pengajar','/akun','blue'],
  ['participants','Peserta','Akses informasi belajar masing-masing.','/catatan/siswa','edu-cap','gold'],
  ['guardians','Orang Tua / Wali','Akun terverifikasi dengan akses yang masih berlaku.','/catatan/absensi','/penghuni','green'],
];
const FEATURES = [
  ['guardian','Akses orang tua / wali','Undangan dan akses akun wali.'],
  ['materials','Tampilkan materi & tugas','Mengikuti modul Materi dan Tugas yang diaktifkan.'],
  ['grades','Tampilkan nilai & progres','Hanya hasil yang dipublikasikan oleh pengajar.'],
  ['certificates','Unduh sertifikat','Hanya sertifikat yang diterbitkan untuk portal.'],
];
const FORMAT = new Intl.NumberFormat('id-ID');

function Switch({label,note,checked,disabled,onChange}) {
  return <label className={styles.switchRow}><span><b>{label}</b><small>{note}</small></span>
    <input type="checkbox" role="switch" checked={checked} disabled={disabled} onChange={e=>onChange(e.target.checked)}/>
  </label>;
}
function Panel({title,icon,subtitle,children}) {
  return <section className={styles.card}><header><NavIcon name={icon} size={23}/><div><h3>{title}</h3>
    {subtitle&&<p>{subtitle}</p>}</div></header>{children}
  </section>;
}

/** view: 'roles' or 'portal'. Optional notification links stay in the Settings shell. */
export function EducationAccessPanel({view,kosId,kos,canEdit,draft,edit,toggleModule}) {
  const [summary,setSummary]=useState({tenant:null,loading:true,data:null});
  const [refresh,setRefresh]=useState(0);
  const [copy,setCopy]=useState('');
  const input=useRef(null);
  const publicEnabled=draft?.modules?.public_portal!==false;
  const savedPublic=kos?.edu_settings?.modules?.public_portal;
  const savedAdmissions=kos?.edu_settings?.modules?.admissions;
  const savedRegistration=kos?.edu_settings?.portal?.registration;
  useEffect(()=>{
    if(!kosId)return;
    let current=true;
    setSummary({tenant:kosId,loading:true,data:null});
    setCopy('');
    supabase.rpc('edu_access_summary',{p_kos:kosId}).then(({data,error})=>{
      if(current)setSummary({tenant:kosId,loading:false,data:error?null:data});
    }).catch(()=>{if(current)setSummary({tenant:kosId,loading:false,data:null});});
    return()=>{current=false;};
  },[kosId,refresh,savedPublic,savedAdmissions,savedRegistration]);

  // Tenant switch never displays the previous tenant's counts or link.
  const data=summary.tenant===kosId?summary.data:null;
  const loading=summary.tenant!==kosId||summary.loading;
  const isAllowed=path=>Boolean(kos&&pathAllowed(kos,path));
  const canManageTeam=kos?.my_role==='pemilik'||kos?.role==='pemilik';
  const toolFor=(key,path)=>{
    if(['owners','admins'].includes(key)&&!canManageTeam)return null;
    if(key==='participants')return ['/catatan/siswa','/catatan/peserta'].find(isAllowed);
    return isAllowed(path)?path:null;
  };
  const portalActive=draft?.modules?.participant_portal!==false;
  const admissionsEnabled=draft?.modules?.admissions!==false;
  const portal=data?.public_portal;
  const slug=portal?.published&&typeof portal.slug==='string'&&/^[a-z0-9][a-z0-9-]{0,63}$/.test(portal.slug)?portal.slug:null;
  const url=slug?SITE_URL+'/b/'+encodeURIComponent(slug):null;
  const copied=async()=>{
    if(!url)return;
    try {await navigator.clipboard.writeText(url);setCopy('Tautan disalin.');}
    catch {input.current?.focus();input.current?.select();setCopy('Pilih Salin dari menu perangkat.');}
  };
  const moduleOff={materials:draft?.modules?.materials===false,grades:draft?.modules?.evaluation===false,certificates:draft?.modules?.certificates===false};

  if(view==='roles')return <Panel icon="/penghuni" title="Kelola Peran Pengguna"
    subtitle="Lihat jumlah pengguna per peran dan buka pengaturan akses yang berlaku.">
    {!loading&&!data&&<p className={styles.message}>Ringkasan belum bisa dimuat. <button type="button" onClick={()=>setRefresh(k=>k+1)}>Coba lagi</button></p>}
    <ul className={styles.roles}>{ROLES.map(([key,title,note,path,icon,tone])=>{
      const href=toolFor(key,path);
      const content=<><span data-tone={tone} className={styles.roleIcon}><NavIcon name={icon} size={20}/></span>
        <span className={styles.roleText}><b>{title}</b><small>{note}</small></span>
        <span className={styles.badge} aria-label={Number.isFinite(data?.counts?.[key])?FORMAT.format(data.counts[key])+' pengguna':loading?'Memuat':'Belum tersedia'}>
          {Number.isFinite(data?.counts?.[key])?FORMAT.format(data.counts[key]):'—'}
        </span>{href&&<NavIcon name="next" size={14}/>}</>;
      return <li key={key}>{href?<Link className={styles.roleRow} href={href}>{content}</Link>:<div className={styles.roleRow}>{content}</div>}</li>;
    })}</ul>
    <p className={styles.message}>Jumlah per peran bisa tumpang tindih. Pengubahan izin tim tetap di menu Karyawan.</p>
  </Panel>;
  if(view!=='portal')return null;
  return <div className={styles.stack}>
    <Panel icon="/halaman" title="Pengaturan Portal Peserta" subtitle="Perubahan berlaku setelah pengaturan disimpan.">
      <Switch label="Aktifkan Portal Peserta" note="Ruang pribadi peserta untuk jadwal dan perkembangan."
        checked={portalActive} disabled={!canEdit} onChange={v=>toggleModule('participant_portal',v)}/>
      {FEATURES.map(([key,label,note])=><Switch key={key} label={label} note={moduleOff[key]?'Aktifkan modul terkait terlebih dahulu.':note}
        checked={portalActive&&!moduleOff[key]&&draft?.portal?.[key]!==false}
        disabled={!canEdit||!portalActive||moduleOff[key]}
        onChange={v=>edit('portal',{...draft?.portal,[key]:v})}/>)}
      <p className={styles.message}>Jika tautan pribadi pernah dibagikan ke wali, cabut atau buat ulang tautan itu di Absensi untuk menghentikan akses lamanya.</p>
    </Panel>
    <Panel icon="/halaman" title="Tautan Portal Publik" subtitle="Halaman umum untuk katalog program dan pendaftaran. Tidak menampilkan tautan pribadi peserta.">
      <Switch label="Aktifkan Portal Publik" note="Publikasi dan hak akses paket tetap diatur oleh Portal Bisnis."
        checked={publicEnabled} disabled={!canEdit} onChange={v=>toggleModule('public_portal',v)}/>
      <Switch label="Registrasi mandiri (pendaftaran online)"
        note={admissionsEnabled?'Calon peserta mengisi formulir publik. Pendaftaran oleh admin tetap bisa dilakukan.':'Aktifkan modul Pendaftaran terlebih dahulu.'}
        checked={publicEnabled&&admissionsEnabled&&draft?.portal?.registration!==false}
        disabled={!canEdit||!publicEnabled||!admissionsEnabled} onChange={v=>edit('portal',{...draft?.portal,registration:v})}/>
      {url?<div className={styles.urlArea}>
        <div className={styles.urlRow}><input ref={input} aria-label="Tautan Portal Publik" readOnly value={url}/>
          <button type="button" onClick={copied}>Salin</button></div>
        <div className={styles.linkRow}><a href={url} target="_blank" rel="noopener noreferrer">Buka Portal Publik ↗</a>
          {isAllowed('/halaman')&&<Link href="/halaman">Atur publikasi</Link>}</div>
        {copy&&<p role="status" className={styles.message}>{copy}</p>}
      </div>:<div className={styles.urlArea}>
        <p className={styles.message}>{loading?'Memeriksa tautan…':!data?'Status portal belum bisa dimuat.':'Portal pendidikan belum tayang. Tautan akan muncul setelah portal tersedia dan dipublikasikan.'}</p>
        {isAllowed('/halaman')&&<Link href="/halaman">Atur Portal Bisnis ↗</Link>}
        {!loading&&!data&&<button type="button" onClick={()=>setRefresh(k=>k+1)}>Coba lagi</button>}
      </div>}
    </Panel>
  </div>;
}
