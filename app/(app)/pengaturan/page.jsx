'use client';
import Link from 'next/link';
import PrinterManager from '@/components/PrinterManager';
import { ModulePage, ModuleHero, ModuleActions, ModuleSection, moduleStyles } from '@/components/ModulePage';
import { useEffect, useRef, useState } from 'react';
import { TPL, MAX_TPL, fill } from '@/lib/templates';
import { compressImage } from '@/lib/image';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { notifSignOut } from '@/lib/notif';
import { useKos } from '@/components/KosProvider';
import { useData } from '@/lib/useData';
import { Field, Loading, run, toast } from '@/components/ui';
import { KIND, errMsg } from '@/lib/format';
import { canArea, isEducation } from '@/lib/business';
import EducationSettings from './EducationSettings';
import { strukSample as strukPreview } from '@/lib/struk';
import DataTutup from '@/components/DataTutup';
import CaraBayarToggle from '@/components/CaraBayarToggle';

export default function Pengaturan() {
  const router = useRouter();
  const d = useData();
  const { kos, user, loadKos, bump, setEducationSettings } = useKos();
  const [name, setName] = useState(kos?.name || '');
  const [addr, setAddr] = useState(kos?.address || '');
  const [phone, setPhone] = useState(kos?.contact_phone || '');
  const [payInfo, setPayInfo] = useState(kos?.payment_info || '');
  const [rules, setRules] = useState(kos?.house_rules || '');
  const [notify, setNotify] = useState(kos?.notify_email !== false);
  const [digest, setDigest] = useState(kos?.daily_digest !== false);
  const [sending, setSending] = useState(false);
  const [cName, setCName] = useState('');
  const [cKind, setCKind] = useState('operasional');
  const [footer, setFooter] = useState(kos?.receipt_footer || '');
  const [educationGeneral, setEducationGeneral] = useState(false);
  useEffect(() => {
    function routeHash() {
      setEducationGeneral(['#profil-usaha','#profil-lembaga','#cara-bayar','#pesan'].includes(window.location.hash));
    }
    routeHash();
    window.addEventListener('hashchange', routeHash);
    return () => window.removeEventListener('hashchange', routeHash);
  }, [kos?.id]);
  useEffect(() => {
    const hashId = window.location.hash.slice(1);
    const id = hashId === 'profil-lembaga' ? 'profil-usaha' : hashId;
    if (!d.ready || !['cara-bayar','profil-usaha'].includes(id)) return;
    const scroll = setTimeout(() => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' }), 200);
    return () => clearTimeout(scroll);
  }, [d.ready, kos?.id, educationGeneral]);
  if (!d.ready || !kos) return <Loading />;
  const isOwner = kos.owner_id === user?.id;
  const canEdit = canArea(kos, 'settings'); // pemilik & pengelola
  const jasa = ['jasa', 'kustom'].includes(kos.business_type); // jasa & bisnis kustom: profil usaha umum
  const retail = kos.business_type === 'retail' || jasa; // toko & jasa: profil dengan WA + tulisan di struk/nota
  const noun = jasa ? 'usaha' : retail ? 'toko' : 'kos';

  async function saveKos() {
    if (!name.trim()) return run(() => { throw new Error(`Nama ${noun} wajib diisi.`); });
    const extra = retail ? { contact_phone: phone.trim() || null, ...(kos.receipt_footer !== undefined ? { receipt_footer: footer.trim() || null } : {}) } : {};
    if (await run(() => supabase.from('kos').update({ name: name.trim(), address: addr.trim() || null, ...extra }).eq('id', kos.id), `Profil ${noun} disimpan`, errMsg)) loadKos();
  }
  async function sendNow() {
    setSending(true);
    try {
      const { data: ses } = await supabase.auth.getSession();
      const r = await fetch('/api/reminders/now', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + ses.session?.access_token }, body: JSON.stringify({ kosId: kos.id }) });
      const x = await r.json();
      toast(!r.ok ? (x.error || 'Gagal mengirim') : x.empty ? 'Tidak ada tagihan yang jatuh tempo 3 hari ke depan atau telat. Tidak ada yang dikirim.' : x.digests ? `Daftar tagih dikirim ke ${user?.email}` : 'Fitur ini butuh Paket Dasar ke atas.');
    } catch { toast('Gagal terhubung'); }
    setSending(false);
  }
  async function saveInfo() {
    if (await run(() => supabase.from('kos').update({ contact_phone: phone.trim() || null, payment_info: payInfo.trim() || null, house_rules: rules.trim() || null, ...(kos.notify_email !== undefined ? { notify_email: notify } : {}), ...(kos.daily_digest !== undefined ? { daily_digest: digest } : {}) }).eq('id', kos.id), 'Info penghuni disimpan', errMsg)) loadKos();
  }
  async function addCat() {
    if (!cName.trim()) return;
    if (await run(() => supabase.from('expense_categories').insert({ kos_id: kos.id, name: cName.trim(), kind: cKind }), 'Kategori ditambahkan', errMsg)) { setCName(''); bump(); }
  }
  async function delCat(c) {
    if (!confirm(`Hapus kategori "${c.name}"? Pengeluaran lama tetap ada, tapi tanpa kategori.`)) return;
    if (await run(() => supabase.from('expense_categories').delete().eq('id', c.id), 'Kategori dihapus', errMsg)) bump();
  }
  async function logout() { await notifSignOut(); await supabase.auth.signOut(); router.replace('/masuk'); }

  if (isEducation(kos) && !educationGeneral) {
    return <ModulePage>
      <EducationSettings key={kos.id} kosId={kos.id} kos={kos}
        onSaved={settings => { setEducationSettings?.(kos.id,settings); loadKos(); bump(); }} />
    </ModulePage>;
  }

  return (
    <ModulePage>
      {isEducation(kos) && <a href="#pendidikan" className="btn ghost">← Pengaturan Pendidikan</a>}
      <ModuleHero title="Pengaturan" art="pengaturan" help="pengaturan"
        desc={`Profil ${noun}, cara bayar, struk & pesan, jenis biaya, serta akun Anda.`}>
        <span className={moduleStyles.heroBtn}><PrinterManager kosId={kos.id} /></span>
      </ModuleHero>
      <ModuleActions items={[
        canEdit && { key: 'link', label: 'Tampilan Link', icon: 'share', href: '/pengaturan/tampilan-link', primary: true },
        canArea(kos, 'settings') && { key: 'konf', label: 'Konfigurasi', icon: '/konfigurasi', href: '/konfigurasi' },
        canArea(kos, 'settings') && { key: 'exp', label: 'Pusat Pengalaman', icon: '/pengalaman', href: '/pengalaman' },
        { key: 'akun', label: 'Akun & tampilan', icon: '/akun', href: '/akun' },
      ]} />
      <ModuleSection icon="/toko" title={<>Profil {noun}</>} id="profil-usaha">
        <Field label={`Nama ${noun}`}><input value={name} onChange={(e) => setName(e.target.value)} disabled={!canEdit} /></Field>
        <Field label="Alamat"><input value={addr} onChange={(e) => setAddr(e.target.value)} disabled={!canEdit} /></Field>
        {retail && <>
          <Field label={jasa ? 'No. WhatsApp usaha' : 'No. WhatsApp toko'} hint={jasa ? 'untuk kontak pelanggan' : 'tampil di struk'}><input inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="08…" disabled={!canEdit} /></Field>
          {kos.receipt_footer !== undefined && <Field label={jasa ? 'Tulisan di bawah nota' : 'Tulisan di bawah struk'} hint="maks 200 huruf"><textarea value={footer} maxLength={200} onChange={(e) => setFooter(e.target.value)} placeholder={jasa ? 'Terima kasih\nCucian tidak diambil 30 hari di luar tanggung jawab kami' : 'Terima kasih\nBarang yang sudah dibeli tidak dapat ditukar'} disabled={!canEdit} /></Field>}
          {!jasa && <pre className="struk" style={{ margin: 0 }}>{strukPreview({ ...kos, name: name || kos.name, address: addr, contact_phone: phone, receipt_footer: footer })}</pre>}
        </>}
        {canEdit && <button className="primary" onClick={saveKos}>Simpan</button>}
      </ModuleSection>
      {canEdit && !retail && <ModuleSection icon="/penghuni" title="Info untuk penghuni">
        <p className="small muted" style={{ margin: 0 }}>Tampil di portal penghuni dan dipakai asisten untuk menjawab pertanyaan. Kosongkan jika belum ada.</p>
        <Field label="No. WhatsApp pengelola"><input inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="08…" /></Field>
        <div id="cara-bayar" />
        <Field label="Cara bayar" hint="Nomor rekening, e-wallet, atau QRIS, dan batas waktu bayar"><textarea value={payInfo} onChange={(e) => setPayInfo(e.target.value)} placeholder={'Transfer ke BRI 1234-5678 a.n. Nama Pemilik\nPaling lambat tanggal jatuh tempo'} /></Field>
        <CaraBayarToggle kos={kos} owner={canEdit} />
        <Field label="Peraturan kos" hint="Jam malam, tamu, kebersihan, parkir, dll."><textarea value={rules} onChange={(e) => setRules(e.target.value)} placeholder={'Jam malam 22.00\nTamu lawan jenis hanya di ruang tamu'} style={{ minHeight: 110 }} /></Field>
        {isOwner && kos.notify_email !== undefined && <label className="row small" style={{ fontWeight: 700 }}><input type="checkbox" style={{ width: 22, minHeight: 22 }} checked={notify} onChange={(e) => setNotify(e.target.checked)} /> Kirim email ke {user?.email} saat penghuni mengirim bukti transfer</label>}
        {isOwner && kos.daily_digest !== undefined && <label className="row small" style={{ fontWeight: 700 }}><input type="checkbox" style={{ width: 22, minHeight: 22 }} checked={digest} onChange={(e) => setDigest(e.target.checked)} /> Kirim daftar tagih setiap pagi ke {user?.email} (paket Dasar ke atas)</label>}
        <button className="primary" onClick={saveInfo}>Simpan info</button>
        <a href="/notifikasi" className="small">Atur ringkasan mingguan & bulanan di menu Notifikasi (lonceng) →</a>
        {kos.daily_digest !== undefined && <button onClick={sendNow} disabled={sending}>{sending ? 'Mengirim…' : 'Kirim daftar tagih sekarang (uji)'}</button>}
      </ModuleSection>}
      {canEdit && retail && <ModuleSection icon="wallet" title="Cara bayar pelanggan" id="cara-bayar">
        <p className="small muted" style={{ margin: 0 }}>Nomor rekening/e-wallet yang boleh dilihat pelanggan. Tampil di halaman bisnis hanya bila saklar di bawah dinyalakan.</p>
        <Field label="Cara bayar" hint="Nomor rekening, e-wallet, dan ketentuan bayar"><textarea value={payInfo} onChange={(e) => setPayInfo(e.target.value)} maxLength={600} placeholder={'Transfer ke BRI 1234-5678 a.n. Nama Pemilik\nKirim bukti transfer lewat WhatsApp'} /></Field>
        <button className="primary" onClick={async () => { if (await run(() => supabase.from('kos').update({ payment_info: payInfo.trim() || null }).eq('id', kos.id), 'Cara bayar disimpan', errMsg)) loadKos(); }}>Simpan cara bayar</button>
        <CaraBayarToggle kos={kos} owner={canEdit} ver={kos.payment_info} />
      </ModuleSection>}
      {canEdit && kos.business_type === 'retail' && <PajakBox kos={kos} onSaved={loadKos} />}
      {canEdit && kos.business_type === 'retail' && <StokMinusBox kos={kos} onSaved={loadKos} />}
      {canEdit && kos.business_type === 'retail' && <BatasHargaBox kos={kos} onSaved={loadKos} />}
      {canEdit && <QrisBox kosId={kos.id} noun={noun} />}
      {canEdit && !retail && kos.wa_reminder_tpl !== undefined && <TemplateBox kos={kos} onSaved={loadKos} />}
      <ModuleSection icon="/pengeluaran" title={retail ? 'Jenis biaya' : 'Kategori pengeluaran'}>
        <div className="list">{d.categories.map((c) => (
          <div className="li" key={c.id}><div className="main"><b>{c.name}</b><span className="small muted">{KIND[c.kind]}</span></div><button className="sm ghost danger" onClick={() => delCat(c)}>Hapus</button></div>
        ))}</div>
        <div className="row">
          <Field label="Kategori baru"><input value={cName} onChange={(e) => setCName(e.target.value)} placeholder="mis. Gaji penjaga" /></Field>
          <Field label="Jenis"><select value={cKind} onChange={(e) => setCKind(e.target.value)}>{Object.entries(KIND).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
        </div>
        <button onClick={addCat}>Tambah kategori</button>
      </ModuleSection>
      {canArea(kos, 'team') && <DataTutup />}
      <ModuleSection icon="/akun" title="Akun">
        <p className="small muted" style={{ margin: 0 }}>Masuk sebagai {user?.email}</p>
        {isOwner && kos.onboarding_emails !== undefined && <label className="row small" style={{ fontWeight: 700 }}><input type="checkbox" style={{ width: 22, minHeight: 22 }} checked={kos.onboarding_emails}
          onChange={async (e) => { const v = e.target.checked; if (await run(() => supabase.from('kos').update({ onboarding_emails: v }).eq('id', kos.id), v ? 'Email arahan dinyalakan' : 'Email arahan dimatikan', errMsg)) loadKos(); }} /> Email arahan dari PRASARA selama masa coba (paling banyak 1 email tiap 2 hari)</label>}
        <div className="row">
          <button onClick={() => router.push('/mulai')}>+ Tambah bisnis lain</button>
          <button className="danger" onClick={logout}>Keluar</button>
        </div>
      </ModuleSection>
    </ModulePage>
  );
}

