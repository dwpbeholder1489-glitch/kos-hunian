// Pusat Tindak Lanjut — aturan TAMPILAN (judul, alasan, rekomendasi, tindakan, baris data) per kode temuan.
// Deteksi, prioritas & status = SATU sumber di database (followup_scan / followup_core, migrasi 20261205120000).
// Kode temuan baru: tambah di followup_scan + followup_area (SQL) DAN di FOLLOWUP di bawah. Tanpa angka contoh.
import { rp, angka, tgl } from './format.js';

const q = (s) => encodeURIComponent(s || '');
const n = (v) => Number(v) || 0;
const lateTxt = (d) => (d > 0 ? `lewat ${d} hari` : d === 0 ? 'jatuh tempo hari ini' : `${-d} hari lagi`);
const hoursTxt = (h) => (h >= 48 ? `${Math.floor(h / 24)} hari` : `${Math.max(h, 0)} jam`);

export const STATUS = { baru: ['Baru', 'warn'], proses: ['Proses', 'info'], ditunda: ['Ditunda', 'gold'], selesai: ['Selesai', 'good'] };
export const PRIORITY = { tinggi: ['Prioritas Tinggi', 'bad'], sedang: ['Prioritas Sedang', 'warn'], rendah: ['Prioritas Rendah', 'void'] };
export const EVENT = {
  muncul: 'Terdeteksi', muncul_lagi: 'Muncul lagi', proses: 'Ditandai sedang diproses', proses_otomatis: 'Diproses (otomatis)', ditunda: 'Ditunda',
  tunda_habis: 'Masa tunda berakhir', dibuka: 'Dibuka kembali', selesai: 'Ditandai sudah ditangani', selesai_otomatis: 'Selesai otomatis', aksi: 'Tindakan dicatat',
};
export const PRIO_ORDER = { tinggi: 0, sedang: 1, rendah: 2 };

const orderFollowup = (title, detail, area = 'sell') => ({
  title, detail, area, icon: '/grosir',
  reason: (f) => angka(f.count) + ' pesanan dari percakapan',
  summary: (f) => [['Pesanan', angka(f.count)]],
  rec: () => [detail],
  row: (i) => ({ key: i.id, title: i.number, chip: rp(i.amount),
    href: '/grosir?pesanan=' + q(i.id) }),
});

