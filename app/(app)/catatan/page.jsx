'use client';
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { useKos } from '@/components/KosProvider';
import PageHelp from '@/components/PageHelp';
import { PageHeader, DataTable, FilterToolbar } from '@/components/Page';
import { Sheet, Field, Loading, Empty, run, toast } from '@/components/ui';
import Lampiran from '@/components/Lampiran';
import styles from './Peserta.module.css';
import { angka, errMsg } from '@/lib/format';
import { uid } from '@/lib/retail';
import { canArea, isEducation, roleOf } from '@/lib/business';
import { withApproval } from '@/lib/approval';
import { useBuilder, fieldsOf, statusesOf, statusById, show, initialData, outData, FieldInput, nextSteps, waktu, umur } from '@/lib/builder';

const participantKeys = ['siswa', 'peserta'];
const programKeys = ['kelas', 'program', 'mulai', 'pelatih', 'tutor', 'pengajar', 'jadwal'];
const progressKeys = ['progres', 'progress'];
const identityKeys = ['nama', 'tanggal_lahir', 'tgl_lahir', 'jenis_kelamin', 'wali', 'no_hp', 'hubungan'];
const initials = (name) => String(name || '?').trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase();
const includesKey = (keys, field) => keys.includes(field.key);
const percentOf = (row, field) => {
  const value = row.data[field?.key];
  if (value == null || value === '') return null;
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 && number <= 100 ? number : null;
};

function ProgressCell({ value }) {
  return value == null ? <span className="muted">—</span> : <span className={styles.progressCell}>
    <b>{angka(value)}%</b><progress aria-label="Progres belajar" max={100} value={value} />
  </span>;
}

