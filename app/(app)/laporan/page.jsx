'use client';
import { useSearchParams } from 'next/navigation';
import PageHelp from '@/components/PageHelp';
import { Suspense, useState } from 'react';
import { useData } from '@/lib/useData';
import { Loading, Tile, toast } from '@/components/ui';
import Locked from '@/components/Locked';
import { useKos } from '@/components/KosProvider';
import { hasFeature } from '@/lib/plan';
import { reportMonth, rp, tgl, thisMonth, bulan, addMonthsYm, BLN, METHOD, ENTRY, errMsg } from '@/lib/format';
import { CompareBars, BarList } from '@/components/Charts';
import { useKuotaEkspor } from '@/lib/ekspor';

import { makeXlsx } from '@/lib/xlsx';
import { download } from '@/lib/zip';

const metrics = [
  ['Pendapatan sewa', 'sewa'], ['Pendapatan tambahan', 'tambahan'], ['Pendapatan lain', 'lain'],
  ['Potongan deposit', 'depCut'], ['DP booking hangus', 'bkForfeit'], ['Total pendapatan', 'income'],
  ['Biaya operasional', 'ops'], ['Laba operasional', 'laba'], ['Belanja modal', 'modal'],
  ['Non-operasional', 'non'], ['Prive', 'prive'], ['Setoran modal', 'modalIn'], ['Pinjaman diterima', 'loanIn'],
  ['Bayar pokok pinjaman', 'loanOut'], ['Beban bunga pinjaman', 'bunga'], ['Setor pajak (PPh)', 'pajak'],
  ['Deposit diterima', 'depIn'], ['Deposit dikembalikan', 'depOut'], ['Pembayaran dari deposit', 'depPaid'],
  ['DP booking diterima', 'bkIn'], ['DP booking dikembalikan', 'bkRefund'], ['Arus kas bersih', 'kas'],
  ['Total ditagihkan', 'billed'],
];
const totals = metrics.flatMap(([, key], index) => ['income', 'laba', 'kas'].includes(key) ? [index] : []);

// Laporan berbasis kas: pendapatan = pembayaran terverifikasi pada bulan diterima,
// biaya = pengeluaran pada bulan dicatat.
export default function Laporan() {
  return <Suspense fallback={<Loading />}><LaporanPeriode /></Suspense>;
}

function LaporanPeriode() {
  const initialMonth = reportMonth(useSearchParams().get('bulan'));
  return <LaporanProperti key={initialMonth} initialMonth={initialMonth} />;
}