function QrisBox({ kosId, noun }) {
  const [img, setImg] = useState(undefined);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    supabase.from('kos').select('qris_image').eq('id', kosId).maybeSingle()
      .then(({ data, error }) => setImg(error ? null : data?.qris_image || null));
  }, [kosId]);
  async function save(v) {
    setBusy(true);
    const ok = await run(() => supabase.from('kos').update({ qris_image: v }).eq('id', kosId), v ? 'QRIS disimpan' : 'QRIS dihapus', errMsg);
    setBusy(false);
    if (ok) setImg(v);
  }
  async function pick(e) {
    const f = e.target.files?.[0]; e.target.value = '';
    if (!f) return;
    try { await save(await compressImage(f, 1100, 0.9)); } catch (er) { toast(er.message); }
  }
  return (
    <ModuleSection icon="barcode" title={<>QRIS {noun}</>}>
      <p className="small muted" style={{ margin: 0 }}>{noun === 'kos' ? 'Tampil di portal penghuni (dan formulir pendaftaran bila diizinkan) agar mereka bisa langsung scan dan bayar.' : 'Tampil di halaman bisnis bila saklar "Tampilkan rekening/QRIS" dinyalakan, agar pelanggan bisa langsung scan dan bayar.'} Pakai screenshot atau foto QRIS dari aplikasi bank / merchant Anda yang tajam dan tidak terpotong.</p>
      {img === undefined ? <p className="small muted" style={{ margin: 0 }}>Memuat…</p> : img ? (
        <img src={img} alt={`QRIS ${noun}`} className="qris" />
      ) : <div className="empty"><span className="muted small">Belum ada gambar QRIS</span></div>}
      <label className="f">{img ? 'Ganti gambar QRIS' : 'Unggah gambar QRIS'}<input type="file" accept="image/*" onChange={pick} disabled={busy} /></label>
      {img && <button className="sm ghost danger" onClick={() => confirm('Hapus gambar QRIS?') && save(null)} disabled={busy}>Hapus QRIS</button>}
      <p className="small muted" style={{ margin: 0 }}>Setelah mengganti QRIS, uji dengan satu pembayaran kecil.</p>
    </ModuleSection>
  );
}