// href(f, item) boleh null bila tidak ada halaman tujuan. need = syarat tombol tampil (area/modul dari kos).
export const FOLLOWUP = {
  chat_belum_dibalas: {
    title: 'Chat Belum Dibalas', icon: 'message', area: 'sell',
    detail: 'Pesan terakhir dari pelanggan masih menunggu balasan.',
    reason: (f) => angka(f.count) + ' percakapan menunggu balasan',
    summary: (f) => [['Percakapan', angka(f.count)]],
    rec: () => ['Buka percakapan dan balas pesan pelanggan.'],
    row: (i) => ({ key: i.id, title: i.name, meta: whenTxt(i.at), href: '/chat?c=' + q(i.id) }),
  },
  chat_penawaran: orderFollowup('Penawaran Chat Tertunda', 'Tinjau penawaran dan konfirmasi atau batalkan sesuai keputusan pelanggan.'),
  chat_pesanan: orderFollowup('Pesanan Chat Belum Diproses', 'Siapkan pesanan yang sudah dikonfirmasi, lalu tandai sudah disiapkan.'),
  chat_pembayaran: orderFollowup('Pembayaran Pesanan Chat Tertunda', 'Periksa faktur pesanan dan catat pelunasan saat pembayaran diterima.', 'finance'),
  chat_stok_kurang: {
    title: 'Stok Pesanan Chat Kurang', icon: '/barang', area: 'stock',
    detail: 'Stok yang bisa dijual di lokasi pesanan lebih sedikit dari jumlah yang belum dikirim.',
    reason: (f) => angka(f.count) + ' baris pesanan memerlukan stok',
    summary: (f) => [['Baris pesanan', angka(f.count)]],
    rec: () => ['Cek stok di lokasi pesanan dan catat penerimaan jika barang sudah datang.'],
    row: (i) => ({ key: i.order_id + ':' + i.id, title: i.name, sub: i.number,
      chip: 'Tersedia ' + angka(Math.max(0, i.available)) + ' ' + i.unit, tone: 'bad',
      meta: 'Perlu ' + angka(i.qty) + ' ' + i.unit, href: '/barang?stok=' + q(i.id) }),
  },
  stok_menipis: {
    title: 'Stok Menipis', icon: '/barang', area: 'stock',
    reason: (f) => `${angka(f.count)} produk di bawah batas minimum${n(f.summary.habis) ? `, ${angka(f.summary.habis)} sudah habis` : ''}`,
    detail: 'Produk berada di bawah batas minimum dan berisiko kehabisan stok.',
    summary: (f) => [
      ['Jumlah produk', `${angka(f.count)} produk`],
      ['Stok habis', `${angka(f.summary.habis)} produk`],
      ['Batas minimum', f.summary.min_lo === f.summary.min_hi ? angka(f.summary.min_lo) : `${angka(f.summary.min_lo)} – ${angka(f.summary.min_hi)}`],
      n(f.summary.per_day) > 0 && ['Rata-rata keluar', `${angka(f.summary.per_day)} / hari (30 hari)`],
      f.summary.days_min != null && ['Estimasi habis', f.summary.days_min === f.summary.days_max ? `${f.summary.days_min} hari` : `${f.summary.days_min} – ${f.summary.days_max} hari`],
      n(f.summary.dipesan) > 0 && ['Sudah dipesan', `${angka(f.summary.dipesan)} produk`],
    ],
    rec: (f) => [
      n(f.summary.dipesan) < f.count ? 'Segera buat pembelian ke supplier untuk produk yang belum dipesan agar tidak kehabisan stok.' : 'Semua produk sudah dipesan. Terima barangnya di Belanja saat datang.',
      'Jumlah yang disarankan dihitung dari rata-rata penjualan 30 hari, waktu kirim supplier, dan stok minimum.',
      'Batas minimum terlalu tinggi/rendah? Ubah "peringatan stok minimum" di tiap barang.',
    ],
    action: { label: 'Buat Pembelian Sekarang', href: () => '/tindak-lanjut/pembelian', icon: '/belanja', need: { area: 'stock', module: 'r_belanja' } },
    second: { label: 'Atur Batas Minimum Stok', href: () => '/barang?kondisi=menipis', need: { area: 'stock' } },
    row: (i) => ({ key: i.id, title: i.name, chip: `Stok: ${angka(i.stock)} ${i.unit}`, tone: n(i.stock) <= 0 ? 'bad' : 'warn',
      meta: `Min: ${angka(i.min)} ${i.unit}`, sub: [i.days_left != null && `±${i.days_left} hari lagi`, n(i.on_order) > 0 && `dipesan ${angka(i.on_order)} ${i.unit}`].filter(Boolean).join(' · '),
      href: `/barang?cari=${q(i.name)}` }),
  },
  stok_minus: {
    title: 'Stok Minus', icon: '/mutasi', area: 'stock',
    reason: (f) => `${angka(f.count)} barang bersaldo minus di lokasi`,
    detail: 'Stok tercatat kurang dari nol: ada penjualan/pemakaian yang belum diimbangi stok masuk.',
    summary: (f) => [['Baris lokasi', angka(f.count)]],
    rec: () => ['Periksa kartu stok barang: biasanya stok awal atau penerimaan belanja belum dicatat.', 'Bila jumlah fisik berbeda, lakukan stok opname di Barang & stok.'],
    action: { label: 'Periksa Stok Minus', href: () => '/barang?kondisi=negatif', icon: '/barang', need: { area: 'stock' } },
    row: (i) => ({ key: `${i.id}:${i.branch}`, title: i.name, chip: `${angka(i.qty)} ${i.unit}`, tone: 'bad', meta: i.branch, href: `/barang?cari=${q(i.name)}` }),
  },
  pembelian_terlambat: {
    title: 'Pembelian Belum Datang', icon: '/belanja', area: 'stock',
    reason: (f) => `${angka(f.count)} pesanan pembelian lewat perkiraan datang`,
    detail: 'Pesanan ke supplier sudah melewati tanggal perkiraan datang tetapi belum diterima.',
    summary: (f) => [['Pesanan', angka(f.count)], ['Paling lama', `${angka(f.summary.late_max)} hari`]],
    rec: () => ['Hubungi supplier untuk memastikan jadwal kirim.', 'Barang sudah datang? Catat penerimaan di Belanja agar stok bertambah.'],
    action: { label: 'Buka Belanja', href: () => '/belanja', icon: '/belanja', need: { area: 'stock' } },
    row: (i) => ({ key: i.id, title: i.number, sub: i.supplier || 'Tanpa supplier', chip: `lewat ${i.late} hari`, tone: i.late > 7 ? 'bad' : 'warn',
      meta: `Perkiraan ${tgl(i.expected)}`, href: `/belanja?pesanan=${i.id}` }),
  },
  harga_bawah_modal: {
    title: 'Harga Jual di Bawah Modal', icon: '/promo', area: 'stock',
    reason: (f) => `${angka(f.count)} produk perlu penyesuaian harga`,
    detail: 'Harga jual eceran/grosir lebih rendah dari harga modal satuan itu — setiap penjualan rugi.',
    summary: (f) => [['Produk', angka(f.count)], ['Baris harga', angka(f.summary.baris)], ['Rugi terbesar / satuan', rp(f.summary.rugi_max)]],
    rec: () => ['Naikkan harga jual di atas harga modal, atau periksa apakah harga modal salah input.', 'Sengaja dijual rugi (cuci gudang)? Tandai sudah ditangani dengan catatan; temuan muncul lagi hanya bila ada barang baru.'],
    action: null,
    row: (i) => ({ key: `${i.id}:${i.unit}:${i.tier}`, title: i.name, sub: `${i.unit} · ${i.tier}`, chip: `Jual ${rp(i.price)}`, tone: 'bad', meta: `Modal ${rp(i.modal)}`, href: `/barang?cari=${q(i.name)}` }),
  },
  tanpa_barcode: {
    title: 'Produk Tanpa Barcode', icon: 'barcode', area: 'stock',
    reason: (f) => `${angka(f.count)} produk belum memiliki barcode`,
    detail: 'Produk tanpa barcode tidak bisa dipindai di Kasir sehingga harus dicari manual.',
    summary: (f) => [['Produk', angka(f.count)]],
    rec: () => ['Pindai atau ketik barcode di bawah, lalu Simpan — barcode langsung dikenali Kasir.', 'Barang tanpa barcode pabrik (curah, racikan)? Cetak label sendiri di menu Cetak label, atau tunda/tandai sudah ditangani.'],
    action: null, inlineBarcode: true,
    row: (i) => ({ key: i.id, title: i.name, sub: i.sku ? `Kode ${i.sku}` : undefined, meta: i.unit, href: `/barang?cari=${q(i.name)}` }),
  },
  piutang_jatuh_tempo: {
    title: 'Piutang Jatuh Tempo', icon: '/kas', area: 'finance',
    reason: (f) => `${angka(f.count)} pelanggan, total ${rp(f.summary.total)}`,
    detail: 'Kasbon pelanggan yang jatuh tempo dalam 3 hari atau sudah lewat.',
    summary: (f) => [['Pelanggan', angka(f.count)], ['Total jatuh tempo', rp(f.summary.total)], ['Sudah lewat tempo', rp(f.summary.lewat)]],
    rec: () => ['Ingatkan pelanggan lewat WhatsApp dari detail pelanggan.', 'Catat pembayaran di Kas & kasbon saat pelanggan membayar — temuan selesai otomatis.'],
    action: { label: 'Buka Kasbon Pelanggan', href: () => '/kas?tab=kasbon', icon: '/kas', need: { area: 'finance' } },
    row: (i) => ({ key: i.id, title: i.name, sub: `${angka(i.docs)} transaksi · jatuh tempo ${tgl(i.due)}`, chip: rp(i.amount), tone: i.late > 0 ? 'bad' : 'warn', meta: lateTxt(i.late), href: `/kontak?kontak=${i.id}` }),
  },
  utang_jatuh_tempo: {
    title: 'Utang Supplier Jatuh Tempo', icon: '/kas', area: 'finance',
    reason: (f) => `${angka(f.count)} supplier, total ${rp(f.summary.total)}`,
    detail: 'Utang ke supplier yang jatuh tempo dalam 3 hari atau sudah lewat.',
    summary: (f) => [['Supplier', angka(f.count)], ['Total jatuh tempo', rp(f.summary.total)], ['Sudah lewat tempo', rp(f.summary.lewat)]],
    rec: () => ['Siapkan dana dan bayar lewat Kas & kasbon › Utang.', 'Belum bisa bayar? Hubungi supplier dan tunda temuan ini sampai tanggal yang disepakati.'],
    action: { label: 'Buka Utang Supplier', href: () => '/kas?tab=utang', icon: '/kas', need: { area: 'finance' } },
    row: (i) => ({ key: i.id, title: i.name, sub: `${angka(i.docs)} dokumen · jatuh tempo ${tgl(i.due)}`, chip: rp(i.amount), tone: i.late > 0 ? 'bad' : 'warn', meta: lateTxt(i.late), href: `/kontak?kontak=${i.id}` }),
  },
  pesanan_portal: {
    title: 'Pesanan Belum Diproses', icon: '/grosir', area: 'sell,finance',
    reason: (f) => `${angka(f.count)} pesanan dari portal/katalog`,
    detail: 'Pesanan dari portal pelanggan atau toko online yang belum dikonfirmasi.',
    summary: (f) => [['Pesanan', angka(f.count)], ['Nilai pesanan', rp(f.summary.total)]],
    rec: () => ['Periksa stok & harga, lalu konfirmasi atau tolak pesanan.', 'Pelanggan menunggu kabar — balas lewat Chat pelanggan bila perlu.'],
    action: { label: 'Buka Pesanan', href: (f) => (f.items.every((i) => i.guest) ? '/pesanan-online' : '/grosir'), icon: '/grosir', need: { area: 'sell,finance' } },
    row: (i) => ({ key: i.id, title: i.number, sub: i.contact || (i.guest ? 'Pelanggan toko online' : 'Pelanggan'), chip: rp(i.total), tone: i.hours >= 24 ? 'bad' : 'warn',
      meta: `${hoursTxt(i.hours)} lalu`, href: i.guest ? '/pesanan-online' : `/grosir?pesanan=${i.id}` }),
  },
  offline_cek: {
    title: 'Transaksi Offline Perlu Dicek', icon: '/kasir', area: 'finance',
    reason: (f) => `${angka(f.count)} penjualan offline${n(f.summary.gagal) ? `, ${angka(f.summary.gagal)} gagal disimpan` : ''}`,
    detail: 'Penjualan saat internet putus yang terkirim dengan temuan (harga berubah, stok minus, diskon lewat batas) atau gagal disimpan.',
    summary: (f) => [['Transaksi', angka(f.count)], ['Gagal disimpan', angka(f.summary.gagal)]],
    rec: () => ['Buka Penjualan › Offline, periksa temuannya, lalu tandai sudah dicek.'],
    action: { label: 'Periksa di Penjualan', href: () => '/penjualan?tab=offline', icon: '/penjualan', need: { area: 'finance' } },
    row: (i) => ({ key: i.id, title: i.status === 'gagal' ? 'Gagal disimpan' : 'Perlu dicek', sub: `${angka(i.issues)} temuan`, chip: rp(i.total), tone: i.status === 'gagal' ? 'bad' : 'warn', href: '/penjualan?tab=offline' }),
  },
  rekonsiliasi_bank: {
    title: 'Transaksi Belum Direkonsiliasi', icon: '/pembukuan', area: 'finance',
    reason: (f) => `${angka(f.count)} transaksi bank perlu dicocokkan`,
    detail: 'Mutasi akun Bank di pembukuan (3 bulan terakhir) belum dicocokkan dengan rekening koran.',
    summary: (f) => [['Transaksi bank', angka(f.count)], ['Bulan', angka(f.summary.bulan)]],
    rec: () => ['Buka Pembukuan › Rekonsiliasi bank, isi saldo rekening koran, lalu centang transaksi yang muncul di rekening koran.', 'Selesaikan bulan terlama lebih dulu.'],
    action: { label: 'Buka Rekonsiliasi Bank', href: () => '/pembukuan?tab=bank', icon: '/pembukuan', need: { area: 'finance' } },
    row: (i) => ({ key: i.month, title: `Bulan ${tgl(i.month).replace(/^1 /, '')}`, sub: `Masuk ${rp(i.in)} · Keluar ${rp(i.out)}`, chip: `${angka(i.lines)} transaksi`, tone: 'warn', href: `/pembukuan?tab=bank&bulan=${String(i.month).slice(0, 7)}` }),
  },
  pesanan_masuk: {
    title: 'Pesanan Masuk Belum Dikonfirmasi', icon: '/pesanan', area: 'sell',
    reason: (f) => `${angka(f.count)} permintaan pesanan menunggu`,
    detail: 'Pelanggan memesan lewat halaman bisnis/QR meja dan menunggu konfirmasi.',
    summary: (f) => [['Pesanan', angka(f.count)]],
    rec: () => ['Konfirmasi pesanan agar masuk antrean, atau tolak dengan alasan.'],
    action: { label: 'Buka Pesanan', href: () => '/pesanan', icon: '/pesanan', need: { area: 'sell' } },
    row: (i) => ({ key: i.id, title: i.number, sub: [i.name, i.table && `Meja ${i.table}`].filter(Boolean).join(' · '), chip: rp(i.total), tone: i.minutes >= 30 ? 'bad' : 'warn',
      meta: i.minutes >= 60 ? `${hoursTxt(Math.floor(i.minutes / 60))} lalu` : `${i.minutes} menit lalu`, href: `/pesanan?pesanan=${i.id}` }),
  },
  pesanan_terlambat: {
    title: 'Pesanan Lewat Janji Selesai', icon: '/pesanan', area: 'sell,ops',
    reason: (f) => `${angka(f.count)} pesanan melewati janji selesai`,
    detail: 'Pesanan masih diterima/diproses padahal waktu janji selesai sudah lewat.',
    summary: (f) => [['Pesanan', angka(f.count)]],
    rec: () => ['Prioritaskan pesanan ini atau kabari pelanggan perkiraan waktu baru.'],
    action: { label: 'Buka Pesanan', href: () => '/pesanan', icon: '/pesanan', need: { area: 'sell,ops' } },
    row: (i) => ({ key: i.id, title: i.number, sub: i.name, chip: `lewat ${hoursTxt(i.hours)}`, tone: 'bad', href: `/pesanan?pesanan=${i.id}` }),
  },
  bayar_menunggu: {
    title: 'Pembayaran Menunggu Verifikasi', icon: '/pembayaran', area: 'rent',
    reason: (f) => `${angka(f.count)} bukti bayar, total ${rp(f.summary.total)}`,
    detail: 'Penghuni sudah mengirim bukti bayar yang belum diperiksa.',
    summary: (f) => [['Pembayaran', angka(f.count)], ['Total', rp(f.summary.total)]],
    rec: () => ['Cocokkan dengan mutasi rekening, lalu verifikasi atau tolak.'],
    action: { label: 'Buka Pembayaran', href: () => '/pembayaran', icon: '/pembayaran', need: { area: 'rent' } },
    row: (i) => ({ key: i.id, title: i.name || 'Penghuni', sub: i.room, chip: rp(i.amount), tone: 'warn', meta: tgl(i.paid_at), href: `/pembayaran?pembayaran=${i.id}` }),
  },
  tagihan_telat: {
    title: 'Tagihan Lewat Jatuh Tempo', icon: '/tagihan', area: 'rent',
    reason: (f) => `${angka(f.count)} tagihan, total ${rp(f.summary.total)}`,
    detail: 'Tagihan sewa/tambahan yang belum lunas setelah jatuh tempo.',
    summary: (f) => [['Tagihan', angka(f.count)], ['Total belum dibayar', rp(f.summary.total)]],
    rec: () => ['Kirim pengingat WhatsApp dari detail penghuni.', 'Sudah dibayar tunai? Catat pembayarannya di Tagihan.'],
    action: { label: 'Buka Tagihan', href: () => '/tagihan', icon: '/tagihan', need: { area: 'rent' } },
    row: (i) => ({ key: i.id, title: i.name || 'Penghuni', sub: i.room, chip: rp(i.amount), tone: i.late > 7 ? 'bad' : 'warn', meta: `lewat ${i.late} hari`, href: `/tagihan?invoice=${i.id}` }),
  },
  keluhan_terbuka: {
    title: 'Keluhan & Perbaikan Terbuka', icon: '/perbaikan', area: 'rent',
    reason: (f) => `${angka(f.count)} keluhan belum selesai${n(f.summary.baru) ? `, ${angka(f.summary.baru)} belum ditangani` : ''}`,
    detail: 'Keluhan kamar yang masih baru, sedang dikerjakan, atau menunggu.',
    summary: (f) => [['Keluhan', angka(f.count)], ['Belum ditangani', angka(f.summary.baru)]],
    rec: () => ['Tugaskan petugas dan perbarui statusnya di Keluhan & perbaikan.'],
    action: { label: 'Buka Keluhan', href: () => '/perbaikan', icon: '/perbaikan', need: { area: 'rent' } },
    row: (i) => ({ key: i.id, title: i.title, sub: [i.number, i.room].filter(Boolean).join(' · '), chip: i.priority === 'tinggi' ? 'Mendesak' : i.status, tone: i.priority === 'tinggi' ? 'bad' : 'warn', href: `/perbaikan?tiket=${i.id}` }),
  },
  sewa_berakhir: {
    title: 'Sewa Segera Berakhir', icon: '/penghuni', area: 'rent',
    reason: (f) => `${angka(f.count)} sewa berakhir dalam 14 hari`,
    detail: 'Rencana selesai sewa sudah dekat. Pastikan penghuni jadi keluar atau perpanjang.',
    summary: (f) => [['Sewa', angka(f.count)]],
    rec: () => ['Tanyakan rencana penghuni: perpanjang (ubah Rencana selesai) atau keluar (siapkan pengembalian deposit).', 'Kamar akan kosong? Buka booking untuk tanggal setelahnya.'],
    action: { label: 'Buka Penghuni', href: () => '/penghuni', icon: '/penghuni', need: { area: 'rent' } },
    row: (i) => ({ key: i.id, title: i.name || 'Penghuni', sub: i.room, chip: i.days === 0 ? 'Hari ini' : `${i.days} hari lagi`, tone: i.days <= 3 ? 'warn' : 'void', meta: tgl(i.end), href: `/penghuni?penghuni=${i.occupant}` }),
  },
  tugas_terlambat: {
    title: 'Tugas Operasional Tertunda', icon: '/proyek', area: 'ops,settings',
    reason: (f) => `${angka(f.count)} tugas melewati tenggat`,
    detail: 'Tugas proyek/event yang belum selesai padahal tenggatnya sudah lewat.',
    summary: (f) => [['Tugas', angka(f.count)]],
    rec: () => ['Selesaikan, ubah tenggat, atau alihkan ke anggota tim lain di detail proyek.'],
    action: { label: 'Buka Proyek', href: () => '/proyek', icon: '/proyek', need: { area: 'ops,settings', module: 'u_proyek' } },
    row: (i) => ({ key: i.id, title: i.title, sub: i.project, chip: `lewat ${i.late} hari`, tone: i.late > 7 ? 'bad' : 'warn', meta: `Tenggat ${tgl(i.due)}`, href: `/proyek/${i.project_id}` }),
  },
};

