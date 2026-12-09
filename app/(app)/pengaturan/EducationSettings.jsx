'use client';

import Link from 'next/link';
import { useEffect, useId, useRef, useState } from 'react';
import NavIcon from '@/components/NavIcon';
import { Field, toast } from '@/components/ui';
import { supabase } from '@/lib/supabase';
import { EDU_DEFAULTS, EDU_PRESETS, EDU_MODULES, mergeEducationSettings, applyEducationPreset } from '@/lib/education-settings.mjs';
import styles from './EducationSettings.module.css';

const CLASS_MODES = ['Kelompok','Privat 1:1','Rombongan belajar','Batch','Angkatan','Tim olahraga','Kelas online'];
const SCHEDULE_MODES = ['Tetap','Fleksibel','Intensif'];
const TABS = [
  ['configuration', 'Konfigurasi', '/konfigurasi'],
  ['modules', 'Modul', '/pengalaman'],
  ['operations', 'Aturan Operasional', '/alur'],
  ['personalization', 'Personalisasi', '/akun'],
];
const LABELS = {
  participants:'Peserta', admissions:'Pendaftaran', programs:'Program & Paket', classes:'Kelas & Kelompok', schedule:'Jadwal & Sesi',
  instructors:'Pengajar', attendance:'Absensi', materials:'Materi Pembelajaran', evaluation:'Evaluasi & Progres',
  certificates:'Sertifikat & Kelulusan', billing:'Tagihan & Pembayaran', participant_portal:'Portal Peserta',
  communication:'Komunikasi', inventory:'Inventaris & Peralatan', assignments:'Tugas & Ujian', public_portal:'Portal Publik',
};
const WEIGHTS = { attendance:'Kehadiran', assignments:'Tugas', exams:'Ujian', practice:'Praktik' };
const TYPES = [
  ['text','Teks'], ['number','Angka'], ['date','Tanggal'], ['boolean','Ya / Tidak'],
];
const PORTAL = { guardian:'Akses orang tua / wali', materials:'Tampilkan materi & tugas', grades:'Tampilkan nilai & progres', certificates:'Tampilkan sertifikat' };
const DESCRIPTIONS = {
  participants:'Profil, status, dan riwayat peserta.', admissions:'Pendaftaran baru dan penempatan peserta.',
  programs:'Program pembelajaran, harga, dan paket.', classes:'Kapasitas, kelas privat, kelompok, dan angkatan.',
  schedule:'Jadwal pertemuan dan sesi pengganti.', instructors:'Profil, penugasan, dan honor pengajar.',
  attendance:'Kehadiran peserta dan pengajar.', materials:'Kurikulum, materi, dan sumber belajar.',
  evaluation:'Penilaian dan perkembangan peserta.', certificates:'Kriteria kelulusan dan penerbitan sertifikat.',
  billing:'Tagihan dan pencatatan pembayaran.', participant_portal:'Ruang belajar untuk peserta dan wali.',
  communication:'Pengumuman dan percakapan pendidikan.',
  inventory:'Belum tersedia. Tidak bisa diaktifkan dari halaman ini.',
  assignments:'Bagian Tugas & Ujian di Materi. Bank soal belum tersedia.',
  public_portal:'Halaman publik, katalog program, dan pendaftaran online.',
};
const DETAILS = [
  ['/program-paket', 'Program & Paket', 'Harga, sesi, masa berlaku, dan kurikulum program.', '/layanan'],
  ['/catatan/kelas', 'Kelas & Kelompok', 'Kapasitas, periode, lokasi, dan jadwal rutin kelas.', '/proyek'],
  ['/catatan/absensi', 'Absensi', 'Aturan keterlambatan, kuota, pengganti, dan check-in mandiri.', '/sdm'],
  ['/catatan/evaluasi', 'Evaluasi & Progres', 'Instrumen, penilaian, dan hasil belajar.', '/laporan'],
  ['/catatan/sertifikat', 'Sertifikat & Kelulusan', 'Syarat dan desain sertifikat per program.', '/dokumen'],
  ['/pengajar', 'Pengajar & Honor', 'Tarif dan pengaturan honor masing-masing pengajar.', '/karyawan'],
  ['/catatan/tagihan', 'Tagihan & Pembayaran', 'Ketentuan penagihan yang sedang berjalan.', 'wallet'],
];
const ACCESS = [
  ['/sdm', 'Peran & Akses', 'Kelola pengguna dan hak akses yang berlaku.', '/karyawan'],
  ['/halaman', 'Portal & Branding', 'Atur identitas, logo, publikasi, dan tautan portal.', '/halaman'],
  ['/chat', 'Komunikasi & Notifikasi', 'Kelola pengumuman dan percakapan.', 'message'],
];

