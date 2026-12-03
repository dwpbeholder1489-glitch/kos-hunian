'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useKos } from '@/components/KosProvider';
import { useHitungKunjungan } from '@/components/HitungKunjungan';
import { Field } from '@/components/ui';
import Logo from '@/components/Logo';
import { homeOf } from '@/lib/business';
import { errMsg } from '@/lib/format';
import { planOf } from '@/lib/plan';
import { supabase } from '@/lib/supabase';
import { waNorm, waOk } from '@/lib/akun';
import PreviousRegistration from './PreviousRegistration';
import styles from './smart-setup.module.css';

const empty = { name: '', location: '', phone: '', category: '', subcategory: '' };

export default function Mulai() {
  const { session } = useKos();
  if (!session) return null;
  return <Registration key={session.user.id} uid={session.user.id} />;
}

function Registration({ uid }) {
  useHitungKunjungan('/mulai');
  const router = useRouter();
  const { list, loadKos, pickKos } = useKos();
  const storageKey = `prasara-smart-setup:${uid}`;
  const [form, setForm] = useState(empty);
  const [catalog, setCatalog] = useState(null);
  const [legacy, setLegacy] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [retry, setRetry] = useState(0);
  const [step, setStep] = useState(0);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [created, setCreated] = useState(null);
  const submitting = useRef(false);
  const request = useRef(null);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const [categories, subcategories, oldDraft] = await Promise.all([
          supabase.from('biz_categories').select('code,name,icon,description').eq('active', true).order('sort'),
          supabase.from('biz_subcategories').select('code,category_code,name').eq('active', true).order('sort'),
          supabase.rpc('reg_draft_get'),
        ]);
        if (!active) return;
        if (categories.error || subcategories.error || !categories.data?.length) throw new Error();
        let previous = oldDraft.data;
        let saved;
        try {
          previous ||= JSON.parse(localStorage.getItem(`prasara-mulai-${uid}`) || 'null');
          saved = JSON.parse(localStorage.getItem(storageKey) || 'null');
        } catch { /* Penyimpanan lokal opsional. */ }
        if (Array.isArray(previous?.sel) && previous.sel.length) {
          setLegacy(true);
          return;
        }
        if (saved?.form) {
          setForm({ ...empty, ...saved.form });
          setStep(saved.step === 1 ? 1 : 0);
          request.current = saved.request || null;
          if (saved.created) setCreated(saved.created);
        }
        setCatalog({ categories: categories.data, subcategories: subcategories.data });
      } catch {
        if (active) setLoadError(true);
      }
    }
    load();
    return () => { active = false; };
  }, [uid, storageKey, retry]);

  function saveProgress(next, stage, business = null) {
    try { localStorage.setItem(storageKey, JSON.stringify({ form: next, step: stage, request: request.current, created: business })); }
    catch { /* Penyimpanan lokal opsional. */ }
  }

  function update(values) {
    const next = { ...form, ...values };
    setForm(next);
    setError('');
    saveProgress(next, step);
  }

  function continueToCategory(event) {
    event.preventDefault();
    if (form.name.trim().length < 2) return setError('Nama bisnis minimal 2 karakter.');
    if (form.phone.trim() && !waOk(form.phone)) return setError('Masukkan nomor WhatsApp yang valid.');
    setError('');
    setStep(1);
    saveProgress(form, 1);
  }

  async function create(event) {
    event.preventDefault();
    if (submitting.current || !form.category) return;
    submitting.current = true;
    setBusy(true);
    setError('');
    try {
      request.current ||= crypto.randomUUID();
      saveProgress(form, 1);
      const { data, error: failure } = await supabase.rpc('smart_setup_create', {
        p_request: request.current,
        p_identity: { ...form, name: form.name.trim(), location: form.location.trim(), phone: form.phone.trim() ? waNorm(form.phone) : '' },
      });
      if (failure || !data) throw failure || new Error('Bisnis belum berhasil disiapkan.');
      const business = { id: data, name: form.name };
      setCreated(business);
      saveProgress(form, 1, business);
      await loadKos();
    } catch (failure) {
      setError(errMsg(failure));
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  async function openDashboard() {
    if (submitting.current) return;
    submitting.current = true;
    setBusy(true);
    try {
      const business = list?.find(({ id }) => id === created.id) || (await loadKos())?.find(({ id }) => id === created.id);
      if (!business) throw new Error('Dashboard belum dapat dimuat. Coba lagi.');
      pickKos(business.id);
      try { localStorage.removeItem(storageKey); } catch {}
      router.replace(homeOf(business));
    } catch (failure) {
      setError(errMsg(failure));
      submitting.current = false;
      setBusy(false);
    }
  }

  if (legacy) return <PreviousRegistration />;
  if (!catalog) return <main className="auth">
    {loadError ? <><p role="alert">Kategori bisnis gagal dimuat.</p>
      <button className="primary" onClick={() => { setLoadError(false); setRetry((value) => value + 1); }}>Coba lagi</button></> :
      <p role="status">Memuat kategori bisnis…</p>}
  </main>;

  const category = catalog.categories.find(({ code }) => code === form.category);
  const subcategories = catalog.subcategories.filter(({ category_code }) => category_code === form.category);
  const business = list?.find(({ id }) => id === created?.id);
  const plan = business?.ent ? planOf(business) : null;
  const problem = error && <p className="notice bad" role="alert">{error}</p>;

  return <main className={`auth ${styles.setup}`}>
    <Logo sub={false} />
    <ol className={styles.steps} aria-label="Langkah pendaftaran">
      {['Identitas', 'Kategori', 'Bisnis siap'].map((label, i) =>
        <li key={label} aria-current={(created ? 2 : step) === i ? 'step' : undefined}>{label}</li>)}
    </ol>
    {created ? <div className={styles.ready}>
      <div className={styles.check} aria-hidden="true">✓</div>
      <h1>{created.name} siap!</h1>
      <p>{category?.name} · Modul, dashboard, dan pembukuan sudah disiapkan.</p>
      {plan && <p className="small muted">Paket {plan.name}{plan.trial ? ` · Masa coba ${plan.daysLeft} hari` : ''}</p>}
      {problem}
      <button className="cta" disabled={busy} onClick={openDashboard}>Masuk ke Dashboard</button>
    </div> : step === 0 ? <form className="stack" onSubmit={continueToCategory}>
      <h1>Identitas Bisnis</h1>
      <Field label="Nama bisnis"><input required maxLength={80} autoComplete="organization" value={form.name} onChange={(event) => update({ name: event.target.value })} /></Field>
      <Field label="Alamat bisnis (opsional)"><input maxLength={200} autoComplete="street-address" value={form.location} onChange={(event) => update({ location: event.target.value })} /></Field>
      <Field label="No. WhatsApp (opsional)"><input type="tel" maxLength={30} autoComplete="tel" value={form.phone} onChange={(event) => update({ phone: event.target.value })} /></Field>
      {problem}
      <button className="cta" type="submit">Lanjutkan</button>
      {list?.length > 0 && <Link href={homeOf(list[0])}>Kembali ke bisnis</Link>}
    </form> : <form className="stack" onSubmit={create}>
      <h1>Pilih Kategori Bisnis</h1>
      <p className="muted">PRASARA menyiapkan modul dan tampilan awal sesuai kategori bisnis Anda.</p>
      <div className={styles.categories} aria-label="Kategori bisnis">
        {catalog.categories.map((item) => <button key={item.code} type="button" disabled={busy}
          aria-pressed={form.category === item.code} onClick={() => update({ category: item.code, subcategory: '' })}>
          <span aria-hidden="true">{item.icon}</span><b>{item.name}</b>
        </button>)}
      </div>
      {subcategories.length > 0 && <Field label="Jenis usaha (opsional)"><select value={form.subcategory} disabled={busy}
        onChange={(event) => update({ subcategory: event.target.value })}>
        <option value="">Gunakan pengaturan kategori</option>
        {subcategories.map((item) => <option key={item.code} value={item.code}>{item.name}</option>)}
      </select></Field>}
      {problem}
      <button className="cta" type="submit" disabled={busy || !form.category}>{busy ? 'Menyiapkan bisnis…' : 'Siapkan Bisnis Saya'}</button>
      <button type="button" className="ghost" disabled={busy} onClick={() => { setError(''); setStep(0); saveProgress(form, 0); }}>Kembali</button>
    </form>}
  </main>;
}
