'use client';

// Kasir › layar pindai: barcode belum terdaftar → hubungkan ke barang yang ada / buat barang baru / abaikan
// (permintaan pemilik 5 Des 2026). Server: barcode_link (barcode tambahan, tidak menimpa) & product_save (barang baru).
// Hanya tampilan & isian; penyimpanan lewat onLink/onCreate dari halaman Kasir (keranjang tidak disentuh di sini).
// Mode cepat (`quick`, tombol + Barang baru di Kasir): tanpa barcode terpindai — barcode boleh diketik/discan ke kolomnya atau dikosongkan.
import { useBackLayer } from '@/components/NavigationBack';
import { useMemo, useRef, useState } from 'react';
import ListThumb from '@/components/media/ListThumb';
import { angka, parseRp, rp } from '@/lib/format';
import css from './kasir-register.module.css';

const UNIT_PRESETS = ['pcs', 'renteng', 'pack', 'box', 'dus', 'lusin', 'kg', 'liter'];
const ADD_KEY = 'prasara-scan-register-add';

const I = {
  back: <path d="M15 5l-7 7 7 7M8 12h13" />,
  search: <><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></>,
  plusBox: <><path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z" /><path d="M4 7.5l8 4.5 8-4.5M12 12v9" /></>,
  skip: <path d="M5 6l7 6-7 6zM13 6l7 6-7 6z" />,
  chev: <path d="M9 6l6 6-6 6" />,
  info: <><circle cx="12" cy="12" r="9" /><path d="M12 11v5M12 8v.01" /></>,
  check: <path d="M5 12.5l4.5 4.5L19 7.5" />,
  bars: <path d="M5 6v12M8 6v12M11 6v12M14 6v12M17 6v12" />,
  lock: <><rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 018 0v3" /></>,
  cart: <><path d="M3 4h2l2.4 11h10.2L20 7H6.2" /><circle cx="9" cy="19" r="1.4" /><circle cx="17" cy="19" r="1.4" /></>,
};
const Icon = ({ n, size = 22 }) => <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{I[n]}</svg>;

const norm = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
function numIn(value) {
  const text = String(value).trim();
  return /^(?:\d+(?:[.,]\d{0,3})?|[.,]\d{1,3})$/.test(text) ? Number(text.replace(',', '.')) : NaN;
}

function AddToggle({ on, setOn, label }) {
  return (
    <label className={css.addToggle}>
      <span className={css.addIcon}><Icon n="cart" /></span>
      <span><b>Langsung masukkan ke keranjang</b><small>{label}</small></span>
      <input type="checkbox" role="switch" checked={on} onChange={(e) => { setOn(e.target.checked); try { localStorage.setItem(ADD_KEY, e.target.checked ? '1' : '0'); } catch { /* perangkat menolak penyimpanan */ } }} />
    </label>
  );
}

