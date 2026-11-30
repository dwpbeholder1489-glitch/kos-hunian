'use client';

import { useEffect, useRef, useState } from 'react';
import { useKos } from '@/components/KosProvider';
import NavIcon from '@/components/NavIcon';
import { Loading, toast } from '@/components/ui';
import { canArea } from '@/lib/business';
import { supabase } from '@/lib/supabase';
import { SITE_HOST } from '@/lib/plan';
import { BANNER_MODES, BANNER_CATEGORIES, BANNER_PAGES, BANNER_UPLOAD_LIMIT, bannerContent } from '@/lib/linkBanner';
import styles from './banner.module.css';

const colors = ['#16A34A', '#159A98', '#2563EB', '#8B49CC', '#E58320', '#E96077'];
const mainContexts = { beranda:'Portal Bisnis', portal:'Portal Pelanggan', produk:'Detail Produk', struk:'Struk', faktur:'Faktur', penawaran:'Penawaran', lacak:'Tracking' };
const initialCrop = { zoom: 1, x: .5, y: .5 };
const api = '/api/link-banner';

async function request(url, options = {}) {
  const { data } = await supabase.auth.getSession();
  if (!data.session) throw new Error('Silakan masuk lagi.');
  const response = await fetch(url, { ...options, headers: { Authorization: 'Bearer ' + data.session.access_token } });
  if (!response.ok) {
    const error = await response.json().catch(() => null);
    throw new Error(error?.error || 'Gagal memuat banner. Coba lagi.');
  }
  return response;
}