function entryValue(entry) {
  if (typeof entry === 'string') return entry;
  return entry?.key ?? entry?.id ?? entry?.value ?? entry?.code;
}
function entryLabel(entry, fallback) {
  if (typeof entry === 'string') return entry;
  return entry?.label ?? entry?.name ?? entry?.title ?? fallback;
}
function toEntries(config, fallback) {
  if (!config) return Object.entries(fallback);
  if (Array.isArray(config)) return config.map((item) => Array.isArray(item)
    ? [item[0], item[1]] : [entryValue(item), item]).filter(([key]) => key);
  return Object.entries(config);
}
function validOptions(current, values) {
  return [...new Set([...values, ...(current && !values.includes(current) ? [current] : [])])];
}
function errorMessage(error) {
  const message = String(error?.message ?? '');
  if (['PGRST202','42883'].includes(error?.code) || /could not find (the )?function/i.test(message)) {
    return 'Pengaturan pendidikan belum tersedia di server ini.';
  }
  return message || 'Tidak dapat terhubung. Coba lagi.';
}

function Panel({ title, children, hint }) {
  return <section className={styles.card}>
    <h3>{title}</h3>
    {hint && <p className={styles.hint}>{hint}</p>}
    {children}
  </section>;
}
function Dropdown({ label, value, values, onChange, hint }) {
  return <Field label={label} hint={hint}><select value={value ?? ''} onChange={e => onChange(e.target.value)}>
    {validOptions(value, values).map(item => <option key={item} value={item}>{item || 'Belum ditentukan'}</option>)}
  </select></Field>;
}
function Switch({ label, hint, checked, disabled, onChange }) {
  return <label className={styles.switchRow}>
    <span><b>{label}</b>{hint && <small>{hint}</small>}</span>
    <input type="checkbox" role="switch" checked={Boolean(checked)} disabled={disabled} onChange={e => onChange(e.target.checked)} />
  </label>;
}
function Options({ values, selected, onChange, minSelected = 0 }) {
  const stored = Array.isArray(selected) ? selected : [];
  return <div className={styles.options}>{[...new Set([...values, ...stored])].map(option => {
    const active = stored.includes(option);
    return <label className={styles.option} key={option} data-active={active}>
      <input type="checkbox" checked={active} disabled={active && stored.length <= minSelected} onChange={e =>
        onChange(e.target.checked ? [...stored, option] : stored.filter(value => value !== option))} />
      <span>{option}</span>
    </label>;
  })}</div>;
}
function RouteLinks({ routes }) {
  return <div className={styles.links}>{routes.map(([href, title, desc, icon]) =>
    <Link href={href} key={href}><span aria-hidden="true" className={styles.linkIcon}><NavIcon name={icon} size={18} /></span>
      <span><b>{title}</b><small>{desc}</small></span><NavIcon name="next" size={16} /></Link>)}
  </div>;
}