// Catatan bisnis kustom: formulir & alur status sesuai Business Builder
export default function Catatan() {
  const { kos, kosId, ver, bump } = useKos();
  const { cfg, err } = useBuilder(kosId, ver);
  const params = useParams();
  const router = useRouter();
  const search = useSearchParams();
  const requestedRecord = search.get('buka');
  const requestedForm = search.get('baru');
  const jenis = params?.jenis ? decodeURIComponent(params.jenis) : null; // /catatan/<jenis> = menu per jenis data (mis. Acara, Klien)
  const [obj, setObj] = useState(null);
  const [rows, setRows] = useState(null);
  const [refs, setRefs] = useState(new Map()); // id → judul (semua jenis data yang dirujuk)
  const [q, setQ] = useState('');
  const [st, setSt] = useState('aktif');
  const [flt, setFlt] = useState({});
  const [archived, setArchived] = useState(false);
  const [form, setForm] = useState(null); // { rec? }
  const [open, setOpen] = useState(null);
  const objects = cfg ? cfg.objects.filter((o) => o.active) : [];
  useEffect(() => {
    if (!cfg || obj) return;
    const want = jenis || search.get('jenis');
    setObj((objects.find((o) => o.key === want) || objects.find((o) => o.workflow) || objects[0])?.id || null);

  }, [cfg]);
  useEffect(() => {
    setOpen(requestedForm ? null : requestedRecord);
    setForm(requestedForm ? {} : null);
  }, [requestedRecord, requestedForm]);
  // pindah menu (Acara → Klien) di sidebar/menu bawah = ganti jenis data yang dibuka
  useEffect(() => { if (!cfg || !jenis) return; const o2 = objects.find((o) => o.key === jenis); if (o2 && o2.id !== obj) { setObj(o2.id); setQ(''); } }, [jenis, cfg]); // eslint-disable-line react-hooks/exhaustive-deps
  const pick = (o2) => (jenis ? router.push(`/catatan/${o2.key}`) : setObj(o2.id));
  const loadRows = () => obj && supabase.rpc('bb_list', { p_kos: kosId, p_object: obj, p_archived: archived }).then(({ data, error }) => (error ? toast(errMsg(error)) : setRows(data || [])));
  const loadRefs = async () => {
    if (!cfg) return;
    const ids = [...new Set(cfg.fields.filter((f) => f.active && f.type === 'reference').map((f) => f.ref_object))];
    const m = new Map();
    for (const oid of ids) { const { data } = await supabase.rpc('bb_ref_options', { p_kos: kosId, p_object: oid }); (data || []).forEach((x) => m.set(x.id, x.title)); }
    setRefs(m);
  };
  useEffect(() => { setRows(null); setSt('aktif'); setFlt({}); loadRows(); }, [obj, ver, archived]);
  useEffect(() => { loadRefs(); }, [cfg, ver]);
  if (err) return <div className="notice bad">{/bb_/.test(err) ? 'Database sedang diperbarui. Coba lagi beberapa menit lagi.' : err}</div>;
  if (!cfg) return <Loading />;
  if (cfg.ws?.status !== 'aktif') return (
    <div className="stack"><h2>Catatan</h2>
      <div className="notice">Bisnis ini belum diaktifkan. {canArea(kos, 'settings') ? <>Tampilannya sudah disiapkan sesuai jenis usaha — buka <Link href="/konfirmasi">Pusat Konfirmasi</Link> lalu tekan <b>Aktifkan</b>. Mengubah isi di <Link href="/builder">Business Builder</Link> tidak wajib.</> : 'Minta pemilik mengaktifkan bisnis di Pusat Konfirmasi.'}</div></div>);
  const o = cfg.objects.find((x) => x.id === obj);
  if (!o) return <Empty title="Belum ada jenis data" text="Tambahkan di Business Builder." />;
  const peserta = isEducation(kos) && participantKeys.includes(o.key);
  const fields = fieldsOf(cfg, o.id).filter((f) => !f.hidden_roles?.includes(roleOf(kos)));
  const program = fields.find((f) => ['kelas', 'program'].includes(f.key));
  const progress = fields.find((f) => includesKey(progressKeys, f) && f.type === 'number');
  const sts = statusesOf(cfg, o.id);
  const listF = fields.filter((f) => f.in_list && f.key !== o.title_field).slice(0, 3);
  const filterF = fields.filter((f) => (f.filterable || (peserta && ['kelas', 'program'].includes(f.key))) && ['select', 'boolean', 'text', 'reference'].includes(f.type));
  const participantGroups = program ? new Set((rows || []).map((r) => r.data[program.key]).filter(Boolean)).size : 0;
  const term = q.trim().toLowerCase();
  const searchF = fields.filter((f) => f.searchable || (peserta && ['nama', 'wali', 'no_hp', 'kelas', 'program'].includes(f.key)));
  const shown = (rows || []).filter((r) => {
    const s = statusById(cfg, r.status_id);
    if (o.workflow && !archived) { if (st === 'aktif' ? s?.is_final : st !== 'semua' && r.status_id !== st) return false; }
    for (const [k, v] of Object.entries(flt)) if (v !== '' && String(r.data[k] ?? (fields.find((f) => f.key === k)?.type === 'boolean' ? false : '')) !== v) return false;
    if (!term) return true;
    return [r.number, r.title, ...searchF.map((f) => String(r.data[f.key] ?? ''))].some((x) => (x || '').toLowerCase().includes(term));
  });
  const cnt = (id) => (rows || []).filter((r) => r.status_id === id).length;

  return (
    <div className="stack">
      <PageHeader title={peserta ? 'Daftar Peserta' : <>{o.icon} {o.name}</>} help={<PageHelp page={peserta ? 'peserta' : 'catatan'} />} actions={!archived ? <button className="primary" onClick={() => setForm({})}>+ {peserta ? 'Peserta' : o.name}</button> : null} />
      {peserta && <div className={styles.hero}><span className={styles.avatar} aria-hidden="true">🎓</span><div>
        <b>{kos.name}</b><small>Pendidikan &amp; Pelatihan</small>
      </div></div>}
      {peserta && rows && <section className={styles.summary} aria-label="Ringkasan daftar peserta">
        <div><b>{angka(rows.length)}</b><small>{archived ? 'Peserta di arsip' : 'Peserta tercatat'}</small></div>
        <div><b>{program ? angka(participantGroups) : '—'}</b><small>{program?.label || 'Kelas / program'}</small></div>
        <div><b>{angka(shown.length)}</b><small>Ditampilkan</small></div>
      </section>}
      {objects.length > 1 && <div className="seg" style={{ overflowX: 'auto', flexWrap: 'nowrap' }}>{objects.map((x) => <button key={x.id} className={x.id === obj ? 'on' : ''} onClick={() => pick(x)} style={{ whiteSpace: 'nowrap' }}>{x.icon} {x.name}</button>)}</div>}
      {o.workflow && !archived && rows && <div className="seg" style={{ overflowX: 'auto', flexWrap: 'nowrap' }}>
        {[['aktif', `Belum selesai (${rows.filter((r) => !statusById(cfg, r.status_id)?.is_final).length})`], ...sts.map((s) => [s.id, `${s.label} (${cnt(s.id)})`]), ['semua', 'Semua']].map(([k, l]) => <button key={k} className={st === k ? 'on' : ''} onClick={() => setSt(k)} style={{ whiteSpace: 'nowrap' }}>{l}</button>)}
      </div>}
      <FilterToolbar q={q} onQ={setQ} placeholder={`Cari ${[...new Set(['nomor', 'judul', ...searchF.map((f) => f.label.toLowerCase())])].join(', ')}`} />
      {filterF.length > 0 && <div className="row">{filterF.map((f) => (
        <select key={f.key} value={flt[f.key] ?? ''} onChange={(e) => setFlt({ ...flt, [f.key]: e.target.value })} aria-label={`Saring ${f.label}`} style={{ width: 'auto', flex: '1 1 130px' }}>
          <option value="">{f.label}: semua</option>
          {f.type === 'boolean' ? <><option value="true">Ya</option><option value="false">Tidak</option></> : f.type === 'select' ? f.choices.map((c) => <option key={c} value={c}>{c}</option>)
            : [...new Set((rows || []).map((r) => r.data[f.key]).filter(Boolean))].sort().map((c) => <option key={c} value={c}>{show(f, c, refs)}</option>)}
        </select>))}</div>}
      {!rows ? <Loading /> : shown.length === 0 ? <Empty title={archived ? 'Tidak ada arsip' : `Belum ada ${o.name.toLowerCase()}`} text={archived ? '' : `Tekan + ${o.name} untuk mencatat.`} /> : (
        <DataTable rows={shown} caption={peserta ? 'Peserta' : o.name} onRow={(r) => setOpen(r.id)} rowLabel={(r) => r.title || r.number} pageSize={50}
          columns={[
            { key: 'no', label: 'Nomor', sort: (r) => r.number, render: (r) => <span style={{ whiteSpace: 'nowrap' }}>{r.number}</span> },
            { key: 'title', label: peserta ? 'Nama peserta' : 'Judul', sort: (r) => (r.title || r.number).toLowerCase(), render: (r) => <b className="small">{r.title || r.number}</b> },
            ...listF.map((f) => ({ key: 'f_' + f.key, label: f.label, hide: 'tablet', align: f.type === 'number' || f.type === 'currency' ? 'right' : undefined,
              sort: f.type === 'number' || f.type === 'currency' ? (r) => Number(r.data[f.key]) || 0 : (r) => String(r.data[f.key] ?? ''),
              render: (r) => (r.data[f.key] != null && r.data[f.key] !== '' ? <span className="small">{f.type === 'boolean' ? (r.data[f.key] ? 'Ya' : 'Tidak') : show(f, r.data[f.key], refs)}</span> : <span className="muted">—</span>) })),
            ...(peserta && progress ? [{ key: 'progres', label: 'Progres', sort: (r) => percentOf(r, progress), render: (r) => <ProgressCell value={percentOf(r, progress)} /> }] : []),
            { key: 'at', label: 'Dibuat', sort: (r) => r.created_at, render: (r) => <span className="small">{waktu(r.created_at)}{r.assigned_to ? ` · ${r.assigned_to}` : ''}</span> },
            { key: 'st', label: 'Status', render: (r) => { const s = statusById(cfg, r.status_id); const late = s?.sla_hours && !s.is_final && Date.now() - new Date(r.status_since).getTime() > s.sla_hours * 36e5; return <div className="stack" style={{ gap: 4, alignItems: 'flex-end' }}>
                {s && <span className={'chip ' + s.tone}>{s.label}</span>}
                {late && <span className="chip bad">Lewat {s.sla_hours} jam</span>}
              </div>; } },
          ]}
          card={(r) => { const s = statusById(cfg, r.status_id); const late = s?.sla_hours && !s.is_final && Date.now() - new Date(r.status_since).getTime() > s.sla_hours * 36e5; return <div className="dt-row">{peserta && <span className={styles.avatar} aria-hidden="true">{initials(r.title)}</span>}<div className="stack" style={{ gap: 2 }}><b className="small">{r.title || r.number}</b>
                <span className="small muted">{r.number}{listF.map((f) => r.data[f.key] != null && r.data[f.key] !== '' ? ` · ${f.type === 'boolean' ? (r.data[f.key] ? f.label : '') : show(f, r.data[f.key], refs)}` : '').join('')}</span>
                <span className="small muted">{waktu(r.created_at)}{r.assigned_to ? ` · ${r.assigned_to}` : ''}</span></div><div className="stack" style={{ gap: 4, alignItems: 'flex-end' }}>
                {s && <span className={'chip ' + s.tone}>{s.label}</span>}
                {late && <span className="chip bad">Lewat {s.sla_hours} jam</span>}
                {peserta && progress && <ProgressCell value={percentOf(r, progress)} />}
              </div></div>; }} />
      )}
      <button className="sm ghost" onClick={() => setArchived(!archived)}>{archived ? '← Kembali ke catatan aktif' : 'Lihat arsip'}</button>
      {form && <RecordForm peserta={peserta} kosId={kosId} cfg={cfg} o={o} rec={form.rec} onClose={() => setForm(null)} onSaved={(id) => { setForm(null); loadRows(); loadRefs(); bump(); if (!form.rec) setOpen(id); }} />}
      {open && <RecordDetail peserta={peserta} kos={kos} expectedObject={o.id} cfg={cfg} id={open} refs={refs} onClose={() => setOpen(null)} onEdit={(rec) => { setOpen(null); setForm({ rec }); }} onChanged={() => { loadRows(); bump(); }} />}
    </div>
  );
}

