'use client';
// Tampilan hasil Pencarian Bisnis (gambar acuan pemilik 29 Nov 2026): ringkasan data, entitas, halaman & fitur terkait,
// pencarian terkait, aksi cepat, panduan, dan alternatif bila tidak ada hasil. Dipakai halaman /pencarian & Modul Bisnis.
// Semua angka dari server (biz_search); komponen ini hanya menyusun tampilan. Setiap kartu/baris = tautan ke halaman detail.
import Link from 'next/link';
import NavIcon from '@/components/NavIcon';
import { rp, angka, tgl } from '@/lib/format';
import { entityLink, ENTITY_LABEL, ENTITY_ICON, periodLabel, kindOfFeature, intentLinks } from '@/lib/search/engine';
import css from './search.module.css';

const n = (v) => Number(v || 0);
function delta(cur, cmp) {
  if (cmp == null || n(cmp) === 0) return null;
  return ((n(cur) - n(cmp)) / Math.abs(n(cmp))) * 100;
}
function Delta({ cur, cmp, label }) {
  const d = delta(cur, cmp);
  if (d == null) return label ? <small className={css.muted}>Pembanding {label}: —</small> : null;
  const up = d >= 0;
  return <small className={css.delta} data-trend={up ? 'up' : 'down'}>{up ? '↑' : '↓'} {up ? '+' : ''}{d.toLocaleString('id-ID', { maximumFractionDigits: 1 })}% dari {label}</small>;
}
// Grafik garis kecil dari data harian (hanya bila ≥2 titik) — dekorasi data nyata, bukan angka contoh
function Spark({ rows, k }) {
  const v = (rows || []).map((r) => n(r[k]));
  if (v.length < 2) return null;
  const max = Math.max(...v, 1); const min = Math.min(...v, 0);
  const pts = v.map((x, i) => `${(i / (v.length - 1)) * 100},${38 - ((x - min) / (max - min || 1)) * 34}`).join(' ');
  return <svg className={css.spark} viewBox="0 0 100 40" preserveAspectRatio="none" aria-hidden="true"><polyline points={pts} fill="none" stroke="currentColor" strokeWidth="2" vectorEffect="non-scaling-stroke" /></svg>;
}

const qty = (x, unit) => `${angka(x)} ${unit || ''}`.trim();
const st = (x) => (n(x) <= 0 ? 'Habis' : 'Menipis');

