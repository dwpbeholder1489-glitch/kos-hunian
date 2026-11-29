// Mesin Pencarian Bisnis PRASARA — SATU mesin untuk kotak cari di topbar, halaman /pencarian, dan Modul Bisnis.
// Berbasis aturan (tanpa AI berbayar): normalisasi → frasa & sinonim (lexicon.js) → koreksi salah ketik (jarak edit ke kosakata)
// → periode waktu → maksud (INTENTS) → kata sisa untuk mencari data di server (RPC biz_search).
// Semua tautan disaring pathAllowed (jenis bisnis, peran, modul aktif). Angka TIDAK dihitung di sini — hanya dari server.
import { PHRASES, SYN, STOP, TIME_WORDS, MONTHS } from './lexicon';
import { FEATURES } from './features';
import { pathAllowed, homeOf, isKuliner, isEvent } from '@/lib/business';
import { groupsFor, subOf } from '@/lib/menu';
import { quickFor } from '@/lib/quick';
import { HELP } from '@/lib/help';

// ---------- teks ----------
export const norm = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '')
  .replace(/[^a-z0-9\s\-/.]/g, ' ').replace(/\s+/g, ' ').trim();
const canon = (w) => (Object.prototype.hasOwnProperty.call(SYN, w) ? SYN[w] : w);
function applyPhrases(t) {
  let s = ' ' + t + ' ';
  for (const [p, r] of PHRASES) s = s.split(' ' + p + ' ').join(' ' + r + ' ');
  return s.replace(/\s+/g, ' ').trim();
}
// Kata baku (untuk mencocokkan fitur); satu kata bisa jadi beberapa kata baku ("stok menipis")
export const words = (s) => applyPhrases(norm(s)).split(' ').filter(Boolean).flatMap((w) => canon(w).split(' ')).filter(Boolean);

// Jarak edit Damerau–Levenshtein (dibatasi) — toleransi salah ketik
export function editDistance(a, b, max = 2) {
  if (a === b) return 0;
  if (Math.abs(a.length - b.length) > max) return max + 1;
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    let best = Infinity;
    for (let j = 1; j <= b.length; j++) {
      const c = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + c);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
      best = Math.min(best, d[i][j]);
    }
    if (best > max) return max + 1;
  }
  return d[a.length][b.length];
}
const tol = (w) => (w.length >= 7 ? 2 : w.length >= 4 ? 1 : 0);

// ---------- periode ----------
const p2 = (n) => String(n).padStart(2, '0');
const iso = (d) => d.getUTCFullYear() + '-' + p2(d.getUTCMonth() + 1) + '-' + p2(d.getUTCDate());
const D = (s) => new Date(s + 'T00:00:00Z');
const add = (s, n) => { const d = D(s); d.setUTCDate(d.getUTCDate() + n); return iso(d); };
const monthStart = (s) => s.slice(0, 8) + '01';
const monthEnd = (y, m) => iso(new Date(Date.UTC(y, m, 0)));
const minS = (a, b) => (a < b ? a : b);
const BLN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
const fmtD = (s) => { const [y, m, d] = s.split('-'); return +d + ' ' + BLN[+m - 1].slice(0, 3) + ' ' + y; };
export function periodLabel(p) { return !p ? '' : p.from === p.to ? fmtD(p.from) : fmtD(p.from) + ' – ' + fmtD(p.to); }

