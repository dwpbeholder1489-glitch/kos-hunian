'use client';
import { useSearchParams } from 'next/navigation';
import { useNavigationBack, useNavigationState } from '@/components/NavigationBack';
// Chat pelanggan (pemilik & staf area kasir/operasional): kotak masuk semua percakapan dari portal toko (/b), portal grosir (/c)
// dan cek pesanan jasa (/b/[slug]/cek). Data: cx_inbox / cx_thread (database memeriksa akses); setelan chat: cx_settings_set (settings).
// HP: daftar → ketuk → percakapan. Laptop: daftar di kiri, percakapan di kanan (+ panel detail ≥1440px).
import { useCallback, useEffect, useRef, useState } from 'react';
import { subscribeChatUpdates } from '@/lib/chat-realtime.mjs';
import { supabase } from '@/lib/supabase';
import { useKos } from '@/components/KosProvider';
import { PageHeader, useMedia } from '@/components/Page';
import PageHelp from '@/components/PageHelp';
import { Empty, Loading, toast } from '@/components/ui';
import { errMsg } from '@/lib/format';
import { canArea, isEducation } from '@/lib/business';
import { CONV_STATUS, fmtDay, fmtTime } from '@/lib/tracking';
import StaffChat from '@/components/chat/StaffChat';
import ChatThreadBoundary from '@/components/chat/ChatRecovery';
import EducationCommunication from '@/components/chat/EducationCommunication';
import styles from '@/components/chat/chat.module.css';

const FILTERS = [['semua', 'Semua'], ['belum_dibaca', 'Belum dibaca', 'unread'], ['saya', 'Ditugaskan ke saya', 'saya'], ['baru', 'Menunggu dibalas', 'baru'],
  ['ditangani', 'Sedang ditangani', 'ditangani'], ['menunggu_pelanggan', 'Menunggu pelanggan', 'menunggu_pelanggan'], ['tinggi', 'Prioritas tinggi'], ['selesai', 'Selesai']];
const when = (iso) => {
  const date = new Date(iso);
  if (!iso || !Number.isFinite(date.getTime())) return '';
  const d = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(date);
  return d === new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date()) ? fmtTime(iso) : fmtDay(iso);
};

export default function ChatPage() {
  const {kos,kosId}=useKos();
  return isEducation(kos)?<EducationCommunication key={kosId}/>:<CustomerChatPage key={kosId}/>;
}