function SummaryCard({ code, s, a, kos, pages, noTiles }) {
  const p = a.period;
  const go = pages[0]?.href;
  const head = (icon, title, tone) => (
    <div className={css.sumHead}>
      <span className={css.sumIcon} data-tone={tone}><NavIcon name={icon} size={20} /></span>
      <b>{title}</b>
      {p && ['penjualan', 'laba', 'terlaris', 'pengeluaran'].includes(code) && <span className={css.chip}>{periodLabel(p)}</span>}
    </div>
  );
  const more = go && <Link href={go} className={css.more}>Lihat detail <NavIcon name="next" size={14} /></Link>;
  const list = (items, render) => items?.length > 0 && <div className={css.miniList}>{items.map(render)}</div>;
  switch (code) {
    case 'penjualan':
      if (s.kind === 'retail') return (
        <section className={css.sum}>
          {head('/analisis', `Ringkasan Penjualan ${p?.label || ''}`.trim(), 'green')}
          <div className={css.sumBody}>
            <Link href={go || '/penjualan'} className={css.big}>
              <span>Total Penjualan</span><strong>{rp(s.omzet)}</strong><Delta cur={s.omzet} cmp={s.cmp_omzet} label={p?.cmpLabel} />
              <Spark rows={s.harian} k="omzet" />
            </Link>
            <div className={css.kv4}>
              <div><span>Transaksi</span><b>{angka(s.trx)}</b></div>
              <div><span>Laba Kotor</span><b>{rp(s.laba_kotor)}</b></div>
              <div><span>Penjualan Tunai</span><b>{rp(s.tunai)}</b></div>
              <div><span>Penjualan Kredit</span><b>{rp(s.kasbon)}</b></div>
            </div>
          </div>
          <p className={css.note}>Tanpa PPN, dikurangi retur — sama dengan Laporan toko. Transfer: {rp(s.transfer)}.</p>
        </section>
      );
      if (s.kind === 'jasa') return (
        <section className={css.sum}>
          {head('/analisis', `Ringkasan Pendapatan ${p?.label || ''}`.trim(), 'green')}
          <div className={css.sumBody}>
            <Link href={go || '/pesanan'} className={css.big}><span>Pendapatan (pesanan selesai)</span><strong>{rp(s.pendapatan)}</strong><Delta cur={s.pendapatan} cmp={s.cmp_pendapatan} label={p?.cmpLabel} /><Spark rows={s.harian} k="pendapatan" /></Link>
            <div className={css.kv4}>
              <div><span>Pesanan selesai</span><b>{angka(s.selesai)}</b></div><div><span>Pesanan masuk</span><b>{angka(s.masuk)}</b></div>
              <div><span>Uang masuk</span><b>{rp(s.uang_masuk)}</b></div><div><span>Piutang</span><b>{rp(s.piutang)}</b></div>
            </div>
          </div>
        </section>
      );
      return (
        <section className={css.sum}>
          {head('/pembayaran', `Pembayaran Masuk ${p?.label || ''}`.trim(), 'green')}
          <Link href={go || '/pembayaran'} className={css.big}><span>Pembayaran terverifikasi</span><strong>{rp(s.uang_masuk)}</strong>
            <small className={css.muted}>{angka(s.n)} pembayaran</small><Delta cur={s.uang_masuk} cmp={s.cmp_uang_masuk} label={p?.cmpLabel} /></Link>
        </section>
      );
    case 'laba': return (
      <section className={css.sum} data-tone="gold">
        {head('/laporan', 'Laba Bersih', 'gold')}
        <Link href={go || '/pembukuan?tab=laporan'} className={css.big}><span>Laba bersih ({p?.label || 'periode'})</span><strong data-neg={n(s.laba) < 0 || undefined}>{rp(s.laba)}</strong>
          <Delta cur={s.laba} cmp={s.cmp_laba} label={p?.cmpLabel} /></Link>
        <div className={css.kv3}><div><span>Pendapatan</span><b>{rp(s.pendapatan)}</b></div><div><span>HPP</span><b>{rp(s.hpp)}</b></div><div><span>Biaya</span><b>{rp(s.biaya)}</b></div></div>
        <p className={css.note}>Dari jurnal Pembukuan (sama dengan Analisis Bisnis).</p>
      </section>
    );
    case 'stok_habis': case 'stok_menipis': return (
      <section className={css.sumPlain}>
        {!noTiles && <div className={css.tiles}>
          <Link href="/barang?kondisi=kosong" className={css.tile} data-tone="red"><NavIcon name="/barang" size={30} /><div><span>Stok Habis</span><b>{angka(s.habis)} Produk</b></div></Link>
          <Link href="/barang?kondisi=menipis" className={css.tile} data-tone="gold"><NavIcon name="/risiko" size={30} /><div><span>Stok Menipis</span><b>{angka(s.menipis)} Produk</b></div></Link>
        </div>}
        {s.items?.length > 0 && <>
          <div className={css.rowHead}><b>Produk Ditemukan <span className={css.muted}>({angka(code === 'stok_habis' ? s.habis : s.menipis)})</span></b>
            <Link href={code === 'stok_habis' ? '/barang?kondisi=kosong' : '/barang?kondisi=menipis'} className={css.more}>Lihat Semua <NavIcon name="next" size={14} /></Link></div>
          <div className={css.list}>{s.items.map((e) => <EntityRow key={e.id} e={{ ...e, type: 'product' }} badge={st(e.stock)} />)}</div>
        </>}
        {code === 'stok_menipis' && n(s.tanpa_min) > 0 && <p className={css.note}>{angka(s.tanpa_min)} barang belum diberi stok minimum, jadi tidak bisa ditandai menipis.</p>}
      </section>
    );
    case 'kasbon': case 'tagihan': case 'utang': {
      const sup = code === 'utang'; const kos_ = code === 'tagihan';
      if (s.kind === 'jasa') return (
        <section className={css.sum} data-tone="blue">{head('/kas', 'Piutang Pelanggan', 'blue')}
          <Link href={go || '/pesanan'} className={css.big}><span>Pesanan selesai belum lunas</span><strong>{rp(s.total)}</strong></Link></section>
      );
      return (
        <section className={css.sum} data-tone={sup ? 'red' : 'blue'}>
          {head(sup ? '/belanja' : kos_ ? '/tagihan' : '/kas', sup ? 'Total Utang Supplier' : kos_ ? 'Tagihan Belum Lunas' : 'Total Kasbon (Piutang)', sup ? 'red' : 'blue')}
          <Link href={go || '/kas'} className={css.big}><strong>{rp(s.total)}</strong>
            <small className={css.muted}>{kos_ ? `${angka(s.penghuni)} penghuni • ${angka(s.n_lewat)} lewat jatuh tempo` : `${angka(sup ? s.supplier : s.pelanggan)} ${sup ? 'supplier' : 'pelanggan'}`}
              {!kos_ && <> • <span className={css.warnTxt}>{angka(s.jatuh_tempo)} jatuh tempo</span></>}</small>
            {n(s.lewat) > 0 && <small className={css.warnTxt}>Lewat jatuh tempo: {rp(s.lewat)}</small>}
            {kos_ && n(s.menunggu) > 0 && <small className={css.muted}>{angka(s.menunggu)} bukti bayar menunggu verifikasi</small>}
          </Link>
          {list(s.items, (e) => (
            <Link key={(e.invoice || e.id)} href={entityLink(e) || '#'} className={css.miniRow}>
              <span className={css.ellip}>{e.title || 'Tanpa nama'}{e.room ? ` · ${e.room}` : ''}</span>
              <b data-warn={e.lewat || e.overdue || undefined}>{rp(e.amount)}</b>
            </Link>
          ))}
        </section>
      );
    }
    case 'terlaris': return (
      <section className={css.sum} data-tone="gold">
        {head('trophy', s.kind === 'jasa' ? 'Layanan Terlaris' : 'Top Produk', 'gold')}
        {s.items?.length ? <ol className={css.rank}>{s.items.map((e, i) => (
          <li key={e.id || e.name || i}><span className={css.no}>{i + 1}</span>
            {e.id ? <Link href={entityLink({ type: 'product', title: e.title })} className={css.ellip}>{e.title}</Link> : <span className={css.ellip}>{e.title || e.name}</span>}
            <b>{e.qty != null ? qty(e.qty, e.unit) : rp(e.pendapatan)}</b></li>
        ))}</ol> : <p className={css.note}>Belum ada penjualan pada periode ini.</p>}
      </section>
    );
    case 'pengeluaran': return (
      <section className={css.sum} data-tone="red">
        {head('/pengeluaran', 'Pengeluaran Operasional', 'red')}
        <Link href={go || '/kas'} className={css.big}><strong>{rp(s.total)}</strong><Delta cur={s.total} cmp={s.cmp_total} label={p?.cmpLabel} />
          {n(s.modal) > 0 && <small className={css.muted}>Belanja modal/aset terpisah: {rp(s.modal)}</small>}</Link>
        {list(s.items, (e) => <div key={e.title} className={css.miniRow}><span className={css.ellip}>{e.title}</span><b>{rp(e.amount)}</b></div>)}
      </section>
    );
    case 'kamar_kosong': return (
      <section className={css.sum} data-tone="green">
        {head('/kamar', 'Kamar Tersedia', 'green')}
        <Link href={go || '/kamar'} className={css.big}><strong>{angka(s.tersedia)} <small className={css.unit}>dari {angka(s.total)} kamar</small></strong>
          <small className={css.muted}>{angka(s.terisi)} terisi • {angka(s.perbaikan)} dalam perbaikan</small></Link>
        {list(s.items, (e) => <Link key={e.id} href={entityLink(e)} className={css.miniRow}><span className={css.ellip}>{e.title}</span><b>{rp(e.rent)}</b></Link>)}
      </section>
    );
    case 'pesanan': return (
      <section className={css.sum} data-tone="blue">
        {head('/pesanan', 'Pesanan Berjalan', 'blue')}
        <Link href={go || '/pesanan'} className={css.big}><strong>{angka(s.aktif)} <small className={css.unit}>pesanan</small></strong>
          <small className={css.muted}>{angka(s.permintaan)} permintaan • {angka(s.diterima)} diterima • {angka(s.proses)} proses • {angka(s.siap)} siap</small>
          {n(s.terlambat) > 0 && <small className={css.warnTxt}>{angka(s.terlambat)} terlambat dari janji selesai</small>}</Link>
        {list(s.items, (e) => <Link key={e.id} href={entityLink(e)} className={css.miniRow}><span className={css.ellip}>{e.title} · {e.contact || 'Tanpa nama'}</span><b data-warn={e.late || undefined}>{e.status}</b></Link>)}
      </section>
    );
    case 'proyek': return (
      <section className={css.sum} data-tone="blue">
        {head('/proyek', 'Proyek & Event', 'blue')}
        <Link href={go || '/proyek'} className={css.big}><strong>{angka(s.aktif)} <small className={css.unit}>berjalan</small></strong><small className={css.muted}>{angka(s.penawaran)} tahap penawaran</small></Link>
        {list(s.items, (e) => <Link key={e.id} href={entityLink(e)} className={css.miniRow}><span className={css.ellip}>{e.title}</span><b>{e.date ? tgl(e.date) : e.status}</b></Link>)}
      </section>
    );
    default: return null;
  }
}

