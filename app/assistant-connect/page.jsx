'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useKos } from '@/components/KosProvider';
import { Field, Loading } from '@/components/ui';
import { supabase } from '@/lib/supabase';
import { notifSignOut } from '@/lib/notif';

export default function AssistantConnect() {
  const { session, list } = useKos();
  const [query, setQuery] = useState(null);
  const [business, setBusiness] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => setQuery(window.location.search.slice(1)), []);
  const app = (query && { 'prasara-claude': 'Claude', 'prasara-chatgpt': 'ChatGPT' }[new URLSearchParams(query).get('client_id')]) || 'aplikasi chat';

  const email = session?.user?.email || 'ini';
  async function switchAccount() {
    setBusy(true);
    await notifSignOut();
    await supabase.auth.signOut();
    window.location.replace(`/masuk?lanjut=${encodeURIComponent('/assistant-connect?' + query)}`);
  }
  const owners = (list || []).filter((entry) => entry.owner_id === session?.user?.id && entry.setup_status === 'active' && !entry.closed_at);
  async function decide(decision) {
    setBusy(true);
    setError('');
    try {
      const response = await fetch('/api/assistant/authorize', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(session && { Authorization: `Bearer ${session.access_token}` }) },
        body: JSON.stringify({ query, decision, business }),
      });
      const result = await response.json();
      if (response.ok && result.redirect) {
        window.location.replace(result.redirect);
        return;
      }
      setError(result.error === 'activation_required'
        ? `Bisnis ini belum siap untuk ${app} di akun ${email}: akses Asisten Bisnis belum diaktifkan di Pengaturan → Integrasi → Asisten Bisnis, atau bisnis belum Paket Pro. Bila bisnis yang sudah Anda aktifkan ada di akun lain, tekan Ganti akun lalu masuk dengan akun itu.`
        : 'Permintaan koneksi tidak berlaku. Mulai lagi dari ' + app + '.');
    } catch {
      setError('PRASARA belum dapat menyelesaikan koneksi. Coba lagi.');
    }
    setBusy(false);
  }

  return <main className="auth stack">
    <h1>Hubungkan {app}</h1>
    <p>Pilih satu bisnis. {app} dapat membaca laporan laba rugi, neraca, arus kas, dan catatan biaya & kas bisnis yang Anda setujui.</p>
    <p className="small">Bila mode Pratinjau Anda nyalakan, {app} juga bisa menyiapkan <b>draf</b> biaya, prive, atau pendapatan lain. Draf tidak tercatat sampai Anda sendiri menekan Simpan di PRASARA.</p>
    {(query === null || session === undefined || (session && !list)) ? <Loading /> : <>
      {!query ? <p role="alert">Mulai permintaan koneksi dari ChatGPT atau Claude.</p> : !session ? <>
        <Link className="btn primary" href={`/masuk?lanjut=${encodeURIComponent('/assistant-connect?' + query)}`}>Masuk ke PRASARA</Link>
        <button type="button" disabled={busy} onClick={() => decide('deny')}>Tolak</button>
      </> : <form className="stack" onSubmit={(event) => { event.preventDefault(); decide('allow'); }}>
        <p className="small">Masuk sebagai <b>{email}</b>. Bukan akun yang benar? <button type="button" className="ghost sm" disabled={busy} onClick={switchAccount}>Ganti akun</button></p>
        <Field label="Bisnis yang diizinkan">
          <select required value={business} onChange={(event) => setBusiness(event.target.value)}>
            <option value="">Pilih bisnis</option>
            {owners.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
          </select>
        </Field>
        {!owners.length && <p>Akun ini belum memiliki bisnis aktif yang bisa dihubungkan.</p>}
        <button className="primary" disabled={busy || !business}>Izinkan akses</button>
        <button type="button" disabled={busy} onClick={() => decide('deny')}>Tolak</button>
      </form>}
      {error && <div className="notice bad" role="alert">{error}</div>}
    </>}
    <p className="small">Koneksi diperbarui otomatis sampai 30 hari dan dapat diputuskan kapan saja di Pengaturan › Integrasi › Asisten Bisnis.</p>
  </main>;
}
