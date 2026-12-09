'use client';
import { useNavigationState } from '@/components/NavigationBack';
import { BackLink } from '@/components/NavigationBack';
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { useKos } from '@/components/KosProvider';
import PageHelp from '@/components/PageHelp';
import { ModulePage, ModuleHero, ModuleActions } from '@/components/ModulePage';
import { PageHeader, DataTable, FilterToolbar } from '@/components/Page';
import { Sheet, Field, Loading, Empty, run, toast } from '@/components/ui';
import Lampiran from '@/components/Lampiran';
import styles from './Peserta.module.css';
import NavIcon from '@/components/NavIcon';
import { categories, detailTabs, latestProgress, ParticipantAvatar, ParticipantNav, ParticipantSummary, saveParticipantPhoto, statusOf, useRelated } from './ParticipantViews';
import { angka, errMsg, tgl } from '@/lib/format';
import { uid } from '@/lib/retail';
import { canArea, educationModuleOff, isEducation, roleOf } from '@/lib/business';
import { withApproval } from '@/lib/approval';
import { useBuilder, fieldsOf, statusesOf, statusById, show, initialData, outData, FieldInput, nextSteps, waktu, umur } from '@/lib/builder';

const participantKeys = ['siswa', 'peserta'];
const evaluationKeys = ['evaluasi'];
const enrollmentKeys = ['kelas'];
const rosterKeys = ['siswa','peserta','sesi'];
const relationshipKeys = ['kelas','sesi','absensi','evaluasi','materi_tugas','sertifikat','tagihan'];
const operationalKeys = relationshipKeys.filter((key) => key !== 'tagihan');
const programKeys = ['kelas_id','kelas', 'program', 'mulai', 'pelatih', 'tutor', 'pengajar', 'jadwal'];
const progressKeys = ['progres', 'progress'];
const identityKeys = ['nama', 'tanggal_lahir', 'tgl_lahir', 'jenis_kelamin', 'wali', 'no_hp', 'hubungan'];
const includesKey = (keys, field) => keys.includes(field.key);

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
  const relatedParticipant = search.get('peserta');
  const relatedClass = search.get('kelas');
  const relatedSession = search.get('sesi');
  const relatedProgram = search.get('program');
  const jenis = params?.jenis ? decodeURIComponent(params.jenis) : null; // /catatan/<jenis> = menu per jenis data (mis. Acara, Klien)
  const [obj, setObj] = useState(null);
  const [rows, setRows] = useState(null);
  const [refs, setRefs] = useState(new Map()); // id → judul (semua jenis data yang dirujuk)
  const [q, setQ] = useNavigationState('catatan.q', '');
  const [st, setSt] = useState('aktif');
  const [flt, setFlt] = useState({});
  const [reversed, setReversed] = useState(false);
  const [archived, setArchived] = useState(false);
  const [form, setForm] = useState(null); // { rec? }
  const [open, setOpen] = useState(null);
  const education = isEducation(kos);
  const objects = cfg ? cfg.objects.filter((o) => o.active && !educationModuleOff(kos,'/catatan/'+o.key)) : [];
  const participantLabel=education ? (kos.edu_settings?.participant_label || 'Peserta') : 'Peserta';
  const participantKey = objects.find((item) => participantKeys.includes(item.key))?.key;
  const progressRecords = useRelated(kosId, cfg, education && participantKeys.includes(jenis) && !educationModuleOff(kos,'/catatan/evaluasi'), evaluationKeys, ver);
  useEffect(() => {
    if (!cfg || (obj && objects.some((o)=>o.id===obj))) return;
    const want = jenis || search.get('jenis');
    setObj((objects.find((o) => o.key === want) || objects.find((o) => o.workflow) || objects[0])?.id || null);

  }, [cfg,kos?.edu_settings]);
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
  const o = objects.find((x) => x.id === obj);
  if (!o) return <Empty title="Belum ada jenis data" text="Tambahkan di Business Builder." />;
  const peserta = education && participantKeys.includes(o.key);
  const fields = fieldsOf(cfg, o.id).filter((f) => !f.hidden_roles?.includes(roleOf(kos)));
  const sts = statusesOf(cfg, o.id);
  const listF = fields.filter((f) => f.in_list && f.key !== o.title_field).slice(0, 3);
  const filterF = fields.filter((f) => (f.filterable || (peserta && ['kelas', 'kelas_id', 'program'].includes(f.key))) && ['select', 'boolean', 'text', 'reference'].includes(f.type));
  const participantFilters = peserta ? ['program','kelas_id','kelas'].map((key) => filterF.find((f) => f.key === key)).filter(Boolean) : filterF;
  const activeFilters = peserta ? participantFilters.filter((f) => f.key !== 'kelas' || !participantFilters.some((other) => other.key === 'kelas_id') || rows?.some((r) => r.data.kelas && !r.data.kelas_id)) : filterF;
  const term = q.trim().toLowerCase();
  const searchF = fields.filter((f) => f.searchable || (peserta && ['nama', 'wali', 'no_hp', 'kelas', 'program'].includes(f.key)));
  const shown = (rows || []).filter((r) => {
    const s = statusById(cfg, r.status_id);
    if (relatedParticipant && r.data.peserta !== relatedParticipant && r.data.siswa !== relatedParticipant) return false;
    if (relatedClass && o.key !== 'absensi' && r.data.kelas_id !== relatedClass) return false;
    if (relatedSession && o.key === 'absensi' && r.data.sesi !== relatedSession) return false;
    if (relatedProgram && r.data.program !== relatedProgram) return false;
    if (peserta && flt.participantStatus && statusOf(r,cfg) !== flt.participantStatus) return false;
    if (o.workflow && !archived) { if (st === 'aktif' ? s?.is_final : st !== 'semua' && r.status_id !== st) return false; }
    for (const [k, v] of Object.entries(flt)) if (k !== 'participantStatus' && v !== '' && String(r.data[k] ?? (fields.find((f) => f.key === k)?.type === 'boolean' ? false : '')) !== v) return false;
    if (!term) return true;
    return [r.number, r.title, ...(peserta ? [r.data.nomor_peserta || ''] : []), ...searchF.map((f) => String(r.data[f.key] ?? ''))].some((x) => (x || '').toLowerCase().includes(term));
  });
  const sorted = peserta && reversed ? [...shown].reverse() : shown;
  const participantObject = objects.find((item) => item.key === participantKey);
  const initialFields = Object.fromEntries(fields.filter((f) => f.type === 'reference' && f.ref_object === participantObject?.id && relatedParticipant).map((f) => [f.key,relatedParticipant]));
  if (relatedProgram && fields.some((f) => f.key === 'program' && f.type === 'reference')) initialFields.program = relatedProgram;
  if (relatedClass && fields.some((f) => f.key === 'kelas_id')) initialFields.kelas_id = relatedClass;
  if (relatedSession && o.key === 'absensi' && fields.some((f) => f.key === 'sesi')) initialFields.sesi = relatedSession;
  const cnt = (id) => (rows || []).filter((r) => r.status_id === id).length;

  const Container = peserta ? ModulePage : 'div';
  return (
    <Container className={peserta ? styles.listShell : 'stack'}>
      {peserta ? <>
        <ModuleHero title={participantLabel} desc="Kelola peserta, kelas, dan perkembangan belajar."
          art="karyawan" help="peserta"/>
        <ModuleActions items={[!archived && { key:'baru', label:'Tambah '+participantLabel, icon:'plus', primary:true, onClick:() => setForm({}) }]}/>
      </> : <PageHeader title={<>{o.icon} {o.name}</>} help={<PageHelp page="catatan"/>}
        actions={!archived ? <button className="primary" onClick={() => setForm({})}>+ {o.name}</button> : null}/>}
      {peserta && rows && <ParticipantSummary rows={rows} cfg={cfg}/>}
      {education && participantKey && <ParticipantNav objects={objects} current={o.key} participantKey={participantKey}/>}
      {(!education || !participantKey) && objects.length > 1 && <div className="seg" style={{ overflowX: 'auto', flexWrap: 'nowrap' }}>{objects.map((x) => <button key={x.id} className={x.id === obj ? 'on' : ''} onClick={() => pick(x)} style={{ whiteSpace: 'nowrap' }}>{x.icon} {x.name}</button>)}</div>}
      {education && relatedClass && <BackLink href={`/catatan/kelas?buka=${encodeURIComponent(relatedClass)}`}>← Kembali ke kelas</BackLink>}
      {relatedParticipant && participantKey && <div className="row between"><span className="small">Catatan untuk {refs.get(relatedParticipant) || 'peserta terpilih'}</span><BackLink href={`/catatan/${participantKey}?buka=${encodeURIComponent(relatedParticipant)}`}>Kembali ke peserta</BackLink></div>}
      {o.workflow && !archived && rows && <div className="seg" style={{ overflowX: 'auto', flexWrap: 'nowrap' }}>
        {[['aktif', `Belum selesai (${rows.filter((r) => !statusById(cfg, r.status_id)?.is_final).length})`], ...sts.map((s) => [s.id, `${s.label} (${cnt(s.id)})`]), ['semua', 'Semua']].map(([k, l]) => <button key={k} className={st === k ? 'on' : ''} onClick={() => setSt(k)} style={{ whiteSpace: 'nowrap' }}>{l}</button>)}
      </div>}
      <FilterToolbar q={q} onQ={setQ} placeholder={peserta ? 'Cari nama, nomor peserta, atau no. HP' : `Cari ${[...new Set(['nomor', 'judul', ...searchF.map((f) => f.label.toLowerCase())])].join(', ')}`} />
      {(peserta || activeFilters.length > 0) && <div className={peserta ? styles.filterBar : "row"}>{activeFilters.map((f) => (
        <select key={f.key} value={flt[f.key] ?? ''} onChange={(e) => setFlt({ ...flt, [f.key]: e.target.value })} aria-label={`Saring ${f.label}`} style={{ width: 'auto', flex: '1 1 130px' }}>
          <option value="">{peserta ? (f.key === 'program' ? 'Program' : 'Kelas') : `${f.label}: semua`}</option>
          {f.type === 'boolean' ? <><option value="true">Ya</option><option value="false">Tidak</option></> : f.type === 'select' ? f.choices.map((c) => <option key={c} value={c}>{c}</option>)
            : [...new Set((rows || []).map((r) => r.data[f.key]).filter(Boolean))].sort().map((c) => <option key={c} value={c}>{show(f, c, refs)}</option>)}
        </select>))}
        {peserta && <>
          <select aria-label="Saring status peserta" value={flt.participantStatus || ''} onChange={(event) => setFlt({...flt,participantStatus:event.target.value})}>
            <option value="">Status</option>{[...new Set(['Aktif','Baru','Selesai',...(rows || []).map((r) => statusOf(r,cfg))])].map((label) => <option key={label}>{label}</option>)}
          </select>
          <button className="sm ghost" aria-pressed={reversed} aria-label="Balik urutan" onClick={() => setReversed(!reversed)}><NavIcon name="swap" size={16}/></button>
        </>}
      </div>}
      {!rows ? <Loading /> : shown.length === 0 ? <Empty title={archived ? 'Tidak ada arsip' : `Belum ada ${o.name.toLowerCase()}`} text={archived ? '' : peserta ? 'Tekan Tambah Peserta untuk membuat catatan pertama.' : `Tekan + ${o.name} untuk mencatat.`} /> : (
        <DataTable rows={sorted} caption={peserta ? 'Peserta' : o.name} onRow={(r) => setOpen(r.id)} rowLabel={(r) => r.title || r.number} pageSize={peserta ? 10 : 50}
          columns={[
            { key: 'no', label: 'Nomor', sort: (r) => r.number, render: (r) => <span style={{ whiteSpace: 'nowrap' }}>{peserta ? r.data.nomor_peserta || r.number : r.number}</span> },
            { key: 'title', label: peserta ? 'Nama peserta' : 'Judul', sort: (r) => (r.title || r.number).toLowerCase(), render: (r) => <b className="small">{r.title || r.number}</b> },
            ...listF.map((f) => ({ key: 'f_' + f.key, label: f.label, hide: 'tablet', align: f.type === 'number' || f.type === 'currency' ? 'right' : undefined,
              sort: f.type === 'number' || f.type === 'currency' ? (r) => Number(r.data[f.key]) || 0 : (r) => String(r.data[f.key] ?? ''),
              render: (r) => (r.data[f.key] != null && r.data[f.key] !== '' ? <span className="small">{f.type === 'boolean' ? (r.data[f.key] ? 'Ya' : 'Tidak') : show(f, r.data[f.key], refs)}</span> : <span className="muted">—</span>) })),
            ...(peserta ? [{ key: 'progres', label: 'Progres', sort: (r) => latestProgress(progressRecords.evaluasi, r), render: (r) => <ProgressCell value={latestProgress(progressRecords.evaluasi, r)} /> }] : []),
            { key: 'at', label: 'Dibuat', sort: (r) => r.created_at, render: (r) => <span className="small">{waktu(r.created_at)}{r.assigned_to ? ` · ${r.assigned_to}` : ''}</span> },
            { key: 'st', label: 'Status', render: (r) => { const s = statusById(cfg, r.status_id); const late = s?.sla_hours && !s.is_final && Date.now() - new Date(r.status_since).getTime() > s.sla_hours * 36e5; return <div className="stack" style={{ gap: 4, alignItems: 'flex-end' }}>
                {peserta ? <span className={'chip ' + (statusOf(r,cfg) === 'Aktif' ? 'good' : 'info')}>{statusOf(r,cfg)}</span> : s && <span className={'chip ' + s.tone}>{s.label}</span>}
                {late && <span className="chip bad">Lewat {s.sla_hours} jam</span>}
              </div>; } },
          ]}
          card={(r) => { const s = statusById(cfg, r.status_id); const late = s?.sla_hours && !s.is_final && Date.now() - new Date(r.status_since).getTime() > s.sla_hours * 36e5; return <div className="dt-row">{peserta && <ParticipantAvatar id={r.id} name={r.title} version={ver}/>}<div className="stack" style={{ gap: 2 }}><b className="small">{r.title || r.number}</b>
                <span className="small muted">{(peserta && r.data.nomor_peserta) || r.number}{listF.map((f) => r.data[f.key] != null && r.data[f.key] !== '' ? ` · ${f.type === 'boolean' ? (r.data[f.key] ? f.label : '') : show(f, r.data[f.key], refs)}` : '').join('')}</span>
                {peserta ? <span className={styles.statusText}>● {statusOf(r,cfg)}</span> : <span className="small muted">{waktu(r.created_at)}{r.assigned_to ? ` · ${r.assigned_to}` : ''}</span>}</div><div className="stack" style={{ gap: 4, alignItems: 'flex-end' }}>
                {!peserta && s && <span className={'chip ' + s.tone}>{s.label}</span>}
                {late && <span className="chip bad">Lewat {s.sla_hours} jam</span>}
                {peserta && <ProgressCell value={latestProgress(progressRecords.evaluasi, r)} />}
              </div></div>; }} />
      )}
      <button className="sm ghost" onClick={() => setArchived(!archived)}>{archived ? '← Kembali ke catatan aktif' : 'Lihat arsip'}</button>
      {form && <RecordForm attendanceClass={education && o.key === 'absensi' ? relatedClass : null} attendanceSession={education && o.key === 'absensi' ? relatedSession : null} defaults={initialFields} peserta={peserta} kosId={kosId} cfg={cfg} o={o} rec={form.rec} onClose={() => setForm(null)} onSaved={(id) => { setForm(null); loadRows(); loadRefs(); bump(); if (!form.rec) setOpen(id); }} />}
      {open && <RecordDetail peserta={peserta} kos={kos} expectedObject={o.id} cfg={cfg} id={open} refs={refs} onClose={() => setOpen(null)} onEdit={(rec) => { setOpen(null); setForm({ rec }); }} onChanged={() => { loadRows(); bump(); }} />}
    </Container>
  );
}

