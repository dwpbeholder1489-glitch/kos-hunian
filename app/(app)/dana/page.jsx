'use client';
// Manajemen Dana Bisnis (Business Fund Management Engine). Data SATU RPC fund_overview (= fund_core); rumus tampilan & rekomendasi
// HANYA lib/fundEngine.js. Pos dana = label di atas saldo Kas+Bank jurnal (keputusan pemilik 29 Nov 2026): alokasi & transfer tidak
// membuat jurnal/kas; pemakaian = tanda pada transaksi lama. Tab lewat ?m=, bulan lewat ?bulan=YYYY-MM.
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useRouter, useSearchParams } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { useKos } from '@/components/KosProvider';
import NavIcon from '@/components/NavIcon';
import PageHelp from '@/components/PageHelp';
import FiturUpgrade from '@/components/FiturUpgrade';
import { Loading, Sheet } from '@/components/ui';
import { rp, angka, errMsg, bulan, thisMonth, addMonthsYm, monthEnd, tgl, today } from '@/lib/format';
import { canArea } from '@/lib/business';
import { TABS, ROLES, donut, freeCashLines, recommendations, targetInfo, growth, colorOf, potName, MOVE, SOURCE } from '@/lib/fundEngine';
import { DetailSheet, JournalLines } from '../analisis/Details';
import { Donut, LineChart, monLabel } from './Charts';
import { Alokasi, PosDana, Target, Transfer, Proteksi, Proyeksi, Pemilik, Riwayat, Aturan, PotSheet, EmptyHint } from './Tabs';
import styles from './dana.module.css';

export default function Dana() {
  const { kos, kosId, ver } = useKos();
  if (!kos || !kosId) return <Loading />;
  if (!canArea(kos, 'finance')) return <p className="notice">Manajemen Dana hanya untuk pemilik dan bagian keuangan.</p>;
  return <Center key={kosId} kos={kos} kosId={kosId} ver={ver} />;
}

const VALID = TABS.map(([k]) => k);

