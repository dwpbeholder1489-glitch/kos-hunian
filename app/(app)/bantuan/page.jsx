'use client';
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useKos } from '@/components/KosProvider';
import TourCatalog from '@/components/TourCatalog';
import { knowledgeFor } from '@/lib/learning';
import { HELP_CATS } from '@/lib/help';
import { BUSINESS } from '@/lib/plan';
import Tickets from '@/components/Tickets';
import SupportAccess from '@/components/SupportAccess';
import { supabase } from '@/lib/supabase';
import { notifSignOut } from '@/lib/notif';

export default function Bantuan() {
  const { kos } = useKos();
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(null);
  // Tautan dari Pencarian Bisnis: /bantuan?q=<pertanyaan>&buka=<id jawaban>
  useEffect(() => { try { const u = new URLSearchParams(window.location.search); if (u.get('q')) setQ(u.get('q').slice(0, 120)); if (u.get('buka')) setOpen(u.get('buka')); } catch { /* abaikan */ } }, []);
  const hasil = useMemo(() => knowledgeFor(kos, q), [kos, q]);
  const categories = HELP_CATS.filter(([cat]) => hasil.some((h) => h.cat === cat));
  const wa = `https://wa.me/${BUSINESS.whatsapp}?text=${encodeURIComponent(`Halo tim PRASARA, saya menggunakan PRASARA untuk ${kos?.name || 'kos'}. Saya butuh bantuan: `)}`;

  const Item = ({ h }) => (
    <div className="li" style={{ flexDirection: 'column', alignItems: 'stretch' }}>
      <button className="ghost" style={{ textAlign: 'left', padding: '4px 0', minHeight: 40, color: 'var(--fg)', display: 'flex', justifyContent: 'space-between', gap: 8 }}
        aria-expanded={open === h.id} onClick={() => setOpen(open === h.id ? null : h.id)}>
        <span>{h.q}</span><span className="muted">{open === h.id ? '−' : '+'}</span>
      </button>
      {open === h.id && (
        <div className="stack" style={{ gap: 8, paddingBottom: 6 }}>
          <ol style={{ margin: 0, paddingLeft: 20, display: 'flex', flexDirection: 'column', gap: 4 }}>{h.a.map((s) => <li key={s}>{s}</li>)}</ol>
          {h.tip && <div className="notice">{h.tip}</div>}
          <div className="row">
            <Link href={h.href}><button className="sm primary">Buka menunya</button></Link>
            <Link href={`/panduan#langkah-${h.step}`} className="small">Lihat dengan gambar →</Link>
          </div>
        </div>
      )}
    </div>
  );

  return (
    <div className="stack">
      <h2>Panduan &amp; Bantuan</h2>
      <div id="tur"><TourCatalog kos={kos} /></div>
      <section className="panel" style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}><span><b>Learning Center</b><br /><span className="small muted">Materi bertahap, simulasi DEMO, evaluasi, dan progres belajar.</span></span><Link href="/learning-center"><button className="primary">Buka Learning Center</button></Link></section>
      <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Ketik pertanyaan, mis. penghuni lama, kwitansi, prive" aria-label="Cari bantuan" />
      {q.trim() ? (
        <section className="panel">
          <span className="label">{hasil.length ? `${hasil.length} jawaban` : 'Belum ada jawaban untuk kata itu'}</span>
          <div className="list">{hasil.map((h) => <Item key={h.id} h={h} />)}</div>
        </section>
      ) : categories.map(([cat, name]) => (
        <section className="panel" key={cat}>
          <h3>{name}</h3>
          <div className="list">{hasil.filter((h) => h.cat === cat).map((h) => <Item key={h.id} h={h} />)}</div>
        </section>
      ))}
      <Tickets />
      <SupportAccess />
      <section className="panel" style={{ textAlign: 'center', alignItems: 'center' }}>
        <b>Belum terjawab?</b>
        <span className="small muted">Buat tiket di atas, atau kirim pertanyaan lewat WhatsApp. Kami balas paling lambat 1×24 jam pada hari kerja.</span>
        <a href={wa} target="_blank" rel="noreferrer"><button className="primary">Tanya via WhatsApp</button></a>
        <Link href="/panduan" className="small">Baca panduan lengkap bergambar →</Link>
      </section>
      <button className="ghost" onClick={async () => { await notifSignOut(); await supabase.auth.signOut(); window.location.href = '/masuk'; }}>Keluar dari akun</button>
    </div>
  );
}