function RecordForm({ attendanceClass, attendanceSession, defaults, peserta, kosId, cfg, o, rec, onClose, onSaved }) {
  const { kos, ver } = useKos();
  const enrollment = useRelated(kosId,cfg,peserta,enrollmentKeys,ver);
  const classRoster = useRelated(kosId,cfg,Boolean(attendanceClass),rosterKeys,ver);
  const [sessionPeople,setSessionPeople] = useState(null);
  useEffect(() => {
    if (!attendanceSession) return;
    let active=true;
    supabase.rpc('edu_schedule_detail',{p_kos:kosId,p_id:attendanceSession}).then(({data,error}) => {
      if (!active) return;
      if (error) toast(errMsg(error));
      else setSessionPeople(new Set(data.people.map((person) => person.id)));
    });
    return () => {active=false;};
  },[kosId,attendanceSession,ver]);
  const fields = fieldsOf(cfg, o.id).filter((f) => !f.hidden_roles?.includes(roleOf(kos)));
  const program = fields.filter((f) => includesKey(programKeys, f));
  const identification = fields.filter((f) => !program.includes(f));
  const wizard = peserta && !rec;
  const labels = ['Data peserta', ...(program.length ? ['Program & kelas'] : []), 'Konfirmasi'];
  const [step, setStep] = useState(0);
  const confirming = wizard && step === labels.length - 1;
  const visible = !wizard ? fields : step === 0 ? identification : program;
  const [d, setD] = useState(() => initialData(fields, rec?.data || defaults));
  const [photo, setPhoto] = useState(null);
  const classOptions = (opts) => {
    if (!d.program || !enrollment.kelas) return opts;
    const matches = new Set(enrollment.kelas.filter((item) => item.data.program === d.program).map((item) => item.id));
    return (opts || []).filter((item) => matches.has(item.id) || item.id === d.kelas_id);
  };
  const updateField = (key,value) => {
    const choice = key === 'kelas_id' && enrollment.kelas?.find((item) => item.id === value);
    if (peserta && key === 'program' && value !== d.program) setD({...d,program:value,kelas_id:''});
    else if (peserta && choice?.data?.program && fields.some((f) => f.key === 'program')) setD({...d,kelas_id:value,program:choice.data.program});
    else setD({...d,[key]:value});
  };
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
    if (o.key === 'evaluasi' && fields.some((f) => f.key === 'progres') && !['', null, undefined].includes(d.progres)) {
      const score = Number(outData(fields,d).progres);
      if (!Number.isFinite(score) || score < 0 || score > 100) return toast('Progres harus antara 0 dan 100%.');
    }
    if (wizard && !confirming) { setStep(step + 1); return; }
    setBusy(true);
    const input = outData(fields, d);
    if (wizard && fields.some((f) => f.key === 'status_peserta') && !input.status_peserta) input.status_peserta = 'Baru';
    const { data, error } = await supabase.rpc('bb_record_save', { p_id: id, p_kos: kosId, p_object: o.id, p_data: input, p_assigned: who });
    let photoWarning;
    if (!error && photo) {
      try { await saveParticipantPhoto(photo,id); } catch (exception) { photoWarning = exception.message; }
    }
    setBusy(false);
    if (error) return toast(errMsg(error));
    toast(photoWarning || (rec ? 'Perubahan disimpan' : `${o.name} ${data.number} dicatat`)); onSaved(id);
  };
  const refName = (f) => cfg.objects.find((x) => x.id === f.ref_object)?.name || 'data';
  const refOptions = (f) => {
    if (peserta && f.key === 'kelas_id') return classOptions(opts[f.key]);
    if (attendanceSession && f.key === 'peserta') return (opts[f.key] || []).filter((option) => sessionPeople?.has(option.id) || option.id === rec?.data.peserta);
    if (attendanceSession && f.key === 'sesi') return (opts[f.key] || []).filter((option) => option.id === attendanceSession);
    if (attendanceClass && f.key === 'peserta') {
      const objectKey = cfg.objects.find((item) => item.id === f.ref_object)?.key;
      const memberIds = new Set((classRoster[objectKey] || []).filter((item) => item.data.kelas_id === attendanceClass).map((item) => item.id));
      return (opts[f.key] || []).filter((option) => memberIds.has(option.id) || option.id === rec?.data.peserta);
    }
    if (attendanceClass && f.key === 'sesi') {
      const sessionIds = new Set((classRoster.sesi || []).filter((item) => item.data.kelas_id === attendanceClass).map((item) => item.id));
      return (opts[f.key] || []).filter((option) => sessionIds.has(option.id) || option.id === rec?.data.sesi);
    }
    return opts[f.key];
  };
  const fieldNode = (f) => f.type === 'boolean'
    ? <div key={f.key}><FieldInput f={f} value={d[f.key]} onChange={(v) => setD({ ...d, [f.key]: v })} />{f.help && <span className="small muted">{f.help}</span>}</div>
    : <Field key={f.key} label={`${f.label}${f.required ? ' *' : ''}`} hint={f.help || (f.type === 'reference' && !(opts[f.key] || []).length ? `Belum ada ${refName(f)}. Tambahkan dari Modul Pendidikan.` : undefined)}>
        <FieldInput f={f} value={d[f.key]} onChange={(v) => updateField(f.key,v)} refOpts={refOptions(f)} />
      </Field>;
  const chooseFields = (keys) => keys.map((key) => visible.find((f) => f.key === key)).filter(Boolean).map(fieldNode);
  const groupedKeys = [o.title_field,'nomor_peserta','jenis_kelamin','tanggal_lahir','wali','no_hp','hubungan','status_peserta'];
  const buttons = <div className={peserta ? styles.formActions : 'row'}>{wizard && step > 0 && <button disabled={busy} onClick={() => setStep(step - 1)}>Kembali</button>}
    <button className="cta" disabled={busy} onClick={save}>{busy ? 'Menyimpan…' : wizard && !confirming ? 'Lanjutkan →' : peserta && !rec ? 'Simpan peserta' : 'Simpan'}</button>
  </div>;
  return (
    <Sheet screen={peserta} footer={peserta ? buttons : undefined} title={rec ? `Ubah ${rec.number}` : peserta ? 'Tambah Peserta' : `${o.name} baru`} onClose={onClose}>
      {wizard && <ol className={styles.steps} aria-label="Langkah pendaftaran">{labels.map((label, i) => (
        <li key={label} aria-current={i === step ? 'step' : undefined}><b>{i + 1}</b>{label}</li>
      ))}</ol>}
      {confirming && <dl className="kv">{fields.map((f) => (
        <div key={f.key} style={{ display: 'contents' }}><dt>{f.label}</dt><dd>{show(f, reviewed[f.key], new Map((opts[f.key] || []).map((r) => [r.id, r.title])))}</dd></div>
      ))}{who && <><dt>Penanggung jawab</dt><dd>{who}</dd></>}</dl>}
      {wizard && step === 0 ? <>
        <section className={styles.formPanel}><h3><NavIcon name="/penghuni" size={20}/>Data Peserta</h3>
          <div className={styles.photoRow}><label className={styles.photoPick}><NavIcon name="/media" size={22}/>{photo?.name || 'Tambah Foto'}
            <input type="file" aria-label="Tambah foto peserta" accept="image/jpeg,image/png,image/webp,image/heic" onChange={(event) => setPhoto(event.target.files[0] || null)}/>
          </label><div className="stack">{chooseFields([o.title_field,'nomor_peserta'])}</div></div>
          <div className={styles.formPair}>{chooseFields(['jenis_kelamin','tanggal_lahir'])}</div>
          {visible.filter((f) => !groupedKeys.includes(f.key)).map(fieldNode)}
        </section>
        <section className={styles.formPanel}><h3><NavIcon name="/karyawan" size={20}/>Kontak &amp; Wali</h3>
          {chooseFields(['wali','no_hp','hubungan'])}
        </section>
      </> : !confirming && (wizard ? <section className={styles.formPanel}><h3>Program &amp; Kelas</h3>{visible.map(fieldNode)}</section> : visible.map(fieldNode))}
      {!confirming && (!wizard || step === labels.length - 2) && <Field label="Penanggung jawab (opsional)" hint="Muncul di Dashboard › Tugas saya untuk orang itu"><select value={who} onChange={(e) => setWho(e.target.value)}><option value="">— tidak ada —</option>{people.map((p) => <option key={p.email} value={p.email}>{p.email}</option>)}{who && !people.some((p) => p.email === who) && <option value={who}>{who}</option>}</select></Field>}
      {!peserta && buttons}
    </Sheet>
  );
}

