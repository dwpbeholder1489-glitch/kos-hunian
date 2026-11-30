'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { SheetStats } from '@/components/SmartDetailSheet';
import { Loading, Sheet } from '@/components/ui';
import { STATUS, lineResult } from '@/lib/buyPlan.mjs';
import { angka, errMsg, tgl } from '@/lib/format';
import { supabase } from '@/lib/supabase';
import { LEAD_SRC, PRICE_SRC, basisLine, hari, lastsLine, lineMoney, packLine, qty, timingLine } from './text';
import styles from './workbench.module.css';

// "Kenapa disarankan?" — dasar angka, riwayat penjualan harian, stok, pesanan pemasok berjalan, dan dasar jumlah beli.
export default function SuggestionDetail({ kosId, data, p, ctx, cartLine, onClose, onAdd, onRemove, onLead }) {
  const [src, setSrc] = useState(null);
  const [lead, setLead] = useState('');
  const u = p.base_unit;
  const q = (v) => qty(v, u);
  useEffect(() => {
    const c = new AbortController();
    supabase.rpc('buy_plan_data', { p_kos: kosId, p_days: data.days, p_product: p.id }).abortSignal(c.signal)
      .then(({ data: d, error }) => { if (!c.signal.aborted) setSrc(error ? { error: errMsg(error) } : d); }, (e) => { if (!c.signal.aborted) setSrc({ error: errMsg(e) }); });
    return () => c.abort();
  }, [kosId, data.days, p.id]);
  const r = cartLine ? lineResult(p, cartLine.unit, cartLine.count, cartLine.price) : p.unit && p.packs > 0 ? lineResult(p, p.unit.name, p.packs) : null;
  const d = p.demand;
  const daily = src?.daily || [];
  const peak = Math.max(1, ...daily.map((x) => Number(x.sold) - Number(x.returned)));

  return <Sheet title={p.name} subtitle={`${STATUS[p.status].label}${d.early ? ' · Perkiraan awal' : ''} · ${data.location || 'Lokasi utama'}`} icon="/barang" onClose={onClose}>
    <section className={styles.source}>
      <h3>Kenapa disarankan?</h3>
      <p><b>{basisLine(p)}</b></p>
      <p>{timingLine(p, ctx)}</p>
      {p.minSet ? <p>Stok minimum {q(p.min)} dipakai sebagai peringatan dan batas bawah kebutuhan.</p> : <p>Stok minimum belum diatur — saran tetap dihitung dari penjualan. <Link href={`/barang?produk=${p.id}`}>Atur di Barang</Link></p>}
    </section>
    <SheetStats items={[
      ['Stok tersedia', q(p.available)],
      ['Rata-rata/hari', p.rate > 0 ? q(Math.round(p.rate * 100) / 100) : '—'],
      ['Perkiraan habis', p.available <= 0 ? 'Sudah habis' : p.daysLeft == null ? '—' : `${hari(p.daysLeft)} (${tgl(p.emptyOn)})`],
      ['Waktu kirim', p.L == null ? 'Belum diketahui' : `${angka(p.L)} hari`],
    ]} />

    <section className={styles.source}>
      <h3>Riwayat penjualan {angka(data.days)} hari</h3>
      <p>Terjual {q(d.gross)} − retur {q(d.returned)} = <b>{q(d.net)}</b> ÷ {angka(d.exposure)} hari{d.emptyDays ? ` (${angka(d.window)} hari tercatat − ${angka(d.emptyDays)} hari stok kosong seharian)` : d.window < data.days ? ` (produk tercatat ${angka(d.window)} hari)` : ''} = {p.rate > 0 ? `${q(Math.round(p.rate * 100) / 100)}/hari` : 'belum ada penjualan'}.</p>
      {d.early && <p className={styles.warn}>Perkiraan awal: data baru {angka(d.exposure)} hari dengan {angka(d.soldDays)} hari ada penjualan. Angka bisa berubah cepat.</p>}
      {!src ? <Loading rows={2} /> : src.error ? <p className="notice bad">{src.error}</p> : <>
        <div className={styles.bars} role="img" aria-label="Penjualan bersih per hari">
          {daily.map((x) => { const v = Math.max(0, Number(x.sold) - Number(x.returned)); return <span key={x.day} title={`${tgl(x.day)}: ${q(v)}${x.empty ? ' · stok kosong seharian' : ''}`}
            data-empty={x.empty ? '' : undefined} data-off={!x.tracked ? '' : undefined} style={{ height: `${Math.max(4, (v / peak) * 100)}%` }} />; })}
        </div>
        <small className="muted">Batang abu-abu bergaris = hari stok kosong seharian (tidak ikut pembagi). Batang pudar = sebelum produk tercatat.</small>
        {(src.sales_sources || []).slice(0, 8).map((s) => <Link key={s.id} href={`/struk/${s.id}`}>{s.number} · {tgl(s.sale_date)} · {q(s.qty)}</Link>)}
      </>}
    </section>

    <section className={styles.source}>
      <h3>Sisa stok & pesanan pemasok berjalan</h3>
      <p>{q(p.stock)} fisik − {q(p.held)} ditahan − {q(p.reserved)} dipesan pelanggan = {q(p.available)} tersedia untuk dijual.</p>
      {p.inbound.list.map((o) => <Link key={o.id} href={o.type === 'purchase' ? `/belanja?pesanan=${o.id}` : `/mutasi?mutasi=${o.id}`}>
        {o.number} · {q(o.qty)} · {o.day == null ? (o.date ? `${tgl(o.date)} (lewat jadwal — tidak dihitung)` : 'tanggal tiba belum diisi — tidak dihitung') : `tiba ${tgl(o.date)}`}
      </Link>)}
      {!p.inbound.list.length && <p>Tidak ada pesanan pemasok atau kiriman yang menuju lokasi ini.</p>}
      {p.inbound.uncertain > 0 && <p className={styles.warn}>{q(p.inbound.uncertain)} dalam perjalanan belum punya tanggal tiba pasti. Perbarui perkiraan tibanya di dokumen pesanan.</p>}
    </section>

    <section className={styles.source}>
      <h3>Dasar jumlah pembelian</h3>
      <p>Pemasok: {p.supplier || 'belum ditentukan'} · waktu kirim {p.L == null ? 'belum diketahui' : `${angka(p.L)} hari dari ${LEAD_SRC[p.lead.source]}`}.</p>
      {(p.lead.source == null || p.lead.source === 'asumsi' || p.lead.source === 'receipt1') && <form className={styles.leadForm} onSubmit={(e) => { e.preventDefault(); const n = Number(lead); if (lead !== '' && n >= 0 && n <= 120) onLead(n); }}>
        <label>Simpan waktu kirim barang ini (hari)<input inputMode="numeric" value={lead} placeholder={p.L == null ? 'mis. 2' : String(p.L)} onChange={(e) => setLead(e.target.value.replace(/[^\d]/g, '').slice(0, 3))} /></label>
        <button type="submit" className="sm" disabled={lead === ''}>Simpan</button>
      </form>}
      {p.L != null && p.rate > 0 && <p>Proyeksi saat kiriman tiba ({angka(p.L)} hari): {q(p.available)} − {q(Math.round(p.rate * p.L * 100) / 100)} terjual{p.inbound.events.some((e) => e.day <= p.L) ? ' + pesanan yang tiba sebelumnya' : ''} = <b>{q(p.atArrival)}</b>{p.gap > 0 ? ` — stok kosong ±${hari(p.gap)} sebelum kiriman tiba` : ''}.</p>}
      {p.L != null && p.rate > 0 && <p>Kebutuhan {angka(ctx.cover)} hari setelah tiba: {q(Math.round(p.rate * ctx.cover * 100) / 100)}{p.minSet ? ` + stok minimum ${q(p.min)}` : ''} − {q(p.atArrival)} tersisa{p.inbound.events.some((e) => e.day > p.L && e.day <= p.L + Number(ctx.cover)) ? ' − pesanan yang tiba dalam periode itu' : ''} = <b>{q(p.need)}</b>.</p>}
      {p.rate <= 0 && <p>{p.minSet ? `Tanpa penjualan, jumlah hanya untuk mencapai stok minimum: ${q(p.need)}.` : 'Tanpa penjualan dan tanpa stok minimum, jumlah tidak disarankan. Isi sendiri bila perlu.'}</p>}
      {r && <p>Dibulatkan ke satuan beli: <b>{packLine(r, u)}</b> · {lineMoney(r)}{r.lasts != null ? ` · ${lastsLine(r)}` : ''}{r.priceSource ? ` (${PRICE_SRC[r.priceSource]})` : ''}.</p>}
      {r?.unit?.moq != null && <p>Minimal pesan pemasok {angka(r.unit.moq)} {r.unit.name}.</p>}
      {p.max_stock != null && <p>Batas stok maksimum {q(p.max_stock)} membatasi jumlah beli.</p>}
      {r && r.price == null && <p className={styles.warn}>Harga beli belum tersedia. Isi di keranjang atau di <Link href={`/barang?pasokan=${p.id}`}>harga dari pemasok</Link>.</p>}
    </section>
    {p.units.length > 0 && (cartLine ? <button onClick={() => { onRemove(); onClose(); }}>Keluarkan dari keranjang</button> : <button className="primary" onClick={() => { onAdd(); onClose(); }}>+ Masukkan ke keranjang</button>)}
    <Link href={`/barang?stok=${p.id}`}>Lihat stok dan mutasi barang</Link>
  </Sheet>;
}
