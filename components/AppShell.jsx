'use client';
import OwnerTerminalEntry from '@/components/owner-terminal/OwnerTerminalEntry';
import { HeaderBack } from '@/components/NavigationBack';
// Shell aplikasi untuk tablet & desktop (Unified Design System §5–6, §15).
// - Sidebar: ≥1024px lebar penuh (bisa diciutkan, disimpan per perangkat); 768–1023px icon rail.
// - Topbar: tombol menu, pencarian menu, aksi cepat, notifikasi, bantuan, bagikan, profil.
// - HP (<768px) tidak memakai komponen ini: tetap header + menu bawah di app/(app)/layout.jsx.
// Isi menu SELALU dari sectionsFor/quickFor (profil navigasi per jenis bisnis + pengaturan pemilik; sudah tersaring paket, modul aktif, peran).
import { moduleDetailsPath, requiredPlan } from '@/components/ModuleAccess';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import NavIcon from '@/components/NavIcon';
import { LogoMark } from '@/components/Logo';
import { useKos } from '@/components/KosProvider';
import { supabase } from '@/lib/supabase';
import { notifSignOut } from '@/lib/notif';
import { logoUrl } from '@/lib/logo';
import { SIDE_KEY } from '@/lib/theme';
import { isKuliner, typeOf, roleOf, ROLES, isDraft, homeOf } from '@/lib/business';
import { sectionsFor, bizIcon, crumbsFor, groupIcon, pinsFor, educationMenuIcon } from '@/lib/menu';
import QuickPanel from '@/components/QuickPanel';
import { useBizSearch, readHistory, pushHistory } from '@/lib/search/useBizSearch';
import { autocomplete, entityLink, ENTITY_LABEL, ENTITY_ICON } from '@/lib/search/engine';

const Chev = ({ dir = 'down', size = 16 }) => (
  <svg className="chev" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={{ down: 'm6 9 6 6 6-6', right: 'm9 6 6 6-6 6', left: 'm15 6-6 6 6 6' }[dir]} />
  </svg>
);

// Tutup saat klik di luar / Esc
function useDismiss(open, ref, close) {
  useEffect(() => {
    if (!open) return;
    const p = (e) => { if (ref.current && !ref.current.contains(e.target)) close(); };
    const k = (e) => { if (e.key === 'Escape') close(true); };
    document.addEventListener('pointerdown', p);
    document.addEventListener('keydown', k);
    return () => { document.removeEventListener('pointerdown', p); document.removeEventListener('keydown', k); };
  }, [open, ref, close]);
}

// Menu tarik-turun yang bisa dipakai ulang (klik/ketuk untuk buka, klik di luar atau Esc untuk tutup)
export function Dropdown({ label, button, className = 'helpbtn', align = 'right', children }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const close = (focus) => { setOpen(false); if (focus === true) ref.current?.querySelector('button')?.focus(); };
  useDismiss(open, ref, close);
  return (
    <div className="dd" ref={ref}>
      <button type="button" className={className} aria-haspopup="menu" aria-expanded={open} aria-label={label} title={label} onClick={() => setOpen(!open)}>{button}</button>
      {open && <div className={'dd-menu ' + align} role="menu" onClick={(e) => { if (e.target.closest('a,[data-close]')) setOpen(false); }}>{children}</div>}
    </div>
  );
}

function BizMark({ kos, size = 34 }) {
  const url = logoUrl(kos.profile?.logo_path);
  return <span className="bizmark" style={{ width: size, height: size }} aria-hidden="true">{url ? <img src={url} alt="" /> : <NavIcon name={bizIcon(kos)} size={Math.round(size * 0.55)} />}</span>;
}

export const isMiniNow = () => typeof window !== 'undefined' && (window.innerWidth < 1024 || document.documentElement.dataset.side === 'mini');

