import { termsFor, relabel } from '@/lib/propertyTerms';
import { educationFeatureEnabled, educationFeatureForPath } from '@/lib/education-settings.mjs';

// Jenis bisnis PRASARA. Setiap jenis punya menu sendiri; data tiap bisnis tetap terpisah.
export const BUSINESS_TYPES = {
  properti: {
    name: 'Properti & Sewa', icon: '🏠', ready: true, home: '/beranda',
    desc: 'Kos, kontrakan, homestay: kamar, penghuni, tagihan bulanan, booking, deposit, keluhan & perbaikan, meteran listrik/air, pengeluaran, laporan.',
    tabs: [['/beranda', 'Dashboard'], ['/properti', 'Properti & Lokasi'], ['/kamar', 'Kamar'], ['/inventaris', 'Inventaris kamar'], ['/penghuni', 'Penghuni'], ['/tagihan', 'Tagihan'],
      ['/pembayaran', 'Pembayaran'], ['/booking', 'Booking kamar'], ['/tarif', 'Tarif & kalender'], ['/kontrak', 'Kontrak sewa'], ['/perbaikan', 'Keluhan & perbaikan'], ['/meteran', 'Meteran listrik/air'], ['/pengeluaran', 'Pengeluaran'], ['/pembelian', 'Pembelian & supplier'], ['/belanja', 'Belanja persediaan'], ['/barang', 'Persediaan'], ['/kontak', 'Supplier'], ['/crm', 'Calon penghuni'], ['/kampanye', 'Kampanye & voucher'], ['/referral', 'Referral'], ['/halaman', 'Portal Bisnis'], ['/media', 'Foto & media'], ['/laporan', 'Laporan'], ['/pembukuan', 'Pembukuan'], ['/anggaran', 'Anggaran'], ['/dana', 'Manajemen Dana'], ['/aset', 'Aset tetap'], ['/analisis', 'Analisis Bisnis'], ['/rekap', 'Rekap Bisnis'], ['/risiko', 'Daftar risiko'],
      ['/langganan', 'Langganan'], ['/pengalaman', 'Pusat Pengalaman'], ['/alur', 'Alur kerja'], ['/integrasi', 'Integrasi'], ['/pengaturan', 'Pengaturan'], ['/persetujuan', 'Persetujuan'], ['/aktivitas', 'Riwayat aktivitas'], ['/otomatisasi', 'Otomatisasi'], ['/konfigurasi', 'Konfigurasi'], ['/sdm', 'SDM & gaji'], ['/karyawan', 'Karyawan'], ['/bisnis', 'Ringkasan pemilik']],
  },
  jasa: {
    name: 'Jasa & Laundry', icon: '🧺', ready: true, home: '/jasa',
    desc: 'Laundry (dan jasa lain): terima pesanan per kg/item, tahap cuci-kering-setrika-QC, nota, DP/lunas, antar-jemput, keluhan, bahan, laporan.',
    tabs: [['/jasa', 'Dashboard'], ['/pesanan', 'Pesanan'], ['/chat', 'Chat pelanggan'], ['/antar', 'Antar jemput'], ['/kas', 'Kas'], ['/layanan', 'Layanan & tahap'], ['/proyek', 'Proyek'], ['/barang', 'Bahan & stok'], ['/resep', 'Bahan per layanan'], ['/belanja', 'Belanja'],
      ['/kontak', 'Pelanggan & supplier'], ['/crm', 'Prospek & tindak lanjut'], ['/halaman', 'Portal Bisnis'], ['/media', 'Foto & media'], ['/laporan-jasa', 'Laporan'], ['/pembukuan', 'Pembukuan'], ['/anggaran', 'Anggaran'], ['/dana', 'Manajemen Dana'], ['/aset', 'Aset tetap'], ['/analisis', 'Analisis Bisnis'], ['/rekap', 'Rekap Bisnis'], ['/risiko', 'Daftar risiko'],
      ['/langganan', 'Langganan'], ['/pengalaman', 'Pusat Pengalaman'], ['/alur', 'Alur kerja'], ['/integrasi', 'Integrasi'], ['/pengaturan', 'Pengaturan'], ['/persetujuan', 'Persetujuan'], ['/aktivitas', 'Riwayat aktivitas'], ['/otomatisasi', 'Otomatisasi'], ['/konfigurasi', 'Konfigurasi'], ['/sdm', 'SDM & gaji'], ['/karyawan', 'Karyawan'], ['/bisnis', 'Ringkasan pemilik']],
  },
  kustom: {
    name: 'Bisnis lain (Business Builder)', icon: '🧩', ready: true, home: '/kerja',
    desc: 'Usaha yang belum ada di daftar (bengkel, salon, katering, dll.): susun sendiri jenis data, formulir, status & alur kerja, peran, dan laporan.',
    tabs: [['/kerja', 'Dashboard'], ['/halaman', 'Portal Bisnis'], ['/proyek', 'Proyek'], ['/catatan', 'Catatan'], ['/kas', 'Kas & biaya'], ['/laporan-kustom', 'Laporan'], ['/builder', 'Business Builder'], ['/pembukuan', 'Pembukuan'], ['/anggaran', 'Anggaran'], ['/dana', 'Manajemen Dana'], ['/aset', 'Aset tetap'], ['/analisis', 'Analisis Bisnis'], ['/rekap', 'Rekap Bisnis'], ['/risiko', 'Daftar risiko'],
      ['/langganan', 'Langganan'], ['/pengalaman', 'Pusat Pengalaman'], ['/alur', 'Alur kerja'], ['/integrasi', 'Integrasi'], ['/pengaturan', 'Pengaturan'], ['/persetujuan', 'Persetujuan'], ['/aktivitas', 'Riwayat aktivitas'], ['/konfigurasi', 'Konfigurasi'], ['/sdm', 'SDM & gaji'], ['/karyawan', 'Karyawan'], ['/bisnis', 'Ringkasan pemilik']],
  },
  retail: {
    name: 'Retail & Grosir', icon: '🛒', ready: true, home: '/toko',
    desc: 'Toko sembako, minimarket, grosir: kasir, stok multi-satuan, belanja ke supplier, kas, kasbon, laporan laba.',
    tabs: [['/toko', 'Toko'], ['/kasir', 'Kasir'], ['/penjualan', 'Penjualan'], ['/pesanan-online', 'Pesanan Online'], ['/grosir', 'Pesanan grosir'], ['/chat', 'Chat pelanggan'], ['/promo', 'Promo & bundling'], ['/konsinyasi', 'Konsinyasi'], ['/shift', 'Shift kasir'], ['/tutup-hari', 'Tutup harian'], ['/komisi', 'Komisi kasir'], ['/garansi', 'Garansi & nomor seri'], ['/belanja', 'Belanja'], ['/kas', 'Kas & kasbon'], ['/barang', 'Barang & stok'], ['/mutasi', 'Mutasi stok'], ['/kontak', 'Pelanggan & supplier'], ['/crm', 'Prospek & tindak lanjut'], ['/halaman', 'Portal Bisnis'], ['/media', 'Foto & media'], ['/laporan-toko', 'Laporan'], ['/pembukuan', 'Pembukuan'], ['/anggaran', 'Anggaran'], ['/dana', 'Manajemen Dana'], ['/aset', 'Aset tetap'], ['/analisis', 'Analisis Bisnis'], ['/analisis/product-intelligence', 'Product Intelligence'], ['/rekap', 'Rekap Bisnis'], ['/risiko', 'Daftar risiko'], ['/langganan', 'Langganan'], ['/pengalaman', 'Pusat Pengalaman'], ['/alur', 'Alur kerja'], ['/integrasi', 'Integrasi'], ['/pengaturan', 'Pengaturan'], ['/persetujuan', 'Persetujuan'], ['/aktivitas', 'Riwayat aktivitas'], ['/otomatisasi', 'Otomatisasi'], ['/konfigurasi', 'Konfigurasi'], ['/sdm', 'SDM & gaji'], ['/karyawan', 'Karyawan'], ['/bisnis', 'Ringkasan pemilik']],
  },
};
// Event (Event/Wedding Organizer, seminar, konser, …): bisnis kustom kategori event memakai workspace Event di atas Mesin Proyek
// (keputusan pemilik E1, 22 Nov 2026) — menu Business Builder (Acara/Klien/…) tidak ditampilkan; datanya tidak disentuh.
export const isEvent = (kos) => kos?.business_type === 'kustom' && kos?.category_code === 'event';
const EVENT = {
  name: 'Event Organizer', icon: '🎪', ready: true, home: '/event',
  desc: 'Event, wedding, seminar, konser: booking & penawaran, jadwal & tim, pelanggan, vendor, inventaris, DP & pelunasan, anggaran & laba per event.',
  tabs: [['/event', 'Beranda'], ['/proyek', 'Event / Kegiatan'], ['/booking-event', 'Booking & Pesanan'], ['/kontak', 'Pelanggan (Client)'], ['/jadwal', 'Jadwal & Tim'],
    ['/vendor', 'Vendor'], ['/aset', 'Inventaris & Properti'], ['/kas', 'Keuangan'], ['/pembukuan', 'Pembukuan'], ['/anggaran', 'Anggaran bulanan'], ['/dana', 'Manajemen Dana'], ['/risiko', 'Daftar risiko'], ['/analisis', 'Laporan & Analisis'],
    ['/langganan', 'Langganan'], ['/pengalaman', 'Pusat Pengalaman'], ['/alur', 'Alur kerja'], ['/integrasi', 'Integrasi'], ['/pengaturan', 'Pengaturan'], ['/persetujuan', 'Persetujuan'],
    ['/aktivitas', 'Riwayat aktivitas'], ['/konfigurasi', 'Konfigurasi'], ['/sdm', 'SDM & gaji'], ['/karyawan', 'Karyawan'], ['/catatan', 'Catatan tambahan'], ['/builder', 'Business Builder'], ['/bisnis', 'Ringkasan pemilik']],
};
// Kuliner (warung, kafe, katering) berjalan di mesin Jasa dengan istilah & menu dapur sendiri
export const isKuliner = (kos) => kos?.business_type === 'jasa' && (kos?.template_code === 'kuliner' || kos?.category_code === 'kuliner');
const KULINER = {
  name: 'Kuliner', icon: '🍽️', home: '/jasa',
  desc: 'Warung, kafe, katering: pesanan makan di tempat/bungkus/antar, layar dapur, menu & harga, bahan, kas, laporan.',
  rename: { '/layanan': 'Menu & tahap', '/resep': 'Resep & food cost', '/antar': 'Pengantaran', '/kontak': 'Pelanggan & supplier' },
};
export const isEducation = (kos) => kos?.business_type === 'kustom' && (
  kos.category_code === 'pendidikan' ||
  ((!kos.category_code || kos.category_code === 'lainnya') &&
    (kos.template_code === 'bb_pendidikan' || kos.bb?.template === 'bb_pendidikan'))
);

