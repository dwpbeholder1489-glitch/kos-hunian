'use client';
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { supabase } from '@/lib/supabase';
import { compressImage } from '@/lib/image';
import { angka } from '@/lib/format';
import NavIcon from '@/components/NavIcon';
import styles from './Peserta.module.css';

export const sectionTabs = [
  ['siswa', 'Peserta', '/penghuni'], ['kelas', 'Kelas', '/kamar'], ['program', 'Program', '/layanan'],
  ['absensi', 'Absensi', '/jadwal'], ['evaluasi', 'Progres', '/analisis'],
];
export const detailTabs = [['detail','Ringkasan'],['program','Program'],['sesi','Jadwal'],['evaluasi','Progres'],['lainnya','Lainnya']];
export const categories = [
  ['biodata','Biodata & Kontak Wali','Data pribadi peserta dan orang tua/wali','/penghuni','green'],
  ['absensi','Riwayat Absensi','Kehadiran di setiap sesi','/jadwal','blue'],
  ['evaluasi','Evaluasi & Perkembangan','Penilaian, catatan pelatih, dan progres','/analisis','gold'],
  ['tagihan','Tagihan & Pembayaran','Tagihan dan status pembayaran peserta','/tagihan','purple'],
  ['materi_tugas','Materi & Tugas','Materi belajar dan penugasan','/layanan','purple'],
  ['history','Catatan & Riwayat','Perubahan data dan aktivitas peserta','/aktivitas','gold'],
];
export function statusOf(row, cfg) {
  return row.data.status_peserta || cfg.statuses.find((status) => status.id === row.status_id)?.label || 'Aktif';
}
export const initials = (name) => String(name || '?').trim().split(/\s+/).slice(0,2).map((part) => part[0]).join('').toUpperCase();
export function latestProgress(rows, participant) {
  const record = rows?.filter((row) => row.data.peserta === participant.id && row.data.progres != null)
    .sort((first, second) => (second.data.tanggal || second.created_at || '').localeCompare(first.data.tanggal || first.created_at || ''))[0];
  const value = record?.data.progres ?? participant.data.progres ?? participant.data.progress;
  return value !== '' && value != null && Number.isFinite(Number(value)) && Number(value) >= 0 && Number(value) <= 100 ? Number(value) : null;
}
export function useRelated(kosId, cfg, enabled, keys, version) {
  const [records, setRecords] = useState({});
  const ids = useMemo(() => Object.fromEntries((cfg?.objects || []).filter((o) => o.active && keys.includes(o.key)).map((o) => [o.key,o.id])), [cfg, keys]);
  useEffect(() => {
    if (!enabled) return;
    let active = true;
    Promise.all(Object.entries(ids).map(async ([key,id]) => {
      const {data,error} = await supabase.rpc('bb_list',{p_kos:kosId,p_object:id,p_archived:false});
      return [key,error ? null : data || []];
    })).then((result) => { if (active) setRecords(Object.fromEntries(result)); });
    return () => { active = false; };
  }, [kosId, enabled, ids, version]);
  return records;
}
async function getToken() {
  return (await supabase.auth.getSession()).data.session?.access_token;
}
export async function saveParticipantPhoto(file, id, entity = 'bb_record') {
  const compressed = await compressImage(file, 850, 0.84);
  const photo = await (await fetch(compressed)).blob();
  const form = new FormData();
  form.append('entity',entity);
  form.append('id',id);
  form.append('file',photo,'foto-peserta.jpg');
  const result = await fetch('/api/lampiran',{method:'POST',headers:{authorization:'Bearer ' + await getToken()},body:form});
  if (!result.ok) throw new Error('Foto belum tersimpan. Unggah ulang dari Detail Peserta.');
}
export function ParticipantAvatar({ id, name, entity = 'bb_record' }) {
  const [photo,setPhoto] = useState(null);
  useEffect(() => {
    if (!id) return;
    const controller = new AbortController();
    getToken().then((token) => fetch(`/api/lampiran?entity=${encodeURIComponent(entity)}&id=${encodeURIComponent(id)}`,{
      headers:{authorization:'Bearer ' + token},signal:controller.signal,
    })).then((result) => result.ok ? result.json() : null).then((data) => {
      if (!controller.signal.aborted) setPhoto(data?.items?.find((item) => item.name === 'foto-peserta.jpg' && item.url)?.url || null);
    }).catch(() => {});
    return () => controller.abort();
  }, [id,entity]);
  return <span className={styles.avatar} aria-hidden="true">{photo ? <img src={photo} alt="" /> : initials(name)}</span>;
}
export function ParticipantNav({ objects, current, participantKey }) {
  const available = new Set(objects.map((item) => item.key));
  return <nav className={styles.moduleTabs} aria-label="Modul pendidikan">{sectionTabs.map(([key,label,icon]) => {
    const target = key === 'siswa' ? participantKey : key;
    const content = <><NavIcon name={icon} size={20}/>{label}</>;
    return available.has(target) ? <Link className={current === target ? styles.selected : ''} aria-current={current === target ? 'page' : undefined} key={key} href={key === 'program' ? '/program-paket' : `/catatan/${target}`}>{content}</Link>
      : <span key={key} aria-disabled="true" title="Modul belum tersedia">{content}</span>;
  })}</nav>;
}
export function ParticipantSummary({ rows, cfg }) {
  const stats = [['Total','/penghuni','neutral'],['Aktif','/karyawan','green'],['Baru','/crm','blue'],['Selesai','/layanan','purple']];
  return <section className={styles.summary} aria-label="Ringkasan peserta">{stats.map(([label,icon,tone]) => <div key={label} data-tone={tone}>
    <NavIcon name={icon} size={21}/><b>{angka(label === 'Total' ? rows.length : rows.filter((row) => statusOf(row,cfg) === label).length)}</b><small>{label}</small>
  </div>)}</section>;
}
