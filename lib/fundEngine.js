// Manajemen Dana Bisnis — rumus tampilan, rekomendasi (rule engine), target, dan proyeksi. SATU-SATUNYA tempat aturan ini.
// Angka mentah dari RPC fund_overview (= fund_core). Kas Bebas & Keuntungan Aman Dibagikan dihitung SERVER (fund_safe_from);
// file ini hanya menyusun rinciannya untuk layar agar sama persis dengan server.
// Pos dana = label di atas saldo Kas+Bank jurnal: alokasi & transfer tidak membuat jurnal/kas; pemakaian = tanda pada transaksi lama.

export const ROLES = {
  modal_kerja: { label: 'Modal Kerja', color: '#15803D', icon: 'coins', hint: 'Kulakan / persediaan dan biaya langsung' },
  operasional: { label: 'Operasional', color: '#2563EB', icon: '/operasional', hint: 'Biaya rutin: gaji, listrik, sewa' },
  darurat: { label: 'Dana Darurat', color: '#D97706', icon: 'lock', hint: 'Cadangan untuk keadaan mendesak' },
  pengembangan: { label: 'Pengembangan Bisnis', color: '#7C3AED', icon: 'trophy', hint: 'Renovasi, cabang, pemasaran' },
  investasi: { label: 'Investasi Aset', color: '#0D9488', icon: '/aset', hint: 'Pembelian aset tetap' },
  kewajiban: { label: 'Utang & Pajak', color: '#EA580C', icon: 'credit', hint: 'Cicilan, utang supplier, pajak' },
  pemilik: { label: 'Dana Pemilik', color: '#64748B', icon: '/akun', hint: 'Bagian keuntungan pemilik' },
  lainnya: { label: 'Lainnya', color: '#0EA5E9', icon: 'wallet', hint: 'Tujuan lain' },
};
export const ROLE_KEYS = Object.keys(ROLES);
export const UNALLOC_COLOR = '#CBD5E1';

export const MOVE = {
  alokasi: { label: 'Alokasi laba', sign: 1 }, isi: { label: 'Isi dari kas', sign: 1 }, lepas: { label: 'Dilepas ke kas', sign: -1 },
  transfer: { label: 'Transfer antarpos', sign: 0 }, pakai: { label: 'Pemakaian dana', sign: -1 },
};
export const FLAG = {
  melebihi_saldo: 'Melebihi saldo pos', pos_terproteksi: 'Dari pos terproteksi', di_bawah_minimum: 'Saldo di bawah minimum',
  di_atas_batas_aman: 'Di atas batas aman',
};
export const SOURCE = { expense: 'Pengeluaran', purchase: 'Belanja', cash_entry: 'Kas', debt_payment: 'Bayar utang' };
export const SOURCE_HREF = { expense: '/pengeluaran', purchase: '/belanja', cash_entry: '/kas', debt_payment: '/kas?tab=utang' };

export const TABS = [
  ['ringkasan', 'Ringkasan', '/anggaran'], ['alokasi', 'Alokasi Laba', '/laporan'], ['pos', 'Pos Dana', 'wallet'], ['target', 'Target Dana', 'trophy'],
  ['transfer', 'Transfer Antarpos', 'swap'], ['proteksi', 'Cadangan & Proteksi', 'lock'], ['proyeksi', 'Proyeksi Dana', '/analisis'],
  ['pemilik', 'Pengambilan Pemilik', '/akun'], ['riwayat', 'Riwayat Penggunaan', 'clock'], ['aturan', 'Aturan Alokasi', '/pengaturan'],
];

const n = (v) => Number(v || 0);
export const roleOf = (p) => ROLES[p?.role] || ROLES.lainnya;
export const colorOf = (p) => p?.color || roleOf(p).color;
export const potName = (pots, id) => (id ? pots.find((p) => p.id === id)?.name || 'Pos diarsipkan' : 'Belum dialokasikan');