function Center({ kos, kosId, ver }) {
  const router = useRouter();
  const search = useSearchParams();
  const td = today();
  const [m, setM] = useState(() => (VALID.includes(search.get('m')) ? search.get('m') : 'ringkasan'));
  const [ym, setYm] = useState(() => (/^\d{4}-\d{2}$/.test(search.get('bulan') || '') && search.get('bulan') <= thisMonth() ? search.get('bulan') : thisMonth()));
  const [d, setD] = useState(null);
  const [err, setErr] = useState(null);
  const [detail, setDetail] = useState(null);
  const req = useRef(0);
  const owner = canArea(kos, 'team');

  useEffect(() => {
    const q = new URLSearchParams();
    if (m !== 'ringkasan') q.set('m', m);
    if (ym !== thisMonth()) q.set('bulan', ym);
    router.replace('/dana' + (q.toString() ? '?' + q : ''), { scroll: false });
  }, [m, ym]); // eslint-disable-line react-hooks/exhaustive-deps

  const load = async () => {
    const id = ++req.current;
    const { data, error } = await supabase.rpc('fund_overview', { p_kos: kosId, p_month: ym + '-01' });
    if (id !== req.current) return;
    setErr(error ? errMsg(error) : null);
    if (!error) setD(data);
  };
  useEffect(() => { setD(null); load(); return () => { req.current++; }; }, [kosId, ym, ver]); // eslint-disable-line react-hooks/exhaustive-deps

  const go = (tab) => { setM(tab); if (typeof window !== 'undefined') window.scrollTo({ top: 0, behavior: 'smooth' }); };
  const lastYm = addMonthsYm(thisMonth(), -1);
  const ctx = { kos, kosId, d, reload: load, ym, go, setDetail, owner, td, lastYm };

  return (
    <div className={styles.page}>
      <section className={styles.hero} aria-label="Manajemen Dana Bisnis">
        <div className={styles.heroCopy}>
          <h1>Manajemen Dana Bisnis</h1>
          <p>Alokasi laba, pos dana, target, dan penggunaan dana secara terencana — tanpa mengubah pembukuan.</p>
          <PageHelp page="dana" label={<><NavIcon name="/buku-besar" size={17} /> Panduan Dana <NavIcon name="next" size={14} /></>} />
        </div>
        <span className={styles.heroArt}><Image src="/kas-kasbon.webp" alt="" fill priority sizes="(max-width: 600px) 36vw, 295px" /></span>
      </section>
      <div className={styles.toolbar}>
        <div className={styles.period}>
          <button aria-label="Bulan sebelumnya" onClick={() => setYm(addMonthsYm(ym, -1))}><NavIcon name="prev" size={17} /></button>
          <label><NavIcon name="calendar" /><b>{bulan(ym)}</b>
            <input aria-label="Bulan" type="month" value={ym} max={thisMonth()} onChange={(e) => /^\d{4}-\d{2}$/.test(e.target.value) && e.target.value <= thisMonth() && setYm(e.target.value)} /></label>
          <button aria-label="Bulan berikutnya" disabled={ym >= thisMonth()} onClick={() => setYm(addMonthsYm(ym, 1))}><NavIcon name="next" size={17} /></button>
        </div>
      </div>
      <nav className={styles.tabs} aria-label="Menu Manajemen Dana">
        {TABS.map(([k, label, icon]) => <button key={k} aria-pressed={m === k} onClick={() => go(k)}><NavIcon name={icon} size={17} /><span>{label}</span></button>)}
      </nav>
      {err ? <p className="notice bad" role="alert">{/fund_overview|function .* does not exist/.test(err) ? 'Database sedang diperbarui. Coba lagi beberapa menit lagi.' : err}</p> : !d ? <Loading rows={6} /> : <>
        {!d.fitur && m !== 'ringkasan' && m !== 'pemilik' && <FiturUpgrade kosId={kosId} owner={owner} event="FUND.MANAGEMENT.REQUESTED"
          title="Pos dana, aturan alokasi, target, dan proyeksi tersedia mulai Paket Bisnis"
          text="Ringkasan dana, Kas Bebas, Keuntungan Aman Dibagikan, dan Pengambilan Pemilik tetap bisa dipakai di paket Anda." />}
        {m === 'ringkasan' && <Ringkasan {...ctx} />}
        {m === 'alokasi' && <Alokasi {...ctx} />}
        {m === 'pos' && <PosDana {...ctx} />}
        {m === 'target' && <Target {...ctx} />}
        {m === 'transfer' && <Transfer {...ctx} />}
        {m === 'proteksi' && <Proteksi {...ctx} />}
        {m === 'proyeksi' && <Proyeksi {...ctx} />}
        {m === 'pemilik' && <Pemilik {...ctx} />}
        {m === 'riwayat' && <Riwayat {...ctx} />}
        {m === 'aturan' && <Aturan {...ctx} />}
      </>}
      {detail && <Detail {...ctx} detail={detail} onClose={() => setDetail(null)} />}
    </div>
  );
}