// Teks pesan WhatsApp yang bisa diubah pemilik (pengingat tagihan & link portal)
function TemplateBox({ kos, onSaved }) {
  const [vals, setVals] = useState({ reminder: kos.wa_reminder_tpl || TPL.reminder.def, portal: kos.wa_portal_tpl || TPL.portal.def });
  const [busy, setBusy] = useState(false);
  const refs = { reminder: useRef(null), portal: useRef(null) };
  useEffect(() => { if (window.location.hash === '#pesan') document.getElementById('pesan')?.scrollIntoView({ behavior: 'smooth' }); }, []);

  const set = (k, v) => setVals((s) => ({ ...s, [k]: v }));
  function insert(k, word) {
    const el = refs[k].current, tag = `{${word}}`;
    const v = vals[k], a = el ? el.selectionStart : v.length, b = el ? el.selectionEnd : v.length;
    set(k, v.slice(0, a) + tag + v.slice(b));
    requestAnimationFrame(() => { if (el) { el.focus(); el.setSelectionRange(a + tag.length, a + tag.length); } });
  }
  async function save() {
    for (const k of ['reminder', 'portal']) {
      if (!vals[k].trim()) return run(() => { throw new Error(`Teks "${TPL[k].title}" tidak boleh kosong. Tekan "Pakai teks bawaan" bila ingin kembali ke awal.`); });
      if (vals[k].length > MAX_TPL) return run(() => { throw new Error(`Teks "${TPL[k].title}" maksimal ${MAX_TPL} karakter.`); });
    }
    // sama dengan teks bawaan → simpan kosong, agar ikut pembaruan teks bawaan berikutnya
    const norm = (k) => (vals[k].trim() === TPL[k].def ? null : vals[k].trim());
    setBusy(true);
    const ok = await run(() => supabase.from('kos').update({ wa_reminder_tpl: norm('reminder'), wa_portal_tpl: norm('portal') }).eq('id', kos.id), 'Teks pesan disimpan', errMsg);
    setBusy(false);
    if (ok) onSaved();
  }

  return (
    <ModuleSection icon="message" title="Teks pesan WhatsApp" id="pesan">
      <p className="small muted" style={{ margin: 0 }}>Sesuaikan kata-kata pesan yang dikirim ke penghuni. Ketuk kata berwarna untuk menyisipkannya; saat dikirim, kata itu otomatis diganti dengan data penghuni.</p>
      {['reminder', 'portal'].map((k) => {
        const t = TPL[k];
        const missLink = k === 'portal' && !vals[k].includes('{link}');
        return (
          <div className="stack" key={k} style={{ gap: 8 }}>
            <b>{t.title}</b>
            <span className="small muted">{t.where}</span>
            <textarea ref={refs[k]} value={vals[k]} maxLength={MAX_TPL} onChange={(e) => set(k, e.target.value)} style={{ minHeight: 150 }} />
            <div className="row" style={{ flexWrap: 'wrap', gap: 6 }}>
              {t.vars.map(([w, label]) => <button key={w} type="button" className="sm" title={label} onClick={() => insert(k, w)}>{'{' + w + '}'}</button>)}
            </div>
            <span className="small muted">{t.vars.map(([w, label]) => `{${w}} = ${label}`).join(' · ')}</span>
            {missLink && <span className="small" style={{ color: 'var(--warn)' }}>Tidak ada {'{link}'} — link portal akan ditambahkan otomatis di akhir pesan.</span>}
            <span className="label">Contoh pesan</span>
            <div className="mini-wa" style={{ whiteSpace: 'pre-wrap', fontSize: 13, alignSelf: 'stretch', maxWidth: '100%' }}>{fill(vals[k], t.sample)}{missLink ? '\n\n' + t.sample.link : ''}</div>
            {vals[k] !== t.def && <button type="button" className="sm ghost" onClick={() => set(k, t.def)}>Pakai teks bawaan</button>}
          </div>
        );
      })}
      <button className="primary" onClick={save} disabled={busy}>{busy ? 'Menyimpan…' : 'Simpan teks pesan'}</button>
    </ModuleSection>
  );
}