export function toggleSide() {
  const d = document.documentElement;
  if (d.dataset.side === 'mini') { delete d.dataset.side; try { localStorage.removeItem(SIDE_KEY); } catch {} }
  else { d.dataset.side = 'mini'; try { localStorage.setItem(SIDE_KEY, 'mini'); } catch {} }
  window.dispatchEvent(new Event('prasara-side'));
}

function useMini() {
  const [m, setM] = useState(false);
  useEffect(() => {
    const f = () => setM(document.documentElement.dataset.side === 'mini');
    f();
    window.addEventListener('prasara-side', f);
    return () => window.removeEventListener('prasara-side', f);
  }, []);
  return m;
}

export function Sidebar({ kos, path, on, admin, onBiz, moduleAccess }) {
  const home = homeOf(kos);
  const secs = sectionsFor(kos);
  const pins = pinsFor(kos);
  const all = secs.flatMap(([, , gs]) => gs);
  const curG = all.find(([, , , items]) => items.some(([h]) => on(h)))?.[0] || null;
  const [open, setOpen] = useState(() => new Set(curG ? [curG] : []));
  const [fly, setFly] = useState(null); // { k, top } — menu kelompok saat sidebar ciut
  const flyRef = useRef(null);
  const [tip, setTip] = useState(null); // { text, top } — label saat sidebar ciut (hover / fokus keyboard)
  const mini = useMini();
  useEffect(() => { if (curG) setOpen((s) => (s.has(curG) ? s : new Set([...s, curG]))); }, [curG]);
  useEffect(() => { setFly(null); setTip(null); }, [path]);
  const showTip = (e) => {
    const t = e.target.closest?.('[data-tip]');
    if (!t || !isMiniNow()) return setTip(null);
    const r = t.getBoundingClientRect();
    setTip({ text: t.dataset.tip, top: r.top + r.height / 2 });
  };
  useDismiss(!!fly, flyRef, () => setFly(null));

  const tapGroup = (k, e) => {
    if (isMiniNow()) {
      const r = e.currentTarget.getBoundingClientRect();
      setTip(null);
      setFly(fly?.k === k ? null : { k, top: Math.min(r.top, window.innerHeight - 320) });
      return;
    }
    setOpen((s) => { const n = new Set(s); n.has(k) ? n.delete(k) : n.add(k); return n; });
  };
  const flyGroup = fly && all.find(([k]) => k === fly.k);

  const group = ([k, name, , items]) => {
    const cur = items.some(([h]) => on(h));
    if (items.length === 1) {
      const [h, l] = items[0];
      return <Link key={k} href={h} className={'side-i' + (on(h) ? ' on' : '')} aria-current={on(h) ? 'page' : undefined} data-tip={name}><NavIcon name={educationMenuIcon(kos, h, k) || groupIcon(k)} size={20} /><span className="side-t">{name === l ? name : l}</span></Link>;
    }
    const isOpen = open.has(k);
    return (
      <div key={k} className="side-g">
        <button type="button" className={'side-i' + (cur ? ' cur' : '')} aria-expanded={mini ? fly?.k === k : isOpen} onClick={(e) => tapGroup(k, e)} data-tip={name}>
          <NavIcon name={educationMenuIcon(kos, null, k) || groupIcon(k)} size={20} /><span className="side-t">{name}</span><Chev dir={isOpen ? 'down' : 'right'} />
        </button>
        {isOpen && <div className="side-sub">{items.map(([h, l]) => <Link key={h} href={h} className={on(h) ? 'on' : ''} aria-current={on(h) ? 'page' : undefined}>{educationMenuIcon(kos, h) && <NavIcon name={educationMenuIcon(kos, h)} size={18}/>}<span>{l}</span></Link>)}</div>}
      </div>
    );
  };

  return (
    <aside className="side" aria-label="Navigasi utama" onMouseOver={showTip} onMouseLeave={() => setTip(null)} onFocus={showTip} onBlur={() => setTip(null)} onScroll={() => setTip(null)}>
      <div className="side-h">
        <Link href={home} className="side-logo" aria-label="PRASARA, ke Beranda"><LogoMark size={30} /><b className="side-t">PRASARA</b></Link>
        <button type="button" className="side-col" onClick={toggleSide} aria-label={mini ? 'Lebarkan menu samping' : 'Ciutkan menu samping'} title={mini ? 'Lebarkan menu' : 'Ciutkan menu'}><Chev dir={mini ? 'right' : 'left'} size={18} /></button>
      </div>
      <button type="button" className="side-biz" onClick={onBiz} data-tip={(path === '/bisnis' ? 'Semua Bisnis' : kos.name) + ' · ganti bisnis'}
        aria-label={(path === '/bisnis' ? 'Semua Bisnis' : kos.name) + ', ganti bisnis'}>
        {path === '/bisnis' ? <LogoMark size={32} /> : <BizMark kos={kos} size={32} />}
        <span className="side-t"><b>{path === '/bisnis' ? 'Semua Bisnis' : kos.name}</b><small>{path === '/bisnis' ? 'Ringkasan Pemilik' : isDraft(kos) ? 'Draf · menunggu konfirmasi' : typeOf(kos).name}</small></span>
        <Chev />
      </button>
      <nav className="side-nav" aria-label="Menu bisnis">
        {secs.length === 0 && <Link href={home} className={'side-i' + (on(home) ? ' on' : '')} data-tip="Beranda"><NavIcon name="/beranda" size={20} /><span className="side-t">Beranda</span></Link>}
        {pins.length > 0 && (
          <div className="side-sec">
            <span className="side-sh">Pintasan</span>
            {pins.map(([h, l]) => <Link key={'pin' + h} href={h} className={'side-i' + (on(h) ? ' on' : '')} data-tip={l}><NavIcon name={h} size={20} /><span className="side-t">{l}</span></Link>)}
          </div>
        )}
        {secs.map(([k, name, gs], i) => (
          <div key={k} className="side-sec">
            <span className="side-sh">{name}</span>
            {i === 0 && <Link href={home} className={'side-i' + (on(home) ? ' on' : '')} aria-current={on(home) ? 'page' : undefined} data-tip="Beranda"><NavIcon name="/beranda" size={20} /><span className="side-t">Beranda</span></Link>}
            {i === 0 && <Link href="/pencarian" className={'side-i' + (on('/pencarian') ? ' on' : '')} aria-current={on('/pencarian') ? 'page' : undefined} data-tip="Pencarian Bisnis"><NavIcon name="/pencarian" size={20} /><span className="side-t">Pencarian Bisnis</span></Link>}
            {gs.map(group)}
          </div>
        ))}
        {moduleAccess?.modules.some((entry) => entry.locked) && <div className="side-sec">
          <span className="side-sh">Modul terkunci</span>
          {moduleAccess.modules.filter((entry) => entry.locked).map((entry) => {
            const href = moduleDetailsPath(entry);
            const label = requiredPlan(moduleAccess, entry)?.name || 'Terkunci';
            return <Link key={entry.code} href={href} className={'side-i' + (on(href) ? ' on' : '')} data-tip={`${entry.name} · ${label}`}>
              <NavIcon name="lock" size={18} /><span className="side-t"><b>{entry.name}</b><small> · {label}</small></span>
            </Link>;
          })}
        </div>}
        <Link href="/operasional" className={'side-i' + (on('/operasional') ? ' on' : '')} data-tip="Semua modul">
          <NavIcon name="/layers" size={20} /><span className="side-t">Semua modul</span>
        </Link>
      </nav>
      <div className="side-foot">
        {isKuliner(kos) && <img className="fnb-side-mascot" alt="Maskot PRASARA" src="/retail/prasara-maskot.webp" />}
        <OwnerTerminalEntry side />
        {admin && <Link href="/admin" className={'side-i' + (on('/admin') ? ' on' : '')} data-tip="Admin PRASARA"><NavIcon name="/admin" size={20} /><span className="side-t">Admin PRASARA</span></Link>}
        <Link href="/bantuan" className={'side-i' + ((on('/bantuan') || on('/learning-center')) ? ' on' : '')} data-tip="Panduan & Bantuan"><NavIcon name="/bantuan" size={20} /><span className="side-t">Panduan &amp; Bantuan</span></Link>
      </div>
      {tip && !fly && <div className="side-tip" style={{ top: tip.top }} role="tooltip">{tip.text}</div>}
      {flyGroup && (
        <div className="side-fly" ref={flyRef} style={{ top: Math.max(8, fly.top) }} role="menu" aria-label={flyGroup[1]}>
          <b>{flyGroup[1]}</b>
          {flyGroup[3].map(([h, l]) => <Link key={h} href={h} role="menuitem" className={on(h) ? 'on' : ''}><NavIcon name={educationMenuIcon(kos, h) || h} size={18} />{l}</Link>)}
        </div>
      )}
    </aside>
  );
}