const LOCK_TXT = { penjualan: 'penjualan', laba: 'laba', kasbon: 'kasbon & piutang', utang: 'utang supplier', terlaris: 'produk terlaris', pengeluaran: 'pengeluaran',
  stok_habis: 'stok', stok_menipis: 'stok', tagihan: 'tagihan', kamar_kosong: 'kamar', pesanan: 'pesanan', proyek: 'proyek' };

function sub(e) {
  const bits = [];
  if (e.type === 'product') { if (e.category) bits.push(e.category); if (e.sku) bits.push('Kode: ' + e.sku); if (!e.active && e.active != null) bits.push('Diarsipkan'); }
  else if (['sale', 'purchase', 'so_order', 'svc_order'].includes(e.type)) { if (e.contact) bits.push(e.contact); if (e.date) bits.push(tgl(e.date)); if (e.status) bits.push(e.status); }
  else if (e.type === 'occupant') { if (e.room) bits.push('Kamar ' + e.room); bits.push(e.active ? 'Aktif' : 'Sudah keluar'); }
  else if (e.type === 'room') { bits.push(e.status === 'tersedia' ? 'Tersedia' : e.status === 'terisi' ? 'Terisi' : e.status); }
  else if (e.type === 'project') { if (e.number) bits.push(e.number); if (e.status) bits.push(e.status); }
  else if (e.type === 'service') { if (e.category) bits.push(e.category); if (e.unit) bits.push('per ' + e.unit); }
  else if (e.phone) bits.push(e.phone);
  return [ENTITY_LABEL[e.type], ...bits].filter(Boolean).join(' • ');
}
function EntityRow({ e, badge }) {
  const href = entityLink(e);
  const stockTxt = e.type === 'product' && e.stock != null && !e.kit;
  const low = stockTxt && (n(e.stock) <= 0 || (n(e.min) > 0 && n(e.stock) <= n(e.min)));
  const right = stockTxt ? <span className={css.stock} data-low={low || undefined}>Stok: {qty(e.stock, e.unit)}</span>
    : e.amount != null ? <b className={css.amt}>{rp(e.amount)}</b>
      : e.outstanding > 0 ? <b className={css.amt} data-warn>{rp(e.outstanding)}</b>
        : e.price != null ? <span className={css.muted}>{rp(e.price)}</span> : null;
  return (
    <Link href={href || '#'} className={css.row}>
      <span className={css.rowIcon}><NavIcon name={ENTITY_ICON[e.type] || 'search'} size={20} /></span>
      <span className={css.rowText}><b>{e.title}</b><small>{sub(e)}</small></span>
      {right}
      {(badge || (low && (n(e.stock) <= 0 ? 'Habis' : 'Menipis'))) && <span className={css.badge} data-tone={(badge || '') === 'Habis' || n(e.stock) <= 0 ? 'red' : 'gold'}>{badge || (n(e.stock) <= 0 ? 'Habis' : 'Menipis')}</span>}
      <NavIcon name="next" size={16} />
    </Link>
  );
}