function RecordForm({ peserta, kosId, cfg, o, rec, onClose, onSaved }) {
  const { kos } = useKos();
  const fields = fieldsOf(cfg, o.id).filter((f) => !f.hidden_roles?.includes(roleOf(kos)));
  const program = fields.filter((f) => includesKey(programKeys, f));
  const identification = fields.filter((f) => !program.includes(f));
  const wizard = peserta && !rec;
  const labels = ['Data peserta', ...(program.length ? ['Program & kelas'] : []), 'Konfirmasi'];
  const [step, setStep] = useState(0);
  const confirming = wizard && step === labels.length - 1;
  const visible = !wizard ? fields : step === 0 ? identification : program;
  const [d, setD] = useState(() => initialData(fields, rec?.data));
  const reviewed = confirming ? outData(fields, d) : null;
  const [who, setWho] = useState(rec?.assigned_to || '');
  const [people, setPeople] = useState([]);
  const [opts, setOpts] = useState({});
  const [busy, setBusy] = useState(false);
  const [id] = useState(() => rec?.id || uid());
  useEffect(() => {
    supabase.rpc('bb_people', { p_kos: kosId }).then(({ data }) => setPeople(data || []));
    fields.filter((f) => f.type === 'reference').forEach((f) => supabase.rpc('bb_ref_options', { p_kos: kosId, p_object: f.ref_object }).then(({ data }) => setOpts((x) => ({ ...x, [f.key]: data || [] }))));
  }, []);
  const save = async () => {
    const required = wizard && !confirming ? visible : fields;
    const missing = required.find((f) => f.required && f.type !== 'boolean' && (
      d[f.key] == null || (typeof d[f.key] === 'string' && !d[f.key].trim()) || (Array.isArray(d[f.key]) && !d[f.key].length)
    ));
    if (missing) return toast(`"${missing.label}" wajib diisi`);
    if (wizard && !confirming) { setStep(step + 1); return; }
    setBusy(true);
    const { data, error } = await supabase.rpc('bb_record_save', { p_id: id, p_kos: kosId, p_object: o.id, p_data: outData(fields, d), p_assigned: who });
    setBusy(false);
    if (error) return toast(errMsg(error));
    toast(rec ? 'Perubahan disimpan' : `${o.name} ${data.number} dicatat`); onSaved(id);
  };
  const refName = (f) => cfg.objects.find((x) => x.id === f.ref_object)?.name || 'data';
  return (
    <Sheet title={rec ? `Ubah ${rec.number}` : peserta ? 'Tambah Peserta' : `${o.name} baru`} onClose={onClose}>
      {wizard && <ol className={styles.steps} aria-label="Langkah pendaftaran">{labels.map((label, i) => (
        <li key={label} aria-current={i === step ? 'step' : undefined}><b>{i + 1}</b>{label}</li>
      ))}</ol>}
      {confirming && <dl className="kv">{fields.map((f) => (
        <div key={f.key} style={{ display: 'contents' }}><dt>{f.label}</dt><dd>{show(f, reviewed[f.key], new Map((opts[f.key] || []).map((r) => [r.id, r.title])))}</dd></div>
      ))}{who && <><dt>Penanggung jawab</dt><dd>{who}</dd></>}</dl>}
      {!confirming && visible.map((f) => f.type === 'boolean'
        ? <div key={f.key}><FieldInput f={f} value={d[f.key]} onChange={(v) => setD({ ...d, [f.key]: v })} />{f.help && <span className="small muted">{f.help}</span>}</div>
        : <Field key={f.key} label={`${f.label}${f.required ? ' *' : ''}`} hint={f.help || (f.type === 'reference' && !(opts[f.key] || []).length ? `Belum ada ${refName(f)} — catat dulu di menu Catatan › ${refName(f)}` : undefined)}>
            <FieldInput f={f} value={d[f.key]} onChange={(v) => setD({ ...d, [f.key]: v })} refOpts={opts[f.key]} />
          </Field>)}
      {!confirming && (!wizard || step === labels.length - 2) && <Field label="Penanggung jawab (opsional)" hint="Muncul di Dashboard › Tugas saya untuk orang itu"><select value={who} onChange={(e) => setWho(e.target.value)}><option value="">— tidak ada —</option>{people.map((p) => <option key={p.email} value={p.email}>{p.email}</option>)}{who && !people.some((p) => p.email === who) && <option value={who}>{who}</option>}</select></Field>}
      <div className="row">{wizard && step > 0 && <button disabled={busy} onClick={() => setStep(step - 1)}>Kembali</button>}
        <button className="cta" disabled={busy} onClick={save}>{busy ? 'Menyimpan…' : wizard && !confirming ? 'Lanjutkan' : peserta && !rec ? 'Simpan peserta' : 'Simpan'}</button>
      </div>
    </Sheet>
  );
}

