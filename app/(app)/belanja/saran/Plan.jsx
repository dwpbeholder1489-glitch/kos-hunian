'use client';

import { STATUS } from '@/lib/buyPlan.mjs';
import { angka, rp } from '@/lib/format';
import { hari, lastsLine, lineMoney, packLine } from './text';
import styles from './workbench.module.css';

const DEFER = {
  dana: (d) => d.short != null && d.short > 0
    ? `Dana belum cukup untuk ${angka(Math.max(1, d.want - d.got))} ${d.unit} — 1 ${d.unit} butuh ${rp(d.onePack)}, kurang ${rp(d.short)}.`
    : 'Ditunda karena anggaran habis untuk barang yang lebih mendesak.',
  dikurangi: (d) => `Dikurangi dari ${angka(d.want)} menjadi ${angka(d.got)} ${d.unit} karena anggaran.`,
  menunggu: () => 'Masih cukup sampai kulakan berikutnya.',
};

// Pilihan keranjang yang bisa dibandingkan
export function Options({ result, budget, active, onPick }) {
  const { options, why } = result;
  if (!options.length) return <section className={styles.options}><p className={styles.note}>Belum ada barang yang perlu dibeli sekarang menurut data penjualan, stok, dan waktu kirim. Lihat daftar produk di bawah untuk barang yang perlu dicek.</p></section>;
  return <section className={styles.options} aria-label="Pilihan belanja">
    <h2>Pilihan belanja</h2>
    <div className={styles.optionRow}>{options.map((o) => {
      const t = o.totals;
      const urgent = o.deferred.filter((d) => d.reason !== 'menunggu');
      return <article key={o.key} className={styles.option} data-on={active === o.key ? '' : undefined} data-rec={o.recommended ? '' : undefined}>
        <header>
          <b>{[o.name, ...o.alias].join(' = ')}</b>
          {o.recommended && <span className={styles.rec}>Disarankan</span>}
        </header>
        <p className={styles.note}>{o.what}{o.alias.length ? ' Pilihan lain menghasilkan keranjang yang sama.' : ''}</p>
        <dl className={styles.optStats}>
          <div><dt>Produk</dt><dd>{angka(o.lines.length)}</dd></div>
          <div><dt>Total biaya</dt><dd>{rp(t.total)}{t.missing ? '*' : ''}</dd></div>
          <div><dt>Sisa anggaran</dt><dd data-neg={t.sisaAnggaran != null && t.sisaAnggaran < 0 ? '' : undefined}>{t.sisaAnggaran == null ? '—' : rp(t.sisaAnggaran)}</dd></div>
          <div><dt>Sisa kas</dt><dd>{t.sisaKas == null ? '—' : rp(t.sisaKas)}</dd></div>
        </dl>
        <ul className={styles.conseq}>
          {o.minLasts != null && <li>Barang tercepat habis bertahan ±{hari(o.minLasts)} setelah kiriman tiba.</li>}
          {o.urgentLeft > 0 && <li data-bad="">{angka(o.urgentLeft)} barang yang perlu dibeli sekarang belum terdanai.</li>}
          {urgent.length > 0 && o.urgentLeft === 0 && <li>{angka(urgent.length)} barang jumlahnya dikurangi karena anggaran.</li>}
          {o.deferred.some((d) => d.reason === 'menunggu') && <li>{angka(o.deferred.filter((d) => d.reason === 'menunggu').length)} barang ditunda ke kulakan berikutnya.</li>}
          {t.missing > 0 && <li data-bad="">{angka(t.missing)} barang belum punya harga beli.</li>}
        </ul>
        {o.recommended && <p className={styles.why}>{o.key === 'seimbang' || o.alias.includes('Seimbang')
          ? `Disarankan: ${why}, total ${rp(t.total)}${t.sisaAnggaran != null ? `, sisa anggaran ${rp(t.sisaAnggaran)}` : ''}.`
          : `Disarankan: ${why}${t.sisaAnggaran != null ? ` (total ${rp(t.total)}, sisa anggaran ${rp(t.sisaAnggaran)})` : ''}.`}</p>}
        <button type="button" className={active === o.key ? '' : 'primary'} onClick={() => onPick(o)} aria-pressed={active === o.key}>{active === o.key ? 'Dipakai di keranjang' : 'Pakai pilihan ini'}</button>
      </article>;
    })}</div>
    {budget.budget == null && <p className={styles.note}>Tetapkan anggaran (saldo kas atau batas manual) agar pilihan disesuaikan dengan dana.</p>}
  </section>;
}