export default function KasirBarcodeRegister({ code = '', quick = false, prefill = {}, kosName, start = 'pick', products, unitsFor, thumbs = {}, cats = [], priceOf, onLink, onCreate, onDone, onCancel }) {
  useBackLayer(() => onCancel?.());
  const [view, setView] = useState(start); // pick | link | new
  const [busy, setBusy] = useState(false);
  const saving = useRef(false);
  const [error, setError] = useState('');
  const [addOn, setAddOn] = useState(() => { try { return localStorage.getItem(ADD_KEY) !== '0'; } catch { return true; } });
  // hubungkan
  const [q, setQ] = useState('');
  const [pick, setPick] = useState(null);
  const [pickUnit, setPickUnit] = useState('');
  // barang baru
  const [f, setF] = useState({ name: prefill.name || '', cat: '', unit: 'pcs', isi: '', base: 'pcs', cost: '', price: '', stock: '', code: prefill.code || '' });
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));

  const results = useMemo(() => {
    const words = norm(q).split(' ').filter(Boolean);
    const list = products.filter((p) => !words.length || words.every((w) => norm(`${p.name} ${p.sku || ''} ${p.brand || ''}`).includes(w)));
    return list.sort((a, b) => a.name.localeCompare(b.name, 'id')).slice(0, 40);
  }, [products, q]);
  const pickUnits = pick ? unitsFor(pick) : [];
  const chosenUnit = pickUnits.find((u) => u.name === pickUnit) || null;

  async function saveLink() {
    if (!pick || !chosenUnit || saving.current) return;
    saving.current = true;
    setBusy(true); setError('');
    try {
      const hit = await onLink(pick, chosenUnit.name, code);
      onDone({ ...hit, add: addOn });
    } catch (e) { setError(e?.message || 'Barcode belum tersimpan. Coba lagi.'); }
    saving.current = false;
    setBusy(false);
  }

  const isi = numIn(f.isi);
  const hasIsi = isi > 0 && isi !== 1;
  async function saveNew() {
    if (saving.current) return;
    const name = f.name.trim(); const unit = f.unit.trim(); const base = (f.base || '').trim();
    const cost = f.cost.trim() ? parseRp(f.cost) : 0; const price = f.price.trim() ? parseRp(f.price) : 0;
    const stock = f.stock.trim() ? numIn(f.stock) : 0;
    const barcode = quick ? (f.code.trim() || null) : code;
    let msg = '';
    if (!name) msg = 'Isi nama produk.';
    else if (!unit) msg = 'Isi satuannya (mis. pcs, box).';
    else if (String(f.isi).trim() !== '' && !(isi > 0)) msg = 'Isi per satuan harus angka.';
    else if (hasIsi && !base) msg = 'Isi satuan dasarnya (mis. pcs).';
    else if (hasIsi && base.toLowerCase() === unit.toLowerCase()) msg = `Satuan isi harus berbeda dari ${unit}.`;
    else if (!(cost >= 0) || !(price >= 0)) msg = 'Harga harus angka.';
    else if (!(stock >= 0)) msg = 'Stok harus angka 0 atau lebih.';
    else if (barcode && (barcode.length < 3 || barcode.length > 40)) msg = 'Barcode harus 3–40 karakter, atau kosongkan.';
    if (msg) { setError(msg); return; }
    saving.current = true;
    setBusy(true); setError('');
    try {
      const hit = await onCreate({ name, cat: f.cat || null, unit, isi: hasIsi ? isi : null, base: hasIsi ? base : unit, cost, price, stock, code: barcode });
      onDone({ ...hit, add: addOn });
    } catch (e) { setError(e?.message || 'Produk belum tersimpan. Coba lagi.'); }
    saving.current = false;
    setBusy(false);
  }

  const title = quick ? 'Barang Baru' : view === 'new' ? 'Produk Baru' : 'Tambah Barcode';
  const back = () => { setError(''); if (view === 'pick' || view === start) onCancel(); else setView('pick'); };

  return (
    <div className={css.wrap} role="dialog" aria-modal="true" aria-label={`Kasir · ${title}`}>
      <header className={css.head}>
        <button type="button" onClick={back} disabled={busy} aria-label="Kembali"><Icon n="back" size={26} /></button>
        <div><b>{kosName}</b><small>Kasir · {title}</small></div>
      </header>

      <div className={css.body}>
        {!quick && <div className={css.alert}>
          <span className={css.barIcon}><Icon n="bars" size={30} /><i>?</i></span>
          <div>
            <b>Barcode belum terdaftar</b>
            <span className={css.code}>Kode: {code}</span>
            <small>Barcode ini belum ada di data produk {kosName}.</small>
          </div>
        </div>}

        {view === 'pick' && <>
          <h3 className={css.h}>Pilih tindakan</h3>
          <button type="button" className={css.choice + ' ' + css.choiceMain} onClick={() => setView('link')}>
            <span className={css.cIcon}><Icon n="search" size={26} /></span>
            <span><b>Hubungkan ke Produk yang Sudah Ada</b><small>Cari dan pasangkan barcode ini ke produk yang sudah terdaftar.</small></span>
            <Icon n="chev" />
          </button>
          <button type="button" className={css.choice} onClick={() => setView('new')}>
            <span className={css.cIcon}><Icon n="plusBox" size={26} /></span>
            <span><b>Buat Produk Baru</b><small>Daftarkan produk baru dengan barcode ini.</small></span>
            <Icon n="chev" />
          </button>
          <button type="button" className={css.choice} onClick={onCancel}>
            <span className={css.cIcon}><Icon n="skip" size={24} /></span>
            <span><b>Abaikan &amp; Pindai Lagi</b><small>Kembali ke kamera untuk memindai barcode produk lain.</small></span>
            <Icon n="chev" />
          </button>
          <div className={css.notes}>
            <b><Icon n="info" size={18} /> Catatan</b>
            <ul>
              <li>Satu produk boleh punya lebih dari satu barcode.</li>
              <li>Barcode bisa untuk satuan tertentu (pcs, renteng, box, dus).</li>
              <li>Barcode lama tidak diganti, dan barcode milik produk lain tidak bisa dipakai.</li>
              <li>Keranjang tetap aman selama Anda mendaftarkan barcode.</li>
            </ul>
          </div>
        </>}

        {view === 'link' && <>
          <h3 className={css.h}>Hubungkan ke produk</h3>
          <label className={css.search}>
            <Icon n="search" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cari nama atau kode barang" aria-label="Cari produk"
              autoComplete="off" autoCorrect="off" spellCheck={false} enterKeyHint="search" />
          </label>
          {!pick && <ul className={css.results}>
            {results.map((p) => {
              const us = unitsFor(p);
              return <li key={p.id}>
                <button type="button" onClick={() => { setPick(p); setPickUnit(us.length === 1 ? us[0].name : ''); }}>
                  <span className={css.rThumb}>{thumbs[p.id] ? <ListThumb path={thumbs[p.id]} size={40} radius={8} /> : <Icon n="plusBox" size={20} />}</span>
                  <span className={css.rName}><b>{p.name}</b><small>{us.map((u) => u.name).join(' · ')}{p.sku ? ` · ${p.sku}` : ''}</small></span>
                  <Icon n="chev" size={18} />
                </button>
              </li>;
            })}
            {!results.length && <li className={css.empty}>Tidak ada produk dengan nama itu. Pilih Buat Produk Baru.</li>}
          </ul>}
          {pick && <div className={css.picked}>
            <div className={css.pickedTop}>
              <span className={css.rThumb}>{thumbs[pick.id] ? <ListThumb path={thumbs[pick.id]} size={48} radius={8} /> : <Icon n="plusBox" size={22} />}</span>
              <b>{pick.name}</b>
              <button type="button" className={css.link} onClick={() => { setPick(null); setPickUnit(''); setError(''); }}>Ganti</button>
            </div>
            <span className={css.lbl}>Barcode ini untuk satuan</span>
            <div className={css.units}>
              {pickUnits.map((u) => <button key={u.name} type="button" aria-pressed={pickUnit === u.name} onClick={() => setPickUnit(u.name)}>
                <b>{u.name}</b>{Number(u.qty) > 1 && <small>isi {angka(u.qty)} {pick.base_unit}</small>}<small>{priceOf(u) > 0 ? rp(priceOf(u)) : 'harga belum diisi'}</small>
              </button>)}
            </div>
            {chosenUnit && !(priceOf(chosenUnit) > 0) && <small className={css.warn}>Harga {chosenUnit.name} belum diisi: barcode tetap tersimpan, tetapi barang belum bisa masuk keranjang sampai harganya diisi di Barang &amp; stok.</small>}
            <AddToggle on={addOn} setOn={setAddOn} label={`Tambah 1 ${chosenUnit?.name || 'satuan'} ke keranjang setelah disimpan.`} />
          </div>}
        </>}

        {view === 'new' && <div className={css.form}>
          <div className={css.newHead}><span className={css.cIcon}><Icon n="plusBox" size={26} /></span><span><b>Buat Produk Baru</b><small>{quick ? 'Daftarkan barang baru tanpa keluar dari Kasir. Yang wajib hanya nama dan satuan.' : `Daftarkan produk baru dengan barcode ${code}.`}</small></span></div>
          {quick ? <label className={css.field}><span>Barcode (opsional)</span>
            <input value={f.code} onChange={set('code')} placeholder="Ketik atau scan dengan alat scan, boleh kosong" inputMode="text"
              autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck={false} enterKeyHint="next"
              onKeyDown={(e) => { if (e.key === 'Enter') e.preventDefault(); }} /></label>
          : <label className={css.field}><span>Barcode</span>
            <span className={css.locked}><Icon n="bars" size={18} /><span>{code}</span><Icon n="lock" size={18} /></span></label>}
          <label className={css.field}><span>Nama Produk <i>*</i></span>
            <input value={f.name} onChange={set('name')} placeholder="mis. Beng-Beng Original 22G" autoComplete="off" /></label>
          {cats.length > 0 && <label className={css.field}><span>Kategori</span>
            <select value={f.cat} onChange={set('cat')}><option value="">Tanpa kategori</option>{cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>}
          <div className={css.row2}>
            <label className={css.field}><span>{quick ? 'Satuan jual' : 'Satuan yang dipindai'} <i>*</i></span>
              <input value={f.unit} onChange={set('unit')} list="kasir-reg-units" autoComplete="off" /></label>
            <label className={css.field}><span>Isi per {f.unit.trim() || 'satuan'}</span>
              <span className={css.withSuffix}>
                <input value={f.isi} onChange={set('isi')} inputMode="decimal" placeholder="kosong = 1" />
                {hasIsi && <input className={css.suffix} value={f.base} onChange={set('base')} list="kasir-reg-units" aria-label="Satuan isi" />}
              </span></label>
          </div>
          <datalist id="kasir-reg-units">{UNIT_PRESETS.map((u) => <option key={u} value={u} />)}</datalist>
          <p className={css.sub}><b>Harga</b> (opsional, boleh diisi nanti)</p>
          <div className={css.row2}>
            <label className={css.field}><span>Harga Modal / {f.unit.trim() || 'satuan'}</span>
              <input value={f.cost} onChange={set('cost')} inputMode="numeric" placeholder="Rp" /></label>
            <label className={css.field}><span>Harga Jual / {f.unit.trim() || 'satuan'}</span>
              <input className={css.priceIn} value={f.price} onChange={set('price')} inputMode="numeric" placeholder="Rp" /></label>
          </div>
          <label className={css.field}><span>Stok sekarang ({f.unit.trim() || 'satuan'}, opsional)</span>
            <input value={f.stock} onChange={set('stock')} inputMode="decimal" placeholder="0" /></label>
          {hasIsi && <small className={css.hint}>Tersimpan sebagai satuan dasar {f.base || 'pcs'}; 1 {f.unit} = {angka(isi)} {f.base || 'pcs'}. Harga per {f.base || 'pcs'} bisa diisi nanti di Barang &amp; stok.</small>}
          <AddToggle on={addOn} setOn={setAddOn} label={f.price.trim() && parseRp(f.price) > 0 ? `Tambah 1 ${f.unit.trim() || 'satuan'} ke keranjang setelah disimpan.` : 'Isi Harga Jual agar bisa langsung masuk keranjang.'} />
        </div>}

        {error && <p className={css.error} role="alert" ref={(el) => el?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' })}>{error}</p>}
      </div>

      {view !== 'pick' && <footer className={css.foot}>
        <button type="button" className={css.cancel} onClick={back} disabled={busy}>Batal</button>
        <button type="button" className={css.save} disabled={busy || (view === 'link' && !chosenUnit)} onClick={view === 'link' ? saveLink : saveNew}>
          <Icon n="check" /> {busy ? 'Menyimpan…' : addOn ? 'Simpan & Tambahkan' : 'Simpan'}
        </button>
      </footer>}
    </div>
  );
}