// Pencarian di topbar = mesin Pencarian Bisnis yang sama (lib/search): saran ketik, data, fitur, aksi cepat; Enter = halaman hasil lengkap.
// Ctrl+K atau "/" untuk fokus. Hanya data bisnis aktif & yang boleh dilihat peran ini (dicek di server).
function GlobalSearch({ kos }) {
  const router = useRouter();
  const { kosId, user } = useKos();
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [sel, setSel] = useState(0);
  const ref = useRef(null);
  useDismiss(open, ref, () => setOpen(false));
  useEffect(() => {
    const k = (e) => {
      const t = e.target;
      const typing = t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable);
      if ((e.key === 'k' && (e.ctrlKey || e.metaKey)) || (e.key === '/' && !typing)) { e.preventDefault(); ref.current?.querySelector('input')?.focus(); }
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, []);
  const s = useBizSearch(open ? q : '', kos, kosId, { limit: 4 });
  const term = q.trim();
  const all = (path) => `/pencarian?q=${encodeURIComponent(path)}`;
  let items = [];
  if (!term) items = autocomplete('', kos, readHistory(user?.id, kosId)).map((x) => ({ href: all(x.text), label: x.text, sub: x.kind === 'riwayat' ? 'Riwayat pencarian' : 'Contoh pencarian', icon: x.kind === 'riwayat' ? 'clock' : 'search', text: x.text }));
  else {
    items.push({ href: all(term), label: `Lihat semua hasil untuk “${term}”`, sub: s.a?.intents?.length ? 'Ringkasan data, halaman terkait & aksi cepat' : 'Data, fitur, laporan', icon: '/pencarian', text: term });
    for (const e of (s.data?.entities || []).slice(0, 4)) items.push({ href: entityLink(e) || all(term), label: e.title, sub: ENTITY_LABEL[e.type], icon: ENTITY_ICON[e.type] });
    for (const f of (s.local?.pages || []).slice(0, 5)) items.push({ href: f.href, label: f.title, sub: f.sub || f.group, icon: f.icon || f.href.split('?')[0] });
    for (const x of (s.local?.actions || []).slice(0, 2)) items.push({ href: x.href, label: x.label, sub: 'Aksi cepat', icon: 'plus' });
  }
  const go = (it) => { if (it.text) pushHistory(user?.id, kosId, it.text); setQ(''); setOpen(false); router.push(it.href); };
  return (
    <div className="tb-search" ref={ref} role="search">
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
      <input type="search" value={q} placeholder="Cari data, fitur, laporan…" aria-label="Pencarian bisnis" role="combobox" aria-expanded={open && items.length > 0} aria-controls="tb-search-list" aria-autocomplete="list"
        enterKeyHint="search" autoComplete="off" spellCheck={false}
        onChange={(e) => { setQ(e.target.value); setSel(0); setOpen(true); }} onFocus={() => setOpen(true)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') { e.preventDefault(); setSel((x) => Math.min(x + 1, items.length - 1)); }
          else if (e.key === 'ArrowUp') { e.preventDefault(); setSel((x) => Math.max(x - 1, 0)); }
          else if (e.key === 'Enter' && items[sel]) { e.preventDefault(); go(items[sel]); }
          else if (e.key === 'Escape') { setOpen(false); e.currentTarget.blur(); }
        }} />
      <kbd className="tb-kbd" aria-hidden="true">Ctrl K</kbd>
      {open && items.length > 0 && (
        <div className="tb-results" id="tb-search-list" role="listbox">
          {items.map((it, i) => (
            <button type="button" key={i + it.href} role="option" aria-selected={i === sel} className={i === sel ? 'sel' : ''} onMouseEnter={() => setSel(i)} onClick={() => go(it)}>
              <NavIcon name={it.icon} size={18} /><span className="t"><b>{it.label}</b>{it.sub && <small>{it.sub}</small>}</span>
            </button>
          ))}
          {term && s.loading && <p className="small muted" style={{ margin: 0, padding: '6px 12px' }}>Mencari data bisnis…</p>}
        </div>
      )}
    </div>
  );
}

