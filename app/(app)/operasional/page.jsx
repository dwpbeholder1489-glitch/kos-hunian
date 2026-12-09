'use client';
// Modul Bisnis: semua menu yang boleh dibuka, dikelompokkan sesuai profil navigasi jenis bisnis (lib/menu.js).
// Kotak cari memakai mesin Pencarian Bisnis yang SAMA dengan topbar & /pencarian (lib/search): data, fitur, laporan, aksi cepat.
import { useNavigationState } from '@/components/NavigationBack';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useKos } from '@/components/KosProvider';
import NavIcon from '@/components/NavIcon';
import { ModuleCards, lockedModuleForPath, moduleDetailsPath, requiredPlan } from '@/components/ModuleAccess';
import PageHelp from '@/components/PageHelp';
import { PageHeader } from '@/components/Page';
import SearchBox from '@/components/search/SearchBox';
import SearchResults from '@/components/search/SearchResults';
import { useBizSearch, readHistory, pushHistory } from '@/lib/search/useBizSearch';
import { isEducation } from '@/lib/business';
import { groupsFor, subOf, groupIcon } from '@/lib/menu';

export default function Operasional() {
  const { kos, kosId, user, moduleAccess } = useKos();
  const [q, setQ] = useNavigationState('operasional.q', '');
  const [deb, setDeb] = useState('');
  const [open, setOpen] = useState(null);
  const [filter, setFilter] = useNavigationState('operasional.filter', 'semua');
  const [hist, setHist] = useState([]);
  const ref = useRef(null);
  useEffect(() => { try { if (new URLSearchParams(window.location.search).get('cari')) ref.current?.focus(); } catch {} }, []);
  useEffect(() => { setHist(readHistory(user?.id, kosId)); }, [user?.id, kosId]);
  useEffect(() => { const t = setTimeout(() => setDeb(q), 250); return () => clearTimeout(t); }, [q]);
  const s = useBizSearch(deb, kos, kosId, { limit: 5 });
  if (!kos) return null;
  const groups = groupsFor(kos, { all: true }); // termasuk menu yang disembunyikan pemilik (akses tidak ditutup)
  const term = deb.trim();
  const submit = (t) => { const v = String(t ?? q).trim(); setQ(v); setDeb(v); if (v) setHist(pushHistory(user?.id, kosId, v)); };
  return (
    <div className="stack">
      <PageHeader title={isEducation(kos) ? "Semua Modul" : "Modul Bisnis"} help={<PageHelp page="operasional" />} />
      {!term && <ModuleCards access={moduleAccess} kos={kos} />}
      <SearchBox value={q} onChange={setQ} onSubmit={submit} kos={kos} history={hist} inputRef={ref} placeholder="Cari modul, fitur, data, atau laporan…" />
      {term ? (
        <>
          <SearchResults s={s} kos={kos} filter={filter} onFilter={setFilter} onPick={submit} compact />
          <Link href={`/pencarian?q=${encodeURIComponent(term)}`} className="small" style={{ justifySelf: 'start' }} onClick={() => pushHistory(user?.id, kosId, term)}>Buka di halaman Pencarian Bisnis →</Link>
        </>
      ) : (
        <div className="modlist">{groups.map(([k, name, desc, items]) => (
          <div key={k} className={'modgroup' + (open === k ? ' open' : '')}>
            <button className="modrow" aria-expanded={open === k} onClick={() => setOpen(open === k ? null : k)}>
              <span className="modic"><NavIcon name={groupIcon(k)} /></span><span className="t"><b>{name}</b><small>{desc}</small></span><Chev down={open === k} />
            </button>
            {open === k && <div className="modsub">{items.map(([h, l]) => {
              const lock = lockedModuleForPath(moduleAccess, h);
              return <Link key={h} href={lock ? moduleDetailsPath(lock) : h}>
                <NavIcon name={lock ? 'lock' : h} size={20} /><span className="t"><b>{l}</b>{lock
                  ? <small>{requiredPlan(moduleAccess, lock)?.name || 'Terkunci'}</small>
                  : subOf(h) && <small>{subOf(h)}</small>}</span><Chev />
              </Link>;
            })}</div>}
          </div>
        ))}</div>
      )}
    </div>
  );
}

function Chev({ down }) {
  return <svg className="chev" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true" style={{ transform: down ? 'rotate(90deg)' : undefined }}><path d="m9 6 6 6-6 6" /></svg>;
}