export const followupDef = (code) => FOLLOWUP[code] || null;

// Satu temuan dari server → bahan tampilan. ok(need) = fungsi izin halaman (canArea + modul), disuntik pemanggil.
export function followupView(f, ok = () => true) {
  const d = FOLLOWUP[f?.code];
  if (!d) return null;
  const s = f.summary || {};
  const ff = { ...f, summary: s, items: f.items || [] };
  const act = (a) => (a && ok(a.need) ? { label: a.label, href: a.href(ff), icon: a.icon } : null);
  return {
    code: f.code, title: d.title, icon: d.icon, reason: d.reason(ff), detail: d.detail,
    priority: f.priority, status: f.status || 'baru',
    summary: d.summary(ff).filter(Boolean), rec: d.rec(ff),
    action: act(d.action), second: act(d.second), inlineBarcode: Boolean(d.inlineBarcode),
    rows: ff.items.map((i) => ({ ...d.row(i), objectIds: [i.id, i.order_id, i.conversation_id].filter(Boolean) })),
  };
}

// Urutan daftar: status aktif dulu (baru/proses), lalu prioritas, lalu jumlah. Ditunda di belakang.
export function sortFollowups(list) {
  const st = { baru: 0, proses: 0, ditunda: 1, selesai: 2 };
  return [...(list || [])].filter((f) => FOLLOWUP[f.code])
    .sort((a, b) => (st[a.status] ?? 0) - (st[b.status] ?? 0) || (PRIO_ORDER[a.priority] ?? 9) - (PRIO_ORDER[b.priority] ?? 9) || (b.count || 0) - (a.count || 0));
}