// ---------- Ringkasan (gambar acuan pemilik) ----------
function Ringkasan({ kosId, d, ym, go, setDetail, td, lastYm }) {
  const a = d.aman || {};
  const g = growth(d.laba, d.laba_bulan_lalu);
  const dn = donut(d);
  const targets = (d.pots || []).map((p) => ({ p, t: targetInfo(p, d, td) })).filter((x) => x.t).slice(0, 4);
  const recs = recommendations(d, { today: td, monthLabel: bulan(lastYm) });
  const rules = d.rules || [];
  const ruleBase = Number(d.laba_bulan_lalu || 0);
  const lines = freeCashLines(a);
  const [range, setRange] = useState(3);
  const series = (d.series || []).slice(-range).map((x) => ({ key: x.month, label: monLabel(x.month), value: Number(x.cash), month: x.month }));
  const uses = (d.moves || []).filter((x) => x.kind === 'pakai' || x.kind === 'alokasi' || x.kind === 'transfer').slice(0, 6);
  const current = ym === thisMonth();
  return (
    <div className={styles.grid}>
      <section className={styles.card + ' ' + styles.kpiCard}>
        <button className={styles.profit} onClick={() => setDetail({ type: 'laba' })}>
          <span>Laba Bersih {current ? 'Bulan Ini' : bulan(ym)}</span>
          <strong>{rp(d.laba)}</strong>
          <small>{g == null ? '— dibanding bulan lalu' : `${g >= 0 ? '▲' : '▼'} ${angka(Math.abs(Math.round(g * 10) / 10))}% dari bulan lalu`}{current ? ' · s.d. hari ini' : ''}</small>
          <svg viewBox="0 0 48 40" aria-hidden="true"><rect x="2" y="24" width="8" height="14" rx="2" /><rect x="14" y="16" width="8" height="22" rx="2" /><rect x="26" y="9" width="8" height="29" rx="2" /><rect x="38" y="2" width="8" height="36" rx="2" /></svg>
        </button>
        <KpiRow icon="wallet" label="Saldo Kas Aktual" value={rp(d.kas)} onClick={() => setDetail({ type: 'kas' })} />
        <KpiRow icon="coins" label="Kas Bebas" sub="Available Free Cash" value={rp(a.kas_bebas)} tone={Number(a.kas_bebas) < 0 ? 'bad' : undefined} onClick={() => setDetail({ type: 'bebas' })} />
        <KpiRow icon="lock" label="Keuntungan Aman Dibagikan" value={rp(a.aman)} onClick={() => setDetail({ type: 'aman' })} />
      </section>

      <section className={styles.card}>
        <h2>Alokasi Dana Bisnis <small>(Saldo Saat Ini)</small></h2>
        {d.fitur || dn.segs.length > 1 ? <div className={styles.alloc}>
          <Donut segs={dn.segs} total={dn.total} onSeg={(s) => s.key !== 'un' && setDetail({ type: 'pot', id: s.key })} />
          <ul className={styles.legend}>
            {dn.segs.map((s) => <li key={s.key}><button onClick={() => (s.key === 'un' ? go('pos') : setDetail({ type: 'pot', id: s.key }))}>
              <i style={{ background: s.color }} /><span>{s.label}</span><b>{rp(s.value)}</b><small>({Math.round(s.pct)}%)</small></button></li>)}
            {(d.pots || []).filter((p) => Number(p.balance) < 0).map((p) => <li key={p.id} className={styles.neg}><button onClick={() => setDetail({ type: 'pot', id: p.id })}>
              <i style={{ background: colorOf(p) }} /><span>{p.name}</span><b>{rp(p.balance)}</b><small>minus</small></button></li>)}
          </ul>
        </div> : <EmptyHint text="Belum ada pos dana. Seluruh kas masih Belum dialokasikan." action={d.fitur ? ['Buat pos dana', () => go('pos')] : null} />}
        {Number(d.belum_dialokasikan) < 0 && <p className={styles.warn}>Total pos melebihi kas nyata {rp(-d.belum_dialokasikan)}.</p>}
      </section>

      <section className={styles.card}>
        <h2>Target Dana {targets.length > 0 && <button className={styles.more} onClick={() => go('target')}>Lihat Semua <NavIcon name="next" size={13} /></button>}</h2>
        {targets.length ? <ul className={styles.targets}>{targets.map(({ p, t }) => <li key={p.id}><button onClick={() => setDetail({ type: 'pot', id: p.id })}>
          <span className={styles.ico} style={{ '--c': colorOf(p) }}><NavIcon name={(ROLES[p.role] || ROLES.lainnya).icon} /></span>
          <div><b>{p.name}</b><small>{rp(t.bal)} / {rp(t.target)}</small><progress max="100" value={t.pct} style={{ '--bar': colorOf(p) }} /></div>
          <strong>{Math.round(t.pct)}%</strong></button></li>)}</ul>
          : <EmptyHint text="Belum ada target dana." action={d.fitur ? ['Atur target', () => go('target')] : null} />}
      </section>

      <section className={styles.card}>
        <h2>Pengaturan Alokasi Laba {d.fitur && <button className={styles.btnSm} onClick={() => go('aturan')}><NavIcon name="/pengaturan" size={15} /> Ubah Aturan</button>}</h2>
        <p className={styles.sub}>Laba bersih {bulan(lastYm)}: <b className={styles.green}>{rp(ruleBase)}</b></p>
        {rules.length ? <>
          <ul className={styles.rules}>{rules.map((r) => { const p = (d.pots || []).find((x) => x.id === r.pot_id); return <li key={r.pot_id}>
            <i style={{ background: colorOf(p) }} /><span>{p?.name || 'Pos diarsipkan'}</span><em>{angka(r.pct)}%</em><b>{rp(Math.floor(Math.max(ruleBase, 0) * r.pct / 100))}</b></li>; })}</ul>
          <div className={styles.total}><span>Total Alokasi</span><em>{angka(rules.reduce((t, r) => t + Number(r.pct), 0))}%</em></div>
          <p className={styles.note}>Usulan dari aturan. {d.alokasi_bulan_lalu ? `Sudah dialokasikan ${rp(d.alokasi_bulan_lalu.total)}.` : 'Belum dialokasikan.'} Nominal nyata dibatasi kas yang belum dialokasikan.</p>
        </> : <EmptyHint text="Aturan alokasi belum diatur." action={d.fitur ? ['Atur aturan', () => go('aturan')] : null} />}
      </section>

      <section className={styles.card}>
        <h2>Kas Bebas & Rekomendasi</h2>
        <ul className={styles.calc}>{lines.map((l) => <li key={l.key}><button onClick={() => setDetail({ type: l.key === 'kas' ? 'kas' : l.key === 'kewajiban' ? 'kewajiban' : 'bebas' })}>
          <span>{l.sign < 0 ? '—' : <NavIcon name="wallet" size={15} />}</span><em>{l.label}</em><b className={l.sign < 0 && l.value > 0 ? styles.red : undefined}>{l.sign < 0 ? '− ' : ''}{rp(l.value)}</b></button></li>)}</ul>
        <button className={styles.free + (Number(a.kas_bebas) < 0 ? ' ' + styles.freeNeg : '')} onClick={() => setDetail({ type: 'bebas' })}><span>Kas Bebas yang aman dialokasikan</span><strong>{rp(a.kas_bebas)}</strong></button>
      </section>

      <section className={styles.card}>
        <h2><NavIcon name="info" /> Rekomendasi Sistem</h2>
        {recs.length ? <ul className={styles.recs}>{recs.slice(0, 4).map((r) => <li key={r.key} data-tone={r.tone}>
          {r.href ? <Link href={r.href}><RecBody r={r} /></Link> : <button onClick={() => go(r.tab)}><RecBody r={r} /></button>}</li>)}</ul>
          : <p className="muted small">Tidak ada catatan. Semua pos dan kewajiban dalam batas aman.</p>}
      </section>

      <section className={styles.card + ' ' + styles.wide}>
        <h2>Penggunaan Dana Terbaru <button className={styles.more} onClick={() => go('riwayat')}>Lihat Riwayat <NavIcon name="next" size={13} /></button></h2>
        {uses.length ? <div className={styles.tableWrap}><table className={styles.table}>
          <thead><tr><th>Tanggal</th><th>Deskripsi</th><th>Sumber Dana</th><th className={styles.r}>Nominal</th><th>Dampak</th></tr></thead>
          <tbody>{uses.map((x) => <tr key={x.id} onClick={() => setDetail({ type: 'move', move: x })}>
            <td>{tgl(x.date)}</td><td>{x.descr || x.note || MOVE[x.kind]?.label}</td>
            <td>{x.kind === 'alokasi' ? 'Alokasi Laba → ' + potName(d.pots || [], x.to_pot) : x.kind === 'isi' ? 'Kas → ' + potName(d.pots || [], x.to_pot) : potName(d.pots || [], x.from_pot)}{x.kind === 'transfer' ? ' → ' + potName(d.pots || [], x.to_pot) : ''}</td>
            <td className={styles.r}>{rp(x.amount)}</td>
            <td>{x.kind === 'pakai' ? (x.src_ok ? <span className={styles.impact}>{x.impact}</span> : <span className="chip void">Sumber dihapus</span>) : <span className={styles.impact}>{x.kind === 'transfer' ? '↔ Antarpos dana' : 'Label pos · tanpa jurnal'}</span>}</td></tr>)}</tbody>
        </table></div> : <EmptyHint text="Belum ada penggunaan dana yang ditandai." action={d.fitur ? ['Tandai transaksi', () => go('riwayat')] : null} />}
      </section>

      <section className={styles.card + ' ' + styles.half}>
        <h2>Perkembangan Saldo Dana
          <select className={styles.sel} value={range} onChange={(e) => setRange(+e.target.value)} aria-label="Rentang"><option value={3}>3 Bulan Terakhir</option><option value={6}>6 Bulan</option><option value={12}>12 Bulan</option></select></h2>
        <LineChart points={series} onPoint={(p) => setDetail({ type: 'kas', month: p.month })} />
        <p className={styles.note}>Saldo kas & bank akhir bulan dari jurnal. Ketuk titik untuk melihat mutasinya.</p>
      </section>
    </div>
  );
}