// Mengenali periode dari teks (zona waktu bisnis = Asia/Jakarta, today = 'YYYY-MM-DD').
// Pembanding = periode sebelumnya dengan jumlah hari sama (bulan ini 1–29 dibanding bulan lalu 1–29), agar adil.
export function parsePeriod(text, today) {
  const t = ' ' + norm(text).replace(/kemaren/g, 'kemarin').replace(/pekan/g, 'minggu') + ' ';
  const has = (p) => t.includes(' ' + p + ' ');
  let r = null;
  const nDays = t.match(/ (\d{1,3}) hari (terakhir|lalu|belakangan) /);
  const nMonths = t.match(/ (\d{1,2}) bulan (terakhir|lalu|belakangan) /);
  if (nDays) { const n = Math.min(400, Math.max(1, +nDays[1])); r = { key: 'n_hari', label: `${n} hari terakhir`, from: add(today, -(n - 1)), to: today }; }
  else if (nMonths) { const n = Math.min(13, Math.max(1, +nMonths[1])); const d = D(monthStart(today)); d.setUTCMonth(d.getUTCMonth() - (n - 1)); r = { key: 'n_bulan', label: `${n} bulan terakhir`, from: iso(d), to: today }; }
  else if (has('hari ini') || has('sekarang') || has('tadi')) r = { key: 'hari', label: 'Hari ini', from: today, to: today };
  else if (has('kemarin')) r = { key: 'kemarin', label: 'Kemarin', from: add(today, -1), to: add(today, -1) };
  else if (has('minggu ini')) { const dow = (D(today).getUTCDay() + 6) % 7; r = { key: 'minggu', label: 'Minggu ini', from: add(today, -dow), to: today }; }
  else if (has('minggu lalu')) { const dow = (D(today).getUTCDay() + 6) % 7; r = { key: 'minggu_lalu', label: 'Minggu lalu', from: add(today, -dow - 7), to: add(today, -dow - 1) }; }
  else if (has('bulan ini')) r = { key: 'bulan', label: 'Bulan ini', from: monthStart(today), to: today };
  else if (has('bulan lalu')) { const d = D(monthStart(today)); d.setUTCMonth(d.getUTCMonth() - 1); r = { key: 'bulan_lalu', label: 'Bulan lalu', from: iso(d), to: monthEnd(d.getUTCFullYear(), d.getUTCMonth() + 1) }; }
  else if (has('tahun ini') || has('ytd')) r = { key: 'tahun', label: 'Tahun ini', from: today.slice(0, 4) + '-01-01', to: today };
  else if (has('tahun lalu')) { const y = +today.slice(0, 4) - 1; r = { key: 'tahun_lalu', label: 'Tahun lalu', from: y + '-01-01', to: y + '-12-31' }; }
  else if (has('kuartal ini') || has('triwulan ini')) { const m = +today.slice(5, 7); const q0 = Math.floor((m - 1) / 3) * 3 + 1; r = { key: 'kuartal', label: 'Kuartal ini', from: today.slice(0, 4) + '-' + p2(q0) + '-01', to: today }; }
  else {
    const m = t.match(/ (januari|februari|maret|april|mei|juni|juli|agustus|september|oktober|november|desember|jan|feb|mar|apr|jun|jul|agu|agt|ags|sep|okt|nov|des)( (\d{4}))? /);
    const d = t.match(/ (\d{4})-(\d{2})-(\d{2}) /) || t.match(/ (\d{1,2})[/-](\d{1,2})[/-](\d{4}) /);
    if (d) {
      const s = d[1].length === 4 ? `${d[1]}-${d[2]}-${d[3]}` : `${d[3]}-${p2(d[2])}-${p2(d[1])}`;
      if (!isNaN(D(s)) && s <= today) r = { key: 'tanggal', label: fmtD(s), from: s, to: s };
    } else if (m) {
      const mo = MONTHS[m[1]];
      let y = m[3] ? +m[3] : +today.slice(0, 4);
      if (!m[3] && `${y}-${p2(mo)}` > today.slice(0, 7)) y -= 1;   // "desember" di bulan Januari = Desember tahun lalu
      const from = `${y}-${p2(mo)}-01`;
      if (from <= today) r = { key: 'bulan_nama', label: `${BLN[mo - 1]} ${y}`, from, to: minS(monthEnd(y, mo), today) };
    }
  }
  if (!r) return null;
  const len = Math.round((D(r.to) - D(r.from)) / 864e5) + 1;
  if (['bulan', 'bulan_lalu', 'bulan_nama'].includes(r.key)) {
    const d = D(r.from); d.setUTCMonth(d.getUTCMonth() - 1);
    const cf = iso(d); const lastPrev = monthEnd(d.getUTCFullYear(), d.getUTCMonth() + 1);
    r.cmp_from = cf; r.cmp_to = minS(add(cf, len - 1), lastPrev); r.cmpLabel = 'bulan sebelumnya';
  } else if (['tahun', 'tahun_lalu'].includes(r.key)) {
    const y = +r.from.slice(0, 4) - 1; r.cmp_from = y + '-01-01'; r.cmp_to = minS(y + r.to.slice(4), y + '-12-31'); r.cmpLabel = 'tahun sebelumnya';
  } else {
    r.cmp_from = add(r.from, -len); r.cmp_to = add(r.from, -1);
    r.cmpLabel = r.key === 'hari' ? 'kemarin' : r.key === 'kemarin' ? 'hari sebelumnya' : r.key === 'minggu' ? 'minggu lalu' : 'periode sebelumnya';
  }
  if (r.to > today) r.to = today;
  return r;
}