export function Topbar({ kos, path, bell, share, admin, onMenu, onBiz }) {
  const { user } = useKos();
  const role = roleOf(kos);
  const name = user?.user_metadata?.name || user?.user_metadata?.full_name || user?.email || 'Akun';
  const initial = String(name).trim().charAt(0).toUpperCase() || 'A';
  return (
    <header className="topbar">
      <HeaderBack fallback={homeOf(kos)} className="iconbtn" />
      <button type="button" className="iconbtn tb-menu" onClick={onMenu} aria-label="Menu" title="Menu">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16" /></svg>
      </button>
      <GlobalSearch kos={kos} />
      <div className="tb-right">
        {/* (+) permanen di desktop/tablet — padanan tombol tengah menu bawah HP (§13, §26) */}
        <Dropdown label="Aksi cepat" className="primary tb-quick" button={<><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg><span className="tb-ql">Aksi cepat</span></>}>
          <QuickPanel kos={kos} path={path} menu />
        </Dropdown>
        <Link href="/bantuan" className="helpbtn" aria-label="Bantuan" title="Bantuan"><NavIcon name="/bantuan" size={20} /></Link>
        {bell}
        {share}
        <Dropdown label="Profil dan akun" className="tb-prof" button={<><span className="avatar" aria-hidden="true">{initial}</span><span className="tb-pn"><b>{String(name).split(' ')[0]}</b><small>{ROLES[role]?.name || role}</small></span><Chev /></>}>
          <div className="dd-head"><b>{name}</b><small>{ROLES[role]?.name || role} · {kos.name}</small></div>
          <Link href="/akun" role="menuitem"><NavIcon name="/akun" size={18} />Akun & tampilan</Link>
          <button type="button" role="menuitem" data-close onClick={onBiz}><NavIcon name="swap" size={18} />Ganti bisnis</button>
          <Link href="/panduan" role="menuitem"><NavIcon name="/catatan" size={18} />Panduan lengkap</Link>
          {admin && <Link href="/admin" role="menuitem"><NavIcon name="/admin" size={18} />Admin PRASARA</Link>}
          <hr />
          <button type="button" role="menuitem" data-close className="danger" onClick={async () => { await notifSignOut(); await supabase.auth.signOut(); window.location.href = '/masuk'; }}><NavIcon name="logout" size={18} />Keluar</button>
        </Dropdown>
      </div>
    </header>
  );
}

// Breadcrumb di atas judul halaman (tablet & desktop)
export function Crumbs({ kos, path }) {
  const c = crumbsFor(kos, path);
  if (c.length < 2) return null;
  return (
    <nav className="crumbs" aria-label="Lokasi halaman">
      <ol>{c.map(([l, h], i) => <li key={i}>{h && i < c.length - 1 ? <Link href={h}>{l}</Link> : <span aria-current={i === c.length - 1 ? 'page' : undefined}>{l}</span>}</li>)}</ol>
    </nav>
  );
}
