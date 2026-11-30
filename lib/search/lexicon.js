// Kamus Pencarian Bisnis (berbasis aturan, tanpa AI berbayar).
// • SYN: kata sehari-hari / ejaan lain → kata baku. Dipakai untuk kueri DAN teks fitur, jadi "omset" menemukan "Penjualan".
// • PHRASES: frasa beberapa kata yang dibaca sebagai satu makna sebelum dipecah (mis. "belum bayar" → kasbon).
// • STOP: kata tanya/sambung yang tidak ikut dicari ke data.
// Menambah sinonim cukup satu baris di sini; uji: node --test tests/business-search.test.mjs

export const PHRASES = [
  ['hampir habis', 'menipis'], ['mau habis', 'menipis'], ['tinggal sedikit', 'menipis'], ['stok sedikit', 'stok menipis'],
  ['belum bayar', 'kasbon'], ['belum lunas', 'kasbon'], ['belum dibayar', 'kasbon'], ['nggak bayar', 'kasbon'], ['tidak bayar', 'kasbon'],
  ['jatuh tempo', 'jatuhtempo'], ['lewat tempo', 'jatuhtempo'], ['telat bayar', 'jatuhtempo kasbon'],
  ['best seller', 'terlaris'], ['paling laku', 'terlaris'], ['paling laris', 'terlaris'], ['top produk', 'terlaris'], ['produk top', 'terlaris'],
  ['tidak laku', 'tidaklaku'], ['gak laku', 'tidaklaku'], ['nggak laku', 'tidaklaku'], ['kurang laku', 'tidaklaku'], ['slow moving', 'tidaklaku'],
  ['anak kos', 'penghuni'], ['kamar kosong', 'kamar kosong'], ['laba rugi', 'laba'], ['untung rugi', 'laba'],
  ['arus kas', 'aruskas'], ['cash flow', 'aruskas'], ['cashflow', 'aruskas'], ['buku besar', 'bukubesar'], ['neraca saldo', 'neracasaldo'],
  ['purchase order', 'pesanan beli'], ['surat jalan', 'suratjalan'], ['nota kredit', 'notakredit'], ['tutup buku', 'tutupbuku'], ['tutup kasir', 'tutup hari'],
  ['alokasi laba', 'alokasi laba'], ['bagi laba', 'alokasi laba'], ['pos dana', 'pos dana'], ['dana darurat', 'pos dana darurat'],
  ['harga pokok', 'hpp'], ['modal barang', 'hpp'], ['siapa saja', ''], ['berapa banyak', ''], ['ada berapa', ''],
];

