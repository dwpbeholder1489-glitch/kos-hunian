export const topics = {
  ritel: { label: 'Ritel & Grosir', icon: 'store', href: 'bagian-E', steps: [
    ['Tambah produk', 'Buat data produk dan lengkapi informasi dasar.', 'langkah-25'],
    ['Atur satuan & harga', 'Tentukan pcs, renteng, dus, dan harga jual.', 'satuan-harga-ritel'],
    ['Catat penjualan pertama', 'Pilih barang, periksa keranjang, lalu bayar.', 'penjualan-pertama'],
    ['Cek stok & struk', 'Buka panduan Barang & Stok dan Penjualan.', 'stok-dan-struk'],
  ] },
  properti: { label: 'Properti & Sewa', icon: 'bed', href: 'bagian-A', steps: [
    ['Siapkan kamar dan tarif', 'Lengkapi fasilitas, tarif sewa, dan status kamar.', 'langkah-3'],
    ['Masukkan penghuni', 'Atur tanggal mulai sewa dan batas bayar pertama.', 'langkah-4'],
    ['Periksa tagihan', 'Lihat tagihan, jatuh tempo, dan sisa pembayaran.', 'langkah-6'],
    ['Catat pembayaran', 'Cek uang sudah masuk sebelum verifikasi.', 'langkah-7'],
  ] },
  kuliner: { label: 'Kuliner', icon: 'food', href: 'bagian-M', steps: [
    ['Siapkan menu', 'Atur menu dan tipe pesanan yang dilayani.', 'langkah-67'],
    ['Catat pesanan', 'Pilih pesanan meja, bungkus, atau antar.', 'langkah-67'],
    ['Proses di dapur', 'Pindahkan pesanan sesuai tahap pengerjaan.', 'langkah-67'],
    ['Selesaikan tagihan meja', 'Bayar sekaligus atau pisahkan tagihan.', 'langkah-69'],
  ] },
  jasa: { label: 'Jasa & Laundry', icon: 'shirt', href: 'bagian-G', steps: [
    ['Atur layanan & tahap', 'Isi tarif, satuan, dan urutan pengerjaan.', 'langkah-45'],
    ['Terima pesanan', 'Catat pesanan dan siapkan nota untuk pelanggan.', 'langkah-46'],
    ['Perbarui tahap proses', 'Pantau pekerjaan sampai siap diserahkan.', 'langkah-47'],
    ['Serahkan dan catat pembayaran', 'Selesaikan pesanan di menu Pesanan.', 'langkah-48'],
  ] },
  pendidikan: { label: 'Pendidikan', icon: 'education', href: 'mulai-pendidikan', steps: [
    ['Siapkan program & paket', 'Atur program, biaya, dan pilihan paket.', 'program-pendidikan'],
    ['Daftarkan peserta', 'Tinjau pendaftaran dan konfirmasi penempatan.', 'peserta-pendidikan'],
    ['Atur kelas dan jadwal', 'Tentukan pengajar, peserta, dan sesi kelas.', 'kelas-pendidikan'],
    ['Catat absensi & tagihan', 'Periksa kehadiran, pembayaran, dan kuitansi.', 'absensi-tagihan-pendidikan'],
  ] },
};