// ---------- maksud (intent) ----------
// need = kata baku yang harus ada (salah satu kelompok); types = jenis bisnis yang relevan; server = kode ringkasan di biz_search;
// period = periode bawaan bila pengguna tidak menyebut; pages/actions = tautan (fungsi menerima {p: periode, kos}).
const bt = (kos) => (isEvent(kos) ? 'event' : kos?.business_type || 'properti');
const q = (o) => '?' + new URLSearchParams(Object.entries(o).filter(([, v]) => v != null && v !== '')).toString();
const anaP = (p) => (p ? q({ p: 'kustom', dari: p.from, sampai: p.to }) : '');
const rekP = (p) => (p ? q({ k: 'kustom', dari: p.from, sampai: p.to }) : '');

export const INTENTS = [
  { id: 'stok_habis', title: 'Barang habis', any: [['habis'], ['stok', 'kosong'], ['barang', 'kosong']], not: ['kamar'], types: ['retail', 'jasa', 'properti'], server: 'stok_habis',
    pages: () => [['/barang?kondisi=kosong', 'Daftar barang habis', 'Lihat seluruh barang stok 0', '/barang'], ['/belanja/saran', 'Rekomendasi belanja ulang', 'Saran pembelian sesuai penjualan', '/konfirmasi'],
      ['/belanja/baru', 'Buat pesanan pembelian (PO)', 'Buat order ke supplier', '/belanja'], ['/mutasi', 'Riwayat pergerakan stok', 'Masuk, keluar, dan penyesuaian stok', 'swap']],
    actions: () => [['/belanja/baru', 'Buat pesanan pembelian'], ['/barang?baru=1', 'Tambah barang']],
    related: ['stok menipis', 'barang terlaris bulan ini', 'utang supplier', 'barang tidak laku'] },
  { id: 'stok_menipis', title: 'Stok menipis', any: [['menipis']], types: ['retail', 'jasa', 'properti'], server: 'stok_menipis',
    pages: () => [['/barang?kondisi=menipis', 'Barang stok menipis', 'Stok di bawah minimum', '/barang'], ['/belanja/saran', 'Rekomendasi belanja ulang', 'Saran pembelian sesuai penjualan', '/konfirmasi'],
      ['/barang?tab=kesehatan', 'Kesehatan stok', 'Cepat, lambat, mati', '/analisis']],
    actions: () => [['/belanja/baru', 'Buat pesanan pembelian']], related: ['barang habis', 'barang terlaris bulan ini'] },
  { id: 'terlaris', title: 'Barang terlaris', any: [['terlaris']], types: ['retail', 'jasa'], server: 'terlaris', period: 'bulan',
    pages: ({ p }) => [['/laporan-toko' + (p ? q({ dari: p.from, sampai: p.to }) : ''), 'Laporan toko', 'Terlaris & tidak laku per periode', '/laporan'],
      ['/barang?tab=kesehatan', 'Kesehatan stok', 'Barang cepat & lambat', '/analisis'], ['/laporan-jasa', 'Laporan layanan', 'Pendapatan per layanan', '/laporan']],
    actions: () => [['/promo?baru=1', 'Buat promo']], related: ['barang tidak laku', 'penjualan bulan ini', 'stok menipis'] },
  { id: 'penjualan', title: 'Penjualan', any: [['penjualan'], ['nota']], not: ['laba', 'terlaris'], types: ['retail', 'jasa', 'properti'], server: 'penjualan', period: 'hari',
    pages: ({ p, kos }) => bt(kos) === 'properti'
      ? [['/pembayaran', 'Riwayat pembayaran', 'Pembayaran masuk & verifikasi', '/pembayaran'], ['/laporan' + (p ? q({ bulan: p.to.slice(0, 7) }) : ''), 'Laporan kos', 'Pemasukan & pengeluaran bulanan', '/laporan']]
      : bt(kos) === 'jasa'
        ? [['/pesanan', 'Daftar pesanan', 'Semua pesanan & status', '/pesanan'], ['/laporan-jasa' + (p ? q({ bulan: p.to.slice(0, 7) }) : ''), 'Laporan jasa', 'Pendapatan per layanan & harian', '/laporan'],
          ['/rekap' + rekP(p), 'Rekap bisnis', 'Ringkasan periode', '/rekap'], ['/analisis' + anaP(p), 'Analisis bisnis', 'Grafik & tren', '/analisis']]
        : [[p && p.from === p.to ? '/penjualan' + q({ tanggal: p.to }) : '/penjualan', p && p.from === p.to ? `Detail penjualan ${p.label.toLowerCase()}` : 'Riwayat penjualan', 'Lihat rincian transaksi', '/penjualan'],
          ['/laporan-toko' + (p ? q({ dari: p.from, sampai: p.to }) : ''), 'Produk terlaris', 'Peringkat produk periode ini', 'trophy'],
          ['/rekap' + rekP(p), 'Rekap penjualan', 'Ringkasan penjualan periode', '/rekap'], ['/analisis' + anaP(p), 'Analisis penjualan', 'Grafik & tren penjualan', '/analisis']],
    actions: ({ kos }) => bt(kos) === 'retail' ? [['/kasir', 'Catat penjualan'], ['/grosir?baru=1', 'Buat penawaran']] : bt(kos) === 'jasa' ? [['/pesanan?baru=1', 'Terima pesanan']] : [['/tagihan', 'Catat pembayaran']],
    related: ['penjualan kemarin', 'penjualan bulan ini', 'barang terlaris bulan ini', 'laba bulan ini'] },
  { id: 'laba', title: 'Laba', any: [['laba'], ['margin'], ['hpp']], server: 'laba', period: 'bulan',
    pages: ({ p }) => [['/pembukuan?tab=laporan', 'Laporan laba rugi', 'Dari jurnal pembukuan', '/laporan'], ['/analisis?m=profit' + (p ? '&' + q({ p: 'kustom', dari: p.from, sampai: p.to }).slice(1) : ''), 'Analisis profitabilitas', 'Margin, titik impas, peluang', '/analisis'],
      ['/dana?m=alokasi', 'Alokasi laba bisnis', 'Bagi laba ke pos dana', 'wallet'], ['/rekap' + rekP(p), 'Rekap bisnis', 'Hasil usaha per periode', '/rekap']],
    actions: () => [['/dana?m=alokasi', 'Alokasikan laba'], ['/kas?baru=biaya', 'Catat pengeluaran']], related: ['laba bulan lalu', 'pengeluaran bulan ini', 'penjualan bulan ini', 'keuntungan aman diambil'] },
  { id: 'kasbon', title: 'Kasbon pelanggan', any: [['kasbon'], ['tunggakan'], ['pelanggan', 'jatuhtempo']], not: ['supplier', 'utang'], server: 'kasbon',
    pages: ({ kos }) => bt(kos) === 'properti'
      ? [['/penghuni?tunggakan=1', 'Penghuni menunggak', 'Tagihan lewat jatuh tempo', '/penghuni'], ['/tagihan', 'Daftar tagihan', 'Tagihan belum lunas', '/tagihan'], ['/pembayaran', 'Verifikasi pembayaran', 'Bukti bayar menunggu', '/pembayaran']]
      : [['/kas?tab=kasbon', 'Daftar belum lunas', 'Kasbon per pelanggan', '/kas'], ['/pembukuan?tab=umur', 'Jatuh tempo', 'Umur piutang per pelanggan', 'clock'], ['/kontak', 'Data pelanggan', 'Batas kredit & tempo', '/kontak']],
    actions: ({ kos }) => bt(kos) === 'properti' ? [['/tagihan', 'Catat pembayaran']] : [['/kas?tab=kasbon', 'Catat pembayaran kasbon']], related: ['utang supplier', 'penjualan bulan ini', 'pelanggan'] },
  { id: 'utang', title: 'Utang supplier', any: [['utang'], ['supplier', 'jatuhtempo']], server: 'utang', types: ['retail', 'jasa', 'properti', 'kustom', 'event'],
    pages: () => [['/kas?tab=utang', 'Daftar utang supplier', 'Utang belanja per supplier', '/kas'], ['/pembukuan?tab=umur', 'Jatuh tempo', 'Umur utang per supplier', 'clock'], ['/belanja', 'Riwayat belanja', 'Belanja ke supplier', '/belanja']],
    actions: () => [['/kas?tab=utang', 'Bayar utang supplier']], related: ['kasbon pelanggan', 'barang habis', 'pengeluaran bulan ini'] },
  { id: 'pengeluaran', title: 'Pengeluaran', any: [['pengeluaran']], server: 'pengeluaran', period: 'bulan',
    pages: ({ p, kos }) => [[bt(kos) === 'properti' ? '/pengeluaran' + (p ? q({ bulan: p.to.slice(0, 7) }) : '') : '/kas', 'Daftar pengeluaran', 'Biaya per kategori', '/pengeluaran'],
      ['/anggaran', 'Anggaran vs realisasi', 'Rencana biaya bulanan', '/anggaran'], ['/analisis?m=profit', 'Kebocoran biaya', 'Biaya tetap & variabel', '/analisis']],
    actions: ({ kos }) => [[bt(kos) === 'properti' ? '/pengeluaran?baru=1' : '/kas?baru=biaya', 'Catat pengeluaran']], related: ['laba bulan ini', 'anggaran', 'utang supplier'] },
  { id: 'kamar_kosong', title: 'Kamar kosong', any: [['kamar', 'kosong'], ['kamar', 'available']], types: ['properti'], server: 'kamar_kosong',
    pages: () => [['/kamar', 'Daftar kamar', 'Status & harga tiap kamar', '/kamar'], ['/booking', 'Booking kamar', 'Pesanan kamar masuk', '/booking'], ['/halaman', 'Halaman bisnis', 'Promosikan kamar kosong', '/halaman']],
    actions: () => [['/penghuni?baru=1', 'Tambah penghuni'], ['/booking?baru=1', 'Booking kamar']], related: ['tagihan belum bayar', 'penghuni', 'pembayaran bulan ini'] },
  { id: 'tagihan', title: 'Tagihan belum lunas', any: [['tagihan']], types: ['properti'], server: 'tagihan',
    pages: () => [['/tagihan', 'Daftar tagihan', 'Tagihan sewa & tambahan', '/tagihan'], ['/penghuni?tunggakan=1', 'Penghuni menunggak', 'Lewat jatuh tempo', '/penghuni'], ['/pembayaran', 'Verifikasi pembayaran', 'Bukti bayar menunggu', '/pembayaran']],
    actions: () => [['/tagihan?baru=1', 'Buat tagihan'], ['/tagihan', 'Catat pembayaran']], related: ['kamar kosong', 'pembayaran bulan ini'] },
  { id: 'pesanan', title: 'Pesanan berjalan', any: [['pesanan'], ['terlambat']], not: ['belanja', 'grosir'], types: ['jasa'], server: 'pesanan',
    pages: ({ kos }) => [['/pesanan', 'Daftar pesanan', 'Antrean & status', '/pesanan'], ...(isKuliner(kos) ? [['/dapur', 'Layar dapur', 'Antrean masak', '/dapur']] : [['/antar', 'Antar jemput', 'Jadwal jemput & antar', '/antar']])],
    actions: () => [['/pesanan?baru=1', 'Terima pesanan baru']], related: ['penjualan hari ini', 'pelanggan', 'layanan terlaris'] },
  { id: 'proyek', title: 'Proyek & event berjalan', any: [['proyek'], ['event']], types: ['jasa', 'kustom', 'event'], server: 'proyek',
    pages: () => [['/proyek', 'Daftar proyek / event', 'Status, milestone, tugas', '/proyek'], ['/jadwal', 'Jadwal & tim', 'Kalender & beban kerja', '/jadwal'], ['/proyek?tab=laba', 'Laba per proyek', 'Anggaran vs biaya', '/laporan']],
    actions: () => [['/proyek?baru=1', 'Buat proyek / event']], related: ['laba bulan ini', 'pengeluaran bulan ini'] },
];