export const SYN = {
  // penjualan & pendapatan
  jualan: 'penjualan', jual: 'penjualan', terjual: 'penjualan', omzet: 'penjualan', omset: 'penjualan', sales: 'penjualan', pemasukan: 'penjualan',
  pendapatan: 'penjualan', pemasukkan: 'penjualan', transaksi: 'penjualan', nota: 'nota', struk: 'nota', faktur: 'faktur', invoice: 'tagihan',
  // laba
  untung: 'laba', keuntungan: 'laba', profit: 'laba', cuan: 'laba', rugi: 'laba', margin: 'margin', profitabilitas: 'laba',
  // barang & stok
  produk: 'barang', item: 'barang', produknya: 'barang', barangnya: 'barang', bahan: 'barang', stock: 'stok', stoknya: 'stok', persediaan: 'stok', inventori: 'stok', inventory: 'stok',
  habis: 'habis', kosong: 'kosong', nol: 'habis', menipis: 'menipis', tipis: 'menipis', minim: 'menipis', kurang: 'menipis', restock: 'restok', restok: 'restok',
  laris: 'terlaris', laku: 'terlaris', terlaku: 'terlaris', favorit: 'terlaris', populer: 'terlaris', terlaris: 'terlaris',
  kedaluwarsa: 'kedaluwarsa', kadaluarsa: 'kedaluwarsa', kadaluwarsa: 'kedaluwarsa', expired: 'kedaluwarsa', exp: 'kedaluwarsa',
  // kasbon / piutang
  kasbon: 'kasbon', piutang: 'kasbon', bon: 'kasbon', ngutang: 'kasbon', ngebon: 'kasbon', tempo: 'kasbon', nunggak: 'tunggakan', tunggakan: 'tunggakan', menunggak: 'tunggakan',
  // utang ke supplier
  utang: 'utang', hutang: 'utang', utangnya: 'utang', kewajiban: 'utang',
  // pelanggan & supplier
  customer: 'pelanggan', konsumen: 'pelanggan', pembeli: 'pelanggan', langganan_pelanggan: 'pelanggan', klien: 'pelanggan', client: 'pelanggan',
  pemasok: 'supplier', suplier: 'supplier', suplayer: 'supplier', distributor: 'supplier', vendor: 'supplier', agen: 'supplier',
  // belanja
  kulakan: 'belanja', pembelian: 'belanja', beli: 'belanja', po: 'belanja', purchase: 'belanja',
  // biaya
  biaya: 'pengeluaran', ongkos: 'pengeluaran', beban: 'pengeluaran', expense: 'pengeluaran', keluar: 'pengeluaran', spending: 'pengeluaran',
  // kas & uang
  saldo: 'kas', uang: 'kas', duit: 'kas', cash: 'kas', bank: 'kas', rekening: 'kas',
  // properti
  ruang: 'kamar', unit: 'kamar', kamarnya: 'kamar', penyewa: 'penghuni', tenant: 'penghuni', tagihannya: 'tagihan', bill: 'tagihan', sewa: 'sewa',
  tersedia: 'kosong', kosongan: 'kosong', booking: 'booking', reservasi: 'booking', pesan_kamar: 'booking',
  // jasa
  order: 'pesanan', orderan: 'pesanan', cucian: 'pesanan', laundry: 'pesanan', antrean: 'pesanan', antrian: 'pesanan', telat: 'terlambat', molor: 'terlambat',
  // proyek & event
  project: 'proyek', projek: 'proyek', acara: 'event', kegiatan: 'event',
  // laporan & analisis
  report: 'laporan', rekapan: 'rekap', ringkasan: 'rekap', grafik: 'analisis', tren: 'analisis', trend: 'analisis', statistik: 'analisis', insight: 'analisis', kpi: 'analisis',
  // karyawan
  pegawai: 'karyawan', staf: 'karyawan', staff: 'karyawan', gaji: 'gaji', payroll: 'gaji', absen: 'absensi', absensi: 'absensi',
  // lain-lain
  pajak: 'pajak', ppn: 'pajak', pph: 'pajak', diskon: 'promo', potongan: 'promo', voucher: 'promo', garansi: 'garansi',
  setting: 'pengaturan', settings: 'pengaturan', atur: 'pengaturan', paket: 'langganan', bayar_langganan: 'langganan',
};

// Kata yang dibuang dari kueri data (tetap boleh dipakai untuk pencocokan fitur bila memang judul)
export const STOP = new Set(['yang', 'yg', 'di', 'ke', 'dari', 'untuk', 'utk', 'apa', 'apakah', 'berapa', 'siapa', 'mana', 'saja', 'aja', 'dong', 'ya', 'tolong', 'mohon',
  'cari', 'carikan', 'lihat', 'liat', 'tampilkan', 'tunjukkan', 'buka', 'ada', 'semua', 'seluruh', 'total', 'jumlah', 'data', 'daftar', 'list', 'dan', 'atau', 'saya', 'aku', 'kita',
  'kami', 'ku', 'nya', 'punya', 'sudah', 'udah', 'sama', 'dengan', 'pada', 'by', 'per', 'the', 'is', 'gimana', 'bagaimana', 'cara', 'mau', 'ingin', 'pengen', 'kok', 'sih', 'kah']);

// Kata waktu (dibaca parsePeriod, tidak dikirim sebagai kata cari)
export const TIME_WORDS = new Set(['hari', 'ini', 'kemarin', 'kemaren', 'minggu', 'pekan', 'bulan', 'tahun', 'lalu', 'kemarin', 'terakhir', 'kuartal', 'triwulan', 'sekarang',
  'tadi', 'lusa', 'besok', 'januari', 'februari', 'maret', 'april', 'mei', 'juni', 'juli', 'agustus', 'september', 'oktober', 'november', 'desember',
  'jan', 'feb', 'mar', 'apr', 'jun', 'jul', 'agu', 'agt', 'ags', 'sep', 'okt', 'nov', 'des', 'des', 'harian', 'mingguan', 'bulanan', 'tahunan', 'ytd', 'mtd']);

export const MONTHS = { januari: 1, jan: 1, februari: 2, feb: 2, maret: 3, mar: 3, april: 4, apr: 4, mei: 5, juni: 6, jun: 6, juli: 7, jul: 7, agustus: 8, agu: 8, agt: 8, ags: 8,
  september: 9, sep: 9, oktober: 10, okt: 10, november: 11, nov: 11, desember: 12, des: 12 };