// Filter tab Pusat Tindak Lanjut: semua aktif · prioritas (tinggi) · lainnya (sedang/rendah) · ditunda
export function filterFollowups(list, tab) {
  const s = sortFollowups(list);
  if (tab === 'prioritas') return s.filter((f) => f.status !== 'ditunda' && f.priority === 'tinggi');
  if (tab === 'lainnya') return s.filter((f) => f.status !== 'ditunda' && f.priority !== 'tinggi');
  if (tab === 'ditunda') return s.filter((f) => f.status === 'ditunda');
  return s.filter((f) => f.status !== 'ditunda');
}

// Jumlah yang ditampilkan di Beranda/lencana: temuan aktif (baru/proses), tidak termasuk ditunda
export const openCount = (list) => (list || []).filter((f) => FOLLOWUP[f.code] && (f.status === 'baru' || f.status === 'proses')).length;

// Satu baris riwayat → teks
export function historyLine(e) {
  const d = FOLLOWUP[e.code];
  return { title: d ? d.title : e.code, icon: d ? d.icon : '/aktivitas', event: EVENT[e.event] || e.event, status: STATUS[e.status] || null };
}

// Baris Buat Pembelian dari saran (reorder_suggest) atau cadangan bila barang tidak ada di saran
// (mis. sudah dipesan sebagian): jumlah = 2 × min − stok − dipesan, satuan dasar, harga = modal.
export function purchaseLines(items, suggest) {
  const by = new Map((suggest || []).map((s) => [s.product_id, s]));
  return (items || []).map((i) => {
    const s = by.get(i.id);
    if (s) return { product_id: i.id, name: i.name, stock: n(i.stock), min: n(i.min), base: i.unit, unit: s.unit, unit_qty: n(s.unit_qty) || 1, qty: Math.max(n(s.suggest), 1), price: s.price == null ? null : n(s.price), supplier_id: s.supplier_id || null, supplier: s.supplier || null, on_order: n(i.on_order) };
    const need = Math.max(Math.ceil(2 * n(i.min) - n(i.stock) - n(i.on_order)), 0);
    return { product_id: i.id, name: i.name, stock: n(i.stock), min: n(i.min), base: i.unit, unit: i.unit, unit_qty: 1, qty: need, price: null, supplier_id: null, supplier: null, on_order: n(i.on_order) };
  });
}

