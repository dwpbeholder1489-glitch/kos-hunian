'use client';

import Link from 'next/link';
import { useState } from 'react';
import { addDays } from '@/lib/buyPlan.mjs';
import { angka, rp, tgl } from '@/lib/format';
import styles from './workbench.module.css';

const money = (v) => String(v ?? '').replace(/[^\d]/g, '');
const show = (v) => (v === '' || v == null ? '' : angka(Number(v)));

// Anggaran belanja: saldo (Kas/Bank jurnal) − kewajiban jatuh tempo − cadangan operasional, atau batas manual.
export default function Budget({ raw, budget, totals, settings, onChange }) {
  const [open, setOpen] = useState(false);
  const set = (patch) => onChange({ ...settings, ...patch });
  const known = budget.known;
  return <section className={styles.budget} aria-labelledby="budget-title">
    <div className={styles.budgetHead}>
      <div>
        <small id="budget-title">Anggaran belanja tersedia</small>
        <strong data-neg={budget.budget != null && budget.budget < 0 ? '' : undefined}>{budget.budget == null ? 'Belum ditetapkan' : rp(budget.budget)}</strong>
        <small>{budget.source === 'manual' ? 'Memakai batas belanja manual' : known ? `Saldo − kewajiban s.d. ${tgl(budget.until)} − cadangan` : 'Isi batas belanja manual di bawah'}</small>
      </div>
      <div className={styles.budgetLeft}>
        <span><small>Keranjang</small><b>{rp(totals.total)}{totals.missing > 0 ? '*' : ''}</b></span>
        <span><small>Sisa anggaran belanja</small><b data-neg={totals.sisaAnggaran != null && totals.sisaAnggaran < 0 ? '' : undefined}>{totals.sisaAnggaran == null ? '—' : rp(totals.sisaAnggaran)}</b></span>
        <span><small>Sisa kas setelah belanja</small><b>{totals.sisaKas == null ? '—' : rp(totals.sisaKas)}</b></span>
      </div>
    </div>
    {totals.missing > 0 && <p className={styles.warn}>* {angka(totals.missing)} barang belum punya harga beli. Lengkapi harganya sebelum keranjang dinyatakan sesuai anggaran.</p>}
    {known && totals.sisaKas != null && totals.sisaAnggaran != null && <p className={styles.note}>Sisa kas lebih besar dari sisa anggaran karena {rp(budget.obligations + budget.reserve)} sudah disiapkan untuk kewajiban dan cadangan operasional.</p>}

    {known ? <dl className={styles.calc}>
      <div><dt><label>Saldo <select aria-label="Saldo yang dipakai" value={settings.account} onChange={(e) => set({ account: e.target.value })}>
        <option value="semua">Kas + Bank</option><option value="kas">Kas saja</option><option value="bank">Bank saja</option>
      </select></label></dt><dd>{rp(budget.balance)}</dd></div>
      <div><dt><label>− Kewajiban jatuh tempo <select aria-label="Periode kewajiban" value={settings.oblDays} onChange={(e) => set({ oblDays: Number(e.target.value) })}>
        {[7, 14, 30].map((d) => <option key={d} value={d}>{d} hari (s.d. {tgl(addDays(raw.today, d))})</option>)}
      </select></label>
        <button type="button" className={styles.linkish} onClick={() => setOpen(!open)} aria-expanded={open}>{open ? 'Tutup rincian' : 'Lihat rincian'}</button></dt>
        <dd>{rp(budget.obligations)}</dd></div>
      {open && <div className={styles.calcDetail}>
        {budget.parts.map((part) => <div key={part.key}>
          <label className={styles.check}><input type="checkbox" checked={part.on} onChange={(e) => set({ obl: { ...settings.obl, [part.key]: e.target.checked } })} /> {part.label}<b>{rp(part.amount)}</b></label>
          {part.key === 'utang' && part.items.map((x, i) => <small key={i}>{x.contact || 'Pemasok'} · {x.number || 'dokumen'} · {x.due ? `jatuh tempo ${tgl(x.due)}${x.lewat ? ' (lewat)' : ''}` : 'tanpa tanggal jatuh tempo'} · {rp(x.amount)}</small>)}
          {part.key === 'pinjaman' && part.items.map((x, i) => <small key={i}>{x.lender || 'Pinjaman'} · {x.due ? `jatuh tempo ${tgl(x.due)}` : 'cicilan'} · {rp(x.amount)}</small>)}
          {part.key === 'pajak' && part.amount > 0 && <small>PPh terutang {rp(raw.kewajiban?.pph)} · PPN {rp(raw.kewajiban?.ppn)}</small>}
        </div>)}
        <small>Sumber: utang pemasok terbuka (termasuk yang lewat jatuh tempo atau tanpa tanggal), cicilan pinjaman, dan utang pajak — sama dengan Manajemen Dana. <Link href="/kas?tab=utang">Buka utang</Link></small>
      </div>}
      <div><dt><label>− Cadangan operasional
        <input inputMode="numeric" aria-label="Cadangan operasional" placeholder="0" value={show(settings.reserve)} onChange={(e) => set({ reserve: money(e.target.value) })} /></label>
        {raw.min_cash != null && Number(raw.min_cash) !== Number(settings.reserve || 0) && <button type="button" className={styles.linkish} onClick={() => set({ reserve: String(Math.round(raw.min_cash)) })}>Pakai kas minimum Manajemen Dana ({rp(raw.min_cash)})</button>}</dt>
        <dd>{rp(budget.reserve)}</dd></div>
      <div className={styles.calcTotal}><dt>= Anggaran dari kas</dt><dd>{rp(budget.computed)}</dd></div>
      {Number(raw.protected) > 0 && <small className={styles.note}>Pos dana terproteksi di Manajemen Dana: {rp(raw.protected)}. Masukkan ke cadangan bila dana itu tidak boleh dipakai belanja.</small>}
      {!raw.has_journal && <small className={styles.warn}>Saldo kas dari pembukuan masih kosong. Isi batas belanja manual bila data kas belum lengkap.</small>}
    </dl> : <p className={styles.note}>Saldo kas dan kewajiban hanya terlihat oleh pemilik atau bagian keuangan. Isi batas belanja manual untuk menyesuaikan keranjang.</p>}

    <label className={styles.cap}>Batas belanja manual (opsional)
      <input inputMode="numeric" placeholder="Kosong = pakai anggaran dari kas" value={show(settings.cap)} onChange={(e) => set({ cap: money(e.target.value) })} />
    </label>
    {budget.capOverCash && <p className={styles.warn}>Batas manual lebih besar dari anggaran dari kas ({rp(budget.computed)}). Sebagian kewajiban atau cadangan bisa terpakai.</p>}
  </section>;
}