function PageCard({ f, grid }) {
  return (
    <Link href={f.href} className={grid ? css.pcard : css.prow}>
      <span className={css.pIcon}><NavIcon name={f.icon || f.href.split('?')[0]} size={grid ? 22 : 20} /></span>
      <span className={css.rowText}><b>{f.title}</b>{f.sub && <small>{f.sub}</small>}</span>
      {!grid && <NavIcon name="next" size={16} />}
    </Link>
  );
}

export function Chips({ items, onPick, label = 'Contoh pencarian:' }) {
  if (!items?.length) return null;
  return <div className={css.chips}>{label && <span className={css.chipsLabel}>{label}</span>}{items.map((t) => <button key={t} type="button" onClick={() => onPick(t)}>{t}</button>)}</div>;
}

export function countsOf(s) {
  const data = (s.data?.entities?.length || 0) + Object.keys(s.data?.summaries || {}).length;
  const pages = s.local?.pages || [];
  return { data, fitur: pages.filter((f) => kindOfFeature(f) === 'fitur').length + (s.local?.help?.length || 0), laporan: pages.filter((f) => kindOfFeature(f) === 'laporan').length };
}

// jsonb mengurutkan kunci menurut panjang — tampilkan sesuai urutan maksud pada kalimat, lalu urutan tetap
const SUM_ORDER = ['penjualan', 'laba', 'tagihan', 'kasbon', 'utang', 'pengeluaran', 'pesanan', 'kamar_kosong', 'proyek', 'stok_habis', 'stok_menipis', 'terlaris'];
const sumOrder = (sums, a) => {
  const rank = (c) => { const i = a.intents.findIndex((it) => it.server === c); const f = SUM_ORDER.indexOf(c); return (i < 0 ? 50 : i) * 100 + (f < 0 ? 99 : f); };
  return Object.entries(sums).sort(([x], [y]) => rank(x) - rank(y));
};

