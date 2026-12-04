// Definisi alat MCP Asisten Bisnis (ChatGPT & Claude). Dipakai app/api/assistant/mcp/route.js dan diuji
// tests/business-assistant-tools.test.mjs. Kode `tool` harus sama dengan kode di assistant_caps / assistant_mcp_call (database).
const date = { type: 'string', format: 'date', description: 'Tanggal YYYY-MM-DD (WIB)' };
const period = {
  type: 'object', properties: { from: date, to: date }, required: ['from', 'to'], additionalProperties: false,
};
const READ = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };
const DRAFT = { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false };
const id = (description) => ({ type: 'string', format: 'uuid', description });
const kunci = { type: 'string', maxLength: 80, description: 'Opsional: kunci unik agar tidak tercatat dua kali' };
const keterangan = { type: 'string', maxLength: 200 };
const rupiah = { type: 'number', minimum: 0 };
const NO_GUESS = ' Jangan mengarang data: tanyakan pemilik bila belum jelas. Draf TIDAK mencatat apa pun sampai pemilik membuka tautan draf dan menekan Simpan di PRASARA.';

// Tahap 2 (operasional). Alat hanya tampil bila relevan untuk jenis bisnis & modul aktif (daftar `tools` dari database).
const TAHAP2 = [
  {
    name: 'prasara_cari_produk', tool: 'cari_produk', title: 'Cari barang & stok',
    description: 'Cari barang berdasarkan nama, kode, atau barcode. Hasil: id, stok & modal (satuan utama), satuan jual beserta isi dan harga eceran/grosir. kondisi = menipis/habis untuk daftar stok kritis. Pakai id dan nama satuan PERSIS dari sini saat membuat draf. Saat membaca nota, cocokkan tiap baris ke barang di sini; bila ragu atau ada beberapa kandidat, tanyakan pemilik.',
    inputSchema: { type: 'object', properties: {
      cari: { type: 'string', maxLength: 80 }, kondisi: { type: 'string', enum: ['semua', 'menipis', 'habis'] },
      batas: { type: 'integer', minimum: 1, maximum: 50 },
    }, additionalProperties: false }, annotations: READ,
  },
  {
    name: 'prasara_riwayat_stok', tool: 'riwayat_stok', title: 'Riwayat stok satu barang',
    description: 'Kartu stok satu barang (beli, jual, retur, opname, rusak, koreksi) maksimal 92 hari, 80 gerakan terbaru. Tanpa tanggal = 30 hari terakhir.',
    inputSchema: { type: 'object', properties: { produk_id: id('id dari prasara_cari_produk'), from: date, to: date },
      required: ['produk_id'], additionalProperties: false }, annotations: READ,
  },
  {
    name: 'prasara_kontak', tool: 'kontak', title: 'Pelanggan & supplier',
    description: 'Daftar pelanggan/supplier beserta id dan saldo: kasbon pelanggan yang belum dibayar atau utang kita ke supplier.',
    inputSchema: { type: 'object', properties: { cari: { type: 'string', maxLength: 80 }, jenis: { type: 'string', enum: ['pelanggan', 'supplier'] } },
      additionalProperties: false }, annotations: READ,
  },
  {
    name: 'prasara_penjualan', tool: 'penjualan', title: 'Laporan penjualan',
    description: 'Ringkasan penjualan (toko) atau pesanan (jasa) per periode: omzet, laba kotor, transaksi, barang/layanan terlaris. Angka sama dengan laporan di aplikasi. Maksimal 400 hari.',
    inputSchema: period, annotations: READ,
  },
  {
    name: 'prasara_saran_belanja', tool: 'saran_belanja', title: 'Saran belanja stok',
    description: 'Barang yang perlu dibeli lagi berdasarkan rata-rata keluar 30 hari, stok minimum, dan pesanan yang sudah berjalan.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false }, annotations: READ,
  },
  {
    name: 'prasara_pendidikan', tool: 'pendidikan', title: 'Ringkasan lembaga & tagihan peserta',
    description: 'Untuk bisnis pendidikan/les: ringkasan (peserta, kelas, jadwal) dan daftar tagihan peserta yang belum lunas beserta tagihan_id.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false }, annotations: READ,
  },
  {
    name: 'prasara_draf_pembelian', tool: 'draf_pembelian', title: 'Siapkan draf pembelian (dari nota)', drafts: true,
    description: 'Menyiapkan DRAF pembelian barang, misalnya dari foto nota supplier yang Anda baca. Setiap baris harus dicocokkan ke produk_id + satuan dari prasara_cari_produk; harga beli dari nota (bukan tebakan). Wajib tanya pemilik: cara_bayar (tunai/transfer/utang) dan status (terima = barang sudah datang, pesan = belum). Pratinjau menguji fungsi pembelian resmi PRASARA: total, perubahan harga modal, margin, dan jurnal. Barang yang belum ada di katalog: buat draf produk dulu.' + NO_GUESS,
    inputSchema: { type: 'object', properties: {
      tanggal: date, supplier_id: id('Supplier dari prasara_kontak. Wajib untuk utang atau bila ada nomor nota'),
      nomor_nota: { type: 'string', maxLength: 80, description: 'Nomor nota/faktur supplier, mencegah nota tercatat dua kali' },
      cara_bayar: { type: 'string', enum: ['tunai', 'transfer', 'utang'] },
      status: { type: 'string', enum: ['terima', 'pesan'] },
      jatuh_tempo: { ...date, description: 'Untuk utang (opsional)' },
      baris: { type: 'array', minItems: 1, maxItems: 100, items: { type: 'object', properties: {
        produk_id: id('id dari prasara_cari_produk'), satuan: { type: 'string', description: 'Nama satuan persis' },
        jumlah: { type: 'number', exclusiveMinimum: 0 }, harga: { ...rupiah, description: 'Harga beli per satuan dari nota' },
      }, required: ['produk_id', 'satuan', 'jumlah', 'harga'], additionalProperties: false } },
      keterangan, kunci,
    }, required: ['tanggal', 'cara_bayar', 'status', 'baris'], additionalProperties: false },
    annotations: DRAFT,
  },
  {
    name: 'prasara_draf_penjualan', tool: 'draf_penjualan', title: 'Siapkan draf penjualan', drafts: true,
    description: 'Menyiapkan DRAF penjualan (seperti Kasir) dengan tanggal hari ini. Harga TIDAK perlu diisi: PRASARA memakai aturan harga resminya (daftar harga pelanggan, grosir/eceran, harga beli banyak, promo). Isi harga hanya bila pemilik menyebut harga khusus. Kasbon wajib pelanggan.' + NO_GUESS,
    inputSchema: { type: 'object', properties: {
      cara_bayar: { type: 'string', enum: ['tunai', 'transfer', 'kasbon'] },
      pelanggan_id: id('Pelanggan dari prasara_kontak (wajib untuk kasbon)'),
      harga_grosir: { type: 'boolean', description: 'true = pakai harga grosir' },
      jatuh_tempo: { ...date, description: 'Untuk kasbon (opsional)' },
      baris: { type: 'array', minItems: 1, maxItems: 100, items: { type: 'object', properties: {
        produk_id: id('id dari prasara_cari_produk'), satuan: { type: 'string' }, jumlah: { type: 'number', exclusiveMinimum: 0 },
        harga: { ...rupiah, description: 'Hanya bila pemilik menyebut harga khusus' },
      }, required: ['produk_id', 'satuan', 'jumlah'], additionalProperties: false } },
      keterangan, kunci,
    }, required: ['cara_bayar', 'baris'], additionalProperties: false },
    annotations: DRAFT,
  },
  {
    name: 'prasara_draf_bayar_kontak', tool: 'draf_bayar_kontak', title: 'Siapkan draf terima kasbon / bayar utang', drafts: true,
    description: 'Menyiapkan DRAF pembayaran: pelanggan melunasi kasbon (uang masuk) atau kita membayar utang ke supplier (uang keluar), boleh sebagian. Jumlah tidak boleh melebihi sisa di prasara_kontak.' + NO_GUESS,
    inputSchema: { type: 'object', properties: {
      kontak_id: id('Pelanggan/supplier dari prasara_kontak'), jumlah: { type: 'integer', minimum: 1 }, tanggal: date,
      akun: { type: 'string', enum: ['kas', 'bank'] }, keterangan, kunci,
    }, required: ['kontak_id', 'jumlah', 'tanggal', 'akun'], additionalProperties: false },
    annotations: DRAFT,
  },
  {
    name: 'prasara_draf_stok', tool: 'draf_stok', title: 'Siapkan draf penyesuaian stok', drafts: true,
    description: 'Menyiapkan DRAF penyesuaian stok SATU barang, jumlah dalam satuan utama. alasan: opname (jumlah = hasil hitung fisik), rusak/kedaluwarsa/pakai (jumlah dibuang, mengurangi laba), koreksi (tambah/kurang, boleh minus). Tercatat saat pemilik menekan Simpan.' + NO_GUESS,
    inputSchema: { type: 'object', properties: {
      produk_id: id('id dari prasara_cari_produk'), alasan: { type: 'string', enum: ['opname', 'rusak', 'kedaluwarsa', 'pakai', 'koreksi'] },
      jumlah: { type: 'number' }, keterangan, kunci,
    }, required: ['produk_id', 'alasan', 'jumlah'], additionalProperties: false },
    annotations: DRAFT,
  },
  {
    name: 'prasara_draf_produk', tool: 'draf_produk', title: 'Siapkan draf barang baru / ubah barang', drafts: true,
    description: 'Barang baru: wajib nama, satuan_utama (pcs/kg/liter…), harga_ecer satuan utama; modal disarankan; satuan_lain = kemasan lain (isi dalam satuan utama + harga jual). Ubah barang: isi produk_id lalu HANYA bidang yang berubah (nama, modal, stok_min, kode, harga_ecer/harga_grosir satuan utama, atau satuan_lain berdasarkan nama satuan). Satuan utama & stok tidak diubah di sini (pakai draf stok). Periksa barang mirip dengan prasara_cari_produk agar tidak dobel.' + NO_GUESS,
    inputSchema: { type: 'object', properties: {
      produk_id: id('Kosong = barang baru'), nama: { type: 'string', maxLength: 120 }, satuan_utama: { type: 'string', maxLength: 20 },
      modal: { ...rupiah, description: 'Harga modal per satuan utama' }, harga_ecer: rupiah, harga_grosir: rupiah,
      stok_min: { type: 'number', minimum: 0 }, stok_awal: { type: 'number', minimum: 0, description: 'Hanya barang baru; butuh modal' },
      kode: { type: 'string', maxLength: 40 }, barcode: { type: 'string', maxLength: 40 },
      satuan_lain: { type: 'array', maxItems: 7, items: { type: 'object', properties: {
        nama: { type: 'string', maxLength: 20 }, isi: { type: 'number', exclusiveMinimum: 0, description: 'Isi dalam satuan utama' },
        harga_ecer: rupiah, harga_grosir: rupiah, barcode: { type: 'string', maxLength: 40 },
      }, required: ['nama'], additionalProperties: false } },
      kunci,
    }, additionalProperties: false },
    annotations: DRAFT,
  },
  {
    name: 'prasara_draf_bayar_peserta', tool: 'draf_bayar_peserta', title: 'Siapkan draf pembayaran tagihan peserta', drafts: true,
    description: 'Bisnis pendidikan/les: menyiapkan DRAF pembayaran tagihan peserta (boleh sebagian). tagihan_id dari prasara_pendidikan.' + NO_GUESS,
    inputSchema: { type: 'object', properties: {
      tagihan_id: id('Dari prasara_pendidikan'), jumlah: { type: 'integer', minimum: 1 }, tanggal: date,
      metode: { type: 'string', enum: ['Tunai', 'Transfer Bank', 'QRIS', 'E-wallet', 'Lainnya'] },
      akun: { type: 'string', enum: ['kas', 'bank'] }, referensi: { type: 'string', maxLength: 80 }, kunci,
    }, required: ['tagihan_id', 'jumlah', 'tanggal', 'metode', 'akun'], additionalProperties: false },
    annotations: DRAFT,
  },
];
export const TOOLS = [
  {
    name: 'prasara_info_bisnis', tool: 'info_bisnis', title: 'Info bisnis PRASARA',
    description: 'Nama bisnis, tanggal hari ini (WIB), akun pembayaran, jenis transaksi, dan daftar kategori biaya beserta id. Panggil dulu sebelum menyiapkan pratinjau agar tidak menebak kategori.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false }, annotations: READ,
  },
  {
    name: 'prasara_laporan_keuangan', tool: 'laporan_keuangan', title: 'Baca laba rugi dan neraca PRASARA',
    description: 'Laba rugi dan neraca untuk bisnis yang disetujui pemilik. Angka sama dengan layar Pembukuan. Periode maksimal 400 hari, tanggal akhir paling lambat hari ini.',
    inputSchema: period, annotations: READ,
  },
  {
    name: 'prasara_arus_kas', tool: 'arus_kas', title: 'Baca arus kas PRASARA',
    description: 'Arus kas (saldo awal, masuk, keluar, akhir) untuk bisnis yang disetujui pemilik. Periode maksimal 400 hari.',
    inputSchema: period, annotations: READ,
  },
  {
    name: 'prasara_cari_transaksi', tool: 'cari_transaksi', title: 'Cari catatan biaya & kas',
    description: 'Daftar catatan Pengeluaran dan Kas (prive, pendapatan lain, setoran modal, dll.) dalam periode maksimal 92 hari, paling banyak 60 terbaru. Pakai untuk memeriksa apakah transaksi sudah pernah dicatat sebelum membuat pratinjau.',
    inputSchema: period, annotations: READ,
  },
  {
    name: 'prasara_pratinjau_transaksi', tool: 'pratinjau_transaksi', title: 'Siapkan draf transaksi (belum tersimpan)', drafts: true,
    description: 'Menyiapkan DRAF biaya, prive, pendapatan lain, setoran modal, setor kas ke bank (setor_bank), atau tarik bank ke kas (tarik_bank) beserta dampak jurnal dan peringatan dobel. TIDAK mencatat apa pun: pemilik harus membuka tautan draf dan menekan Simpan di PRASARA. Jangan mengarang data: tanyakan jumlah, tanggal, akun (kas/bank) dan kategori bila belum jelas. Kirim ulang dengan isi sama = draf yang sama. Untuk dua transaksi kembar yang memang berbeda, isi kunci yang berbeda.',
    inputSchema: {
      type: 'object',
      properties: {
        jenis: { type: 'string', enum: ['biaya', 'prive', 'pendapatan_lain', 'setoran_modal', 'setor_bank', 'tarik_bank'] },
        jumlah: { type: 'integer', minimum: 1, description: 'Rupiah bulat' },
        tanggal: date,
        akun: { type: 'string', enum: ['kas', 'bank'], description: 'Dibayar dari / masuk ke. Tidak perlu untuk setor_bank/tarik_bank.' },
        kategori_id: { type: 'string', description: 'Wajib untuk biaya: id dari prasara_info_bisnis' },
        keterangan: { type: 'string', maxLength: 200 },
        kunci: { type: 'string', maxLength: 80, description: 'Opsional: kunci unik agar tidak tercatat dua kali' },
      },
      required: ['jenis', 'jumlah', 'tanggal'], additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  ...TAHAP2,
];
export const INSTRUCTIONS = 'Asisten Bisnis PRASARA. Mata uang IDR, zona waktu Asia/Jakarta. Gunakan tanggal yang disebutkan atau disetujui pengguna. '
  + 'Jangan mengarang harga, kategori, akun, satuan, barcode, isi kemasan, cara bayar, atau jumlah; tanyakan bila belum jelas. '
  + 'Untuk nota/foto: baca barisnya, cocokkan tiap barang dengan prasara_cari_produk, tunjukkan pencocokan ke pemilik bila ragu. '
  + 'Pratinjau hanya menyiapkan draf: selalu berikan tautan draf dan jelaskan bahwa transaksi baru tercatat setelah pemilik menekan Simpan di PRASARA.';

// Alat yang terlihat: draf hanya di mode Pratinjau, dan hanya kemampuan bisnis ini (daftar `tools` dari database).
export function visibleTools(data) {
  return TOOLS.filter((entry) => (!entry.drafts || data?.drafts_allowed)
    && (!Array.isArray(data?.tools) || data.tools.includes(entry.tool)));
}