// Pajak (PPN) toko: harga di kasir = harga sudah termasuk PPN; sistem memisahkan bagian PPN untuk jurnal & laporan.
// Tarif diisi pemilik sendiri sesuai ketentuan yang berlaku untuk usahanya (tidak diisi otomatis).
// Aturan stok minus di Kasir (server: stock_policy_set → trigger stock_moves_policy)
function StokMinusBox({ kos, onSaved }) {
  const [mode, setMode] = useState(kos.profile?.stock_policy || 'izinkan');
  const save = async () => { if (await run(() => supabase.rpc('stock_policy_set', { p_kos: kos.id, p_mode: mode }), 'Aturan stok disimpan', errMsg)) onSaved(); };
  const opts = [['izinkan', 'Izinkan', 'Tetap bisa dijual walau stok tercatat habis (stok jadi minus). Cocok bila barang sering datang sebelum dicatat.'],
    ['peringatkan', 'Izinkan + peringatan', 'Kasir melihat peringatan jelas saat stok tidak cukup, tetapi tetap bisa menjual.'],
    ['tolak', 'Tolak', 'Penjualan ditolak bila stok di lokasi itu tidak cukup. Catat dulu barang masuk/mutasi. Cocok bila stok selalu dicatat rapi.']];
  return (
    <ModuleSection icon="/barang" title="Stok minus di Kasir">
      <span className="small muted">Bagaimana Kasir bersikap bila barang yang dijual melebihi stok tercatat. Berlaku untuk penjualan (Kasir & surat jalan grosir), bukan untuk penyesuaian stok.</span>
      {opts.map(([k, l, h]) => (
        <label key={k} className="row small" style={{ alignItems: 'flex-start', flexWrap: 'nowrap' }}>
          <input type="radio" name="stokminus" style={{ width: 22, minHeight: 22, flex: 'none' }} checked={mode === k} onChange={() => setMode(k)} />
          <span><b>{l}</b><br /><span className="muted">{h}</span></span>
        </label>
      ))}
      <button className="primary" onClick={save}>Simpan aturan stok</button>
    </ModuleSection>
  );
}