// ---------- analisis kueri ----------
let VOCAB = null;
function vocab() {
  if (VOCAB) return VOCAB;
  const v = new Set([...Object.keys(SYN), ...Object.values(SYN).flatMap((x) => x.split(' ')), ...TIME_WORDS, ...STOP]);
  for (const f of FEATURES) for (const w of norm(f.title + ' ' + f.kw).split(' ')) if (w.length >= 4) v.add(w);
  for (const [, r] of PHRASES) for (const w of r.split(' ')) if (w) v.add(w);
  VOCAB = [...v];
  return VOCAB;
}
const SHORT_FIX = ['hari', 'ini', 'bon', 'kas', 'laba', 'stok', 'lalu', 'bulan'];
function correct(w) {
  if (/\d/.test(w) || vocab().includes(w)) return w;
  if (w.length === 3) { const c = SHORT_FIX.find((v) => editDistance(w, v, 1) <= 1); return c || w; }
  if (w.length < 4) return w;
  const t = tol(w);
  let best = null; let bd = t + 1;
  for (const v of vocab()) {
    if (v.length < 4) continue;
    const d = editDistance(w, v, t);
    if (d < bd || (d === bd && best && v.length === w.length && best.length !== w.length)) { bd = d; best = v; }
  }
  return best && bd <= t ? best : w;
}