function LaporanProperti({ initialMonth }) {
  const d = useData();
  const { kos } = useKos();
  const full = hasFeature(kos, 'laporan_lengkap');
  const [ym, setYm] = useState(initialMonth);
  const [exporting, setExporting] = useState(false);
  const ek = useKuotaEkspor(full ? kos?.id : null);
  if (!d.ready) return d.err ? <div className="notice bad">{d.err}</div> : <Loading />;

  const calc = (m) => {
    const pays = d.payments.filter((p) => p.status === 'terverifikasi' && p.paid_at.startsWith(m));
    // deposit: bukan pendapatan saat diterima; potongan untuk tagihan/kerusakan = pendapatan tanpa uang masuk baru
    const dep = (d.deposits || []).filter((x) => x.status === 'aktif' && x.date.startsWith(m));
    const depIn = dep.filter((x) => x.kind === 'terima' && !x.booking_id).reduce((s, x) => s + x.amount, 0); // dari DP booking: uangnya sudah masuk saat booking
    const depOut = dep.filter((x) => x.kind === 'kembali').reduce((s, x) => s + x.amount, 0);
    const depCut = dep.filter((x) => x.kind === 'potong' && !x.payment_id).reduce((s, x) => s + x.amount, 0);
    const depPaid = pays.filter((p) => p.method === 'deposit').reduce((s, p) => s + p.amount, 0);
    // booking: DP = uang masuk (titipan), pengembalian = uang keluar, DP hangus = pendapatan lain tanpa uang masuk baru
    const bks = d.bookings || [];
    const bkIn = bks.filter((b) => b.dp_amount > 0 && (b.dp_date || '').startsWith(m)).reduce((s, b) => s + b.dp_amount, 0);
    const bkRefund = bks.filter((b) => b.status === 'batal' && (b.closed_date || '').startsWith(m)).reduce((s, b) => s + b.refund_amount, 0);
    const bkForfeit = bks.filter((b) => b.status === 'batal' && (b.closed_date || '').startsWith(m)).reduce((s, b) => s + b.forfeit_amount, 0);
    let sewa = 0, tambahan = 0;
    for (const p of pays) { const i = d.invById.get(p.invoice_id); if (i?.kind === 'tambahan') tambahan += p.amount; else sewa += p.amount; }
    const ex = d.expenses.filter((x) => x.date.startsWith(m));
    const sum = (k) => ex.filter((x) => x.kind === k).reduce((s, x) => s + x.amount, 0);
    const ops = sum('operasional'), modal = sum('modal'), non = sum('non_operasional');
    const billed = d.invoices.filter((i) => i.status !== 'batal' && i.due_date.startsWith(m)).reduce((s, i) => s + i.amount, 0);
    const en = (k) => d.entries.filter((x) => x.kind === k && x.date.startsWith(m)).reduce((s, x) => s + x.amount, 0);
    const lain = en('pendapatan_lain'), prive = en('prive'), modalIn = en('setoran_modal'), loanIn = en('pinjaman_masuk');
    // bayar pinjaman = pokok (bukan biaya) + bunga (beban, dicatat di Pengeluaran › Pinjaman)
    const pajak = en('bayar_pajak'); // setoran PPh (dicatat di Analisis Bisnis › Pajak) — uang keluar, bukan biaya operasional
    const loanRows = d.entries.filter((x) => x.kind === 'bayar_pinjaman' && x.date.startsWith(m));
    const bunga = loanRows.reduce((s, x) => s + Number(x.interest || 0), 0), loanOut = loanRows.reduce((s, x) => s + x.amount, 0) - bunga;
    const income = sewa + tambahan + lain + depCut + bkForfeit;
    const laba = income - ops;
    return { sewa, tambahan, lain, depCut, depIn, depOut, depPaid, bkIn, bkRefund, bkForfeit, income, ops, modal, non, laba, prive, modalIn, loanIn, loanOut, bunga, pajak,
      kas: laba - bunga - pajak - modal - non - prive + modalIn + loanIn - loanOut - depPaid - depCut + depIn - depOut + bkIn - bkRefund - bkForfeit, billed };
  };
  const r = calc(ym);
  const months = Array.from({ length: 6 }, (_, k) => addMonthsYm(ym, k - 5));
  const rows = months.map((m) => [m, calc(m)]);
  // per kamar: diterima bulan ini (sewa & tambahan) dan sisa belum dibayar saat ini
  const perRoomMap = new Map(d.rooms.map((x) => [x.id, { code: x.code, sewa: 0, tambahan: 0, sisa: 0, tenant: d.activeByRoom.get(x.id) }]));
  for (const p of d.payments) if (p.status === 'terverifikasi' && p.paid_at.startsWith(ym)) { const i = d.invById.get(p.invoice_id); const x = i && perRoomMap.get(i.room_id); if (x) x[i.kind === 'tambahan' ? 'tambahan' : 'sewa'] += p.amount; }
  for (const i of d.invoices) if (i.status !== 'batal' && i.outstanding > 0) { const x = perRoomMap.get(i.room_id); if (x) x.sisa += i.outstanding; }
  const perRoom = [...perRoomMap.values()].sort((a, b) => a.code.localeCompare(b.code, 'id', { numeric: true }));
  const detail = (periods) => ({
    name: 'Rincian keuangan', cols: ['Dalam rupiah', ...periods.map(([m]) => bulan(m))],
    types: ['t', ...periods.map(() => 'r')],
    rows: metrics.map(([label, key]) => [label, ...periods.map(([, values]) => values[key])]),
    totalRows: totals,
  });
  const prev = calc(addMonthsYm(ym, -1));
  const recap = {
    name: 'Ringkasan kinerja', cols: ['Metrik', 'Periode ini', 'Bulan lalu', 'Perubahan'],
    types: ['t', 'r', 'r', 'r'],
    rows: [['Pendapatan', 'income'], ['Laba operasional', 'laba'], ['Arus kas bersih', 'kas']]
      .map(([label, key]) => [label, r[key], prev[key], r[key] - prev[key]]),
    totalRows: [1, 2],
  };
  const exportReport = () => {
    const periods = Array.from({ length: 12 }, (_, k) => addMonthsYm(ym, k - 11)).map((m) => [m, calc(m)]);
    const info = { name: 'Informasi laporan', cols: ['Keterangan', 'Nilai'], types: ['t', 't'],
      rows: [['Bisnis', kos.name], ['Periode', bulan(periods[0][0]) + ' – ' + bulan(ym)], ['Mata uang', 'IDR'], ['Basis', 'Penerimaan dan pengeluaran tercatat']] };
    download(makeXlsx([info, recap, detail(periods)]), `laporan-properti-${ym}.xlsx`);
  };
  const exportPdf = async () => {
    setExporting(true);
    try {
      const { makePdf } = await import('@/lib/pdfExport');
      const file = await makePdf({
        title: 'Laporan Keuangan Properti', business: kos.name,
        subtitle: `${bulan(ym)} · Pembanding ${bulan(addMonthsYm(ym, -1))} · IDR`,
        exported_at: new Date().toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' }),
        sheets: [recap, detail(rows), {
          name: 'Pendapatan per kamar dan sisa tagihan saat ini',
          cols: ['Kamar', 'Sewa', 'Tambahan', 'Sisa tagihan'], types: ['t', 'r', 'r', 'r'],
          rows: perRoom.map((room) => [room.code, room.sewa, room.tambahan, room.sisa]),
        }],
        note: 'Pendapatan mengikuti penerimaan terverifikasi dan pendapatan lain yang tercatat. Arus kas mengeluarkan pengakuan pendapatan yang tidak menghasilkan kas baru.',
      });
      await ek.jalankan('laporan_properti_pdf', () => download(file, `laporan-properti-${ym}.pdf`));
    } catch (error) { toast(errMsg(error)); }
    finally { setExporting(false); }
  };
  const exportTx = () => {
    const rows = [['Tanggal', 'Jenis', 'Keterangan', 'Kamar', 'Penghuni', 'Metode', 'Masuk', 'Keluar']];
    for (const p of d.payments) if (p.status === 'terverifikasi' && p.paid_at.startsWith(ym)) { const i = d.invById.get(p.invoice_id); rows.push([p.paid_at, 'Pembayaran', i?.kind === 'tambahan' ? (i.description || 'Tagihan tambahan') : 'Sewa', i ? d.roomCode(i.room_id) : '', i ? d.occName(i.occupant_id) : '', METHOD[p.method], p.method === 'deposit' ? '' : p.amount, '']); }
    for (const x of d.expenses) if (x.date.startsWith(ym)) rows.push([x.date, 'Pengeluaran', x.description || d.catById.get(x.category_id)?.name || '', '', '', '', '', x.amount]);
    for (const x of d.deposits || []) if (x.status === 'aktif' && x.date.startsWith(ym)) rows.push([x.date, x.kind === 'terima' ? (x.booking_id ? 'Deposit dari DP booking (bukan uang masuk baru)' : 'Deposit diterima') : x.kind === 'kembali' ? 'Deposit dikembalikan' : 'Deposit dipotong', x.reason || '', d.roomCode(d.leases.find((l) => l.id === x.lease_id)?.room_id), d.occName(x.occupant_id), x.account || '', x.kind === 'terima' && !x.booking_id ? x.amount : '', x.kind === 'kembali' ? x.amount : '']);
    for (const b of d.bookings || []) {
      if (b.dp_amount > 0 && (b.dp_date || '').startsWith(ym)) rows.push([b.dp_date, 'DP booking diterima', b.number, d.roomCode(b.room_id), b.name, b.dp_account, b.dp_amount, '']);
      if (b.status === 'batal' && b.refund_amount > 0 && (b.closed_date || '').startsWith(ym)) rows.push([b.closed_date, 'DP booking dikembalikan', b.number, d.roomCode(b.room_id), b.name, b.refund_account, '', b.refund_amount]);
    }
    for (const x of d.entries) if (x.date.startsWith(ym)) { const [l, , dir] = ENTRY[x.kind] || [x.kind]; rows.push([x.date, l, x.description || '', '', '', '', dir === 'in' ? x.amount : '', dir === 'out' ? x.amount : '']); }
    rows.sort((a, b) => (a[0] === 'Tanggal' ? -1 : b[0] === 'Tanggal' ? 1 : a[0].localeCompare(b[0])));
    download(makeXlsx([{ name: 'Transaksi', cols: rows[0], types: ['d', 't', 't', 't', 't', 't', 'r', 'r'],
      rows: rows.slice(1) }]), `transaksi-properti-${ym}.xlsx`);
  };
  const margin = r.income > 0 ? Math.round((r.laba / r.income) * 100) : 0;
  const collect = r.billed > 0 ? Math.round((r.income / r.billed) * 100) : 0;

  return (
    <div className="stack">
      <div className="row between">
        <button className="sm" onClick={() => setYm(addMonthsYm(ym, -1))} aria-label="Bulan sebelumnya">‹</button>
        <div className="row" style={{ justifyContent: 'center' }}><h2>Laporan {bulan(ym)}</h2><PageHelp page="laporan" /></div>
        <button className="sm" onClick={() => setYm(addMonthsYm(ym, 1))} disabled={ym >= thisMonth()} aria-label="Bulan berikutnya">›</button>
      </div>
      <div id="penerimaan" className="grid" style={{ scrollMarginTop: 90 }}>
        <Tile tone="hero" label="Laba operasional" value={rp(r.laba)} sub={`Margin ${margin}%`} />
        <Tile label="Pendapatan" value={rp(r.income)} sub={`Tertagih ${collect}% dari tagihan bulan ini`} />
        <Tile label="Biaya operasional" value={rp(r.ops)} />
        <Tile label="Arus kas bersih" value={rp(r.kas)} sub="Setelah modal, prive & lainnya" />
      </div>
      <section className="panel"><h3>Laba rugi</h3>
        <table><tbody>
          <tr><td>Pendapatan sewa</td><td className="n">{rp(r.sewa)}</td></tr>
          <tr><td>Pendapatan tagihan tambahan</td><td className="n">{rp(r.tambahan)}</td></tr>
          {r.lain > 0 && <tr><td>Pendapatan lain</td><td className="n">{rp(r.lain)}</td></tr>}
          {r.depCut > 0 && <tr><td>Potongan deposit (ganti rugi)</td><td className="n">{rp(r.depCut)}</td></tr>}
          {r.bkForfeit > 0 && <tr><td>DP booking hangus</td><td className="n">{rp(r.bkForfeit)}</td></tr>}
          <tr><td><b>Total pendapatan</b></td><td className="n"><b>{rp(r.income)}</b></td></tr>
          <tr><td>Biaya operasional</td><td className="n">−{rp(r.ops)}</td></tr>
          <tr className="total"><td>Laba operasional</td><td className="n">{rp(r.laba)}</td></tr>
          {r.bunga > 0 && <tr><td>Beban bunga pinjaman</td><td className="n">−{rp(r.bunga)}</td></tr>}
          {r.pajak > 0 && <tr><td className="muted">Setor pajak (PPh)</td><td className="n muted">−{rp(r.pajak)}</td></tr>}
          <tr><td className="muted">Belanja modal / renovasi</td><td className="n muted">−{rp(r.modal)}</td></tr>
          <tr><td className="muted">Pengeluaran non-operasional</td><td className="n muted">−{rp(r.non)}</td></tr>
          <tr><td className="muted">Diambil pemilik (prive, bukan biaya)</td><td className="n muted">−{rp(r.prive)}</td></tr>
          {r.modalIn > 0 && <tr><td className="muted">Setoran modal pemilik</td><td className="n muted">+{rp(r.modalIn)}</td></tr>}
          {(r.loanIn > 0 || r.loanOut > 0) && <tr><td className="muted">Pinjaman (diterima − pokok dibayar)</td><td className="n muted">{rp(r.loanIn - r.loanOut)}</td></tr>}
          {r.depIn > 0 && <tr><td className="muted">Deposit diterima (titipan, bukan pendapatan)</td><td className="n muted">+{rp(r.depIn)}</td></tr>}
          {r.depOut > 0 && <tr><td className="muted">Deposit dikembalikan</td><td className="n muted">−{rp(r.depOut)}</td></tr>}
          {r.bkIn > 0 && <tr><td className="muted">DP booking diterima (titipan)</td><td className="n muted">+{rp(r.bkIn)}</td></tr>}
          {r.bkRefund > 0 && <tr><td className="muted">DP booking dikembalikan</td><td className="n muted">−{rp(r.bkRefund)}</td></tr>}
          {r.depPaid + r.depCut + r.bkForfeit > 0 && <tr><td className="muted">Dari deposit/DP (tidak ada uang masuk baru)</td><td className="n muted">−{rp(r.depPaid + r.depCut + r.bkForfeit)}</td></tr>}
          <tr className="total"><td>Arus kas bersih</td><td className="n">{rp(r.kas)}</td></tr>
        </tbody></table>
      </section>
      {r.ops > 0 && <section className="panel"><h3>Biaya operasional per kategori · {bulan(ym)}</h3>
        <BarList items={Object.values(d.expenses.filter((x) => x.kind === 'operasional' && x.date.startsWith(ym)).reduce((g, x) => {
          const k = d.catById.get(x.category_id)?.name || 'Tanpa kategori'; g[k] = g[k] || { label: k, value: 0 }; g[k].value += Number(x.amount) || 0; return g; }, {}))} />
      </section>}
      {full ? (
        <>
        <section className="panel"><h3>6 bulan terakhir</h3>
          <CompareBars title="Pendapatan dan biaya 6 bulan terakhir" a="Pendapatan" b="Biaya operasional"
            data={rows.map(([m, x]) => ({ key: m, label: bulan(m), short: `${BLN[+m.slice(5) - 1]}`, a: x.income, b: x.ops, laba: x.laba }))}
            read={(c) => <> · laba <b style={{ color: c.laba < 0 ? 'var(--bad)' : undefined }}>{rp(c.laba)}</b></>} />
          <div style={{ overflowX: 'auto' }}><table>
            <thead><tr><th>Bulan</th><th className="n">Pendapatan</th><th className="n">Biaya</th><th className="n">Laba</th></tr></thead>
            <tbody>{rows.map(([m, x]) => (
              <tr key={m}><td>{BLN[+m.slice(5) - 1]} {m.slice(2, 4)}</td><td className="n">{rp(x.income)}</td><td className="n">{rp(x.ops)}</td><td className="n" style={{ color: x.laba < 0 ? 'var(--bad)' : undefined }}>{rp(x.laba)}</td></tr>
            ))}</tbody>
          </table></div>
          <p className="small muted" style={{ margin: 0 }}>Dihitung berbasis kas: pendapatan dicatat saat uang diterima, biaya saat dikeluarkan.</p>
        </section>
          <section className="panel"><h3>Pendapatan per kamar · {bulan(ym)}</h3>
            <div style={{ overflowX: 'auto' }}><table>
              <thead><tr><th>Kamar</th><th className="n">Sewa</th><th className="n">Tambahan</th><th className="n">Sisa</th></tr></thead>
              <tbody>{perRoom.map((x) => <tr key={x.code}><td>{x.code}{x.tenant ? '' : <span className="muted"> · kosong</span>}</td><td className="n">{rp(x.sewa)}</td><td className="n">{rp(x.tambahan)}</td><td className="n" style={{ color: x.sisa > 0 ? 'var(--bad)' : undefined }}>{rp(x.sisa)}</td></tr>)}</tbody>
              <tfoot><tr className="total"><td>Total</td><td className="n">{rp(perRoom.reduce((s, x) => s + x.sewa, 0))}</td><td className="n">{rp(perRoom.reduce((s, x) => s + x.tambahan, 0))}</td><td className="n">{rp(perRoom.reduce((s, x) => s + x.sisa, 0))}</td></tr></tfoot>
            </table></div>
            <p className="small muted" style={{ margin: 0 }}>Tambahan = listrik/air dari Meteran dan tagihan tambahan lain. Sisa = semua tagihan kamar itu yang belum dibayar saat ini.</p>
          </section>
          <section className="panel noprint"><h3>Ekspor</h3>
            <p className="small muted" style={{ margin: 0 }}>File CSV bisa dibuka langsung di Excel atau Google Sheets.</p>
            <div className="row">
              <button disabled={ek.habis || ek.sibuk || exporting} onClick={() => ek.jalankan('laporan_12_bulan', exportReport)}>⬇ Laporan 12 bulan (Excel)</button>
              <button disabled={ek.habis || ek.sibuk || exporting} onClick={() => ek.jalankan('transaksi_bulan', exportTx)}>⬇ Transaksi {bulan(ym)} (Excel)</button>
              <button disabled={ek.habis || ek.sibuk || exporting} onClick={exportPdf}>{exporting ? 'Menyiapkan PDF…' : 'Unduh laporan PDF'}</button>
            </div>
            {ek.habis ? <span className="small" style={{ color: 'var(--bad)' }}>{ek.q?.message}</span> : ek.info && <span className="small muted">{ek.info}</span>}
          </section>
        </>
      ) : (
        <Locked need="dasar" title="Laporan lengkap, ekspor Excel & PDF" text="Lihat tren 6 bulan, pendapatan per kamar, dan unduh laporan untuk pembukuan mulai Paket Dasar." />
      )}
    </div>
  );
}