function RecordDetail({ peserta, kos, cfg, id, expectedObject, refs, onClose, onEdit, onChanged }) {
  const { ver } = useKos();
  const related = useRelated(kos.id,cfg,peserta,(canArea(kos,'finance') ? relationshipKeys : operationalKeys).filter((key)=>!educationModuleOff(kos,'/catatan/'+key)),ver);
  const [admission,setAdmission] = useState(null);
  useEffect(() => {
    if (!peserta) return;
    let active = true;
    supabase.rpc('edu_participant_admission',{p_kos:kos.id,p_participant:id}).then(({data}) => { if (active) setAdmission(data); });
    return () => { active = false; };
  },[kos.id,id,peserta,ver]);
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
  const classes = related.kelas || [];
  const currentClass = classes.find((item) => item.id === rec.data.kelas_id);
  const displayNumber = rec.data.nomor_peserta || rec.number;
  const attendance = (related.absensi || []).filter((item) => item.data.peserta === rec.id);
  const attendanceBySession = [...new Map([...attendance].reverse().map((item) => [item.data.sesi,item])).values()].reverse();
  const attended = attendanceBySession.filter((item) => item.data.kehadiran === 'Hadir').length;
  const schedule = (related.sesi || []).filter((item) => item.data.kelas_id && item.data.kelas_id === rec.data.kelas_id);
  const evaluations = (related.evaluasi || []).filter((item) => item.data.peserta === rec.id);
  const bills = canArea(kos,'finance') ? (related.tagihan || []).filter((item) => item.data.siswa === rec.id || item.data.peserta === rec.id) : [];
  const certificates = (related.sertifikat || []).filter((item) => item.data.peserta === rec.id);
  const materials = (related.materi_tugas || []).filter((item) => item.data.peserta === rec.id);
  const latest = latestProgress(evaluations,rec);
  const paymentStatus = !canArea(kos,'finance') ? 'Akses terbatas' : bills.some((item) => statusById(cfg,item.status_id)?.label === 'Belum bayar') ? 'Belum lunas'
    : bills.some((item) => statusById(cfg,item.status_id)?.label === 'Lunas') ? 'Lunas' : 'Belum tercatat';
  const panel = {
    sesi:['Jadwal',schedule], absensi:['Riwayat Absensi',attendanceBySession], evaluasi:['Evaluasi & Perkembangan',evaluations],
    tagihan:['Tagihan & Pembayaran',bills], sertifikat:['Sertifikat',certificates], materi_tugas:['Materi & Tugas',materials],
  }[tab];
  const panelObject = cfg.objects.find((item) => item.key === tab && item.active);
  const scopedParams = tab === 'sesi' ? (rec.data.kelas_id ? `kelas=${encodeURIComponent(rec.data.kelas_id)}` : '') : `peserta=${encodeURIComponent(rec.id)}`;
  const detailMenu = ([key,label,desc,icon,tone]) => (
    <button key={key} onClick={() => setTab(key)}><span className={styles.menuIcon} data-tone={tone}><NavIcon name={icon} size={17}/></span>
      <span><b>{label}</b><small>{desc}</small></span><span className={styles.chevron} aria-hidden="true">›</span></button>
  );
  return (
    <Sheet screen={peserta} title={peserta ? 'Detail Peserta' : `${rec.number} · ${rec.title}`} onClose={onClose}
      headerActions={!rec.archived_at && <button type="button" className="sm ghost" aria-label="Ubah peserta" onClick={() => onEdit(rec)}><span aria-hidden="true">✎</span></button>}>
      {peserta && <>
        <div className={styles.profileHero} data-swim={/renang|swim/i.test(kos.name + ' ' + (refs.get(rec.data.program) || rec.data.kelas || '')) || undefined}>
          <div className={styles.profileIdentity}><ParticipantAvatar id={rec.id} name={rec.title} version={ver} editable={!rec.archived_at} onChanged={onChanged}/>
            <div><h3>{rec.title || rec.number}</h3><div className="row"><span className="chip info">{displayNumber}</span><span className="chip good">● {statusOf(rec,cfg)}</span></div></div>
          </div>
          <div className={styles.profileMeta}>
            <span><NavIcon name="/layanan" size={15}/>{refs.get(rec.data.program || currentClass?.data.program) || rec.data.kelas || 'Program belum dipilih'}</span>
            <span><NavIcon name="/jadwal" size={15}/>Mulai: {rec.data.mulai ? tgl(rec.data.mulai) : '—'}</span>
            <span><NavIcon name="/penghuni" size={15}/>Pelatih: {rec.data.pelatih || currentClass?.data.pelatih || '—'}</span>
          </div>
        </div>
        <div className={styles.detailTabs} aria-label="Tampilan peserta">{detailTabs.map(([key,label]) => (
          <button key={key} className={tab === key ? styles.selected : ''} aria-pressed={tab === key} onClick={() => setTab(key)}>{label}</button>
        ))}</div>
        {tab === 'detail' && <>
          <div className={styles.detailStats}>{[
            ['absensi','Kehadiran',attendanceBySession.length || schedule.length ? `${attended}/${Math.max(attendanceBySession.length,schedule.length)} sesi` : 'Belum tercatat','/jadwal'],
            ['evaluasi','Progres',latest == null ? 'Belum tercatat' : `${angka(latest)}%`,'/analisis'],
            ['tagihan','Pembayaran',paymentStatus,'/tagihan'],
            ['sertifikat','Sertifikat',certificates.length ? `${certificates.length} tersedia` : 'Belum tersedia','/layanan'],
          ].map(([key,label,value,icon]) => <button key={key} onClick={() => setTab(key)}><NavIcon name={icon} size={22}/><span><small>{label}</small><b>{value}</b>{key === 'evaluasi' && latest != null && <progress aria-label="Progres belajar" max={100} value={latest}/>}</span></button>)}</div>
          <div className={styles.detailMenu}>{categories.map(detailMenu)}</div>
          {!educationModuleOff(kos,'/chat')&&<Link href={'/chat?peserta='+rec.id}>Buka Komunikasi Peserta</Link>}
        </>}
        {tab === 'lainnya' && <div className={styles.detailMenu}>{[...categories,['sertifikat','Sertifikat','Bukti kelulusan dan pencapaian','/layanan','gold']].map(detailMenu)}</div>}
        {tab === 'history' && history}
        {panel && <section className="panel">
          <div className="row between"><h3>{panel[0]}</h3>
            {panelObject && scopedParams && (tab !== 'tagihan' || canArea(kos,'finance')) && <Link href={`/catatan/${tab}?${scopedParams}`}>{tab==='evaluasi'?'Buka Perkembangan Peserta':'Lihat semua'}</Link>}
          </div>
          {tab === 'tagihan' && !canArea(kos,'finance') ? <p className="small muted">Akses pembayaran terbatas.</p> : panel[1].length ? <div className="list">{panel[1].map((item) => (
            <Link className="li" key={item.id} href={`/catatan/${tab}?${tab==='materi_tugas'?'lama=1&':''}buka=${encodeURIComponent(item.id)}&${scopedParams}`}>
              <span><b>{tab === 'absensi' ? refs.get(item.data.sesi) || item.title : item.title || item.number}</b><small className="muted"> {item.data.tanggal ? tgl(item.data.tanggal) : item.data.mulai ? waktu(item.data.mulai) : statusById(cfg,item.status_id)?.label || item.data.kehadiran}</small></span>
              {tab === 'evaluasi' && <ProgressCell value={latestProgress([item],rec)}/>}
            </Link>
          ))}</div> : <p className="small muted">Belum ada catatan.</p>}
          {panelObject && scopedParams && (tab !== 'tagihan' || canArea(kos,'finance')) && !rec.archived_at && (tab === 'absensi' ? <Link href={`/catatan/absensi?peserta=${rec.id}`}>Buka detail kehadiran dan Portal Peserta</Link> : tab === 'sertifikat' ? <Link href={'/catatan/sertifikat?'+new URLSearchParams({peserta:rec.id,...((currentClass?.data?.program||rec.data.program)?{program:currentClass?.data?.program||rec.data.program}:{})})}>Verifikasi kelulusan</Link> : <Link href={`/catatan/${tab}?baru=1&${scopedParams}`}>+ {panelObject.name}</Link>)}
        </section>}
        {tab === 'program' && admission && <section className="panel"><h3>Paket terdaftar</h3>
          <p>{admission.package_name}{admission.valid_until ? ` · Berlaku sampai ${tgl(admission.valid_until)}` : ''}</p>
          <Link href={`/pendaftaran?buka=${admission.id}`}>Lihat pendaftaran asal</Link>
        </section>}
        {tab === 'program' && currentClass && <section className="panel"><h3>Kelas terdaftar</h3><Link href={`/catatan/kelas?buka=${encodeURIComponent(currentClass.id)}`}>{currentClass.title}</Link></section>}
      </>}
      {(!peserta || tab === 'biodata' || tab === 'program' || tab === 'lainnya') && <>
      <div className="row">{s && <span className={'chip ' + s.tone}>{s.label}</span>}{s && !s.is_final && <span className="small muted">sejak {umur(rec.status_since)}{s.sla_hours ? ` · batas ${s.sla_hours} jam` : ''}</span>}{rec.archived_at && <span className="chip void">Diarsipkan</span>}</div>
      {peserta ? [
        ['Biodata & kontak wali', fields.filter((f) => includesKey(identityKeys, f) || f.key === o.title_field)],
        ['Program, kelas & pelatih', fields.filter((f) => includesKey(programKeys, f) && f.key !== o.title_field)],
        ['Kehadiran & perkembangan', fields.filter((f) => ['absensi', 'kehadiran', 'evaluasi', 'nilai', ...progressKeys].includes(f.key))],
        ['Data peserta lainnya', fields.filter((f) => !includesKey(identityKeys, f) && !includesKey(programKeys, f) && !['absensi', 'kehadiran', 'evaluasi', 'nilai', ...progressKeys].includes(f.key) && f.key !== o.title_field)],
      ].filter(([label]) => tab === 'lainnya' || (tab === 'biodata' && label === 'Biodata & kontak wali') || (tab === 'program' && label === 'Program, kelas & pelatih')).map(([label, group]) => group.length > 0 && <section className="panel" key={label}><h3>{label}</h3>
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
      {(!peserta || tab === 'biodata' || tab === 'lainnya') && <Lampiran entity="bb_record" id={rec.id} hint={peserta ? "Tambahkan foto peserta atau dokumen pendukung." : "Tambahkan foto (mis. kondisi barang, nota) atau PDF."} />}
      {!peserta && x.refs.length > 0 && <section className="panel"><span className="label">{peserta ? 'Catatan terkait' : 'Dipakai di'}</span>
        <div className="list">{x.refs.map((y) => <div className="li" key={y.id}><span className="small">{y.object} · {y.title}</span><span className="small muted">{y.number}{statusById(cfg, y.status_id) ? ` · ${statusById(cfg, y.status_id).label}` : ''}</span></div>)}</div></section>}
      {!peserta && <section className="panel"><span className="label">Riwayat</span>
        <div className="list">{x.events.map((e, i) => <div className="li" key={i}><span className="small">{e.text}</span><span className="small muted" style={{ textAlign: 'right' }}>{waktu(e.at)}<br />{e.actor}</span></div>)}</div>
      </section>}
      </>}
    </Sheet>
  );
}