export const quickGuides = [
  { id:'ubah-harga-keranjang', title:'Ubah harga jual di keranjang', menu:'Kasir › Keranjang', keywords:'harga manual nominal edit kalkulator potongan transaksi', steps:['Buka Keranjang dan ketuk nominal harga di baris barang.', 'Isi harga jual per satuan yang sedang dipilih. Tekan Simpan harga, atau Batal untuk kembali.', 'Periksa subtotal. Perubahan hanya berlaku untuk baris transaksi ini dan tidak mengubah harga master di Barang & stok.'] },
  { id:'ekspor-keranjang', title:'Ekspor & bagikan keranjang', menu:'Kasir › Keranjang › ⋯', keywords:'PDF export bagikan kirim share whatsapp ringkasan', steps:['Buka Keranjang yang sudah berisi barang.', 'Ketuk titik tiga di kanan atas, lalu pilih Ekspor PDF untuk mengunduh atau Bagikan untuk membagikan ringkasan.', 'Ringkasan bukan struk pembayaran. Mengekspor atau membagikan tidak menyelesaikan checkout, mengurangi stok, atau menyertakan modal dan HPP.'] },
  { id:'satuan-harga-ritel', title:'Atur satuan & harga', menu:'Barang & stok › Ubah barang', keywords:'pcs dus renteng konversi modal grosir harga jual kemasan', steps:['Pilih satuan dasar, misalnya pcs. Tambahkan satuan jual, misalnya renteng atau dus.', 'Isi jumlah satuan dasar per kemasan. Contoh: 1 renteng = 10 pcs.', 'Isi harga jual tiap satuan yang dipakai, lalu simpan. Periksa kembali satuan dan harga di Kasir.'] },
  { id:'penjualan-pertama', title:'Catat penjualan pertama', menu:'Kasir › Keranjang › Bayar', keywords:'jual transaksi pertama bayar checkout tunai QRIS kasbon toko', steps:['Buka Kasir, cari produk yang sudah memiliki harga jual, lalu tambahkan ke keranjang.', 'Periksa varian, satuan, jumlah, harga, dan total yang harus dibayar.', 'Pilih metode pembayaran yang sesuai dan selesaikan transaksi. Simpan atau bagikan struk bila diperlukan.'], more:'langkah-26' },
  { id:'stok-dan-struk', title:'Cek stok & struk setelah transaksi', menu:'Penjualan · Barang & stok', keywords:'stok fisik riwayat kasir nota kuitansi resi cetak PDF', steps:['Buka transaksi di Penjualan dan bandingkan jumlah serta satuan barang dengan yang benar-benar diserahkan.', 'Buka Barang & stok untuk memeriksa stok setelah penjualan. Jika ada selisih, periksa Riwayat stok sebelum mengoreksi.', 'Buka struk dari detail transaksi untuk mencetak atau membagikannya. Struk berbeda dari ringkasan keranjang sebelum bayar.'] },
  { id:'program-pendidikan', title:'Siapkan program & paket', menu:'Pendidikan › Program & Paket', keywords:'bimbel kursus sekolah renang les biaya siswa kelas', steps:['Buat program yang akan ditawarkan, lalu lengkapi nama, deskripsi, dan pilihan paket.', 'Tentukan biaya dan cek informasi yang akan dilihat calon peserta sebelum ditayangkan di Portal Bisnis.'] },
  { id:'peserta-pendidikan', title:'Daftarkan peserta', menu:'Pendidikan › Peserta · Pendaftaran Online', keywords:'bimbel kursus siswa murid wali formulir daftar portal', steps:['Tambah peserta melalui menu Peserta, atau tinjau permintaan yang masuk lewat Pendaftaran Online.', 'Periksa identitas, program dan paket yang dipilih, lalu konfirmasi penempatan sesuai alur bisnis Anda.'] },
  { id:'kelas-pendidikan', title:'Atur kelas dan jadwal', menu:'Pendidikan › Kelas · Jadwal', keywords:'bimbel kursus siswa guru pengajar sesi jam kapasitas', steps:['Siapkan kelas untuk program yang sesuai dan tetapkan pengajar serta daftar peserta.', 'Tambahkan sesi di Jadwal. Periksa jam, lokasi, dan kapasitas sebelum membagikannya.'] },
  { id:'absensi-tagihan-pendidikan', title:'Catat absensi & tagihan', menu:'Pendidikan › Absensi · Tagihan & Pembayaran', keywords:'bimbel kursus murid hadir SPP bayar bukti kuitansi portal', steps:['Buka sesi di Absensi dan catat kehadiran tiap peserta.', 'Buat tagihan sesuai program atau paket. Jika pembayaran sudah diterima, catat ke Kas atau Bank dan unduh kuitansi bila dibutuhkan.'] },
];
export const shortcuts = { 141:'baca-rekap-bisnis', 142:'arsip-rekap-bisnis', 144:'aktifkan-notifikasi' };
const kasirIds = new Set(['ubah-harga-keranjang','ekspor-keranjang','penjualan-pertama']);
export const kasirPath = (id) => id === 'langkah-26' ? '/panduan/kasir#panduan-kasir-lengkap' :
  kasirIds.has(id) ? '/panduan/kasir#' + id : undefined;

