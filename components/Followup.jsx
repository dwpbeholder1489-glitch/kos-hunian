'use client';
// Pusat Tindak Lanjut — komponen bersama: data (followup_list), kartu Beranda, kartu temuan, chip status/prioritas.
// Aturan tampilan HANYA lib/followup.js; deteksi & status di database (followup_*).
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { useKos } from '@/components/KosProvider';
import NavIcon from '@/components/NavIcon';
import { canArea, moduleOn } from '@/lib/business';
import { errMsg } from '@/lib/format';
import { followupView, sortFollowups, openCount, STATUS, PRIORITY } from '@/lib/followup';
import styles from './Followup.module.css';

export const fuStyles = styles;

// need = { area, module } → boleh menampilkan tombol tindakan?
export const okNeed = (kos) => (need) => !need || (canArea(kos, need.area) && (!need.module || moduleOn(kos, need.module)));

const missingRpc = (e) => /followup_(list|get|set|history)/.test(e || '') && /function|schema cache/i.test(e || '');
export const fuErr = (e) => (missingRpc(e) ? 'Pusat Tindak Lanjut sedang dipasang di server. Coba lagi beberapa menit lagi.' : e);

export function useFollowupRefresh(enabled, setTick) {
  useEffect(() => {
    if (!enabled) return;
    const refresh = () => { if (!document.hidden) setTick((tick) => tick + 1); };
    const timer = setInterval(refresh, 30000);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [enabled, setTick]);
}

export function useFollowups() {
  const { kosId, ver } = useKos();
  const path = usePathname();
  const [d, setD] = useState(null);
  const [err, setErr] = useState(null);
  const [tick, setTick] = useState(0);
  useFollowupRefresh(Boolean(kosId) && path === '/tindak-lanjut', setTick);
  useEffect(() => {
    if (!kosId) return undefined;
    let alive = true;
    supabase.rpc('followup_list', { p_kos: kosId }).then(({ data, error }) => {
      if (!alive) return;
      if (error) setErr(fuErr(errMsg(error))); else { setErr(null); setD(data); }
    }, () => {});
    return () => { alive = false; };
  }, [kosId, ver, path, tick]);
  return { d, err, reload: () => setTick((t) => t + 1) };
}

export function PriorityChip({ p, short }) {
  const [l, tone] = PRIORITY[p] || PRIORITY.sedang;
  if (short && p !== 'tinggi') return null;
  return <span className={`${styles.badge} ${styles['t_' + tone]}`}>{short ? 'Prioritas' : l}</span>;
}
export function StatusChip({ s }) {
  const st = STATUS[s];
  return st ? <span className={`${styles.badge} ${styles['s_' + st[1]]}`}>{st[0]}</span> : null;
}

// Kartu satu temuan di daftar
export function FollowupItem({ f, kos }) {
  const v = followupView(f, okNeed(kos));
  if (!v) return null;
  return (
    <Link href={`/tindak-lanjut/${v.code}`} className={`${styles.item} ${styles['p_' + v.priority]}`} data-status={v.status}>
      <span className={styles.ic}><NavIcon name={v.icon} size={24} /></span>
      <span className={styles.body}>
        <span className={styles.head}><b>{v.title}</b><PriorityChip p={v.priority} short />{v.status !== 'baru' && <StatusChip s={v.status} />}</span>
        <span className={styles.reason}>{v.reason}</span>
        {v.status === 'ditunda' && f.snooze_until && <span className={styles.meta}>Ditunda sampai {f.snooze_until.split('-').reverse().join('-')}</span>}
      </span>
      <NavIcon name="next" size={18} />
    </Link>
  );
}

// Kartu Beranda: "N Hal yang Perlu Ditindaklanjuti"
export default function FollowupCard() {
  const { kos } = useKos();
  const { d } = useFollowups();
  if (!d || !kos) return null;
  const list = sortFollowups(d.items).filter((f) => f.status === 'baru' || f.status === 'proses');
  const n = openCount(d.items);
  if (!n) {
    return (
      <Link href="/tindak-lanjut" className={styles.homeOk}>
        <NavIcon name="/tindak-lanjut" size={20} />
        <span><b>Tidak ada yang perlu ditindaklanjuti</b><small>{d.selesai_7 ? `${d.selesai_7} hal selesai dalam 7 hari terakhir` : 'Pusat Tindak Lanjut memantau data bisnis Anda'}</small></span>
        <NavIcon name="next" size={16} />
      </Link>
    );
  }
  const high = list.filter((f) => f.priority === 'tinggi').length;
  const names = list.slice(0, 3).map((f) => followupView(f)?.title).filter(Boolean);
  return (
    <Link href="/tindak-lanjut" className={styles.home} aria-label={`${n} hal yang perlu ditindaklanjuti`}>
      <span className={styles.bolt} aria-hidden="true"><svg width="26" height="26" viewBox="0 0 24 24" fill="currentColor"><path d="M13 2 4 14h7l-1 8 9-12h-7z" /></svg></span>
      <span className={styles.homeBody}>
        <b>{n} Hal yang Perlu Ditindaklanjuti</b>
        <small>{high ? `${high} prioritas tinggi · ` : ''}{names.join(' · ')}</small>
      </span>
      <NavIcon name="next" size={20} />
    </Link>
  );
}