// Rincian Kas Bebas (urutan = tampilan; nilai = dari server d.aman)
export function freeCashLines(a) {
  if (!a) return [];
  return [
    { key: 'kas', label: 'Saldo kas & bank aktual', value: n(a.kas), sign: 1 },
    { key: 'modal_kerja', label: 'Cadangan modal kerja', value: n(a.modal_kerja), sign: -1,
      note: `Yang lebih besar: saldo pos Modal Kerja ${money(a.modal_kerja_pos)} atau rata-rata HPP bulanan ${money(a.modal_kerja_kebutuhan)}` },
    { key: 'kewajiban', label: 'Kewajiban jatuh tempo 30 hari', value: n(a.kewajiban), sign: -1,
      note: `Yang lebih besar: saldo pos Utang & Pajak ${money(a.kewajiban_pos)} atau kewajiban 30 hari ${money(a.kewajiban_kebutuhan)}` },
    { key: 'operasional', label: 'Operasional 30 hari mendatang', value: n(a.operasional), sign: -1,
      note: `Yang lebih besar: saldo pos Operasional ${money(a.operasional_pos)} atau rata-rata beban operasional bulanan ${money(a.operasional_kebutuhan)}` },
    n(a.terproteksi) > 0 && { key: 'terproteksi', label: 'Dana terproteksi lain', value: n(a.terproteksi), sign: -1, note: 'Pos yang ditandai terproteksi (mis. Dana Darurat)' },
    { key: 'min_cash', label: 'Batas minimum kas', value: n(a.min_cash), sign: -1, note: a.min_cash_diatur ? 'Diatur di Cadangan & Proteksi' : 'Belum diatur (dihitung 0)' },
  ].filter(Boolean);
}
const money = (v) => 'Rp ' + new Intl.NumberFormat('id-ID').format(Math.round(n(v)));

// Persen terhadap pembanding; null bila pembanding 0/negatif (tampil "—")
export const pctOf = (v, base) => (n(base) > 0 ? (n(v) * 100) / n(base) : null);
export function growth(cur, prev) {
  if (n(prev) === 0) return null;
  return ((n(cur) - n(prev)) * 100) / Math.abs(n(prev));
}

// Donut: pos (saldo positif) + Belum dialokasikan (bila positif). Total = kas bila semua positif.
export function donut(d) {
  const segs = (d?.pots || []).filter((p) => n(p.balance) > 0).map((p) => ({ key: p.id, label: p.name, value: n(p.balance), color: colorOf(p) }));
  if (n(d?.belum_dialokasikan) > 0) segs.push({ key: 'un', label: 'Belum dialokasikan', value: n(d.belum_dialokasikan), color: UNALLOC_COLOR });
  const total = segs.reduce((t, s) => t + s.value, 0);
  return { total, segs: segs.map((s) => ({ ...s, pct: total > 0 ? (s.value * 100) / total : 0 })) };
}

// Target: progres, sisa, kebutuhan per bulan sampai tanggal target, perkiraan tercapai dari rata-rata alokasi (maks. 3 alokasi terakhir).
export function monthsBetween(fromIso, toIso) {
  const [y1, m1, d1] = fromIso.split('-').map(Number); const [y2, m2, d2] = toIso.split('-').map(Number);
  return (y2 - y1) * 12 + (m2 - m1) + (d2 >= d1 ? 0 : -1) + 1;
}
export function addMonths(iso, k) {
  const [y, m] = iso.split('-').map(Number); const t = new Date(Date.UTC(y, m - 1 + k, 1));
  return t.toISOString().slice(0, 7);
}
export function avgInflow(d, potId) {
  const runs = (d?.runs || []).slice(0, 3);
  if (!runs.length) return null;
  const sum = runs.reduce((t, r) => t + n((r.lines || []).find((l) => l.pot_id === potId)?.amount), 0);
  return sum / runs.length;
}
export function targetInfo(pot, d, today) {
  if (!n(pot.target_amount)) return null;
  const bal = n(pot.balance); const target = n(pot.target_amount); const left = Math.max(target - bal, 0);
  const pct = Math.min((Math.max(bal, 0) * 100) / target, 100);
  let perMonth = null; let late = false;
  if (pot.target_date && left > 0) {
    const months = monthsBetween(today, pot.target_date);
    if (months <= 0) late = true; else perMonth = left / months;
  }
  const avg = avgInflow(d, pot.id);
  const eta = left === 0 ? 'tercapai' : avg && avg > 0 ? addMonths(today, Math.ceil(left / avg)) : null;
  return { target, bal, left, pct, perMonth, late, avg, eta, done: left === 0 };
}