export const typeOf = (kos) => {
  if (isEvent(kos)) return EVENT;
  const t = BUSINESS_TYPES[kos?.business_type] || BUSINESS_TYPES.properti;
  if (t === BUSINESS_TYPES.properti) {
    const terms = termsFor(kos);
    return terms.key === 'kos' ? t : { ...t, tabs: t.tabs.map(([h, l]) => [h, relabel(l, terms)]) };
  }
  if (isEducation(kos)) return { ...t, name: 'Pendidikan & Pelatihan', icon: '🎓', desc: 'Les, bimbel, kursus, sekolah, dan pelatihan.', tabs: [t.tabs[0], ['/pendaftaran','Pendaftaran'], ['/program-paket','Program & Paket'], ['/pengajar',kos.edu_settings?.instructor_label || 'Pengajar'], ['/chat','Komunikasi'], ...t.tabs.slice(1)] };
  if (!isKuliner(kos)) return t;
  const tabs = t.tabs.flatMap(([h, l]) => (h === '/pesanan' ? [[h, l], ['/dapur', 'Dapur'], ['/meja', 'Meja & reservasi']] : [[h, KULINER.rename[h] || l]]));
  return { ...t, ...KULINER, tabs };
};

// ---- Peran karyawan (sama dengan role_allows di database; database tetap penentu akhir) ----
export const ROLES = {
  pemilik: { name: 'Pemilik', desc: 'Semua menu.' },
  pengelola: { name: 'Pengelola', desc: 'Semua menu termasuk Pengaturan, kecuali Langganan dan Karyawan.' },
  kasir: { name: 'Kasir', desc: 'Kasir dan riwayat penjualannya sendiri; bisa meminta pembatalan/retur ke pemilik. Tidak melihat harga modal, laba, kas, atau laporan.' },
  gudang: { name: 'Staf gudang', desc: 'Barang & stok dan Belanja (pesan & terima barang).' },
  penjaga: { name: 'Penjaga', desc: 'Kamar, penghuni, tagihan, pembayaran. Tidak melihat pengeluaran dan laporan.' },
  operator: { name: 'Petugas proses', desc: 'Jasa: melihat antrean dan memindahkan tahap pesanan (cuci, setrika, dll.), mencatat keluhan. Tidak melihat uang, tidak bisa menerima bayar atau menyerahkan pesanan. Bisnis kustom: mencatat dan memindahkan status sesuai aturan alur; tidak melihat laporan & field yang disembunyikan.' },
};
const ALLOW = { pengelola: (a) => a !== 'team', kasir: (a) => a === 'sell', gudang: (a) => a === 'stock', penjaga: (a) => a === 'rent', operator: (a) => a === 'ops' };
export const roleOf = (kos) => kos?.my_role || 'pemilik';
// my_areas = modul yang dipilih pemilik untuk karyawan ini (Paket Bisnis/Pro; dari my_access, sudah dicek paketnya di server)
export const canArea = (kos, areas) => {
  const r = roleOf(kos);
  if (r === 'pemilik' || !areas) return true;
  if (Array.isArray(kos?.my_areas)) return areas.split(',').some((a) => a !== 'team' && kos.my_areas.includes(a));
  return areas.split(',').some((a) => ALLOW[r]?.(a));
};
// Nama area untuk pengaturan akses per modul (sama dengan team_areas di database)
export const AREA_NAMES = {
  sell: ['Kasir & penjualan', 'Kasir, pesanan, nota, meja'], stock: ['Barang, stok & belanja', 'Barang, stok, supplier, pesanan & terima barang'],
  finance: ['Uang & laporan', 'Kas, pengeluaran, laba, pembukuan, anggaran, laporan'], rent: ['Kamar, penghuni & tagihan', 'Kamar, penghuni, booking, tagihan, pembayaran'],
  ops: ['Proses pekerjaan', 'Antrean & tahap pesanan, dapur, catatan kerja'], settings: ['Pengaturan', 'Konfigurasi, halaman bisnis, otomatisasi, layanan/menu'],
};
// Area tiap halaman: sell, stock, finance, rent, team
const AREA = {
  '/pendaftaran': 'ops', '/program-paket': 'ops', '/pengajar': 'team,finance',
  '/beranda': 'rent', '/properti': 'finance,settings', '/inventaris': 'rent', '/tarif': 'rent', '/kontrak': 'rent', '/dokumen/kontrak': 'rent', '/pembelian': 'finance', '/referral': 'rent', '/kampanye': 'settings,rent', '/kamar': 'rent', '/penghuni': 'rent', '/tagihan': 'rent', '/pembayaran': 'rent', '/notifikasi': 'rent', '/kwitansi': 'rent', '/perbaikan': 'rent', '/meteran': 'rent', '/booking': 'rent',
  '/pengeluaran': 'finance', '/laporan-toko': 'finance', '/laporan': 'finance', '/laporan-analisis': 'finance', '/tindak-lanjut': '', '/tindak-lanjut/pembelian': 'stock', '/langganan': 'team', '/pengaturan': 'settings', '/pengalaman': 'settings', '/alur': 'settings', '/integrasi': 'settings', '/konfigurasi': 'settings', '/otomatisasi': 'settings', '/persetujuan': '', '/aktivitas': '', '/kontak': 'stock,finance', '/karyawan': 'team', '/sdm': '', '/dokumen/gaji': '', '/bisnis': 'finance', '/finance': 'finance', '/pembukuan': 'finance', '/anggaran': 'finance', '/dana': 'finance', '/aset': 'finance', '/analisis': 'finance', '/rekap': 'finance', '/laporan-investor': 'finance', '/konsolidasi': 'finance', '/risiko': '', '/proyek': '', '/event': '', '/booking-event': '', '/jadwal': '', '/vendor': 'stock,finance',
  '/toko': 'finance', '/kasir': 'sell', '/penjualan': 'sell,finance', '/grosir': 'sell,finance', '/pesanan-online': 'sell,finance', '/promo': 'finance', '/konsinyasi': 'stock,finance', '/dokumen': 'sell,finance', '/shift': 'sell,finance', '/tutup-hari': 'finance', '/komisi': 'finance', '/garansi': 'sell,stock', '/struk': 'sell,finance', '/belanja': 'stock', '/barang': 'stock', '/resep': 'stock,finance', '/kas': 'finance', '/pengingat': 'stock,finance', '/label': 'stock', '/mutasi': 'stock', '/crm': 'sell,rent', '/halaman': 'settings', '/media': 'settings,rent,stock,sell', '/jasa': 'sell,ops,finance', '/pesanan': 'sell,ops', '/chat': 'sell,ops', '/antar': 'sell,ops', '/dapur': 'sell,ops', '/meja': 'sell', '/nota': 'sell', '/layanan': 'settings', '/laporan-jasa': 'finance', '/kerja': 'ops,settings,finance', '/catatan': 'ops', '/laporan-kustom': 'finance', '/builder': 'settings', '/konfirmasi': 'settings',
};
// Bisnis yang belum aktif (dibuat lewat pendaftaran & menunggu Pusat Konfirmasi): hanya menu setup yang terbuka
export const SETUP_STATUS = { draft: ['Draf', 'void'], needs_information: ['Perlu informasi', 'warn'], pending_owner_confirmation: ['Menunggu pemilik', 'info'], approved: ['Disetujui', 'good'], active: ['Aktif', 'good'], rejected: ['Ditolak', 'bad'], paused: ['Ditunda', 'void'] };
export const isDraft = (kos) => Boolean(kos?.setup_status) && kos.setup_status !== 'active';
const LINK_PREVIEW_TAB = ['/pengaturan/tampilan-link', 'Tampilan Link'];
const DRAFT_PATHS = (kos) => ['/pencarian', '/konfirmasi', LINK_PREVIEW_TAB[0], ...(kos?.business_type === 'kustom' ? ['/builder'] : []), '/bisnis', '/learning-center', '/bantuan', '/operasional', '/akun'];
const areaOf = (path, kos) => { if (path === '/chat' && isEducation(kos)) return 'ops,settings'; const k = Object.keys(AREA).filter((h) => path.startsWith(h)).sort((a, b) => b.length - a.length)[0]; return k ? AREA[k] : null; };
// Menu milik modul opsional (Module Registry di database). Modul nonaktif = menunya disembunyikan & server menolak.
export const PATH_MODULE = { '/pengeluaran': 'p_pengeluaran', '/notifikasi': 'p_pengingat', '/belanja': 'r_belanja', '/konsinyasi': 'r_konsinyasi', '/kontak': 'r_kontak', '/shift': 'r_shift', '/label': 'r_label', '/pengingat': 'r_pengingat', '/karyawan': 'u_karyawan', '/finance': 'u_akuntansi', '/pembukuan': 'u_akuntansi', '/crm': 'u_crm', '/halaman': 'u_halaman', '/perbaikan': 'p_perbaikan', '/inventaris': 'p_inventaris', '/tarif': 'p_tarif', '/kontrak': 'p_kontrak', '/dokumen/kontrak': 'p_kontrak', '/referral': 'p_referral', '/kampanye': 'p_kampanye', '/pembelian': 'p_pembelian', '/meteran': 'p_meteran', '/booking': 'p_booking', '/grosir': 'u_penawaran', '/pesanan-online': 'u_penawaran', '/dokumen/grosir': 'u_penawaran', '/sdm': 'u_sdm', '/pengajar': 'u_sdm', '/promo': 'r_promo', '/garansi': 'r_garansi', '/resep': 'j_resep', '/aset': 'u_aset', '/dokumen/gaji': 'u_sdm', '/proyek': 'u_proyek', '/booking-event': 'u_proyek', '/jadwal': 'u_proyek', '/vendor': 'r_kontak' };
// Untuk bisnis jasa, menu Barang adalah "Bahan & stok" (modul j_bahan)
const TYPE_PATH_MODULE = { jasa: { '/barang': 'j_bahan', '/antar': 'j_antar' }, kustom: { '/kas': 'k_kas' }, properti: { '/barang': 'r_belanja' } };
const moduleOfPath = (path, kos) => { const map = { ...PATH_MODULE, ...(TYPE_PATH_MODULE[kos?.business_type] || {}) }; const k = Object.keys(map).find((h) => path === h || path.startsWith(h + '/')); return k ? map[k] : null; };
export const moduleOn = (kos, code) => !kos?.modules || !code || kos.modules.includes(code);
export function educationModuleOff(kos, path) {
  if (!isEducation(kos)) return null;
  const clean = path.split(/[?#]/,1)[0];
  const key = educationFeatureForPath(clean);
  if (!key) return null;
  const settings = kos.edu_settings;
  if (key === 'materials' && ['/catatan/materi_tugas','/catatan/materi'].includes(clean)) {
    return educationFeatureEnabled(settings,'materials') || educationFeatureEnabled(settings,'assignments') ? null : key;
  }
  return educationFeatureEnabled(settings,key) ? null : key;
}
export const pathModuleOff = (kos, path) => { const m = moduleOfPath(path, kos); if(m==='u_halaman'&&isEducation(kos))return null; return m && !moduleOn(kos, m) ? m : null; };
// Mutasi stok: untuk karyawan hanya muncul bila ada >1 lokasi; pemilik selalu melihatnya (berisi cara menambah cabang/gudang)
export const multiLoc = (kos) => (kos?.locs?.list?.length || 0) > 1;
// /risiko: pengelola (finance/settings) atau PIC yang punya risiko terbuka (kos.my_risks dari my_access)
// /chat: hanya bila pelanggan punya jalan untuk mengirim chat (halaman bisnis, atau portal grosir di toko)
const relevant = (kos, h) => (h !== '/chat' || isEducation(kos) || moduleOn(kos, 'u_halaman') || (kos?.business_type === 'retail' && moduleOn(kos, 'u_penawaran'))) && (h !== '/mutasi' || multiLoc(kos) || canArea(kos, 'team')) && (!h.startsWith('/risiko') || canArea(kos, 'finance') || canArea(kos, 'settings') || (kos?.my_risks || 0) > 0);
export const tabsFor = (kos) => isDraft(kos)
  ? [['/konfirmasi', 'Pusat Konfirmasi'], LINK_PREVIEW_TAB, ...(kos.business_type === 'kustom' ? [['/builder', 'Business Builder']] : []), ['/bisnis', 'Ringkasan pemilik']].filter(([h]) => canArea(kos, areaOf(h, kos)))
  : [...typeOf(kos).tabs.flatMap((t) => (t[0] === '/catatan' && !isEvent(kos) && kos?.bb?.active && kos.bb.menu.length ? kos.bb.menu.filter(([key]) => key !== 'program' || !isEducation(kos)).map(([key, name]) => [`/catatan/${key}`, isEducation(kos) ? ({kelas:'Kelas & Kelompok',sesi:'Jadwal & Sesi',siswa:kos.edu_settings?.participant_label || 'Peserta',peserta:kos.edu_settings?.participant_label || 'Peserta'}[key] || name) : name]) : [t])),
     ['/finance', 'PRASARA Finance'], ['/tindak-lanjut', 'Tindak Lanjut'], ['/laporan-analisis', 'Laporan & Analisis'], LINK_PREVIEW_TAB, ...(kos?.category_code ? [['/konfirmasi', 'Pusat Konfirmasi']] : [])].filter(([h]) => canArea(kos, areaOf(h, kos)) && !pathModuleOff(kos, h) && !educationModuleOff(kos,h) && relevant(kos, h));
// 4 menu utama di navigasi bawah (sisanya di "Lainnya"), sesuai peran
const PRIMARY = { properti: ['/beranda', '/kamar', '/tagihan', '/pembayaran'], retail: ['/toko', '/kasir', '/barang', '/laporan-toko'], jasa: ['/jasa', '/pesanan', '/kas', '/laporan-jasa'], kustom: ['/kerja', '/catatan', '/laporan-kustom', '/builder'] };
export const primaryTabs = (kos) => {
  const all = tabsFor(kos);
  const want = isDraft(kos) ? ['/konfirmasi'] : isEvent(kos) ? ['/event', '/proyek', '/jadwal', '/kas'] : isKuliner(kos) ? ['/jasa', '/pesanan', '/dapur', '/kas'] : PRIMARY[kos?.business_type] || PRIMARY.properti;
  const first = want.map((h) => all.find(([x]) => x === h)).filter(Boolean);
  return [...first, ...all.filter((t) => !first.includes(t))].slice(0, 4);
};
export const homeOf = (kos) => { if (isDraft(kos)) return '/konfirmasi'; const t = typeOf(kos); return canArea(kos, areaOf(t.home)) ? t.home : tabsFor(kos)[0]?.[0] || '/bantuan'; };

// Halaman yang boleh dibuka untuk setiap jenis bisnis (halaman lain milik jenis berbeda)
export const SHARED_PATHS = ['/finance', '/modul/', '/tindak-lanjut', '/pencarian', '/laporan-analisis', '/konsolidasi', '/laporan-investor', '/bisnis', '/learning-center', '/bantuan', '/admin', '/karyawan', '/buka', '/operasional', '/akun', '/dokumen/gaji', '/pusat-notifikasi'];
export const pathOfType = (kos, path) => path.startsWith('/analisis/product-intelligence') ? kos?.business_type === 'retail' : SHARED_PATHS.some((p) => path.startsWith(p)) || (path.startsWith('/konfirmasi') && Boolean(kos?.category_code || isDraft(kos))) || typeOf(kos).tabs.some(([h]) => path.startsWith(h))
  || ((kos?.business_type || 'properti') === 'properti' && ['/notifikasi', '/kwitansi', '/dokumen/kontrak'].some((p) => path.startsWith(p)))
  || (kos?.business_type === 'retail' && ['/struk', '/pengingat', '/label', '/dokumen/grosir'].some((p) => path.startsWith(p)))
  || (kos?.business_type === 'jasa' && path.startsWith('/nota/'));
export const pathAllowed = (kos, path) => (!isDraft(kos) || DRAFT_PATHS(kos).some((p) => path === p || path.startsWith(p + '/') || path.startsWith(p + '?'))) && pathOfType(kos, path) && canArea(kos, areaOf(path, kos)) && !pathModuleOff(kos, path) && !educationModuleOff(kos,path) && relevant(kos, path.startsWith('/mutasi') ? '/mutasi' : path);
