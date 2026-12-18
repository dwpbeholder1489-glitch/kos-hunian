'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useKos } from '@/components/KosProvider';
import PageHelp from '@/components/PageHelp';
import { Empty, Loading } from '@/components/ui';
import { can } from '@/lib/admin';
import { angka } from '@/lib/format';
import { supabase } from '@/lib/supabase';

const TYPES = { retail: 'Toko & grosir', properti: 'Properti', jasa: 'Jasa & kuliner', kustom: 'Kustom' };
const timestamp = (value) => new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Jakarta' }).format(new Date(value));

const visibleHistory = (data) => ({ ...data, history: data.history.slice(0, 20), hasMore: data.history.length > 20 });

function TemplateDetail({ template, owner, onSaved }) {
  const [detail, setDetail] = useState(null);
  const [modules, setModules] = useState([]);
  const [note, setNote] = useState('');
  const [restore, setRestore] = useState(null);
  const [busy, setBusy] = useState(false);
  const [paging, setPaging] = useState(false);
  const [retry, setRetry] = useState(0);
  const [error, setError] = useState('');
  const [result, setResult] = useState('');
  useEffect(() => {
    let current = true;
    supabase.rpc('admin_builder_detail', { p_code: template.code }).then(({ data, error }) => {
      if (!current) return;
      if (error) setError('Detail template belum bisa dimuat.');
      else { setDetail(visibleHistory(data)); setModules(data.modules); }
    });
    return () => { current = false; };
  }, [template.code, retry]);

  async function save(e) {
    e.preventDefault();
    if (busy || paging || !detail || note.trim().length < 5) return;
    setBusy(true); setError(''); setResult('');
    const { data, error } = await supabase.rpc('admin_builder_create_version', {
      p_code: template.code, p_note: note.trim(), p_modules: restore === null ? modules : null, p_restore: restore,
    });
    if (error) { setBusy(false); setError('Draf tidak tersimpan. Periksa izin atau daftar modul, lalu coba lagi.'); return; }
    setNote(''); setRestore(null); setResult('Draf versi ' + data + ' tersimpan. Template aktif tidak berubah.');
    onSaved(template.code, data);
    const refresh = await supabase.rpc('admin_builder_detail', { p_code: template.code });
    if (refresh.error) { setDetail(null); setError('Draf tersimpan, tetapi riwayat belum bisa dimuat ulang.'); }
    else { setDetail(visibleHistory(refresh.data)); setModules(refresh.data.modules); }
    setBusy(false);
  }

  async function loadMore() {
    const before = detail.history.at(-1)?.version;
    if (!before || paging || busy) return;
    setPaging(true); setError('');
    const { data, error } = await supabase.rpc('admin_builder_detail', { p_code: template.code, p_before: before });
    if (error) setError('Riwayat berikutnya belum bisa dimuat.');
    else setDetail((prev) => ({ ...prev, history: [...prev.history, ...data.history.slice(0, 20)], hasMore: data.history.length > 20 }));
    setPaging(false);
  }
  if (!detail) return <section className="panel">{error ? <><p role="alert">{error}</p><button type="button" onClick={() => { setError(''); setRetry((n) => n + 1); }}>Coba lagi</button></> : <Loading />}</section>;
  const names = Object.fromEntries(detail.available_modules.map((m) => [m.code, m.name]));
  const candidates = [...new Set([...detail.modules, ...detail.available_modules.map((m) => m.code)])];
  const labelModules = (list) => list.map((code) => names[code] ?? code).join(', ') || 'Tidak ada';
  const history = detail.history;

  return <div className="stack">
    <section className="panel stack">
      <h3>{template.name}</h3>
      <p className="small muted">{TYPES[template.engine] ?? template.engine} · {angka(template.active_businesses)} bisnis aktif menggunakan template ini</p>
      <div className="small"><b>Kategori induk:</b> {template.categories.map((c) => c.name + (c.active ? '' : ' (nonaktif)')).join(', ') || 'Tidak ditetapkan'}</div>
      <div className="small"><b>Rekomendasi aktif:</b> {labelModules(detail.modules)}</div>
      <div className="small muted">Konfigurasi aktif terakhir diperbarui {timestamp(template.updated_at)} WIB{template.latest_version ? ' · Draf terbaru v' + template.latest_version : ''}</div>
    </section>
    {owner && <form className="panel stack" onSubmit={save}>
      <div><h3 id="builder-draft">Simpan draf versi</h3><p className="small muted">Draf ini tidak mengubah template aktif, modul bisnis, atau data pelanggan.</p></div>
      {restore === null ? <fieldset disabled={busy}>
        <legend>Modul rekomendasi dalam draf</legend>
        <div className="stack">{candidates.map((code) => <label key={code} className="small">
          <input type="checkbox" checked={modules.includes(code)} onChange={(e) => {
            setModules((items) => e.target.checked ? [...items, code] : items.filter((item) => item !== code));
          }} /> {names[code] ?? code}
        </label>)}</div>
      </fieldset> : <div className="notice">Salin versi {restore} sebagai draf baru. <button className="ghost sm" type="button" disabled={busy} onClick={() => setRestore(null)}>Batal salin</button></div>}
      <label className="stack small">Catatan versi
        <textarea value={note} required minLength={5} maxLength={240} disabled={busy} onChange={(e) => setNote(e.target.value)} />
      </label>
      <div><button className="primary" disabled={busy || paging || note.trim().length < 5}>{busy ? 'Menyimpan…' : 'Simpan draf'}</button></div>
    </form>}
    {error && <p role="alert" className="notice bad">{error}</p>}
    {result && <p role="status" className="notice">{result}</p>}
    <section className="panel stack">
      <h3>Riwayat draf</h3>
      {!history.length && <p className="small muted">Belum ada versi tersimpan.</p>}
      {history.map((v) => <details key={v.version} className="li" style={{ display: 'block' }}>
        <summary>Versi {v.version} · {timestamp(v.created_at)} WIB</summary>
        <div className="stack small"><p>{v.note}{v.restored_from ? ' (salinan versi ' + v.restored_from + ')' : ''}</p><div>{labelModules(v.modules)}</div>
          {owner && <div><button type="button" className="ghost sm" disabled={busy} onClick={() => {
            setRestore(v.version);
            document.getElementById('builder-draft')?.scrollIntoView({ block: 'center' });
          }}>Salin ke draf baru</button></div>}
        </div>
      </details>)}
      {detail.hasMore && <button type="button" disabled={busy || paging} onClick={loadMore}>{paging ? 'Memuat…' : 'Muat riwayat lama'}</button>}
    </section>
  </div>;
}