export function analyze(raw, kos, { today }) {
  const n = norm(raw);
  const orig = n.split(' ').filter(Boolean);
  const fixed = orig.map(correct);
  const corrected = fixed.some((w, i) => w !== orig[i]) ? fixed.join(' ') : null;
  const text = fixed.join(' ');
  const period = parsePeriod(text, today);
  const ws = words(text);
  const set = new Set(ws);
  const type = bt(kos);
  const intents = INTENTS.filter((it) => (!it.types || it.types.includes(type)) && it.any.some((g) => g.every((w) => set.has(w))) && !(it.not || []).some((w) => set.has(w)))
    .map((it) => (it.id === 'kasbon' && type === 'properti' ? { ...it, server: 'tagihan' } : it));
  // "terlaris" juga memakai kata penjualan — jangan dobel
  // Kata sisa untuk cari data: kata ASLI (bukan hasil koreksi, agar nama barang yang "salah ketik" tetap dicari server dengan toleransinya)
  const used = new Set([...intents.flatMap((it) => it.any.flat()), 'stok', 'barang', 'daftar', 'laporan']);
  const terms = applyPhrases(n).split(' ').filter((w) => {
    if (!w) return false;
    const fx = correct(w);
    const c = words(fx);
    if (STOP.has(w) || TIME_WORDS.has(w) || TIME_WORDS.has(fx) || (/^\d{1,3}$/.test(w) && period)) return false;
    if (intents.length && c.length && c.every((x) => used.has(x) || STOP.has(x) || TIME_WORDS.has(x))) return false;
    return !c.length || !c.every((x) => STOP.has(x));
  }).join(' ');
  const per = period || (intents.find((it) => it.period) ? defaultPeriod(intents.find((it) => it.period).period, today) : null);
  return { raw, norm: n, corrected, period: per, periodExplicit: !!period, intents, terms, words: ws };
}
const defaultPeriod = (k, today) => parsePeriod(k === 'hari' ? 'hari ini' : 'bulan ini', today);