function useBlobUrl(blob) {
  const [url, setUrl] = useState('');
  useEffect(() => {
    if (!blob) { setUrl(''); return; }
    const next = URL.createObjectURL(blob);
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [blob]);
  return url;
}

function BannerSettings({ kosId, closed }) {
  const [draft, setDraft] = useState(null);
  const [context, setContext] = useState('beranda');
  const [tab, setTab] = useState('settings');
  const [preview, setPreview] = useState(null);
  const [asset, setAsset] = useState(null);
  const [file, setFile] = useState(null);
  const [remove, setRemove] = useState(false);
  const [crop, setCrop] = useState(initialCrop);
  const [cropping, setCropping] = useState(false);
  const [all, setAll] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [previewError, setPreviewError] = useState('');
  const [retry, setRetry] = useState(0);
  const upload = useRef(null);
  const url = `${api}?kos=${kosId}&context=${context}`;
  const previewUrl = useBlobUrl(preview?.blob);
  const assetUrl = useBlobUrl(file || asset);

  useEffect(() => {
    const controller = new AbortController();
    request(url, { signal: controller.signal }).then(r => r.json())
      .then(data => { if (!controller.signal.aborted) setDraft(data); })
      .catch(error => { if (!controller.signal.aborted) setError(error.message); });
    return () => controller.abort();
  }, [url]);

  useEffect(() => {
    if (!draft?.hasCustom) return;
    const controller = new AbortController();
    request(url + '&asset=1', { signal: controller.signal }).then(r => r.blob())
      .then(data => { if (!controller.signal.aborted) setAsset(data); })
      .catch(() => {});
    return () => controller.abort();
  }, [url, draft?.hasCustom, retry]);

  function form(action) {
    const body = new FormData();
    body.set('action', action);
    body.set('kos', kosId);
    body.set('context', context);
    body.set('settings', JSON.stringify(draft));
    if (file && draft.mode === 'custom') body.set('file', file);
    if (draft.mode === 'custom' && crop.zoom > 1) body.set('crop', JSON.stringify(crop));
    if (remove) body.set('remove', '1');
    if (all) body.set('all', '1');
    if (dirty) body.set('editing', '1');
    return body;
  }

  const needsAsset = draft?.mode === 'custom' && !file && (!draft.hasCustom || remove);
  useEffect(() => {
    if (!draft || needsAsset) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const response = await request(api, { method: 'POST', body: form('preview'), signal: controller.signal });
        const blob = await response.blob();
        if (!controller.signal.aborted) setPreview({ blob, ...details(response) });
      } catch (error) { if (!controller.signal.aborted) setPreviewError(error.message); }
    }, 260);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [draft, file, crop, remove, all, dirty, needsAsset, url, retry]);

  function details(response) {
    return JSON.parse(decodeURIComponent(response.headers.get('X-Banner-Preview')));
  }
  function invalidate() {
    setPreview(null);
    setPreviewError('');
    setDirty(true);
  }
  function change(values) {
    invalidate();
    setDraft(old => ({ ...old, ...values }));
  }
  function select(next) {
    if (next === context || saving) return;
    if ((dirty || all) && !window.confirm('Pindah jenis tautan dan buang perubahan yang belum disimpan?')) return;
    setDraft(null); setError(''); setPreview(null); setPreviewError('');
    setFile(null); setAsset(null); setRemove(false); setCrop(initialCrop); setCropping(false);
    setAll(false); setDirty(false); setContext(next);
  }
  function pick(event) {
    const selected = event.target.files?.[0];
    event.target.value = '';
    if (!selected) return;
    if (selected.size > BANNER_UPLOAD_LIMIT) { toast('File banner maksimal 3 MB.'); return; }
    setRemove(false); setCrop(initialCrop); setFile(selected);
    change({ mode: 'custom' });
  }
  function deleteAsset() {
    setRemove(true); setFile(null); setCrop(initialCrop); setCropping(false);
    change({ mode: 'auto' });
  }
  async function save() {
    if (all && !window.confirm('Terapkan pengaturan ini dan ganti pengaturan khusus semua jenis tautan?')) return;
    setSaving(true);
    try {
      const response = await request(api, { method: 'POST', body: form('save') });
      setPreview({ blob: await response.blob(), ...details(response) });
      const hasCustom = response.headers.get('X-Banner-Has-Custom') === '1';
      setDraft(old => ({ ...old, hasCustom, customized: true }));
      setFile(null); setRemove(false); setCrop(initialCrop); setCropping(false);
      setAll(false); setDirty(false); setRetry(n => n + 1);
      toast('Tampilan tautan disimpan.');
    } catch (error) { toast(error.message); }
    finally { setSaving(false); }
  }

  const content = draft && (preview || bannerContent({ ...draft, customized: true }, context));
  const image = <div className={styles.banner} aria-live="polite">
    {previewUrl && preview ? <img src={previewUrl} width="1200" height="630" alt={content?.shareTitle || 'Pratinjau banner'} />
      : previewError ? <div><p>{previewError}</p><button type="button" className="sm" onClick={() => { setPreviewError(''); setRetry(n => n + 1); }}>Coba lagi</button></div>
      : <span>{needsAsset ? 'Pilih file banner' : 'Menyiapkan pratinjau…'}</span>}
  </div>;
  const linkPreview = draft && <section className={styles.group}>
    <h2>Pratinjau Link WhatsApp</h2>
    <div className={styles.linkPreview}>{image}<div className={styles.linkText}>
      <b>{content.shareTitle}</b><span>{content.description}</span><small>{SITE_HOST}</small>
    </div></div>
  </section>;

  return <div className={styles.screen}>
    <header className={styles.hero}>
      <NavIcon name="/konfigurasi" size={30} /><div><h1>Tampilan Link Bisnis</h1><p>Atur gambar, judul, dan deskripsi setiap jenis tautan.</p></div>
    </header>
    <div className={styles.card}>
      <nav className={styles.tabs} aria-label="Bagian tampilan tautan">
        <button type="button" aria-pressed={tab === 'settings'} onClick={() => setTab('settings')}>Pengaturan</button>
        <button type="button" aria-pressed={tab === 'preview'} onClick={() => setTab('preview')}>Pratinjau</button>
      </nav>
      <section className={styles.group}>
        <div className={styles.between}><h2>Jenis Tautan</h2>
          {tab === 'settings' && <label className={styles.switch}>Terapkan ke semua tautan <input type="checkbox" role="switch" checked={all} disabled={closed || saving || !draft} onChange={e => setAll(e.target.checked)} /></label>}
        </div>
        <div className={styles.contexts}>{Object.entries(mainContexts).map(([id, label]) =>
          <button type="button" key={id} aria-pressed={context === id} onClick={() => select(id)} disabled={saving}>
            <NavIcon name={BANNER_PAGES[id].icon} size={20} />{label}
          </button>)}</div>
        <select aria-label="Jenis tautan lainnya" disabled={saving} value={Object.hasOwn(mainContexts, context) ? '' : context} onChange={e => { if (e.target.value) select(e.target.value); }}>
          <option value="">Jenis tautan lainnya</option>
          {Object.entries(BANNER_PAGES).filter(([id]) => !Object.hasOwn(mainContexts, id)).map(([id, page]) => <option key={id} value={id}>{page.label}</option>)}
        </select>
      </section>
      {error ? <p role="alert">{error}</p> : !draft ? <Loading /> : tab === 'preview' ? linkPreview : <>
        <fieldset className={styles.fields} disabled={closed || saving}>
          <section className={styles.group}>
            <div className={styles.between}><h2>Sumber Gambar</h2>
              <label className={styles.switch}>Banner aktif <input type="checkbox" role="switch" checked={draft.enabled} onChange={e => change({ enabled: e.target.checked })} /></label>
            </div>
            <div className={styles.modes}>{BANNER_MODES.map(mode =>
              <button key={mode.id} type="button" aria-pressed={mode.id === draft.mode} onClick={() => change({ mode: mode.id })}>
                <NavIcon name={mode.icon} size={23} />{mode.id === 'photo' ? 'Foto Bisnis' : mode.title}
              </button>)}</div>
            {draft.mode === 'photo' && <p className={styles.hint}>Foto cover atau galeri dari Halaman Bisnis.</p>}
          </section>
          {draft.mode === 'custom' && <section className={styles.group}>
            <div className={styles.between}><h2>Pengaturan Banner</h2><small>1200 × 630 piksel</small></div>
            <input ref={upload} type="file" accept="image/png,image/jpeg,image/webp" aria-label="File banner" onChange={pick} hidden />
            <div className={styles.assetTools}>
              {assetUrl && !remove && <div className={styles.asset}><img src={assetUrl} alt="Gambar banner" /></div>}
              <button type="button" onClick={() => upload.current?.click()}>{assetUrl && !remove ? 'Ganti' : 'Pilih File'}</button>
              {assetUrl && !remove && <><button type="button" aria-expanded={cropping} onClick={() => setCropping(!cropping)}>Potong</button>
                <button type="button" className="danger" onClick={deleteAsset}>Hapus</button></>}
            </div>
            {cropping && <div className={styles.crop}>{[['zoom','Perbesar',1,3],['x','Posisi horizontal',0,1],['y','Posisi vertikal',0,1]].map(([id,label,min,max]) =>
              <label key={id}>{label}<input type="range" min={min} max={max} step=".05" value={crop[id]}
                onChange={e => { invalidate(); setCrop(old => ({ ...old, [id]: Number(e.target.value) })); }} /></label>)}</div>}
          </section>}
          <section className={styles.group}>
            <h2>Identitas Link</h2>
            <label className={styles.field}><span>Judul Link <small>{draft.title?.length || 0}/80</small></span>
              <input value={draft.title || ''} maxLength={80} placeholder={BANNER_PAGES[context].label} onChange={e => change({ title: e.target.value })} /></label>
            <label className={styles.field}><span>Deskripsi Singkat <small>{draft.description?.length || 0}/150</small></span>
              <textarea value={draft.description || ''} maxLength={150} rows={2} placeholder={BANNER_PAGES[context].description} onChange={e => change({ description: e.target.value })} /></label>
            {draft.mode !== 'custom' && <><label className={styles.field}><span>Template</span>
              <select value={draft.category || ''} onChange={e => change({ category: e.target.value || null })}>
                <option value="">Ikuti kategori bisnis</option>
                {Object.entries(BANNER_CATEGORIES).map(([id, category]) => <option key={id} value={id}>{category.label}</option>)}
              </select></label>
              <div className={styles.colors} aria-label="Warna branding">{colors.map(color =>
                <button type="button" key={color} aria-label={color} aria-pressed={content.color?.toUpperCase() === color} style={{ background: color }} onClick={() => change({ color })}>
                  {content.color?.toUpperCase() === color && <NavIcon name="done" size={14} />}
                </button>)}
                <input type="color" aria-label="Pilih warna branding" value={content.color} onChange={e => change({ color: e.target.value })} />
                {draft.color && <button className="sm ghost" type="button" onClick={() => change({ color: null })}>Reset warna</button>}
              </div></>}
          </section>
        </fieldset>
        {linkPreview}
      </>}
      {draft && <div className={styles.save}><button className="primary" type="button" onClick={save}
        disabled={closed || saving || (!dirty && !all) || needsAsset || !preview}>{saving ? 'Menyimpan…' : 'Simpan Perubahan'}</button></div>}
    </div>
  </div>;
}

export default function TampilanLink() {
  const { kos } = useKos();
  if (!kos) return <Loading />;
  if (!canArea(kos, 'settings')) return <div className="notice bad">Akses pengaturan bisnis ditolak.</div>;
  return <BannerSettings key={kos.id} kosId={kos.id} closed={Boolean(kos.closed_at || kos.suspended_at)} />;
}