// Supplier yang paling banyak disarankan untuk barang terpilih
export function topSupplier(lines) {
  const c = new Map();
  (lines || []).forEach((l) => { if (l.supplier_id) c.set(l.supplier_id, (c.get(l.supplier_id) || 0) + 1); });
  return [...c.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || null;
}

export const purchaseTotals = (lines) => (lines || []).reduce((t, l) => ({
  items: t.items + (n(l.qty) > 0 ? 1 : 0),
  base: t.base + n(l.qty) * (n(l.unit_qty) || 1),
  value: t.value + (l.price == null ? 0 : n(l.qty) * n(l.price)),
  unpriced: t.unpriced + (n(l.qty) > 0 && (l.price == null || l.price === '') ? 1 : 0),
}), { items: 0, base: 0, value: 0, unpriced: 0 });

// Waktu kejadian (zona Asia/Jakarta): "Hari ini, 09.31" · "Kemarin, 14.20" · "28 Nov 2026, 10.15"
export function whenTxt(ts, now = new Date()) {
  if (!ts) return '';
  const t = new Date(ts);
  if (Number.isNaN(t.getTime())) return '';
  const day = (x) => x.toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' });
  const jam = t.toLocaleTimeString('id-ID', { timeZone: 'Asia/Jakarta', hour: '2-digit', minute: '2-digit', hour12: false }).replace(':', '.');
  const d = day(t);
  const y = new Date(now.getTime() - 864e5);
  if (d === day(now)) return `Hari ini, ${jam}`;
  if (d === day(y)) return `Kemarin, ${jam}`;
  return `${tgl(d)}, ${jam}`;
}
