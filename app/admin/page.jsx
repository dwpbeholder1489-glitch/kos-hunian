'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { supabase } from '@/lib/supabase';
import { useKos } from '@/components/KosProvider';
import PageHelp from '@/components/PageHelp';
import styles from './master.module.css';
import { Loading, Tile } from '@/components/ui';
import { rp, angka, errMsg } from '@/lib/format';
import { can, canViewRegistration } from '@/lib/admin';

const pct = (a, b) => (b ? Math.round((a / b) * 100) : null);
const change = (now, prev) => (prev ? `${now >= prev ? '+' : ''}${Math.round(((now - prev) / prev) * 100)}% dari 30 hari sebelumnya` : 'belum ada pembanding');

// Dashboard bisnis PRASARA: semua angka dari database (bisnis milik admin tidak dihitung)
export default function AdminHome() {
  const { adminMe } = useKos();
  const [overview, setOverview] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const requestKey = JSON.stringify([adminMe?.email, adminMe?.role, adminMe?.perms, attempt]);
  useEffect(() => {
    if (!can(adminMe, 'dashboard.view')) return;
    let active = true;
    supabase.rpc('admin_overview').then(({ data, error }) => {
      if (!active) return;
      setOverview({ requestKey, data, err: error ? errMsg(error) : (!data ? 'Data belum tersedia.' : null) });
    });
    return () => { active = false; };
  }, [adminMe, requestKey]);

  if (!can(adminMe, 'dashboard.view')) {
    return <div className="stack"><h2>Selamat datang</h2><p className="muted">Pilih menu di atas sesuai tugas Anda.</p></div>;
  }
  const current = overview?.requestKey === requestKey ? overview : null;
  if (current?.err) return <div className="notice bad" role="alert">{current.err.includes('admin_overview') ? 'Database sedang diperbarui.' : current.err} <button onClick={() => setAttempt(attempt + 1)}>Coba lagi</button></div>;
  if (!current?.data) return <Loading />;
  const o = current.data;

  const paying = (o.plans.dasar || 0) + (o.plans.bisnis || 0) + (o.plans.standar || 0) + o.plans.pro;

  // Peringatan bisnis dengan prioritas
  const alerts = [
    o.pending_old > 0 && ['Tinggi', 'bad', `${o.pending_old} pembayaran langganan menunggu verifikasi lebih dari 24 jam`, '/admin/langganan'],
    o.pending_payments > o.pending_old && ['Sedang', 'gold', `${o.pending_payments - o.pending_old} pembayaran langganan baru menunggu verifikasi`, '/admin/langganan'],
    o.trial_ending > 0 && ['Sedang', 'gold', `${o.trial_ending} masa coba berakhir dalam 3 hari`, '/admin/pelanggan?f=trial'],
    o.expiring > 0 && ['Sedang', 'gold', `${o.expiring} langganan berakhir dalam 7 hari`, '/admin/pelanggan?f=expiring'],
    o.new_prev_30 > 0 && o.new_30 < o.new_prev_30 * 0.7 && ['Rendah', 'void', `Pendaftaran turun: ${o.new_30} vs ${o.new_prev_30} pada 30 hari sebelumnya`, null],
  ].filter(Boolean).filter(([, , , href]) => !href || (href === '/admin/langganan' ? can(adminMe, 'payments.view') : can(adminMe, 'customers.view')));

  return (
    <div className="stack">
      <div className="row"><h2>Pusat Kendali Platform</h2><PageHelp page="admin" /></div>
      <p className="small muted" style={{ margin: 0 }}>Ringkasan operasional PRASARA. Bisnis milik akun admin tidak ikut dihitung.</p>
      <div className={styles.metrics}>
        <Tile label="Bisnis terdaftar" value={angka(o.businesses)} sub={`${angka(o.accounts)} akun · +${o.new_30} dalam 30 hari`} />
        <Tile label="Berlangganan" value={angka(paying)} sub={`${o.plans.trial} masa coba · ${o.plans.gratis} gratis`} />
        {can(adminMe, 'finance.view') && o.mrr != null && <Tile label="MRR" value={rp(o.mrr)} sub="langganan aktif × harga bulanan" />}
        {can(adminMe, 'finance.view') && o.revenue_30 != null && <Tile label="Pembayaran masuk 30 hari" value={rp(o.revenue_30)} sub={change(Number(o.revenue_30), Number(o.revenue_prev_30))} />}
        <Tile label="Konversi" value={o.businesses ? `${pct(paying, o.businesses)}%` : '—'} sub="bisnis berbayar ÷ semua bisnis" />
        <Tile label="Langganan habis" value={angka(o.expired)} tone={o.expired ? 'bad' : ''} sub="pernah bayar, sudah lewat" />
      </div>

      <section className="panel">
        <h3>Perlu perhatian</h3>
        {alerts.length === 0 ? <span className="small muted">Tidak ada yang perlu ditindaklanjuti.</span> : <div className="list">{alerts.map(([p, tone, text, href]) => (
          <div className="li" key={text}><span><span className={'chip ' + tone} style={{ marginRight: 8 }}>{p}</span>{text}</span>{href && <Link href={href} className="small">Buka ›</Link>}</div>
        ))}</div>}
      </section>

      <div className="cols">
        <section className="panel">
          <h3>Pelanggan per paket</h3>
          {[['Masa coba', o.plans.trial], ['Gratis', o.plans.gratis], ['Dasar', o.plans.dasar || 0], ['Bisnis', o.plans.bisnis || 0], ...(o.plans.standar ? [['Standar (lama)', o.plans.standar]] : []), ['Pro', o.plans.pro]].map(([l, n]) => (
            <div key={l} className="stack" style={{ gap: 4 }}>
              <div className="row between small"><span>{l}</span><b>{n} ({o.businesses ? pct(n, o.businesses) : 0}%)</b></div>
              <div className="pbar"><span style={{ width: `${o.businesses ? (n / o.businesses) * 100 : 0}%` }} /></div>
            </div>
          ))}
        </section>
        <section className="panel">
          <h3>Platform</h3>
          <div className="list">
            <div className="li"><span>Bisnis Properti & Sewa</span><b>{o.by_type.properti || 0}</b></div>
            <div className="li"><span>Bisnis Retail & Grosir</span><b>{o.by_type.retail || 0}</b></div>
            <div className="li"><span>Pendaftaran dalam 30 hari</span><b>{angka(o.new_30)}</b></div>
          </div>
        </section>
      </div>

      <section className="panel">
        <h3>Tindakan cepat</h3>
        <div className="row">
          {can(adminMe, 'customers.view') && <Link href="/admin/pelanggan" className="btn">Cari pelanggan</Link>}
          {canViewRegistration(adminMe) && <Link href="/admin/pendaftaran" className="btn">Antrean pendaftaran</Link>}
          {can(adminMe, 'customers.view') && <Link href="/admin/pelanggan?f=trial"><button>Masa coba hampir habis</button></Link>}
          {can(adminMe, 'customers.view') && <Link href="/admin/pelanggan?f=risk"><button>Periksa skor pelanggan</button></Link>}
          {can(adminMe, 'customers.view') && <Link href="/admin/pelanggan?f=idle"><button>Pelanggan tidak aktif</button></Link>}
          {can(adminMe, 'payments.view') && <Link href="/admin/langganan"><button>Verifikasi pembayaran</button></Link>}
          {can(adminMe, 'audit.view') && <Link href="/admin/aktivitas"><button>Catatan audit</button></Link>}
        </div>
      </section>
    </div>
  );
}