// ---------- pencarian fitur & menu (lokal) ----------
function featurePool(kos) {
  const seen = new Set();
  const out = [];
  const push = (x) => { const k = x.href; if (seen.has(k) || !pathAllowed(kos, x.href.split('#')[0])) return; seen.add(k); out.push(x); };
  push({ href: homeOf(kos), title: 'Beranda', sub: 'Ringkasan bisnis hari ini', kind: 'menu', group: 'Beranda', kw: 'dashboard beranda home' });
  const type = bt(kos);
  const menus = groupsFor(kos, { all: true }).flatMap(([, g, , items]) => items.map(([h, l]) => [h, l, g]));
  const menuOf = (h) => menus.find(([m]) => m === h);
  // fitur katalog dulu (keterangan lebih kaya); bila hrefnya sama dengan menu, nama menu tetap ikut dicari
  for (const f of FEATURES) if (!f.types || f.types.includes(type) || (type === 'event' && f.types.includes('kustom'))) {
    const m = menuOf(f.href);
    push({ ...f, kw: f.kw + (m ? ' ' + m[1] + ' ' + m[2] : ''), group: m ? m[2] : f.kind === 'laporan' ? 'Laporan' : 'Fitur' });
  }
  for (const [h, l, g] of menus) push({ href: h, title: l, sub: subOf(h), kind: /laporan|analisis|rekap|pembukuan/.test(h) ? 'laporan' : 'menu', group: g, kw: g });
  return out;
}
const fWords = new Map();
function featWords(f) {
  const k = f.href + '|' + f.title;
  if (!fWords.has(k)) fWords.set(k, { title: words(f.title), all: new Set(words(`${f.title} ${f.sub || ''} ${f.kw || ''} ${f.group || ''}`)) });
  return fWords.get(k);
}
function wordHit(w, set, arr) {
  if (set.has(w)) return 1;
  for (const x of arr) if (x.length >= 3 && w.length >= 3 && (x.startsWith(w) || (w.length >= 5 && w.startsWith(x)))) return 0.8;
  if (w.length >= 4) for (const x of arr) if (x.length >= 4 && editDistance(w, x, tol(w)) <= tol(w)) return 0.6;
  return 0;
}
export function scoreFeature(f, qw) {
  if (!qw.length) return 0;
  const { title, all } = featWords(f);
  const arr = [...all];
  let sum = 0; let miss = 0;
  for (const w of qw) { const h = wordHit(w, all, arr); sum += h; if (!h) miss++; }
  if (miss > Math.floor(qw.length / 3)) return 0;   // sebagian besar kata harus cocok
  let s = sum / qw.length;
  if (qw.every((w) => title.includes(w))) s += 0.3;
  if (f.kind === 'menu') s += 0.05;
  return s;
}
// Kata umum ("barang", "stok") dibuang bila ada kata lain yang lebih spesifik
const GENERIC = new Set(['barang', 'stok', 'daftar', 'laporan', 'data']);
const contentWords = (a) => {
  const w = a.words.filter((x) => !STOP.has(x) && !TIME_WORDS.has(x) && !/^\d+$/.test(x));
  const sp = a.intents?.length ? w.filter((x) => !GENERIC.has(x)) : w;
  return sp.length ? sp : w;
};