// Keranjang yang sedang disusun: ubah jumlah, satuan, harga, atau keluarkan barang
export function Cart({ lines, deferred, totals, onChange, onRemove, onDetail }) {
  return <section className={styles.cart} aria-labelledby="cart-title">
    <div className={styles.listHeader}><h2 id="cart-title">Keranjang belanja <small>{angka(lines.length)}</small></h2>
      <small className="muted">Belum mengubah stok atau kas — dicatat setelah barang diterima & dibayar.</small></div>
    {!lines.length && <p className={styles.note}>Keranjang kosong. Pakai salah satu pilihan di atas atau tambahkan produk dari daftar.</p>}
    {lines.map(({ plan: p, r, line }) => <article key={p.id} className={styles.cartLine}>
      <div className={styles.cartTop}>
        <button type="button" className={styles.productTitle} onClick={() => onDetail(p.id)}><b>{p.name}</b>
          <small><span className={styles.priority} data-tone={STATUS[p.status].tone}>{STATUS[p.status].label}</span> {p.supplier || 'Pemasok belum ditentukan'}</small></button>
        <button type="button" className="sm ghost" onClick={() => onRemove(p.id)} aria-label={`Keluarkan ${p.name}`}>Keluarkan</button>
      </div>
      <div className={styles.cartEdit}>
        <div className={styles.stepper}>
          <button type="button" aria-label="Kurangi" onClick={() => onChange(p.id, { count: Math.max(0, r.count - 1) })} disabled={r.count <= 0}>−</button>
          <input inputMode="numeric" aria-label={`Jumlah ${p.name}`} value={line.count === '' ? '' : String(line.count)}
            onChange={(e) => onChange(p.id, { count: e.target.value.replace(/[^\d]/g, '') })} />
          <button type="button" aria-label="Tambah" onClick={() => onChange(p.id, { count: r.count + 1 })}>+</button>
        </div>
        <select aria-label={`Satuan ${p.name}`} value={r.unit?.name || ''} onChange={(e) => {
          const next = p.units.find((u) => u.name === e.target.value);
          const count = next ? Math.ceil(r.qtyBase / Number(next.factor)) : r.count;
          onChange(p.id, { unit: e.target.value, count, price: '' });
        }}>{p.units.map((u) => <option key={u.name} value={u.name}>{u.name}{Number(u.factor) !== 1 ? ` (${angka(u.factor)} ${p.base_unit})` : ''}</option>)}</select>
        <label className={styles.price}><span>Harga/{r.unit?.name}</span>
          <input inputMode="numeric" placeholder="Isi harga" value={line.price !== '' && line.price != null ? angka(Number(line.price)) : r.price != null ? angka(r.price) : ''}
            onChange={(e) => onChange(p.id, { price: e.target.value.replace(/[^\d]/g, '') })} /></label>
      </div>
      <p className={styles.cartCalc}><b>{packLine(r, p.base_unit)}</b> · {lineMoney(r)}{r.lasts != null || r.after != null ? ` · ${lastsLine(r)}` : ''}</p>
      {r.unit?.moq != null && r.count > 0 && r.count < Math.ceil(r.unit.moq) && <p className={styles.warn}>Di bawah minimal pesan pemasok {angka(r.unit.moq)} {r.unit.name}.</p>}
      {r.price == null && <p className={styles.warn}>Isi harga beli agar total dan sisa anggaran bisa dihitung.</p>}
    </article>)}
    {deferred.length > 0 && <div className={styles.deferred}>
      <h3>Ditunda dari pilihan ini</h3>
      {deferred.map((d) => <button type="button" key={d.id} onClick={() => onDetail(d.id)}><b>{d.name}</b><small>{DEFER[d.reason](d)}</small></button>)}
    </div>}
    {lines.length > 0 && <dl className={styles.cartSum}>
      <div><dt>Total keranjang</dt><dd>{rp(totals.total)}{totals.missing ? '*' : ''}</dd></div>
      <div><dt>Sisa anggaran belanja</dt><dd data-neg={totals.sisaAnggaran != null && totals.sisaAnggaran < 0 ? '' : undefined}>{totals.sisaAnggaran == null ? '—' : rp(totals.sisaAnggaran)}</dd></div>
      <div><dt>Sisa kas setelah belanja</dt><dd>{totals.sisaKas == null ? '—' : rp(totals.sisaKas)}</dd></div>
    </dl>}
    {totals.fits === false && <p className={styles.warn}>Keranjang melebihi anggaran {rp(-totals.sisaAnggaran)}. Kurangi jumlah atau pakai pilihan Hemat Kas.</p>}
  </section>;
}
