'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useKos } from '@/components/KosProvider';
import { Field, Loading } from '@/components/ui';

export default function AssistantConnect() {
  const { session, list } = useKos();
  const [query, setQuery] = useState(null);
  const [business, setBusiness] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => setQuery(window.location.search.slice(1)), []);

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
        ? 'Aktifkan akses baca bisnis ini di Pengaturan → Integrasi → Asisten Bisnis, lalu ulangi koneksi dari ChatGPT.'
        : 'Permintaan koneksi tidak berlaku. Mulai lagi dari ChatGPT.');
    } catch {
      setError('PRASARA belum dapat menyelesaikan koneksi. Coba lagi.');
    }
    setBusy(false);
  }

  return <main className="auth stack">
    <h1>Hubungkan ChatGPT</h1>
    <p>Pilih satu bisnis. ChatGPT dapat membaca laporan laba rugi, neraca, dan arus kas untuk bisnis yang Anda setujui.</p>
    {(query === null || session === undefined || (session && !list)) ? <Loading /> : <>
      {!query ? <p role="alert">Mulai permintaan koneksi dari ChatGPT.</p> : !session ? <>
        <Link className="btn primary" href={`/masuk?lanjut=${encodeURIComponent('/assistant-connect?' + query)}`}>Masuk ke PRASARA</Link>
        <button type="button" disabled={busy} onClick={() => decide('deny')}>Tolak</button>
      </> : <form className="stack" onSubmit={(event) => { event.preventDefault(); decide('allow'); }}>
        <Field label="Bisnis yang diizinkan">
          <select required value={business} onChange={(event) => setBusiness(event.target.value)}>
            <option value="">Pilih bisnis</option>
            {owners.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
          </select>
        </Field>
        {!owners.length && <p>Akun ini belum memiliki bisnis aktif yang bisa dihubungkan.</p>}
        <button className="primary" disabled={busy || !business}>Izinkan baca laporan</button>
        <button type="button" disabled={busy} onClick={() => decide('deny')}>Tolak</button>
      </form>}
      {error && <div className="notice bad" role="alert">{error}</div>}
    </>}
    <p className="small">Akses berlaku 8 jam dan dapat diputuskan kapan saja di Integrasi PRASARA.</p>
  </main>;
}