// Batas diskon kasir & margin minimum (server: price_policy_set; dijaga discount_guard di sale_create). Kosong = tanpa batas.
function BatasHargaBox({ kos, onSaved }) {
  const p = kos.profile?.price_policy || {};
  const fmt = (v) => (v != null ? String(v).replace('.', ',') : '');
  const [maxDisc, setMaxDisc] = useState(fmt(p.max_disc));
  const [minMargin, setMinMargin] = useState(fmt(p.min_margin));
  const num = (s) => (String(s).trim() === '' ? null : Number(String(s).replace(',', '.')));
  const save = async () => {
    const a = num(maxDisc); const b = num(minMargin);
    if ((a != null && !(a >= 0 && a <= 100)) || (b != null && !(b >= 0 && b <= 100))) return toast('Isi 0–100 persen, atau kosongkan.');
    if (await run(() => supabase.rpc('price_policy_set', { p_kos: kos.id, p_max_disc: a, p_min_margin: b }), 'Batas diskon & margin disimpan', errMsg)) onSaved();
  };
  return (
    <ModuleSection icon="/promo" title="Batas diskon & margin di Kasir">
      <span className="small muted">Kosongkan bila tidak ingin dibatasi. Bila diisi, penjualan dengan diskon manual di atas batas atau margin di bawah minimum hanya bisa disimpan bila pemilik/pengelola mengizinkan dengan alasan (tercatat). Diskon promo otomatis tidak dihitung.</span>
      <div className="row">
        <Field label="Diskon manual maks. (%)"><input inputMode="decimal" value={maxDisc} onChange={(e) => setMaxDisc(e.target.value)} placeholder="tanpa batas" /></Field>
        <Field label="Margin minimum (%)"><input inputMode="decimal" value={minMargin} onChange={(e) => setMinMargin(e.target.value)} placeholder="tanpa batas" /></Field>
      </div>
      <span className="small muted">Margin = (total jual − modal barang) ÷ total jual, dari harga yang sudah termasuk PPN. Contoh: jual Rp10.000, modal Rp8.000 → margin 20%.</span>
      <button className="primary" onClick={save}>Simpan batas</button>
    </ModuleSection>
  );
}