export default function EducationSettings({ kosId, onSaved }) {
  const prefix = useId();
  const request = useRef(0);
  const editingScope = useRef(kosId);
  const tabRefs = useRef([]);
  const [selected, setSelected] = useState(TABS[0][0]);
  const [saved, setSaved] = useState(null);
  const [draft, setDraft] = useState(null);
  const [revision, setRevision] = useState(0);
  const [canEdit, setCanEdit] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState('');
  const [info, setInfo] = useState('');

  async function load() {
    const seq = ++request.current;
    setLoading(true); setProblem(''); setInfo('');
    try {
      const { data, error } = await supabase.rpc('edu_settings_get', { p_kos: kosId });
      if (seq !== request.current) return;
      if (error) throw error;
      if (!data || typeof data !== 'object') throw new Error('Pengaturan pendidikan tidak dapat dimuat.');
      const settings = mergeEducationSettings(data.settings ?? EDU_DEFAULTS);
      setDraft(settings); setSaved(settings); setRevision(data.revision ?? 0); setCanEdit(data.can_edit === true);
    } catch (error) {
      if (seq === request.current) setProblem(errorMessage(error));
    } finally {
      if (seq === request.current) setLoading(false);
    }
  }

  useEffect(() => {
    editingScope.current = kosId;
    setDraft(null); setSaved(null); setSaving(false);
    load();
    return () => { ++request.current; };
  }, [kosId]); // eslint-disable-line react-hooks/exhaustive-deps

  function edit(key, value) {
    setInfo(''); setProblem('');
    setDraft(prev => ({ ...prev, [key]: value }));
  }

  function resetDraft() {
    setDraft(saved); setProblem(''); setInfo('Perubahan yang belum disimpan dibatalkan.');
  }

  async function save(e) {
    e.preventDefault();
    if (!dirty || !canEdit || saving || loading) return;
    if (totalWeight !== 0 && totalWeight !== 100) {
      setSelected('operations');
      setProblem('Total bobot penilaian harus 100%, atau biarkan semua 0 jika tidak memakai bobot.');
      return;
    }
    if (draft.extra_fields?.some(field => (field.label?.trim()?.length ?? 0) < 2)) {
      setSelected('personalization');
      setProblem('Isi nama kolom tambahan minimal 2 karakter, atau hapus kolom kosong.');
      return;
    }
    const scope = editingScope.current;
    setSaving(true); setProblem(''); setInfo('');
    try {
      const { data, error } = await supabase.rpc('edu_settings_save', {
        p_kos: scope, p_settings: draft, p_revision: revision,
      });
      if (editingScope.current !== scope) return;
      if (error) throw error;
      if (!data?.settings || !Number.isInteger(data.revision)) throw new Error('Server tidak mengonfirmasi penyimpanan.');
      const next = mergeEducationSettings(data.settings);
      setSaved(next); setDraft(next); setRevision(data.revision); setCanEdit(data.can_edit === true);
      setInfo('Pengaturan pendidikan disimpan.');
      toast('Pengaturan pendidikan disimpan.');
      onSaved?.(next);
    } catch (error) {
      if (editingScope.current === scope) setProblem(errorMessage(error));
    } finally {
      if (editingScope.current === scope) setSaving(false);
    }
  }

  const dirty = draft && saved && JSON.stringify(draft) !== JSON.stringify(saved);
  const disabled = !canEdit || saving || loading;
  const active = Object.entries(draft?.modules ?? {}).filter(([key, enabled]) => key !== 'inventory' && enabled).length;
  const totalWeight = Object.values(draft?.weighting ?? {}).reduce((sum, n) => sum + Number(n), 0);
  const presets = toEntries(EDU_PRESETS, {});
  const features = toEntries(EDU_MODULES, LABELS);
  const presetTitle = entryLabel(presets.find(([key]) => key === draft?.preset)?.[1], draft?.preset) || 'Kustom';

  function previewPreset(value) {
    setProblem('');
    setDraft(prev => applyEducationPreset(prev, value));
    setInfo('Pratinjau preset. Perubahan baru berlaku setelah disimpan.');
  }

  function toggleModule(key, enabled) {
    const next = { ...draft.modules };
    const affected = new Set();
    const linked = new Map(features);
    const change = (name, state) => {
      if (next[name] === state) return;
      next[name] = state;
      if (name !== key) affected.add(entryLabel(linked.get(name), LABELS[name] ?? name));
      if (state) (linked.get(name)?.dependsOn ?? []).forEach(dependency => change(dependency,true));
      else for (const [dependent, meta] of linked) {
        if (meta?.dependsOn?.includes(name)) change(dependent,false);
      }
    };
    change(key,enabled);
    edit('modules',next);
    if (affected.size) setInfo((enabled ? 'Ikut dinyalakan: ' : 'Ikut dinonaktifkan: ') + [...affected].join(', ') + '. Belum disimpan.');
  }

  function chooseTab(index, e) {
    const last = TABS.length - 1;
    const next = e.key === 'ArrowRight' ? (index + 1) % TABS.length
      : e.key === 'ArrowLeft' ? (index + last) % TABS.length
        : e.key === 'Home' ? 0 : e.key === 'End' ? last : null;
    if (next === null) return;
    e.preventDefault();
    setSelected(TABS[next][0]);
    tabRefs.current[next]?.focus();
  }

  const select = (key, label, values, hint) =>
    <Dropdown label={label} value={draft[key]} values={values} onChange={value => edit(key, value)} hint={hint} />;
  const field = (key, label, maxLength, placeholder) =>
    <Field label={label}><input value={draft[key] ?? ''} maxLength={maxLength} placeholder={placeholder} onChange={e => edit(key, e.target.value)} /></Field>;
  const number = (key, label, min, max, hint) =>
    <Field label={label} hint={hint}><input type="number" inputMode="numeric" value={draft[key] ?? ''} min={min} max={max}
      onChange={e => edit(key, e.target.value === '' ? '' : Number(e.target.value))} /></Field>;

  return <section className={styles.section} id="pendidikan" aria-labelledby={prefix+'-title'}>
    <header className={styles.hero}>
      <div className={styles.heroIcon}><NavIcon name="/pengaturan" size={25} /></div>
      <div><p>PRASARA · Pendidikan &amp; Pelatihan</p><h2 id={prefix+'-title'}>Pengaturan Pendidikan</h2>
        <span>Sesuaikan cara belajar, modul, dan portal dengan jenis lembaga Anda.</span></div>
    </header>

    {loading && <p className={styles.info} role="status">Memuat pengaturan pendidikan…</p>}
    {!loading && !draft && <div className={styles.issue} role="alert">
      <span>{problem}</span><button type="button" onClick={load}>Coba lagi</button>
    </div>}
    {draft && <>
      <dl className={styles.summary}>
        <div><dt>Preset</dt><dd>{presetTitle}</dd></div>
        <div><dt>Modul dinyalakan</dt><dd>{active} modul</dd></div>
        <div><dt>Metode belajar</dt><dd>{draft.methods?.join(', ') || 'Belum diatur'}</dd></div>
      </dl>
      {!canEdit && <p className={styles.info}>Anda dapat melihat konfigurasi. Hanya pemilik bisnis yang dapat menyimpannya.</p>}
      <div role="tablist" aria-label="Bagian pengaturan pendidikan" className={styles.tabs}>
        {TABS.map(([id, label, icon], index) => <button type="button" key={id}
          id={prefix+'-tab-'+id} role="tab" aria-selected={id === selected} aria-controls={prefix+'-panel-'+id}
          tabIndex={id === selected ? 0 : -1} ref={el => { tabRefs.current[index] = el; }}
          onClick={() => setSelected(id)} onKeyDown={e => chooseTab(index,e)}>
          <NavIcon name={icon} size={17}/><span>{label}</span>
        </button>)}
      </div>
      <form onSubmit={save} className={styles.form}>
        <fieldset className={styles.fields} disabled={disabled}>
          {TABS.map(([id]) => <div key={id} role="tabpanel" id={prefix+'-panel-'+id} aria-labelledby={prefix+'-tab-'+id} hidden={id !== selected}>
            {id === selected && <div className={styles.panels}>
              {id === 'configuration' && <>
                <Panel title="Tipe Pendidikan & Preset" hint="Preset mengisi usulan pengaturan untuk lembaga ini; tidak mengubah transaksi dan riwayat belajar.">
                  <fieldset className={styles.nested}><legend className={styles.sr}>Pilih preset</legend>
                    <div className={styles.presets}>{presets.map(([key, meta]) =>
                      <label className={styles.preset} key={key} data-active={draft.preset === key}>
                        <input name={prefix+'-preset'} type="radio" checked={draft.preset === key} onChange={() => previewPreset(key)} />
                        <span><b>{entryLabel(meta, key)}</b>{meta?.description && <small>{meta.description}</small>}</span>
                      </label>)}</div>
                  </fieldset>
                </Panel>
                <Panel title="Pengaturan Umum Pembelajaran" hint="Berlaku sebagai pengaturan awal; data program dan kelas yang sudah ada tidak diubah.">
                  <div className={styles.grid}>
                    {field('academic_period','Periode akademik',60,'Contoh: 2026/2027 · Semester 1')}
                    {select('learning_unit','Satuan pembelajaran',['Sesi','Pertemuan','Jam','Modul'])}
                    {select('class_mode','Mode kelas',CLASS_MODES)}
                    {select('schedule_mode','Mode jadwal',SCHEDULE_MODES)}
                  </div>
                  <fieldset className={styles.nested}><legend>Metode belajar</legend>
                    <Options values={['Luring','Daring','Hybrid']} selected={draft.methods} onChange={value => edit('methods',value)} minSelected={1} />
                  </fieldset>
                </Panel>
              </>}

              {id === 'modules' && <Panel title="Aktivasi Modul" hint="Menonaktifkan modul tidak menghapus data. Beberapa modul memerlukan data dari modul lain dan tetap mengikuti hak akses serta paket bisnis.">
                <div className={styles.switches}>{features.map(([key, meta]) => {
                  const unavailable = key === 'inventory' || meta?.available === false;
                  return <Switch key={key} label={entryLabel(meta, LABELS[key] ?? key)} hint={DESCRIPTIONS[key]}
                    checked={!unavailable && draft.modules?.[key] !== false} disabled={unavailable}
                    onChange={enabled => toggleModule(key,enabled)} />;
                })}</div>
              </Panel>}

              {id === 'operations' && <>
                <Panel title="Pembayaran, Sesi & Pengajar" hint="Pilihan awal untuk pengaturan baru. Tarif, tagihan, dan jadwal lama tetap memakai data masing-masing.">
                  <fieldset className={styles.nested}><legend>Metode pembayaran</legend>
                    <Options values={['Tunai',draft.payment_methods?.includes('Transfer Bank') ? 'Transfer Bank' : 'Transfer bank','QRIS','E-wallet','Lainnya']} selected={draft.payment_methods} onChange={value => edit('payment_methods',value)} minSelected={1} />
                  </fieldset>
                  <div className={styles.grid}>
                    {number('session_minutes','Durasi sesi (menit)',5,720)}
                    {number('session_quota','Kuota pertemuan',0,500,'0 berarti tidak ditentukan')}
                    {select('instructor_pay','Acuan honor pengajar',['Bulanan','Per Jam','Per Sesi','Komisi'])}
                  </div>
                  <Switch label="Izinkan sesi pengganti" hint="Berlaku untuk alur penjadwalan sesi baru." checked={draft.replacement_sessions}
                    onChange={value => edit('replacement_sessions',value)} />
                </Panel>
                <Panel title="Kurikulum & Penilaian" hint="Simpan preferensi lembaga di sini. Kelola materi, rubrik, dan syarat kelulusan per program melalui halaman terkait.">
                  <div className={styles.grid}>
                    {select('assessment_mode','Metode penilaian',['Angka','Rubrik','Kombinasi'])}
                    {select('grading_scale','Skala nilai',['0–100','0–10','Huruf','Kompeten / Belum Kompeten'])}
                  </div>
                  <Switch label="Gunakan rubrik penilaian" checked={draft.rubric_enabled} onChange={value => edit('rubric_enabled',value)} />
                  <fieldset className={styles.nested}><legend>Bobot penilaian (%)</legend>
                    <div className={styles.grid}>{Object.entries(WEIGHTS).map(([key,label]) => <Field label={label} key={key}>
                      <input type="number" inputMode="numeric" min="0" max="100" step="1" value={draft.weighting?.[key] ?? ''}
                        onChange={e => edit('weighting',{ ...draft.weighting, [key]: e.target.value === '' ? '' : Number(e.target.value) })} />
                    </Field>)}</div>
                    <small className={totalWeight === 100 ? styles.good : styles.bad}>Total bobot: {totalWeight}% · {totalWeight === 0 ? 'belum digunakan' : 'harus 100%'}</small>
                  </fieldset>
                </Panel>
                <Panel title="Atur Operasional yang Sedang Berjalan" hint="Tautan ini membuka modul utama PRASARA, tanpa menyalin datanya.">
                  <RouteLinks routes={[['/catatan/materi_tugas','Kurikulum & Materi','Kelola level, bab, materi, dan tugas.', '/layanan'], ...DETAILS]} />
                </Panel>
              </>}

              {id === 'personalization' && <>
                <Panel title="Istilah & Formulir" hint="Gunakan istilah yang familiar bagi lembaga Anda. Perubahan tidak mengganti nama atau identitas peserta.">
                  <div className={styles.grid}>
                    {field('participant_label','Sebutan peserta',32,'Contoh: Siswa')}
                    {field('instructor_label','Sebutan pengajar',32,'Contoh: Tutor')}
                  </div>
                  <Switch label="Wajibkan orang tua / wali" hint="Nonaktifkan bila peserta dewasa boleh mendaftar langsung."
                    checked={draft.require_guardian !== false} onChange={enabled => edit('require_guardian',enabled)} />
                  <h4>Kolom tambahan pendaftaran</h4>
                  <p className={styles.hint}>Konfigurasi formulir baru; jawaban lama tetap tersimpan.</p>
                  <div className={styles.customFields}>{draft.extra_fields?.map((item,index) => {
                    const patch = value => edit('extra_fields',draft.extra_fields.map((field,i) => i === index ? { ...field, ...value } : field));
                    return <div className={styles.customField} key={item.key}>
                      <div className={styles.grid}>
                        <Field label="Nama kolom"><input value={item.label} maxLength={48} onChange={e => patch({label:e.target.value})} /></Field>
                        <Field label="Jenis data"><select value={item.kind} onChange={e => patch({kind:e.target.value})}>
                          {TYPES.map(([key,label]) => <option key={key} value={key}>{label}</option>)}
                        </select></Field>
                      </div>
                      <div className={styles.fieldActions}><label><input type="checkbox" checked={item.required} onChange={e => patch({required:e.target.checked})} /> Wajib diisi</label>
                        <button type="button" className="sm ghost danger" onClick={() => edit('extra_fields',draft.extra_fields.filter((_,i) => i !== index))}>Hapus kolom</button></div>
                    </div>;
                  })}</div>
                  <button type="button" className="sm" disabled={(draft.extra_fields?.length ?? 0) >= 12}
                    onClick={() => edit('extra_fields',[...(draft.extra_fields ?? []), {key:'kolom_'+(globalThis.crypto?.randomUUID?.() ?? Date.now().toString(36)+Math.random().toString(36).slice(2)).replaceAll('-','').slice(0,12), label:'', kind:'text', required:false}])}>+ Tambah Kolom</button>
                </Panel>
                <Panel title="Peran, Akses & Portal">
                  <RouteLinks routes={ACCESS} />
                  <div className={styles.switches}>{Object.entries(PORTAL).map(([key,label]) => <Switch key={key} label={label}
                    checked={draft.portal?.[key] !== false} onChange={enabled => edit('portal',{ ...draft.portal, [key]:enabled })} />)}</div>
                  <Switch label="Notifikasi pendidikan" hint="Jeda pengingat sesi dan notifikasi pengumuman internal; jangan ubah pesan manual." checked={draft.notifications}
                    onChange={enabled => edit('notifications', enabled)} />
                </Panel>
              </>}
            </div>}
          </div>)}
        </fieldset>
        {problem && <div className={styles.issue} role="alert"><span>{problem}</span>
          <button type="button" className="sm" disabled={saving || loading} onClick={() =>
            (!dirty || window.confirm('Muat ulang pengaturan dari server? Perubahan yang belum disimpan akan dibuang.')) && load()
          }>Muat ulang</button>
        </div>}
        {info && <p className={styles.info} role="status">{info}</p>}
        {canEdit && <div className={styles.footer}>
          <span>{dirty ? 'Ada perubahan belum disimpan.' : 'Tidak ada perubahan.'}</span>
          <div>{dirty && <button type="button" className="ghost" disabled={disabled} onClick={resetDraft}>Batal</button>}
            <button type="submit" className="primary" disabled={disabled || !dirty}>{saving ? 'Menyimpan…' : 'Simpan Pengaturan'}</button></div>
        </div>}
      </form>
    </>}
  </section>;
}