function KpiRow({ icon, label, sub, value, onClick, tone }) {
  return <button className={styles.kpi} onClick={onClick}><span className={styles.ico}><NavIcon name={icon} /></span>
    <em>{label}{sub && <small> ({sub})</small>}</em><b className={tone === 'bad' ? styles.red : undefined}>{value}</b></button>;
}
function RecBody({ r }) {
  return <><span className={styles.ico}><NavIcon name={r.icon} /></span><div><b>{r.title}</b><small>{r.text}</small></div><NavIcon name="next" size={15} /></>;
}

// ---------- Drill-down ----------
function Detail({ kos, kosId, d, ym, detail, onClose, go, setDetail }) {
  const retail = kos.business_type === 'retail';
  const from = ym + '-01'; const to = ym === thisMonth() ? today() : monthEnd(ym);
  const a = d.aman || {};
  if (detail.type === 'kas') {
    const mo = detail.month || ym; const f = mo + '-01'; const t = mo === thisMonth() ? today() : monthEnd(mo);
    const row = (d.series || []).find((x) => x.month === f);
    return <DetailSheet title="Saldo Kas & Bank" value={rp(row ? row.cash : d.kas)} sub={row ? `Akhir ${bulan(mo)}` : 'Hari ini'} period={`${tgl(f)} – ${tgl(t)}`} onClose={onClose}
      formula="Saldo akun Kas + Bank di Pembukuan (semua jurnal sampai tanggal itu). Pos dana tidak mengubah angka ini."
      rows={[['Saldo awal bulan', rp(mo === ym ? d.kas_bulan_lalu : null)], ['Saldo hari ini', rp(d.kas)]].filter((r) => mo === ym || r[0] !== 'Saldo awal bulan')}
      links={[['/pembukuan?tab=buku', 'Buka Pembukuan'], ['/kas', 'Buka Kas']]}>
      <h3 className={styles.sh}>Mutasi kas & bank</h3><JournalLines kosId={kosId} from={f} to={t} kinds={['kas']} retail={retail} />
    </DetailSheet>;
  }
  if (detail.type === 'laba') return <DetailSheet title="Laba Bersih" value={rp(d.laba)} sub={bulan(ym)} period={`${tgl(from)} – ${tgl(to)}`} onClose={onClose}
    formula="Σ pendapatan − Σ beban di jurnal pada periode ini (sama dengan Pembukuan & Analisis Bisnis)."
    rows={[['Bulan lalu', rp(d.laba_bulan_lalu)], ['Laba kumulatif sampai hari ini', rp(d.laba_kumulatif)], ['Prive kumulatif', rp(d.prive_kumulatif)]]}
    links={[['/analisis?m=keuangan', 'Laporan laba rugi'], ['/pembukuan?tab=laporan', 'Pembukuan']]}>
    <h3 className={styles.sh}>Baris jurnal sumber</h3><JournalLines kosId={kosId} from={from} to={to} kinds={['pendapatan', 'hpp', 'biaya']} retail={retail} />
  </DetailSheet>;
  if (detail.type === 'bebas' || detail.type === 'aman') return <DetailSheet title={detail.type === 'aman' ? 'Keuntungan Aman Dibagikan' : 'Kas Bebas (Available Free Cash)'}
    value={rp(detail.type === 'aman' ? a.aman : a.kas_bebas)} sub="Per hari ini" onClose={onClose}
    formula={detail.type === 'aman'
      ? 'Yang lebih kecil antara Kas Bebas dan laba yang belum diambil (laba kumulatif − prive kumulatif). Tidak pernah negatif. Dipakai sebagai batas aman Pengambilan Pemilik.'
      : 'Saldo kas & bank − cadangan modal kerja − kewajiban jatuh tempo 30 hari − biaya operasional 30 hari − dana terproteksi lain − batas minimum kas. Setiap cadangan memakai yang lebih besar antara saldo pos dan kebutuhan dari data, agar tidak dihitung dua kali.'}
    rows={[...freeCashLines(a).map((l) => [l.label, (l.sign < 0 ? '− ' : '') + rp(l.value), l.note]), ['Kas Bebas', rp(a.kas_bebas)],
      detail.type === 'aman' && ['Laba belum diambil', rp(a.laba_tersedia), `Laba kumulatif ${rp(d.laba_kumulatif)} − prive ${rp(d.prive_kumulatif)}`],
      detail.type === 'aman' && ['Keuntungan Aman Dibagikan', rp(a.aman)]]}
    links={[['/dana?m=proteksi', 'Cadangan & Proteksi'], ['/dana?m=pemilik', 'Pengambilan Pemilik']]}>
    <p className={styles.note}>Rata-rata dihitung dari {angka(d.rata?.bulan_data || 0)} bulan penuh terakhir yang bertransaksi (maks. 3).</p>
  </DetailSheet>;
  if (detail.type === 'kewajiban') { const o = d.kewajiban || {};
    return <DetailSheet title="Kewajiban Jatuh Tempo 30 Hari" value={rp(Number(o.utang_usaha) + Number(o.pinjaman) + Number(o.pajak))} onClose={onClose}
      formula="Utang supplier yang terbuka dengan jatuh tempo ≤ 30 hari (atau tanpa tempo) + cicilan/pelunasan pinjaman 30 hari + PPh final terutang + PPN keluaran bersih."
      rows={[['Utang supplier', rp(o.utang_usaha)], ['Pinjaman', rp(o.pinjaman)], ['Pajak (PPh + PPN)', rp(o.pajak), `PPh ${rp(o.pph)} · PPN ${rp(o.ppn)}`]]}
      links={[['/kas?tab=utang', 'Utang supplier'], ['/analisis?m=pajak', 'Pajak'], [kos.business_type === 'properti' ? '/pengeluaran?tab=pinjaman' : '/kas?tab=pinjaman', 'Pinjaman']]}>
      {(o.supplier || []).length > 0 && <><h3 className={styles.sh}>Utang supplier</h3><ul className={styles.list}>{o.supplier.map((x, i) => <li key={i}>
        <div><b>{x.contact || 'Supplier'} · {x.number || ''}</b><small>{x.due ? `Jatuh tempo ${tgl(x.due)}` : 'Tanpa jatuh tempo'}{x.lewat ? ' · lewat' : ''}</small></div><b>{rp(x.amount)}</b></li>)}</ul></>}
      {(o.loans || []).length > 0 && <><h3 className={styles.sh}>Pinjaman</h3><ul className={styles.list}>{o.loans.map((x) => <li key={x.id}>
        <div><b>{x.lender}</b><small>Sisa pokok {rp(x.sisa)}{x.due ? ` · jatuh tempo ${tgl(x.due)}` : ''}</small></div><b>{rp(x.amount)}</b></li>)}</ul></>}
    </DetailSheet>; }
  if (detail.type === 'pot') return <PotSheet {...{ kosId, d, go, setDetail }} potId={detail.id} onClose={onClose} />;
  if (detail.type === 'move') { const x = detail.move;
    return <Sheet title={MOVE[x.kind]?.label || 'Gerak dana'} onClose={onClose}>
      <dl className={styles.kv}>
        <div><dt>Tanggal</dt><dd>{tgl(x.date)}</dd></div><div><dt>Nominal</dt><dd>{rp(x.amount)}{x.eff != null && Number(x.eff) !== Number(x.amount) ? ` (dihitung ${rp(x.eff)})` : ''}</dd></div>
        {x.from_pot && <div><dt>Dari</dt><dd>{potName(d.pots || [], x.from_pot)}</dd></div>}
        <div><dt>Ke</dt><dd>{x.kind === 'pakai' ? (x.impact || 'Keluar') : potName(d.pots || [], x.to_pot)}</dd></div>
        {x.source_type && <div><dt>Transaksi</dt><dd>{SOURCE[x.source_type]} · {x.descr || '—'}{x.src_ok === false ? ' (dihapus/batal)' : ''}</dd></div>}
        {x.note && <div><dt>Catatan</dt><dd>{x.note}</dd></div>}
      </dl>
      <p className={styles.note}>Gerak dana hanya memindahkan label pos. Jurnal & saldo kas berasal dari transaksi aslinya.</p>
    </Sheet>; }
  return null;
}