// s = hasil useBizSearch; filter = 'semua'|'data'|'fitur'|'laporan'; compact = Modul Bisnis (tanpa kolom samping)
export default function SearchResults({ s, kos, filter = 'semua', onFilter, onPick, compact, showTabs = true }) {
  const { a, local, data, error, loading } = s;
  if (!a || !local) return null;
  const sums = data?.summaries || {};
  const locked = (data?.locked || []).filter((c) => !sums[c]);
  const ents = data?.entities || [];
  const pagesFor = (code) => {
    const it = a.intents.find((i) => i.server === code) || a.intents.find((i) => i.id === code);
    return it ? intentLinks(it, a, kos).pages.map(([href, title]) => ({ href, title })) : [];
  };
  const pages = local.pages.filter((f) => filter === 'semua' || (filter !== 'data' && kindOfFeature(f) === filter));
  const showData = filter === 'semua' || filter === 'data';
  const groups = ents.reduce((m, e) => { (m[e.type] = m[e.type] || []).push(e); return m; }, {});
  const c = countsOf(s);
  const nothing = !loading && !ents.length && !Object.keys(sums).length && !locked.length && !local.pages.length && !local.help.length && !local.actions.length;
  const sideRelated = local.related.length > 0 && (
    <section className={css.side}><h3><NavIcon name="search" size={18} /> Pencarian Terkait</h3>
      {local.related.map((t) => <button key={t} type="button" className={css.sideItem} onClick={() => onPick(t)}><NavIcon name="search" size={16} />{t}</button>)}</section>
  );
  const sideActions = local.actions.length > 0 && (
    <section className={css.side}><h3><NavIcon name="bolt" size={18} /> Aksi Cepat</h3>
      {local.actions.map((x) => <Link key={x.href} href={x.href} className={css.action}><NavIcon name="plus" size={16} />{x.label}</Link>)}</section>
  );
  return (
    <div className={compact ? css.wrapCompact : css.wrap}>
      <div className={css.main}>
        {showTabs && (
          <div className={css.tabs} role="tablist" aria-label="Jenis hasil">
            {[['semua', 'Semua'], ['data', `Data (${c.data})`], ['fitur', `Fitur (${c.fitur})`], ['laporan', `Laporan (${c.laporan})`]].map(([k, l]) => (
              <button key={k} type="button" role="tab" aria-selected={filter === k} className={filter === k ? css.on : undefined} onClick={() => onFilter?.(k)}>{l}</button>
            ))}
          </div>
        )}
        {a.corrected && <p className={css.fix}>Menampilkan hasil untuk <b>“{a.corrected}”</b>. <button type="button" onClick={() => onPick(a.corrected)}>Cari ini saja</button></p>}
        {error && <p className="notice bad">{error}</p>}

        {showData && <>
          {sumOrder(sums, a).map(([code, x]) => <SummaryCard key={code} code={code} s={x} a={a} kos={kos} pages={pagesFor(code)} noTiles={code === 'stok_menipis' && !!sums.stok_habis} />)}
          {locked.map((code) => (
            <div key={code} className={css.locked}><NavIcon name="lock" size={18} /><span>Ringkasan {LOCK_TXT[code] || code} hanya terlihat oleh pemilik atau karyawan dengan akses yang sesuai.</span></div>
          ))}
          {loading && <div className={css.skel} aria-label="Memuat data" />}
          {Object.entries(groups).map(([type, list]) => (
            <section key={type} className={css.block}>
              <div className={css.rowHead}><b>{ENTITY_LABEL[type]} ditemukan <span className={css.muted}>({list.length})</span></b></div>
              <div className={css.list}>{list.map((e) => <EntityRow key={type + e.id} e={e} />)}</div>
            </section>
          ))}
        </>}

        {filter !== 'data' && pages.length > 0 && (
          <section className={css.block}>
            <div className={css.rowHead}><b><NavIcon name="/layers" size={18} /> Halaman & Fitur Terkait</b></div>
            <div className={compact ? css.plist : css.pgrid}>{pages.slice(0, compact ? 6 : 10).map((f) => <PageCard key={f.href} f={f} grid={!compact} />)}</div>
          </section>
        )}
        {(filter === 'semua' || filter === 'fitur') && local.help.length > 0 && (
          <section className={css.block}>
            <div className={css.rowHead}><b><NavIcon name="/bantuan" size={18} /> Panduan terkait</b></div>
            <div className={css.plist}>{local.help.map((h) => (
              <Link key={h.id} href={`/bantuan?q=${encodeURIComponent(h.q)}&buka=${h.id}`} className={css.prow}><span className={css.pIcon}><NavIcon name="/bantuan" size={20} /></span>
                <span className={css.rowText}><b>{h.q}</b><small>{h.a[0]}</small></span><NavIcon name="next" size={16} /></Link>
            ))}</div>
          </section>
        )}

        {nothing && (
          <section className={css.empty}>
            <NavIcon name="search" size={34} />
            <h3>Belum ada hasil yang tepat untuk “{a.raw.trim()}”</h3>
            <p>Coba kata lain, periksa ejaan, atau pilih salah satu alternatif di bawah. Data di luar akses peran Anda memang tidak ditampilkan.</p>
            {local.alt.near.length > 0 && <div className={css.plist}>{local.alt.near.map((f) => <PageCard key={f.href} f={f} />)}</div>}
            <Chips items={local.alt.examples} onPick={onPick} label="Coba cari:" />
          </section>
        )}
        {compact && (sideActions || sideRelated) && <div className={css.compactSide}>{sideActions}{sideRelated}</div>}
      </div>
      {!compact && <aside className={css.aside}>{sideRelated}{sideActions}</aside>}
    </div>
  );
}