export function kasirTopic({ id, title, menu }) {
  if (kasirPath(id)) return 'ritel';
  if (/\b(?:kasir|keranjang)\b/i.test(title) && /\b(?:kasir|keranjang)\b/i.test(menu)) return 'ritel';
  return undefined;
}

// Assign whole sections only when the scope is unambiguous. Mixed sections
// receive per-article overrides; an unassigned article remains general.
const topicSections = {
  properti: ['B','C','H','N','AR','AT'],
  ritel: ['E','R','W','Y','Z','AA','AB','AC','AE','AF','AG','AI'],
  jasa: ['G','L','V'],
  kuliner: ['V'],
  event: ['AU'],
};
const propertySteps = new Set([3,4,5,19,20,21]);
const kulinerSteps = new Set([67,69]);
const retailSteps = new Set([33,34]);
const retailShort = new Set(['satuan-harga-ritel','stok-dan-struk']);
const educationShort = new Set(['program-pendidikan','peserta-pendidikan','kelas-pendidikan','absensi-tagihan-pendidikan']);
export function guideTopics(item) {
  const {id, section, step} = item;
  if (kasirTopic(item) || retailShort.has(id) || retailSteps.has(step)) return ['ritel'];
  if (educationShort.has(id)) return ['pendidikan'];
  if (propertySteps.has(step)) return ['properti'];
  if (kulinerSteps.has(step)) return ['kuliner'];
  if (section === 'AP') return ['ritel','jasa'];
  return Object.entries(topicSections).filter(([,sections]) => sections.includes(section)).map(([topic]) => topic);
}

export function searchForTopic(index, query, topic) {
  return findGuides(index.filter((item) => {
    const scopes = item.topics ?? (item.topic ? [item.topic] : []);
    return !scopes.length || scopes.includes(topic);
  }), query);
}

export const popular = [
  ['Ubah harga jual di keranjang','ubah-harga-keranjang'],
  ['Ekspor & bagikan keranjang','ekspor-keranjang'],
  ['Baca Rekap Bisnis','baca-rekap-bisnis'],
];

export const relatedByTopic = {
  ritel: popular,
  properti: [['Deposit penghuni','langkah-51'],['Booking kamar','langkah-54'],['Ingatkan penghuni','langkah-9']],
  kuliner: [['Pesanan meja dan dapur','langkah-67'],['Reservasi dan tagihan meja','langkah-69']],
  jasa: [['Pesanan dan nota jasa','langkah-46'],['Atur antar jemput','langkah-65']],
  pendidikan: [['Program dan paket','program-pendidikan'],['Jadwal kelas','kelas-pendidikan'],['Absensi dan tagihan','absensi-tagihan-pendidikan']],
};

function normalize(value) {
  return value.toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}
const synonyms = {
  edit:['ubah','koreksi'], ubah:['edit','koreksi'], ekspor:['export','unduh','pdf'], export:['ekspor','unduh','pdf'],
  struk:['nota','kwitansi','kuitansi'], kuitansi:['kwitansi','struk','nota'], kwitansi:['kuitansi','struk','nota'],
  retail:['ritel','toko'], ritel:['retail','toko'], bimbel:['pendidikan','kursus'], siswa:['murid','peserta'],
  wajib:['harus'], share:['bagikan','kirim'], stok:['persediaan'], persediaan:['stok'], wa:['whatsapp'],
};
const stop = new Set(['cara','bagaimana','untuk','ke','di','dan','yang','dari','mau','ingin','saya']);
export function findGuides(index, query) {
  const clean = normalize(query);
  if (!clean) return [];
  const terms = [...new Set(clean.split(' ').filter((t) => !stop.has(t)))];
  if (!terms.length) return [];
  return index.map((item) => {
    const title = normalize(item.title);
    const menu = normalize(item.menu || '');
    const context = normalize(item.keywords || '');
    let score = title.includes(clean) ? 20 : 0;
    for (const term of terms) {
      const alternatives = [term, ...(synonyms[term] || [])];
      const hit = alternatives.some((a) => title.includes(a)) ? 8 : alternatives.some((a) => menu.includes(a)) ? 4 :
        alternatives.some((a) => context.includes(a)) ? 2 : 0;
      if (!hit) return null;
      score += hit;
    }
    return { ...item, score };
  }).filter(Boolean).sort((a,b) => b.score - a.score);
}
