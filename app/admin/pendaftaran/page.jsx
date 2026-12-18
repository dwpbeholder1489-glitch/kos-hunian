'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useKos } from '@/components/KosProvider';
import { Empty, Loading } from '@/components/ui';
import { canViewRegistration } from '@/lib/admin';
import { supabase } from '@/lib/supabase';

const filters = {
  all: 'Semua status', unverified: 'Email belum terverifikasi',
  draft_incomplete: 'Draf belum selesai', workspace_exists: 'Ruang bisnis sudah ada',
};
const stamp = new Intl.DateTimeFormat('id-ID', {
  dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Jakarta',
});
const size = 25;

export default function AdminRegistration() {
  const { adminMe } = useKos();
  const permitted = canViewRegistration(adminMe);
  const [status, setStatus] = useState('all');
  const [offset, setOffset] = useState(0);
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState(null);
  const requestKey = `${adminMe?.email || ''}:${status}:${offset}:${attempt}`;

  useEffect(() => {
    if (!permitted) return;
    let active = true;
    supabase.rpc('admin_registration_queue', { p_status: status, p_limit: size, p_offset: offset })
      .then(({ data, error }) => {
        if (active) setResult({ requestKey, data, failed: Boolean(error) || !data });
      }).catch(() => { if (active) setResult({ requestKey, failed: true }); });
    return () => { active = false; };
  }, [permitted, status, offset, requestKey]);

  if (!permitted) return <Empty title="Tidak punya izin melihat pendaftaran" />;
  const current = result?.requestKey === requestKey ? result : null;
  return (
    <div className="stack">
      <h2>Pendaftaran</h2>
      <p className="small muted">Draf atau ruang bisnis yang tercatat dalam 90 hari terakhir. Ruang bisnis yang sudah ada bukan bukti persetujuan manual. Halaman ini tidak mengaktifkan akun dan tidak membuka isi draf.</p>
      <label>Status <select value={status} onChange={(event) => { setStatus(event.target.value); setOffset(0); }}>
        {Object.entries(filters).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select></label>
      {!current ? <Loading /> : current.failed ? (
        <div className="notice bad" role="alert">Antrean belum bisa dimuat. <button onClick={() => setAttempt(attempt + 1)}>Coba lagi</button></div>
      ) : current.data.rows.length === 0 ? <Empty title="Tidak ada pendaftaran pada pilihan ini" /> : (
        <section className="panel" aria-label="Hasil antrean pendaftaran"><div className="list">
          {current.data.rows.map((row) => <div className="li" key={row.user_id}>
            <div className="main">
              <b>{row.business_name || 'Belum ada ruang bisnis'}</b>
              <span className="small muted">{row.email || 'Email tidak tersedia'}</span>
              <span className="small muted">{row.activity_at ? stamp.format(new Date(row.activity_at)) + ' WIB' : '—'}</span>
              {row.business_id && <Link href={`/admin/pelanggan/${row.business_id}`} className="small">Buka profil bisnis</Link>}
            </div>
            <span className={`chip ${row.status === 'workspace_exists' ? 'good' : 'info'}`}>{filters[row.status] || 'Status belum tersedia'}</span>
          </div>)}
        </div></section>
      )}
      <nav className="row" aria-label="Halaman pendaftaran">
        <button disabled={offset === 0 || !current} onClick={() => setOffset(Math.max(0, offset - size))}>Sebelumnya</button>
        <span className="small">Halaman {offset / size + 1}</span>
        <button disabled={!current?.data?.has_more} onClick={() => setOffset(offset + size)}>Berikutnya</button>
      </nav>
    </div>
  );
}
