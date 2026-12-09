'use client';
// Pencarian Bisnis (Intelligent Global Search) — gambar acuan pemilik 29 Nov 2026.
// Kata cari di URL (?q=) agar bisa dibagikan/kembali; hasil dari mesin terpadu lib/search (sama dengan topbar & Modul Bisnis).
import { useNavigationState } from '@/components/NavigationBack';
import { useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useKos } from '@/components/KosProvider';
import PageHelp from '@/components/PageHelp';
import { PageHeader } from '@/components/Page';
import { Loading } from '@/components/ui';
import SearchBox from '@/components/search/SearchBox';
import SearchResults, { Chips } from '@/components/search/SearchResults';
import { useBizSearch, readHistory, pushHistory, clearHistory } from '@/lib/search/useBizSearch';
import { examplesFor } from '@/lib/search/engine';
import css from '@/components/search/search.module.css';

export default function Pencarian() {
  const { kos, kosId, user } = useKos();
  const router = useRouter();
  const sp = useSearchParams();
  const urlQ = (sp.get('q') || '').slice(0, 120);
  const [text, setText] = useState(urlQ);
  const [q, setQ] = useState(urlQ);
  const [filter, setFilter] = useNavigationState('pencarian.filter', 'semua');
  const [hist, setHist] = useState([]);
  useEffect(() => { setHist(readHistory(user?.id, kosId)); }, [user?.id, kosId]);
  useEffect(() => { setText(urlQ); setQ(urlQ); }, [urlQ]);
  // hasil ikut berubah saat mengetik (jeda singkat), URL & riwayat diperbarui saat Enter/ketuk saran
  useEffect(() => { const t = setTimeout(() => setQ(text), 250); return () => clearTimeout(t); }, [text]);
  const s = useBizSearch(q, kos, kosId);
  const submit = (t) => {
    const v = String(t ?? text).trim();
    setText(v); setQ(v); setFilter('semua');
    if (v) setHist(pushHistory(user?.id, kosId, v));
    router.replace(v ? `/pencarian?q=${encodeURIComponent(v)}` : '/pencarian', { scroll: false });
  };
  if (!kos) return <Loading />;
  const examples = examplesFor(kos).slice(0, 5);
  return (
    <div className="stack">
      <PageHeader title="Pencarian Bisnis" help={<PageHelp page="pencarian" />} desc="Cari data, fitur, laporan, atau lakukan tindakan bisnis dengan lebih cepat dan spesifik." />
      <SearchBox value={text} onChange={setText} onSubmit={submit} kos={kos} history={hist} autoFocus={!urlQ} />
      <Chips items={examples} onPick={submit} />
      {q.trim() ? (
        <>
          <div className={css.rowHead} style={{ alignItems: 'baseline', flexWrap: 'wrap' }}>
            <div>
              <h3 style={{ margin: 0, fontSize: 19 }}>Hasil Pencarian: <span style={{ color: 'var(--gold)' }}>“{q.trim()}”</span></h3>
              <p className={css.note} style={{ fontSize: 13.5 }}>Menampilkan data, fitur, dan laporan yang relevan{s.a?.period ? ` · periode ${s.a.period.label.toLowerCase()}` : ''}.</p>
            </div>
          </div>
          <SearchResults s={s} kos={kos} filter={filter} onFilter={setFilter} onPick={submit} />
        </>
      ) : (
        <section className={css.side}>
          <h3>Pencarian terakhir</h3>
          {hist.length ? <>
            {hist.map((t) => <button key={t} type="button" className={css.sideItem} onClick={() => submit(t)}>{t}</button>)}
            <button type="button" className="ghost sm" style={{ justifySelf: 'start', marginTop: 6 }} onClick={() => setHist(clearHistory(user?.id, kosId))}>Hapus riwayat</button>
          </> : <p className={css.note}>Belum ada. Ketik pertanyaan dengan bahasa sehari-hari, misalnya “siapa belum bayar” atau “laba bulan lalu”. Riwayat hanya disimpan di perangkat ini.</p>}
        </section>
      )}
    </div>
  );
}