// Rekomendasi berbasis aturan tertulis. Setiap saran membawa angka bukti & tujuan tindakan. tone: bad > warn > info > good.
export function recommendations(d, { today, monthLabel } = {}) {
  if (!d) return [];
  const out = [];
  const a = d.aman || {};
  const pots = d.pots || [];
  const feat = !!d.fitur;
  const obl = d.kewajiban || {};
  const oblTotal = n(obl.utang_usaha) + n(obl.pinjaman) + n(obl.pajak);
  const overdue = (obl.supplier || []).filter((x) => x.lewat);
  if (n(d.belum_dialokasikan) < 0) out.push({ key: 'lebih', tone: 'bad', icon: 'info', title: 'Total pos melebihi kas nyata',
    text: `Pos dana ${money(d.total_pos)} sedangkan kas & bank ${money(d.kas)}. Lepas atau kurangi pos sebesar ${money(-d.belum_dialokasikan)}.`, tab: 'pos' });
  if (n(a.kas_bebas) < 0) out.push({ key: 'kas_kurang', tone: 'bad', icon: 'info', title: 'Kas belum cukup untuk cadangan',
    text: `Kas kurang ${money(-a.kas_bebas)} untuk modal kerja, operasional, dan kewajiban 30 hari. Tunda pengambilan pemilik.`, tab: 'proteksi' });
  if (overdue.length) out.push({ key: 'lewat', tone: 'bad', icon: 'credit', title: 'Ada utang lewat jatuh tempo',
    text: `${overdue.length} dokumen utang supplier lewat tempo, total ${money(overdue.reduce((t, x) => t + n(x.amount), 0))}.`, href: '/kas?tab=utang' });
  for (const p of pots) {
    if (n(p.balance) < 0) out.push({ key: 'minus' + p.id, tone: 'bad', icon: 'wallet', title: `Pos ${p.name} minus`,
      text: `Pemakaian melebihi saldo ${money(-p.balance)}. Isi dari kas atau transfer dari pos lain.`, tab: 'transfer' });
    else if (n(p.min_balance) > 0 && n(p.balance) < n(p.min_balance)) out.push({ key: 'min' + p.id, tone: 'warn', icon: 'lock', title: `Pos ${p.name} di bawah minimum`,
      text: `Saldo ${money(p.balance)} dari minimum ${money(p.min_balance)}.`, tab: 'proteksi' });
  }
  const kw = pots.filter((p) => p.role === 'kewajiban').reduce((t, p) => t + Math.max(n(p.balance), 0), 0);
  if (oblTotal > 0 && kw < oblTotal) out.push({ key: 'kewajiban', tone: 'warn', icon: 'credit', title: 'Siapkan pembayaran kewajiban',
    text: `Kewajiban ${money(oblTotal)} jatuh tempo dalam 30 hari${feat ? `; pos Utang & Pajak baru ${money(kw)}` : ''}.`, tab: feat ? 'transfer' : 'proteksi' });
  const opAvg = n(d.rata?.beban_operasional);
  const darurat = pots.find((p) => p.role === 'darurat');
  if (feat && darurat) {
    const t = targetInfo(darurat, d, today);
    if (t && !t.done) out.push({ key: 'darurat', tone: 'warn', icon: 'lock', title: 'Tingkatkan dana darurat',
      text: `Baru ${Math.round(t.pct)}% dari target ${money(t.target)}.${t.perMonth ? ` Perlu ${money(t.perMonth)}/bulan agar tepat waktu.` : ''}`, tab: 'target' });
    else if (!t && opAvg > 0) out.push({ key: 'darurat_target', tone: 'info', icon: 'lock', title: 'Atur target dana darurat',
      text: `Acuan umum: 3× biaya operasional bulanan = ${money(opAvg * 3)} (rata-rata ${d.rata?.bulan_data || 0} bulan terakhir).`, tab: 'target' });
  }
  if (feat && n(d.laba_bulan_lalu) > 0 && !d.alokasi_bulan_lalu && !(d.mode === 'otomatis')) out.push({ key: 'alokasi', tone: 'info', icon: '/laporan',
    title: `Alokasikan laba ${monthLabel || 'bulan lalu'}`, text: `Laba bersih ${money(d.laba_bulan_lalu)} belum dibagi ke pos dana.`, tab: 'alokasi' });
  if (feat && n(d.belum_ditandai?.jumlah) > 0) out.push({ key: 'tandai', tone: 'info', icon: 'clock', title: 'Tandai sumber dana',
    text: `${d.belum_ditandai.jumlah} uang keluar 60 hari terakhir (${money(d.belum_ditandai.nilai)}) belum ditandai pos.`, tab: 'riwayat' });
  if (feat && !pots.length) out.push({ key: 'buat_pos', tone: 'info', icon: 'wallet', title: 'Buat pos dana', text: 'Mulai dari pos usulan (modal kerja, operasional, darurat, dll.) lalu atur persentasenya.', tab: 'pos' });
  if (d.min_cash == null) out.push({ key: 'min_cash', tone: 'info', icon: 'lock', title: 'Atur batas minimum kas',
    text: 'Saldo terendah yang selalu ingin Anda sisakan. Belum diatur, dihitung 0.', tab: 'proteksi' });
  if (n(a.aman) > 0) out.push({ key: 'aman', tone: 'good', icon: 'done', title: 'Aman mengambil keuntungan',
    text: `Maksimal ${money(a.aman)}${n(d.laba_bulan_lalu) > 0 ? ` (±${Math.round((n(a.aman) * 100) / n(d.laba_bulan_lalu))}% dari laba bersih ${monthLabel || 'bulan lalu'})` : ''}.`, tab: 'pemilik' });
  const rank = { bad: 0, warn: 1, info: 2, good: 3 };
  return out.sort((x, y) => rank[x.tone] - rank[y.tone]);
}