export default function AdminBusinessBuilder() {
  const { adminMe } = useKos();
  const allowed = can(adminMe, 'system.view');
  const owner = allowed && adminMe.platform_owner;
  const [rows, setRows] = useState(null);
  const [code, setCode] = useState('');
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    if (!allowed) return;
    let current = true;
    supabase.rpc('admin_builder_catalog').then(({ data, error }) => {
      if (!current) return;
      if (error) setError(true);
      else { setRows(data); setCode((c) => data.some((t) => t.code === c) ? c : data[0]?.code ?? ''); }
    });
    return () => { current = false; };
  }, [allowed, retry]);
  if (!allowed) return <Empty title="Tidak punya izin melihat Business Builder" />;
  const template = rows?.find((t) => t.code === code);
  return <div className="stack">
    <div className="row"><h2>Business Builder</h2><PageHelp page="admin-builder" /></div>
    <p className="small muted">Kelola draf versi konfigurasi dan lihat penggunaan template dari data platform.</p>
    <div className="row"><Link href="/admin/modul">Registry modul</Link>{can(adminMe, 'payments.view') && <Link href="/admin/kategori">Kategori bisnis</Link>}</div>
    {error ? <div className="notice bad" role="alert">Katalog template belum bisa dimuat. <button onClick={() => { setError(false); setRetry((n) => n + 1); }}>Coba lagi</button></div>
      : !rows ? <Loading /> : !template ? <Empty title="Belum ada template bisnis" /> : <>
        <label className="stack small">Template bisnis
          <select value={code} onChange={(e) => setCode(e.target.value)}>
            {rows.map((t) => <option key={t.code} value={t.code}>{t.name} · {TYPES[t.engine] ?? t.engine}</option>)}
          </select>
        </label>
        <TemplateDetail key={code} template={template} owner={owner} onSaved={(code, version) => setRows((items) => items.map((t) => t.code === code ? { ...t, latest_version: version } : t))} />
      </>}
  </div>;
}