export function searchFeatures(a, kos, limit = 12) {
  const qw = contentWords(a);
  return featurePool(kos).map((f) => ({ ...f, score: scoreFeature(f, qw) })).filter((f) => f.score >= 0.55)
    .sort((x, y) => y.score - x.score || x.title.length - y.title.length).slice(0, limit);
}
export function searchHelp(a, kos, limit = 3) {
  const qw = contentWords(a);
  if (!qw.length) return [];
  return HELP.filter((h) => !h.href || pathAllowed(kos, h.href.split('#')[0]))
    .map((h) => ({ ...h, score: scoreFeature({ href: 'help:' + h.id, title: h.q, sub: '', kw: '' }, qw) }))
    .filter((h) => h.score >= 1).sort((x, y) => y.score - x.score).slice(0, limit);
}

// Tautan & aksi dari maksud — hanya yang boleh dibuka
export function intentLinks(it, a, kos) {
  const ctx = { p: a.period, kos };
  const ok = ([h]) => pathAllowed(kos, h.split('#')[0]);
  return { pages: (it.pages?.(ctx) || []).filter(ok), actions: (it.actions?.(ctx) || []).filter(ok) };
}

// Aksi cepat: dari maksud + registry aksi cepat (lib/quick.js) yang cocok dengan kata
export function searchActions(a, kos) {
  const out = [];
  const seen = new Set();
  const push = (h, l) => { if (!seen.has(h) && pathAllowed(kos, h.split('#')[0])) { seen.add(h); out.push({ href: h, label: l }); } };
  for (const it of a.intents) for (const [h, l] of intentLinks(it, a, kos).actions) push(h, l);
  const qw = contentWords(a);
  for (const x of quickFor(kos, '')) if (qw.length && scoreFeature({ href: 'q:' + x.href, title: x.label, sub: '', kw: '' }, qw) >= 0.8) push(x.href, x.label);
  return out.slice(0, 5);
}