// Proyeksi (PROYEKSI, bukan data): rata-rata bulanan dari jurnal (maks. 3 bulan penuh terakhir), pertumbuhan pendapatan/biaya
// diisi pemilik (bawaan 0), prive per bulan diisi pemilik (bawaan 0). Laba proyeksi dialokasikan dengan aturan yang berlaku.
// Kas proyeksi = kas + laba + penyusutan (bukan uang keluar) − pokok pinjaman − prive. Tidak memodelkan waktu piutang/utang.
export function projection(d, { months = 6, revPct = 0, costPct = 0, prive = 0 } = {}) {
  const r = d?.rata || {};
  const rules = d?.rules || [];
  const pots = d?.pots || [];
  const base = { pend: n(r.pendapatan) + n(r.pendapatan_lain), hpp: n(r.hpp), op: n(r.beban_operasional), dep: n(r.penyusutan),
    lain: n(r.beban_lain) + n(r.bunga) + n(r.pajak), pokok: n(r.pokok_bulanan) };
  let cash = n(d?.kas);
  const bal = Object.fromEntries(pots.map((p) => [p.id, n(p.balance)]));
  const rows = [];
  const reached = {};
  for (let i = 1; i <= months; i++) {
    const g = (pct) => Math.pow(1 + n(pct) / 100, i);
    const pend = base.pend * g(revPct);
    const cost = (base.hpp + base.op + base.lain) * g(costPct) + base.dep;
    const laba = pend - cost;
    cash += laba + base.dep - base.pokok - n(prive);
    const alloc = {};
    if (laba > 0) for (const l of rules) { const a = Math.floor((laba * n(l.pct)) / 100); alloc[l.pot_id] = a; bal[l.pot_id] = (bal[l.pot_id] || 0) + a; }
    const month = addMonths(d.tanggal, i);
    for (const p of pots) if (n(p.target_amount) > 0 && !reached[p.id] && bal[p.id] >= n(p.target_amount)) reached[p.id] = month;
    rows.push({ i, month, pend, cost, laba, cash, alloc, pots: { ...bal } });
  }
  const minCash = rows.reduce((m, x) => Math.min(m, x.cash), Infinity);
  return { rows, reached, base, minCash, data: n(r.bulan_data) };
}