function RecordDetail({ peserta, kos, cfg, id, expectedObject, refs, onClose, onEdit, onChanged }) {
  const [tab, setTab] = useState('detail');
  const [x, setX] = useState(null);
  const [busy, setBusy] = useState(false);
  const role = roleOf(kos);
  const load = () => supabase.rpc('bb_record_get', { p_record: id }).then(({ data, error }) => {
    if (error || (peserta && data?.record?.object_id !== expectedObject)) {
      toast(error ? errMsg(error) : 'Peserta tidak ditemukan di daftar ini.');
      onClose();
      return;
    }
    setX(data);
  });
  useEffect(() => { load(); }, [id]);
  const rec = x?.record;
  const o = rec && cfg.objects.find((y) => y.id === rec.object_id);
  const steps = useMemo(() => (rec && !rec.archived_at ? nextSteps(cfg, rec, role) : []), [x]);
  if (!x || !o) return <Sheet title="Memuat…" onClose={onClose}><Loading /></Sheet>;
  const fields = fieldsOf(cfg, o.id);
  const s = statusById(cfg, rec.status_id);
  const move = async (t) => {
    let note = '';
    if (t.require_note) { note = prompt(`Catatan untuk "${t.to.label}" (wajib):`) || ''; if (note.trim().length < 3) return toast('Catatan wajib diisi (minimal 3 huruf).'); }
    setBusy(true);
    const r = await withApproval(() => supabase.rpc('bb_record_move', { p_record: rec.id, p_to: t.to_status, p_note: note || null }), `Status: ${t.to.label}`,
      { kos: kos.id, action: 'bb_pindah_status', payload: { record_id: rec.id, to_status: t.to_status, note }, reason: note });
    setBusy(false);
    if (r === 'ok') { load(); onChanged(); }
  };
  const archive = async () => {
    const why = prompt('Arsipkan catatan ini? Data tetap tersimpan (bisa dilihat di Arsip). Alasan:');
    if (!why) return;
    if (await run(() => supabase.rpc('bb_record_archive', { p_record: rec.id, p_reason: why }), 'Diarsipkan', errMsg)) { onChanged(); onClose(); }
  };
  const history = <section className="panel"><h3>{peserta ? 'Riwayat Peserta' : 'Riwayat'}</h3>
    {x.events.length ? <ol className={styles.timeline}>{x.events.map((e, i) => (
      <li key={i}><b className="small">{e.text}</b><small className="muted">{waktu(e.at)}{e.actor ? ` · ${e.actor}` : ''}</small></li>
    ))}</ol> : <p className="small muted">Belum ada riwayat tercatat.</p>}
  </section>;
  return (
    <Sheet title={peserta ? 'Detail Peserta' : `${rec.number} · ${rec.title}`} onClose={onClose}>
      {peserta && <>
        <div className={styles.hero}><span className={styles.avatar} aria-hidden="true">{initials(rec.title)}</span><div>
          <b>{rec.title || rec.number}</b><small>{rec.number}</small>
        </div></div>
        <div className="seg" aria-label="Tampilan peserta">{[['detail', 'Ringkasan'], ['history', 'Riwayat']].map(([key, label]) => (
          <button key={key} className={tab === key ? 'on' : ''} aria-pressed={tab === key} onClick={() => setTab(key)}>{label}</button>
        ))}</div>
      </>}
      {peserta && tab === 'history' ? history : <>
      <div className="row">{s && <span className={'chip ' + s.tone}>{s.label}</span>}{s && !s.is_final && <span className="small muted">sejak {umur(rec.status_since)}{s.sla_hours ? ` · batas ${s.sla_hours} jam` : ''}</span>}{rec.archived_at && <span className="chip void">Diarsipkan</span>}</div>
      {peserta ? [
        ['Biodata & kontak wali', fields.filter((f) => includesKey(identityKeys, f) || f.key === o.title_field)],
        ['Program, kelas & pelatih', fields.filter((f) => includesKey(programKeys, f) && f.key !== o.title_field)],
        ['Kehadiran & perkembangan', fields.filter((f) => ['absensi', 'kehadiran', 'evaluasi', 'nilai', ...progressKeys].includes(f.key))],
        ['Data peserta lainnya', fields.filter((f) => !includesKey(identityKeys, f) && !includesKey(programKeys, f) && !['absensi', 'kehadiran', 'evaluasi', 'nilai', ...progressKeys].includes(f.key) && f.key !== o.title_field)],
      ].map(([label, group]) => group.length > 0 && <section className="panel" key={label}><h3>{label}</h3>
        <dl className="kv">{group.map((f) => <div key={f.key} style={{ display: 'contents' }}><dt>{f.label}</dt><dd>{f.hidden_roles?.includes(role) ? 'Disembunyikan' : show(f, rec.data[f.key], refs)}</dd></div>)}</dl>
      </section>) : <dl className="kv">
        {fields.map((f) => <span key={f.key} style={{ display: 'contents' }}><dt>{f.label}</dt><dd style={{ whiteSpace: 'pre-line' }}>{f.hidden_roles?.includes(role) ? 'disembunyikan' : show(f, rec.data[f.key], refs)}</dd></span>)}
        <dt>Penanggung jawab</dt><dd>{rec.assigned_to || '—'}</dd>
        <dt>Dicatat</dt><dd>{waktu(rec.created_at)} · {rec.created_by}</dd>
        {rec.archived_at && <><dt>Arsip</dt><dd>{rec.archive_reason}</dd></>}
      </dl>}
      {steps.length > 0 && <div className="row">{steps.map((t) => <button key={t.id} className={t.to.is_final && t.to.tone === 'void' ? 'sm ghost danger' : 'primary'} disabled={busy} onClick={() => move(t)}>→ {t.to.label}{t.require_approval && role !== 'pemilik' ? ' (perlu persetujuan)' : ''}</button>)}</div>}
      {o.workflow && !rec.archived_at && steps.length === 0 && !s?.is_final && <span className="small muted">Tidak ada langkah yang boleh Anda lakukan dari status ini.</span>}
      {!rec.archived_at && <div className="row">
        <button className="sm" onClick={() => onEdit(rec)}>Ubah isi</button>
        {canArea(kos, 'settings') && <button className="sm ghost danger" onClick={archive}>Arsipkan</button>}
      </div>}
      <Lampiran entity="bb_record" id={rec.id} hint={peserta ? "Tambahkan foto peserta atau dokumen pendukung." : "Tambahkan foto (mis. kondisi barang, nota) atau PDF."} />
      {x.refs.length > 0 && <section className="panel"><span className="label">{peserta ? 'Catatan terkait' : 'Dipakai di'}</span>
        <div className="list">{x.refs.map((y) => <div className="li" key={y.id}><span className="small">{y.object} · {y.title}</span><span className="small muted">{y.number}{statusById(cfg, y.status_id) ? ` · ${statusById(cfg, y.status_id).label}` : ''}</span></div>)}</div></section>}
      {!peserta && <section className="panel"><span className="label">Riwayat</span>
        <div className="list">{x.events.map((e, i) => <div className="li" key={i}><span className="small">{e.text}</span><span className="small muted" style={{ textAlign: 'right' }}>{waktu(e.at)}<br />{e.actor}</span></div>)}</div>
      </section>}
      </>}
    </Sheet>
  );
}