// Kata kunci terkait / contoh pencarian / alternatif bila kosong — per jenis bisnis
const EXAMPLES = {
  retail: ['barang habis', 'penjualan hari ini', 'kasbon pelanggan', 'laba bulan ini', 'utang supplier', 'barang terlaris', 'stok menipis'],
  properti: ['kamar kosong', 'tagihan belum bayar', 'pembayaran bulan ini', 'laba bulan ini', 'pengeluaran bulan ini'],
  jasa: ['pesanan terlambat', 'penjualan hari ini', 'layanan terlaris', 'laba bulan ini', 'bahan habis'],
  kustom: ['proyek berjalan', 'laba bulan ini', 'pengeluaran bulan ini', 'utang supplier'],
  event: ['event berjalan', 'laba bulan ini', 'pengeluaran bulan ini', 'vendor'],
};
export const examplesFor = (kos) => (isKuliner(kos) ? ['pesanan hari ini', 'menu terlaris', 'bahan habis', 'laba bulan ini', 'meja'] : EXAMPLES[bt(kos)] || EXAMPLES.kustom);
export function relatedFor(a, kos) {
  const out = [];
  for (const it of a.intents) for (const r of it.related || []) out.push(r);
  const base = a.intents[0]?.title?.toLowerCase();
  if (base && !a.periodExplicit) out.unshift(`${a.intents[0].id === 'penjualan' ? 'penjualan' : base} bulan ini`);
  if (a.intents[0]?.id === 'penjualan') out.unshift('penjualan kemarin');
  const mine = new Set([norm(a.raw)]);
  return [...new Set([...out, ...examplesFor(kos)])].filter((x) => !mine.has(norm(x)) && INTENTS_OK(x, kos)).slice(0, 5);
}
// saran hanya untuk maksud yang relevan bagi jenis bisnis ini
function INTENTS_OK(text, kos) {
  const a = analyze(text, kos, { today: '2000-01-31' });
  return a.intents.length > 0 || searchFeatures(a, kos, 1).length > 0;
}
// Alternatif bila tidak ada hasil: kueri dengan kata terdekat, contoh relevan, dan fitur yang mirip sebagian
export function alternativesFor(a, kos) {
  const qw = contentWords(a);
  const near = featurePool(kos).map((f) => ({ ...f, score: qw.length ? qw.reduce((s, w) => s + wordHit(w, featWords(f).all, [...featWords(f).all]), 0) / qw.length : 0 }))
    .filter((f) => f.score > 0).sort((x, y) => y.score - x.score).slice(0, 4);
  return { near, examples: examplesFor(kos).slice(0, 6) };
}

// Autocomplete: riwayat → contoh → judul fitur yang diawali kata yang sedang diketik
export function autocomplete(text, kos, history = []) {
  const n = norm(text);
  if (!n) return [...history.slice(0, 5).map((t) => ({ text: t, kind: 'riwayat' })), ...examplesFor(kos).slice(0, 6 - Math.min(5, history.length)).map((t) => ({ text: t, kind: 'contoh' }))];
  const starts = (s) => norm(s).startsWith(n) || norm(s).split(' ').some((w) => w.startsWith(n.split(' ').pop()) && norm(s).includes(n.split(' ').slice(0, -1).join(' ')));
  const out = [];
  const seen = new Set([n]);
  const push = (t, kind) => { const k = norm(t); if (!seen.has(k)) { seen.add(k); out.push({ text: t, kind }); } };
  for (const t of history) if (starts(t)) push(t, 'riwayat');
  for (const t of [...examplesFor(kos), ...INTENTS.flatMap((i) => i.related || [])]) if (starts(t)) push(t, 'saran');
  for (const f of featurePool(kos)) if (starts(f.title)) push(f.title.toLowerCase(), 'fitur');
  return out.slice(0, 6);
}

// ---------- entitas → tautan detail (deep link) ----------
export function entityLink(e) {
  switch (e.type) {
    case 'product': return '/barang' + q({ cari: e.sku || e.title });
    case 'customer': case 'supplier': return '/kontak' + q({ kontak: e.id, ...(e.type === 'supplier' ? { tab: 'supplier' } : {}) });
    case 'sale': return '/penjualan' + q({ tanggal: e.date, nota: e.id });
    case 'purchase': return '/belanja' + q({ pesanan: e.id });
    case 'so_order': return '/grosir' + q({ pesanan: e.id });
    case 'svc_order': return '/pesanan' + q({ pesanan: e.id });
    case 'service': return '/layanan';
    case 'room': return '/kamar' + q({ unit: e.id });
    case 'occupant': return e.invoice ? '/tagihan' + q({ invoice: e.invoice }) : '/penghuni' + q({ penghuni: e.id });
    case 'project': return '/proyek/' + e.id;
    default: return null;
  }
}
export const ENTITY_LABEL = { product: 'Barang', customer: 'Pelanggan', supplier: 'Supplier', sale: 'Nota penjualan', purchase: 'Belanja', so_order: 'Pesanan grosir',
  svc_order: 'Pesanan', service: 'Layanan', room: 'Kamar', occupant: 'Penghuni', project: 'Proyek' };
export const ENTITY_ICON = { product: '/barang', customer: '/kontak', supplier: '/belanja', sale: '/penjualan', purchase: '/belanja', so_order: '/grosir', svc_order: '/pesanan',
  service: '/layanan', room: '/kamar', occupant: '/penghuni', project: '/proyek' };
// Filter hasil (tab Semua / Data / Fitur / Laporan)
export const kindOfFeature = (f) => (f.kind === 'laporan' ? 'laporan' : 'fitur');
