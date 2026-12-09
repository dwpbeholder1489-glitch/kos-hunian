'use client';
import { BackLink } from '@/components/NavigationBack';
// Buat Pembelian dari tindak lanjut Stok Menipis. Saran jumlah/satuan/harga/supplier = reorder_suggest (rumus Belanja yang sama);
// barang yang tidak ada di saran memakai cadangan purchaseLines (2 × minimum − stok − dipesan). Simpan = purchase_order_create
// (pesanan status Dipesan; stok & uang belum berubah sampai barang diterima di Belanja), lalu dicatat di riwayat tindak lanjut.
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { useKos } from '@/components/KosProvider';
import { Loading, Field, toast } from '@/components/ui';
import { ModulePage, ModuleNote } from '@/components/ModulePage';
import { fuErr, fuStyles as s } from '@/components/Followup';
import { purchaseLines, topSupplier, purchaseTotals } from '@/lib/followup';
import { canArea, moduleOn } from '@/lib/business';
import { rp, angka, errMsg, parseRp } from '@/lib/format';

const uid = () => (globalThis.crypto?.randomUUID ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx'.replace(/x/g, () => ((Math.random() * 16) | 0).toString(16)));

export default function BuatPembelian() {
  const { kos, kosId, bump } = useKos();
  const router = useRouter();
  const [lines, setLines] = useState(null);
  const [removed, setRemoved] = useState([]);
  const [units, setUnits] = useState({});
  const [sups, setSups] = useState([]);
  const [sup, setSup] = useState('');
  const [method, setMethod] = useState('transfer');
  const [due, setDue] = useState('');
  const [note, setNote] = useState('Pembelian berdasarkan tindak lanjut stok menipis.');
  const [err, setErr] = useState(null);
  const [busy, setBusy] = useState(false);
  const allowed = kos && canArea(kos, 'stock') && moduleOn(kos, 'r_belanja');

  useEffect(() => {
    if (!kosId || !allowed) return undefined;
    let alive = true;
    (async () => {
      const [g, sg, cs] = await Promise.all([
        supabase.rpc('followup_get', { p_kos: kosId, p_code: 'stok_menipis' }),
        supabase.rpc('reorder_suggest', { p_kos: kosId }),
        supabase.from('contacts').select('id,name').eq('kos_id', kosId).eq('kind', 'supplier').is('archived_at', null).order('name'),
      ]);
      if (!alive) return;
      const e = g.error || sg.error || cs.error;
      if (e) return setErr(fuErr(errMsg(e)));
      const items = g.data?.item?.items || [];
      const ls = purchaseLines(items, sg.data);
      const ids = ls.map((l) => l.product_id);
      const u = ids.length ? await supabase.from('product_units').select('product_id,name,qty').in('product_id', ids).order('qty') : { data: [] };
      if (!alive) return;
      const byP = {};
      (u.data || []).forEach((r) => { (byP[r.product_id] ||= []).push(r); });
      setUnits(byP);
      setSups(cs.data || []);
      setSup(topSupplier(ls) || '');
      setLines(ls);
    })();
    return () => { alive = false; };
  }, [kosId, allowed]);

  const active = useMemo(() => (lines || []).filter((l) => !removed.includes(l.product_id)), [lines, removed]);
  const tot = purchaseTotals(active);
  if (!kos) return <Loading />;
  if (!allowed) return <div className="notice">Membuat pembelian butuh akses Barang, stok & belanja dan modul Belanja aktif. <BackLink href="/tindak-lanjut/stok_menipis">Kembali</BackLink></div>;
  if (err) return <div className="notice bad">{err}</div>;
  if (!lines) return <Loading />;

  const set = (id, patch) => setLines((ls) => ls.map((l) => (l.product_id === id ? { ...l, ...patch } : l)));
  const onUnit = (l, name) => {
    const u = (units[l.product_id] || []).find((x) => x.name === name);
    if (!u) return;
    // jumlah tetap setara dalam satuan dasar; harga per satuan diskalakan dari harga lama
    const baseQty = Number(l.qty || 0) * (l.unit_qty || 1);
    const per = l.price == null || l.price === '' ? null : Number(l.price) / (l.unit_qty || 1);
    set(l.product_id, { unit: u.name, unit_qty: Number(u.qty) || 1, qty: Math.max(Math.ceil(baseQty / (Number(u.qty) || 1)), 0), price: per == null ? null : Math.round(per * (Number(u.qty) || 1)) });
  };
  const save = async () => {
    const send = active.filter((l) => Number(l.qty) > 0);
    if (!send.length) return toast('Isi jumlah minimal satu produk');
    if (send.some((l) => l.price == null || l.price === '' || Number(l.price) < 0)) return toast('Isi harga beli untuk semua produk');
    if (method === 'utang' && !sup) return toast('Pilih supplier untuk pembelian utang');
    setBusy(true);
    const { data, error } = await supabase.rpc('purchase_order_create', {
      p_id: uid(), p_kos: kosId, p_date: null, p_contact: sup || null,
      p_lines: send.map((l) => ({ product_id: l.product_id, unit: l.unit, qty: Number(l.qty), price: Number(l.price) })),
      p_method: method, p_due: method === 'utang' && due ? due : null, p_note: note.trim() || null, p_expected: null,
    });
    if (error) { setBusy(false); return toast(errMsg(error)); }
    await supabase.rpc('followup_set', { p_kos: kosId, p_code: 'stok_menipis', p_status: 'proses', p_until: null,
      p_note: `Pembelian dibuat (${data.number}) · ${send.length} produk`, p_ref: { type: 'purchase', id: data.id, number: data.number } });
    bump?.();
    toast(`Pembelian ${data.number} dibuat — status Dipesan`);
    router.push('/tindak-lanjut/riwayat');
  };

  return (
    <ModulePage>
      <BackLink href="/tindak-lanjut/stok_menipis" className="small">← Detail Stok Menipis</BackLink>
      <h1 className="pg-h" style={{ margin: 0 }}>Buat Pembelian</h1>
      {lines.length === 0 ? <div className="notice">Tidak ada produk stok menipis saat ini. <Link href="/belanja">Buka Belanja</Link></div> : <div className={s.split}>
        <div className="stack">
          <section className={s.card}>
            <Field label="Supplier">
              <select value={sup} onChange={(e) => setSup(e.target.value)}>
                <option value="">— Tanpa supplier —</option>
                {sups.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </Field>
            {!sups.length && <p className="small muted" style={{ margin: '6px 0 0' }}>Belum ada supplier. Tambahkan di <Link href="/kontak?tab=supplier">Pelanggan & supplier</Link>.</p>}
          </section>
          <section className={s.card}>
            <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 style={{ margin: 0 }}>Daftar Produk ({active.length})</h3>
              {removed.length > 0 && <button type="button" className="sm" onClick={() => setRemoved([])}>+ Tambah lagi ({removed.length})</button>}
            </div>
            <div className={s.rows}>
              {active.map((l) => (
                <div key={l.product_id} className={s.line}>
                  <span className={s.rowMain}><b>{l.name}</b>
                    <small><span className={`chip ${l.stock <= 0 ? 'bad' : 'warn'}`}>Stok: {angka(l.stock)} {l.base}</span> min {angka(l.min)}{l.on_order > 0 ? ` · dipesan ${angka(l.on_order)}` : ''}{l.supplier ? ` · biasa dari ${l.supplier}` : ''}</small></span>
                  <button type="button" className={s.del} aria-label={`Hapus ${l.name}`} onClick={() => setRemoved((r) => [...r, l.product_id])}><span aria-hidden="true" style={{ fontSize: 20, lineHeight: 1 }}>×</span></button>
                  <div className={s.lineInputs}>
                    <label>Jumlah<input type="number" inputMode="decimal" min="0" step="any" value={l.qty} onChange={(e) => set(l.product_id, { qty: e.target.value })} /></label>
                    <label>Satuan<select value={l.unit} onChange={(e) => onUnit(l, e.target.value)}>
                      {(units[l.product_id] || [{ name: l.unit, qty: l.unit_qty }]).map((u) => <option key={u.name} value={u.name}>{u.name}{Number(u.qty) !== 1 ? ` (${angka(u.qty)} ${l.base})` : ''}</option>)}
                    </select></label>
                    <label>Harga beli / {l.unit}<input inputMode="numeric" placeholder="Wajib diisi" value={l.price == null ? '' : angka(l.price)} onChange={(e) => set(l.product_id, { price: e.target.value === '' ? null : parseRp(e.target.value) })} /></label>
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>
        <div className="stack">
          <section className={s.card}>
            <h3>Estimasi Pembelian</h3>
            <div className={s.sum}>
              <div><span>Total produk</span><b>{angka(tot.items)} item</b></div>
              <div><span>Total jumlah (satuan dasar)</span><b>{angka(tot.base)}</b></div>
              <div><span>Estimasi nilai</span><b>{rp(tot.value)}</b></div>
            </div>
            {tot.unpriced > 0 && <p className="small" style={{ color: 'var(--bad)', margin: '6px 0 0' }}>{tot.unpriced} produk belum ada harga beli.</p>}
          </section>
          <section className={s.card}>
            <Field label="Cara bayar">
              <select value={method} onChange={(e) => setMethod(e.target.value)}>
                <option value="transfer">Transfer</option><option value="tunai">Tunai</option><option value="utang">Utang ke supplier</option>
              </select>
            </Field>
            {method === 'utang' && <Field label="Jatuh tempo utang (opsional)"><input type="date" value={due} onChange={(e) => setDue(e.target.value)} /></Field>}
            <Field label="Catatan (opsional)"><textarea rows={2} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
          </section>
          <button type="button" className={s.primary} disabled={busy} onClick={save}>{busy ? 'Menyimpan…' : '✓ Simpan & Buat Pembelian'}</button>
          <ModuleNote>Pesanan masuk Belanja dengan status <b>Dipesan</b>. Stok, kas, dan utang baru berubah saat barang diterima di Belanja. Jumlah saran dihitung dari penjualan 30 hari, waktu kirim, stok minimum & stok maksimum — silakan ubah.</ModuleNote>
        </div>
      </div>}
    </ModulePage>
  );
}