function CustomerChatPage() {
  const { kosId, kos } = useKos();
  const wide = useMedia('(min-width: 1024px)');
  const [filter, setFilter] = useNavigationState('chat-inbox.filter', 'semua', { carry:true });
  const [q, setQ] = useNavigationState('chat-inbox.q', '', { carry:true });
  const [d, setD] = useState(null);
  const [err, setErr] = useState('');
  const [sel, setSel] = useState(null);
  const [setup, setSetup] = useState(false);
  const back = useNavigationBack('/chat');
  const params = useSearchParams();
  const conversation = params.get('c');
  useEffect(() => { setSel(conversation); }, [conversation]);
  const request = useRef(0);
  const load = useCallback(async () => {
    if (!kosId || !supabase) return;
    const current = ++request.current;
    try {
      const { data, error } = await supabase.rpc('cx_inbox', { p_kos: kosId, p_filter: filter, p_search: q.trim() || null });
      if (current !== request.current) return;
      if (error || !Array.isArray(data?.rows)) {
        setErr(error ? errMsg(error) : 'Daftar percakapan belum dapat dimuat.');
      } else {
        setErr(''); setD(data);
      }
    } catch (error) {
      if (current === request.current) setErr(errMsg(error));
    }
  }, [kosId, filter, q]);
  const latestLoad = useRef(load);
  useEffect(() => {
    latestLoad.current = load;
    const t0 = setTimeout(load, q ? 300 : 0);
    const tick = () => { if (!document.hidden) load(); };
    const t = setInterval(tick, 10000);
    document.addEventListener('visibilitychange', tick);
    return () => {
      request.current++;
      clearTimeout(t0);
      clearInterval(t);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [load, q]);
  useEffect(() => {
    if (!kosId || !supabase) return;
    return subscribeChatUpdates(supabase, 'cx-inbox:' + kosId, () => {
      if (!document.hidden) latestLoad.current();
    });
  }, [kosId]);
  const pick = (id) => {
    setSel(id);
    const url = new URL(window.location.href); if (id) url.searchParams.set('c', id); else url.searchParams.delete('c');
    if (url.href !== window.location.href) window.history.pushState(null, '', url);
  };
  const settings = canArea(kos, 'settings');

  const head = <PageHeader title="Chat pelanggan" help={<PageHelp page="chat" />}
    desc="Pesan dari portal toko, portal grosir, dan halaman cek pesanan. Status online & waktu respons yang dilihat pelanggan dihitung dari aktivitas tim di sini."
    actions={settings && <button type="button" className="sm" onClick={() => setSetup(!setup)}>{setup ? 'Tutup setelan' : 'Setelan chat'}</button>} />;
  if (err && !d) return <>{head}<div className="notice bad">{err} <button type="button" className="sm" onClick={load}>Coba lagi</button></div></>;
  if (!d) return <>{head}<Loading /></>;
  const counts = d.counts || {};
  const showList = wide || !sel;
  const list = <div className={styles.inbox}>
    {!d.enabled && <div className="notice warn">Chat pelanggan sedang dimatikan. Pelanggan tidak bisa mengirim pesan baru.{settings ? ' Nyalakan di Setelan chat.' : ''}</div>}
    <input type="search" placeholder="Cari nama, nomor pesanan, No. HP" aria-label="Cari percakapan" value={q} onChange={(e) => setQ(e.target.value)} />
    <div className={styles.filters} role="toolbar" aria-label="Saring percakapan">{FILTERS.map(([k, l, c]) => <button key={k} type="button" aria-pressed={filter === k} onClick={() => setFilter(k)}>
      {l}{c && counts[c] > 0 && <b>{counts[c]}</b>}</button>)}</div>
    {d.rows.length === 0 ? <Empty title={q || filter !== 'semua' ? 'Tidak ada percakapan di sini' : 'Belum ada percakapan'}
      text={q || filter !== 'semua' ? 'Coba saringan lain.' : 'Pelanggan bisa mengirim pesan dari portal toko, portal grosir, atau halaman cek pesanan. Bagikan tautan halaman bisnis Anda lewat ikon Bagikan.'} />
      : <div className={styles.rows}>{d.rows.map((r) => <button key={r.id} type="button" className={styles.conv} aria-current={sel === r.id} onClick={() => pick(r.id)}>
        <span className={styles.av} aria-hidden="true">{(r.customer || '?').trim()[0]?.toUpperCase()}</span>
        <span className={styles.main}><b>{r.customer}{r.number ? ` · ${r.number}` : ''}</b>
          <span>{r.last_sender === 'business' ? 'Anda: ' : ''}{r.preview || '—'}</span>
          <span>{r.priority === 'tinggi' && <em className={styles.high}>Prioritas · </em>}{(CONV_STATUS[r.status]?.[0] || 'Status belum tersedia')}{r.assigned_name ? ` · ${r.assigned_name}` : ''}</span></span>
        <span className={styles.side}>{when(r.last_at)}{r.unread > 0 && <span className={styles.count}>{r.unread}</span>}</span>
      </button>)}</div>}
  </div>;

  return <>
    {head}
    {setup && settings && <ChatSettings kosId={kosId} kos={kos} enabled={d.enabled} onSaved={() => { setSetup(false); load(); }} />}
    <div className={`${styles.layout} ${!wide && sel ? styles.single : ''}`}>
      {showList && list}
      {sel ? <ChatThreadBoundary key={sel} onBack={back}>
        <StaffChat convId={sel} kosId={kosId} fullscreen={!wide} onBack={wide ? null : back} onChanged={load} />
      </ChatThreadBoundary>
        : wide && <div className="panel muted" style={{ alignSelf: 'start' }}>Pilih percakapan di kiri untuk membalas.</div>}
    </div>
  </>;
}

function ChatSettings({ kosId, kos, enabled, onSaved }) {
  const { loadKos } = useKos();
  const [on, setOn] = useState(enabled);
  const [text, setText] = useState((kos?.profile?.chat?.balasan || []).join('\n'));
  const [busy, setBusy] = useState(false);
  const save = async (e) => {
    e.preventDefault();
    const lines = text.split('\n').map((x) => x.trim()).filter(Boolean);
    if (lines.length > 10) return toast('Balasan cepat maksimal 10 baris');
    setBusy(true);
    const { error } = await supabase.rpc('cx_settings_set', { p_kos: kosId, p_active: on, p_replies: lines });
    setBusy(false);
    if (error) return toast(errMsg(error));
    toast('Setelan chat disimpan'); loadKos?.(); onSaved();
  };
  return <form className={`panel ${styles.settings}`} onSubmit={save}>
    <b>Setelan chat</b>
    <label className="row small" style={{ gap: 8, flexWrap: 'nowrap', fontWeight: 700 }}><input type="checkbox" style={{ width: 22, minHeight: 22, flex: 'none' }} checked={on} onChange={(e) => setOn(e.target.checked)} /> Pelanggan boleh mengirim chat dari portal</label>
    <label className="f">Balasan cepat (satu per baris, maks. 10)<textarea value={text} maxLength={3300} onChange={(e) => setText(e.target.value)}
      placeholder={'Halo! Stok masih ada, kak.\nPesanan sedang kami siapkan.\nTerima kasih sudah berbelanja.'} /></label>
    <span className="small muted">Balasan cepat tampil sebagai tombol di atas kolom ketik; isinya bisa diubah sebelum dikirim. Perubahan tercatat di riwayat konfigurasi.</span>
    <button className="primary" disabled={busy}>{busy ? 'Menyimpan…' : 'Simpan setelan'}</button>
  </form>;
}