function PajakBox({ kos, onSaved }) {
  const t = kos.profile?.tax || {};
  const [on, setOn] = useState(Boolean(t.aktif));
  const [rate, setRate] = useState(t.rate != null ? String(t.rate).replace('.', ',') : '');
  const [npwp, setNpwp] = useState(t.npwp || '');
  const save = async () => {
    const r = Number(String(rate).replace(',', '.'));
    if (on && !(r > 0)) return toast('Isi tarif PPN dalam persen.');
    if (await run(() => supabase.rpc('tax_settings_set', { p_kos: kos.id, p_active: on, p_rate: on ? r : null, p_npwp: npwp }), on ? 'PPN aktif untuk penjualan berikutnya' : 'PPN dinonaktifkan', errMsg)) onSaved();
  };
  return (
    <ModuleSection icon="coins" title="Pajak (PPN)">
      <span className="small muted">Untuk toko yang sudah Pengusaha Kena Pajak (PKP). Harga jual di kasir dianggap <b>sudah termasuk PPN</b>; sistem memisahkan bagian PPN di struk, jurnal (PPN keluaran), dan laporan PPN bulanan. Barang yang tidak dikenai PPN ditandai di menu Barang (Bebas PPN).</span>
      <label className="row small"><input type="checkbox" style={{ width: 22, minHeight: 22 }} checked={on} onChange={(e) => setOn(e.target.checked)} />Toko saya memungut PPN</label>
      {on && <div className="row">
        <Field label="Tarif PPN (%)"><input inputMode="decimal" value={rate} onChange={(e) => setRate(e.target.value)} placeholder="isi sesuai ketentuan" /></Field>
        <Field label="NPWP (opsional, tampil di laporan)"><input value={npwp} onChange={(e) => setNpwp(e.target.value)} /></Field>
      </div>}
      <span className="small muted">Perubahan berlaku untuk penjualan berikutnya; transaksi lama tidak diubah. Pastikan tarif sesuai aturan pajak yang berlaku untuk usaha Anda — tanyakan konsultan pajak bila ragu.</span>
      <button className="primary" onClick={save}>Simpan pajak</button>
    </ModuleSection>
  );
}
