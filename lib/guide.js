// Isi tombol "? Panduan" di setiap menu aplikasi. step = nomor langkah di halaman /panduan
export const PAGE_HELP = {
  'learning-center': {
    title: 'Learning Center', step: 147,
    steps: ['Untuk Retail & Grosir, pilih Coba Kasir DEMO untuk berlatih langsung di menu Kasir. Mulai atau lanjutkan delapan tahap transaksi. Buka katalog Materi untuk pelajaran modul sesuai akses.', 'Memulai: checklist awal dan Tur panduan interaktif (ulangi panduan awal atau buka tur modul langsung di layar).', 'Buka Progres untuk melihat kesiapan, hasil evaluasi dan pengaturan pengingat. Pilih Pusat Praktik untuk berlatih dengan transaksi dan bukti DEMO.', 'Ketik pertanyaan di Asisten Bisnis untuk mencari jawaban dari dokumentasi internal.'],
    warn: ['Simulasi memakai data contoh. Progres transaksi disinkronkan saat tersambung. Draf latihan tetap di peramban ini.'],
  },
  bantuan: {
    title: 'Panduan & Bantuan', step: 155,
    steps: ['Tur panduan interaktif: Mulai, Lanjutkan, atau Ulangi panduan awal kapan saja.', 'Pilih modul di daftar tur untuk membuka halamannya dengan sorotan langkah demi langkah. Saring Belum selesai untuk melihat yang tersisa.', 'Cari jawaban sesuai modul yang dapat Anda akses, atau buka Learning Center untuk belajar bertahap. Di Pusat Panduan publik, pilih kategori bisnis untuk melihat jalur, pintasan, serta hasil pencarian yang relevan. Materi umum tersedia di setiap kategori. Materi visual dan demo Kasir tanpa login ada di Ritel & Grosir › Buka Panduan Kasir.'],
    warn: ['Atur ulang progres panduan hanya menghapus catatan tur Anda di bisnis & peran ini — data bisnis tidak berubah.'],
  },

  beranda: {
    title: 'Dashboard', step: 14,
    steps: ['Kas bersih = uang masuk − pengeluaran bulan ini.', 'Hunian menghitung kamar terisi dari kamar yang bisa disewakan; Penghuni aktif = sewa yang sedang berjalan.', 'Grafik Tagihan vs terkumpul: tagihan yang jatuh tempo tiap bulan dibanding pembayaran terverifikasi bulan itu (6 bulan).', 'Perlu perhatian, Penghuni menunggak, Jatuh tempo 7 hari, Booking, Status kamar, Aktivitas terbaru, dan Aksi cepat — ketuk untuk menindaklanjuti.', 'Atur dashboard: sembunyikan atau ubah urutan bagian (pemilik: berlaku untuk seluruh bisnis & bisa dipulihkan di Pusat Pengalaman; karyawan: hanya di perangkatnya).', 'Periode (Hari ini / 7 hari / Bulan ini), Denyut bisnis (dibanding rata-rata 30 hari), dan Angka utama pilihan — atur lewat Atur dashboard (Langkah 113).'],
    warn: ['Kas bersih bukan laba. Untuk laba yang benar lihat menu Laporan.'],
  },
  operasional: {
    title: 'Modul Bisnis', step: 1,
    steps: ['Menu dikelompokkan sesuai jenis bisnis (toko: Penjualan, Pembelian, Persediaan…; kos: Kamar, Penghuni, Booking + Manajemen; kuliner: Pesanan, Menu + Operasional). Ketuk kelompok untuk melihat menunya. Menu yang disembunyikan pemilik ada di kelompok Menu disembunyikan.', 'Ketik di kotak cari untuk menemukan menu, tab, data, dan laporan sekaligus, mis. "kas", "stok hampir habis", atau "penjualan minggu ini". Hasil lengkap ada di Lihat semua di Pencarian Bisnis (Langkah 169).', 'Tombol (+) di tengah menu bawah SELALU ada dan berisi aksi cepat sesuai bisnis, halaman yang dibuka, dan peran Anda (Langkah 109). Atur isinya di Pusat Pengalaman › Aksi cepat.', 'Di tablet & laptop, kelompok yang sama ada di menu kiri; kotak cari (Ctrl K) dan tombol + Aksi cepat ada di bagian atas.', 'Di laptop, daftar Penjualan, Barang, dan Pelanggan berupa tabel: klik judul kolom untuk mengurutkan; di HP tampil sebagai kartu.'],
    warn: ['Menu yang tidak sesuai jenis bisnis, peran Anda, atau modul yang dimatikan memang tidak ditampilkan.'],
  },
  media: {
    title: 'Foto & media', step: 71,
    steps: ['+ Foto: Kamera atau Galeri (bisa beberapa), atur rasio/putar/posisi, lalu Simpan.', 'Ketuk foto: lihat Dipakai di mana, ubah keterangan, Ganti gambar (berlaku di semua tempat), Lepas dari satu tempat, atau Hapus.', 'Tempelkan foto ke data lewat menunya: Kamar / Barang / Layanan › + Foto, dan Halaman bisnis › Cover & Galeri. Pilih dari pustaka agar tidak unggah ulang.', 'Foto utama tiap kamar/barang/layanan tampil kecil di daftar dan di Kasir agar mudah dikenali.'],
    warn: ['Foto di sini untuk ditampilkan ke pelanggan. Bukti & dokumentasi internal pakai 📎 Lampiran (privat).', 'Kuota penyimpanan dihitung bersama lampiran sesuai paket.', 'Hapus foto yang masih dipakai akan melepasnya dari semua tempat.'],
  },
  properti: {
    title: 'Properti & Lokasi', step: 152,
    steps: ['Tab Property Intelligence: pilih periode, baca tingkat hunian, pendapatan, NOI, tunggakan per umur, temuan dari data (Langkah 154).', 'Paket Bisnis: profitabilitas per kamar, rental yield, ROI, estimasi balik modal, dan proyeksi sewa 12 bulan (Konservatif/Dasar/Potensi penuh). Paket Pro: pilih/bandingkan properti.', 'Tab Daftar properti & nilai: + Tambah properti / lokasi (pemilik) dan isi Nilai investasi & Nilai pasar tiap properti (Langkah 152).', 'Pindahkan kamar ke properti lain lewat Kamar › Ubah data kamar › Properti / lokasi.'],
    warn: ['ROI, yield, dan balik modal hanya dihitung bila Anda mengisi nilai investasi/pasar — tidak ada angka bawaan.', 'NOI tidak termasuk penyusutan, bunga pinjaman, pajak, dan belanja modal. Angka uang dari jurnal Pembukuan.', 'Jumlah properti mengikuti batas lokasi paket (Dasar 1, Bisnis 3, Pro 10).'],
  },
  inventaris: {
    title: 'Inventaris kamar', step: 153,
    steps: ['Ketuk kamar → + Tambah barang (nama, jumlah, perkiraan nilai).', 'Periksa kamar → pilih Check-in, Check-out, atau Rutin → tandai kondisi tiap barang → isi nilai kerusakan bila ada → Simpan pemeriksaan.', 'Ada kerusakan? Kotak Deposit muncul untuk memotong deposit penghuni (wajib alasan). Barang rusak bisa dilanjutkan ke Keluhan & perbaikan.', 'Tab Pemeriksaan menampilkan kondisi sebelum dan sesudah beserta dokumentasi.', 'Lainnya → Template Inventaris: simpan daftar dari satu kamar dan terapkan ke kamar tujuan.', 'Serah Terima Inventaris: pilih kontrak, periksa seluruh barang, catat persetujuan langsung penghuni, lalu unduh berita acara PDF.'],
    warn: ['Pemeriksaan yang sudah disimpan tidak bisa diubah (bukti). Catat pemeriksaan baru bila ada koreksi.', 'Pemeriksaan bertanggal lama yang dicatat belakangan tidak menimpa kondisi terbaru.'],
  },
  tarif: {
    title: 'Tarif & kalender sewa', step: 156,
    steps: ['Tab Tarif: + Tarif → pilih satuan (per jam, harian, mingguan, bulanan, tahunan), kamar (atau semua), harga, dan minimal sewa.', 'Tab Aturan tarif: harga dinamis — musim/periode, hari tertentu (mis. akhir pekan +20%), tanggal khusus, dan diskon sewa lama (mis. ≥7 malam −10%).', 'Tab Kalender: lihat kamar terisi/booking/perbaikan per tanggal; ketuk kotak untuk rinciannya.', 'Tab Cek harga & sewa: pilih kamar, satuan, dan waktu → total dihitung server; lanjut Buat booking atau Sewa langsung (tamu datang sekarang).'],
    warn: ['Per jam/harian/periode khusus ditagih SEKALI untuk seluruh masa sewa; mingguan & tahunan ditagih tiap periode; bulanan seperti biasa.', 'Booking harian/per jam boleh lebih dari satu per kamar selama waktunya tidak bertumpuk — sistem menolak jadwal yang bentrok.', 'Tambah waktu tamu: Kamar › ketuk kamar › Perpanjang (tagihan tambahan terbit).'],
  },
  kontrak: {
    title: 'Kontrak sewa', step: 157,
    steps: ['+ Kontrak → pilih sewa yang berjalan & template → draf terisi otomatis (nama, kamar, harga, tanggal, deposit, peraturan, cara bayar).', 'Periksa/ubah isi draf → Kirim ke penyewa: isi dibekukan (diberi kode isi) dan link pribadi dibuat — kirim via WA atau salin.', 'Penyewa membuka link, mengetik nama lengkap, lalu Setuju atau Tolak dengan alasan.', 'Pemilik/pengelola menandatangani (ketik nama). Kontrak aktif setelah kedua pihak setuju; berakhir otomatis saat sewa selesai.', 'Lampirkan scan KTP/kontrak bertanda tangan basah di Dokumen pendukung; Cetak / PDF untuk arsip.'],
    warn: ['Kontrak terkirim tidak bisa diubah — pakai Revisi (nomor baru, yang lama dibatalkan, riwayat tetap ada).', 'Persetujuan elektronik internal ini bukan tanda tangan elektronik tersertifikasi; template bawaan adalah contoh umum, sesuaikan dengan kebutuhan Anda.'],
  },
  pembelian: {
    title: 'Pembelian & supplier', step: 158,
    steps: ['Persediaan (sabun, tisu, lampu cadangan): Belanja persediaan → stok & nilai persediaan tercatat, jadi biaya saat dipakai.', 'Biaya langsung (servis, perbaikan kecil): Catat biaya langsung → langsung jadi pengeluaran dengan nama supplier.', 'Aset tetap (AC, kasur, water heater): Catat aset tetap → masuk daftar aset & disusutkan tiap bulan.', 'Belanja per supplier: total persediaan, biaya, dan aset per supplier untuk 30 hari/3 bulan/12 bulan.'],
    warn: ['Semua jenis pembelian tetap mengurangi kas/bank dan masuk Pembukuan & laporan yang sama.'],
  },
  referral: {
    title: 'Referral', step: 159,
    steps: ['Atur program: imbalan potongan tagihan atau komisi tunai, nilai, dan syarat (penghuni baru masuk / membayar sewa pertama).', 'Bagikan kode ke penghuni aktif via WhatsApp (link halaman bisnis ikut membawa kode).', '+ Catat referral: isi kode atau pilih pemberi, lalu penghuni/booking/nama calon yang direferensikan.', 'Status berubah otomatis menjadi Siap diberi imbalan; buka lalu Berikan imbalan (bisa ganti jenis & nilai).'],
    warn: ['Potongan tagihan mengurangi tagihan sewa pemberi yang belum dibayar (pendapatan lebih kecil); komisi tunai dicatat sebagai pengeluaran "Komisi referral".'],
  },
  kampanye: {
    title: 'Kampanye & voucher', step: 160,
    steps: ['+ Kampanye: promo, voucher (pakai kode), atau pengumuman; atur masa berlaku, potongan (persen/rupiah, maks.), berapa bulan pertama, dan kuota.', 'Aktifkan → tim mendapat notifikasi; centang Tampilkan di halaman bisnis agar calon penghuni melihatnya.', 'Pakai untuk sewa: tagihan sewa yang belum dibayar langsung dipotong, bulan berikutnya otomatis.', 'Kirim WhatsApp: pilih penghuni aktif, mantan penghuni, atau calon (CRM) → pesan template terisi nama & kode → tekan Kirim satu per satu.'],
    warn: ['WhatsApp dikirim manual dari HP Anda (tanpa biaya API). Notifikasi aplikasi hanya untuk tim, belum ke penghuni.', 'Nilai potongan tidak bisa diubah setelah kampanye dipakai — buat kampanye baru.'],
  },
  kamar: {
    title: 'Kamar', step: 3,
    steps: ['Ketuk kamar → Ubah data kamar untuk mengisi harga, fasilitas, status, properti/lokasi, lantai, luas, dan kapasitas.', 'Punya beberapa properti? Ketuk nama properti di atas daftar untuk menyaring kamar per gedung (Langkah 152).', 'Ketuk kamar → Inventaris & pemeriksaan masuk/keluar untuk daftar perlengkapan kamar (Langkah 153).', 'Tamu per jam/harian: + Sewa harian / per jam di kamar kosong; tamu ingin tambah waktu → Perpanjang (Langkah 156).', 'Ketuk kamar → + Foto: foto kamar tampil di halaman bisnis saat kamar tersedia (Langkah 71).', 'Ketuk kamar berstatus Tersedia → Isi kamar ini untuk memasukkan penghuni.', 'Tambah kamar baru dengan tombol + Kamar.'],
    warn: ['Status Terisi diatur otomatis oleh data sewa, tidak perlu diubah manual.', 'Kamar yang pernah disewa tidak bisa dihapus agar riwayatnya tetap ada.'],
  },
  penghuni: {
    title: 'Penghuni', step: 9,
    steps: ['Ketuk penghuni untuk melihat kamar, tagihan, dan tunggakannya. Sudah bayar? Catat pembayaran / tandai lunas (atau Bayar di tiap tagihan). Penghuni baru yang belum bayar bulan pertama: Batas bayar bulan pertama › ubah.', 'Ganti kamar: Pindah kamar (deposit & tagihan yang sudah dibayar ikut, tanggal tagihan tetap).', 'Kirim pengingat via WhatsApp, atau kirim link Portal penghuni (Pro) agar penghuni bisa cek tagihan & kirim bukti sendiri. Kata-kata pesannya bisa diubah lewat "Ubah teks pesan WhatsApp".', 'Akhiri sewa saat penghuni benar-benar keluar (tanggal hari ini atau sebelumnya) — kamar otomatis kembali tersedia.'],
    warn: ['Portal penghuni belum aktif? Detail penghuni › Aktifkan portal penghuni (sekali untuk semua).', 'Isi nomor WhatsApp agar tombol pengingat muncul. Isi email (atau biarkan penghuni mengisinya di portal) untuk pengingat otomatis.', 'Penghuni lama: isi "Tagihan pertama jatuh tempo" dengan jatuh tempo berikutnya yang belum dibayar.', 'Deposit/uang jaminan ada di detail penghuni (Langkah 51): bukan pendapatan; kembalikan atau potong saat penghuni keluar.', 'Penghuni akan pindah? Isi Rencana selesai › ubah di detail penghuni; kamarnya bisa dibooking untuk tanggal setelahnya (Langkah 54).', 'Foto KTP/surat perjanjian: detail penghuni › 📎 Dokumen penghuni (Langkah 63); hanya pemilik & bagian sewa yang bisa membuka.'],
  },
  tagihan: {
    title: 'Tagihan', step: 6,
    steps: ['Tagihan sewa terbit otomatis 7 hari sebelum jatuh tempo.', 'Ketuk ringkasan untuk menelusuri tagihan. Gunakan Per tagihan atau Per penghuni, pencarian, dan filter jatuh tempo.', 'Pilih Bayar untuk pembayaran sebagian. Untuk pelunasan sekaligus, buka Catat Pembayaran dan pilih beberapa tagihan penghuni yang sama.', 'Buka Detail untuk mengunduh faktur tagihan dalam PDF. Pada pembayaran terverifikasi, buka Kuitansi dan pilih Bagikan PDF atau unduh untuk dilampirkan. Pemilik bisa meninjau draf pengingat sebelum membukanya di WhatsApp.', 'Biaya di luar sewa dapat ditambahkan lewat Tambah Tagihan.'],
    warn: ['Catat pembayaran transfer/QRIS hanya setelah uang benar-benar masuk ke rekening.', 'Tagihan yang sudah punya pembayaran tidak bisa dibatalkan — batalkan pembayarannya dulu.', 'Penghuni punya deposit? Metode "Dipotong dari deposit" melunasi tagihan tanpa uang masuk baru.', 'Tagihan listrik/air dibuat otomatis dari menu Meteran (Langkah 53).'],
  },
  pembayaran: {
    title: 'Pembayaran', step: 8,
    steps: ['Pembayaran yang belum dicek dan bukti dari portal penghuni (label "Dikirim penghuni") muncul di "Menunggu verifikasi".', 'Buka detail dan perluas Bukti transfer. Cocokkan dengan mutasi rekening, lalu ketuk Uang sudah masuk atau Tolak.', 'Pilih periode atau ketuk KPI untuk menelusuri daftar yang sesuai. Gunakan Filter untuk memilih kamar, metode, dan sumber.', 'Kuitansi PDF tersedia untuk pembayaran terverifikasi. Pembatalan dilakukan di detail dengan alasan wajib.'],
    warn: ['Jangan menekan "Uang sudah masuk" hanya dari foto bukti — selalu cek mutasi rekening.', 'Membatalkan pembayaran membuat tagihannya kembali belum lunas.'],
  },
  pengeluaran: {
    title: 'Pengeluaran', step: 11,
    steps: ['Tab Biaya kos: + Catat, isi jumlah (boleh 350rb atau 1,2jt), tanggal, dan kategori — termasuk gaji pengelola/penjaga.', 'Tab Diambil pemilik & lainnya: uang kos yang dipakai pribadi (prive), setoran modal, dan pendapatan lain.', 'Tab Pinjaman: daftar pinjaman, Dana diterima, dan Bayar cicilan (pokok + bunga dipisah).', 'Ketuk catatan untuk mengubah atau menghapus. Cari keterangan atau saring per kategori di atas daftar. Kategori bisa ditambah di Pengaturan.', 'Foto nota: setelah Simpan langsung ada 📎 Foto nota, atau ketuk catatan biaya kapan saja (Langkah 63).'],
    warn: ['Catat semua uang keluar, sekecil apa pun, agar saldo kas cocok.', 'Uang yang diambil pemilik untuk pribadi bukan biaya kos — catat di tab kedua, bukan di Biaya kos.', 'Renovasi dan beli perabot pakai kategori jenis Modal — tidak mengurangi laba operasional.', 'Mengembalikan deposit penghuni: pakai Penghuni › Deposit › Kembalikan, bukan di sini (deposit bukan biaya).'],
  },
  'laporan-analisis': {
    title: 'Laporan & Analisis', step: 15, warn: [],
    steps: ['Pilih periode Harian, Bulanan, atau Tahunan, lalu tentukan tanggalnya.', 'Ketuk kartu angka atau titik grafik untuk membuka perhitungan dan sumbernya.', 'Buka Laporan, Analisis Bisnis, atau Rekap Bisnis sesuai kebutuhan.', 'Pilih PDF atau Excel, lalu konfirmasi format di menu ekspor Rekap Bisnis.'],
  },
  laporan: {
    title: 'Laporan', step: 15,
    steps: ['Pilih bulan dengan tombol ‹ ›.', 'Baca Laba rugi: pendapatan − biaya operasional = laba operasional.', 'Biaya operasional per kategori tampil di bawah laba rugi.', 'Mulai Paket Dasar: lihat grafik 6 bulan dan pendapatan per kamar. Di Ekspor, unduh laporan 12 bulan atau transaksi bulanan sebagai Excel (.xlsx), atau unduh laporan PDF.'],
    warn: ['Ekspor Excel & cetak PDF dihitung per bulan sesuai paket (Dasar 10, Bisnis 100, Pro 500); sisa kuota tampil di dekat tombol. Bisnis yang ditutup tetap bisa mengunduh tanpa dihitung.', 'Pemilik Paket Dasar yang membuka Laporan bisa melihat penawaran Paket Bisnis (paling sering tiap 14 hari; bisa ditutup).', 'Laporan berbasis kas: pendapatan dihitung saat uang diterima, bukan saat ditagih.', 'Deposit diterima/dikembalikan ikut arus kas, bukan pendapatan. Potongan deposit untuk kerusakan = pendapatan lain.'],
  },
  langganan: {
    title: 'Langganan', step: 18,
    steps: ['Pilih paket dan buka Lanjutkan Pembayaran. Dasar dan Bisnis tersedia dalam durasi 1 bulan. Pro juga menawarkan durasi 1 tahun. Anda bisa membuka Lihat fitur dan Bandingkan paket dari halaman Langganan.', 'Lynk.id dipilih otomatis. Periksa total, ketuk Bayar Sekarang via Lynk.id, lalu isi email akun Anda. QRIS dan transfer bank tersedia di Metode pembayaran lainnya.','Ketuk Saya sudah bayar, lalu kirim bukti via WhatsApp. Nomor invoice dan ID transaksi muncul di Riwayat tagihan — ketuk untuk melihat/cetak. Tagihan punya batas waktu bayar 3 hari.', 'Salah pilih dan belum membayar? Ketuk Belum bayar — batalkan, lalu pilih lagi.', 'Naik paket berlaku sejak disetujui; turun paket berlaku setelah paket sekarang berakhir. Berhenti memperpanjang bisa dibatalkan.'],
    warn: ['Paket aktif setelah pembayaran diperiksa, biasanya dalam 1×24 jam pada hari kerja (Lynk.id: otomatis bila email dan nominal cocok dengan satu tagihan Lynk yang menunggu). Setelah disetujui, kartu Upgrade Berhasil! muncul sekali di HP mana pun: paket, jumlah dibayar, masa aktif, kapasitas & fitur baru. Bila dari penawaran, tombolnya membawa kembali ke formulir yang tadi tertahan.', 'Kuota karyawan, kamar terisi, ruang lampiran, produk/layanan aktif, pelanggan, supplier, cabang, dan ekspor bulanan dipantau: di 80% muncul peringatan, di 100% peringatan merah. Tutup peringatan muncul lagi setelah 7 hari. Masa coba punya pengingat di hari ke-10, ke-12, hari terakhir, dan saat berakhir.', 'Berhenti memperpanjang langsung berlaku; sesudahnya Anda boleh memilih alasan (opsional, bisa dilewati) untuk masukan bagi PRASARA.', 'Bila harga naik, harga lama Anda bisa tetap berlaku saat perpanjang (tertulis di kartu paket).', 'Penawaran upgrade (Bisnis saat karyawan/cabang penuh; Pro saat cabang Bisnis penuh; Pro Tahunan untuk Pro bulanan) muncul paling banyak sekali per 7 hari dan bisa ditutup kapan saja. Data Anda tidak berubah sebelum pembayaran disetujui.'],
  },
  pengaturan: {
    title: 'Pengaturan', step: 19,
    steps: ['Tombol di bawah banner: Tampilan Link (gambar saat tautan dibagikan), Konfigurasi, Pusat Pengalaman, dan Akun & tampilan. Pengaturan printer ada di banner.', 'Ubah nama dan alamat kos (tercetak di kwitansi).', 'Info untuk penghuni: WhatsApp, cara bayar, peraturan, plus pilihan email notifikasi bukti transfer dan daftar tagih setiap pagi. Unggah QRIS kos untuk portal.', 'Toko/jasa: Cara bayar pelanggan + QRIS. Saklar Tampilkan rekening/QRIS di halaman bisnis menentukan apakah pelanggan melihatnya (bisa dimatikan).', 'Teks pesan WhatsApp: ubah kata-kata pesan pengingat dan link portal. Ketuk kata berwarna seperti {nama} atau {total} untuk menyisipkan data penghuni, cek Contoh pesan, lalu Simpan.', 'Atur kategori pengeluaran, tambah kos lain, atau keluar dari akun. Di bagian Akun, email arahan selama masa coba bisa dimatikan.', 'Toko: isi nama, alamat, No. WhatsApp toko, dan tulisan di bawah struk — pratinjau struk langsung terlihat.', 'Toko PKP: Pajak (PPN) — centang Toko saya memungut PPN, isi tarif sesuai ketentuan untuk usaha Anda (dan NPWP bila perlu), Simpan pajak. Berlaku untuk penjualan berikutnya.', 'Toko: Stok minus di Kasir — Izinkan (bawaan), Izinkan + peringatan, atau Tolak penjualan bila stok lokasi tidak cukup (Langkah 97).', 'Pengelola juga bisa mengubah pengaturan; pilihan email pemilik hanya bisa diubah pemilik.', 'Pemilik: Unduh Excel atau Unduh PDF berisi semua data kapan saja; Tutup bisnis bila usaha berhenti (data tidak dihapus, bisa dibuka kembali) — lihat Langkah 42.', 'Toko: Batas diskon & margin di Kasir — kosong = tanpa batas; di atas batas perlu izin pemilik/pengelola dengan alasan (Langkah 106).'],
    warn: ['Setelah mengganti QRIS, uji dengan satu pembayaran kecil.', 'Tombol "Kirim daftar tagih sekarang (uji)" hanya mengirim ke email Anda, tidak ke penghuni.'],
  },
  'pusat-notifikasi': {
    title: 'Pusat Notifikasi', step: 141,
    steps: ['Lonceng di kanan atas: angka = notifikasi belum dibaca + hal yang perlu ditindaklanjuti. Di laptop/tablet ketuk lonceng untuk daftar singkat; di HP langsung membuka Pusat Notifikasi.', 'Filter kategori (Penjualan, Keuangan, Inventaris, dst.), cari kata, centang Belum dibaca / Arsip / Semua bisnis. Ketuk notifikasi untuk detail, lalu Buka … untuk ke halaman sumbernya.', 'Tombol ⋯: tandai dibaca/belum, arsipkan, atau hapus. Tandai semua dibaca untuk membersihkan lonceng.', 'Pengaturan: Aktifkan Notifikasi di perangkat ini (browser bertanya izin sekali), Kirim notifikasi uji, pilih kategori yang masuk aplikasi & push, prioritas minimum, jam tenang, suara khusus, getar, sembunyikan nominal di layar kunci.', 'iPhone/iPad: pasang dulu ke Layar Utama (Safari › Bagikan › Tambahkan ke Layar Utama), buka dari ikon P, lalu aktifkan (iOS 16.4+).', 'Perangkat terhubung: lihat HP/laptop yang menerima push, matikan, ganti nama, atau hapus perangkat yang tidak dikenal.'],
    warn: ['Anda hanya menerima notifikasi untuk modul yang boleh Anda buka; pelaku transaksi tidak diberi tahu tentang tindakannya sendiri.', 'Penjualan & pengeluaran harian bawaannya tanpa push (tetap masuk lonceng) dan digabung, mis. "12 penjualan baru".', '"Diterima layanan push" belum tentu sudah dilihat; HP dalam mode hemat baterai/Jangan Ganggu bisa menahan notifikasi.'],
  },
  notifikasi: {
    title: 'Notifikasi', step: 23,
    steps: ['Lonceng di kanan atas kini membuka Pusat Notifikasi; angkanya = notifikasi belum dibaca + hal yang perlu ditindaklanjuti hari ini (pembayaran menunggu diperiksa, tagihan telat, jatuh tempo hari ini). Halaman ini tetap berisi daftar Perlu perhatian.', 'Bagian Perlu perhatian: ketuk salah satu untuk langsung membuka menunya.', 'Pengaturan email: pilih laporan yang ingin diterima — daftar tagih harian, ringkasan mingguan (Senin), ringkasan bulanan (tanggal 1). Tekan Kirim contoh untuk mencoba.'],
    warn: ['Semua angka berasal dari data yang Anda catat. Catat pembayaran dan pengeluaran agar ringkasannya akurat.'],
  },
  bisnis: {
    title: 'Ringkasan pemilik', step: 24,
    steps: ['Perlu perhatian: hal penting dari semua bisnis — ketuk untuk langsung ke menunya.', 'Tiap bisnis: pendapatan, biaya, laba, tunggakan/kasbon, utang, kas. Ketuk angka untuk melihat sumber transaksinya. Ganti bulan dengan ‹ ›.', 'Laporan portofolio (opsional): pilih minimal dua bisnis jika paket memenuhi syarat. Pendapatan dan laba tetap dikelompokkan menurut basis pencatatan.'],
    warn: ['"Perkiraan" = ada data belum final (pembayaran belum diverifikasi, barang tanpa harga modal).', 'Gabungan bisnis & Unduh Excel = Paket Pro: minimal satu bisnis yang digabung berpaket Pro (bertanda Pro di daftar pilihan).', 'Jumlah gabungan bukan laporan konsolidasi resmi; kos dan toko memakai basis pencatatan berbeda.'],
  },
  barang: {
    title: 'Barang & stok', step: 25,
    steps: ['Lainnya → Produk Baru: pilih Hari Ini, 3 Hari, atau 1 Minggu. Jumlah dan urutan mengikuti waktu barang pertama kali ditambahkan dalam WIB. Di halaman Produk Baru, saring kategori atau pilih Perlu dilengkapi. Buka Detail satuan & barcode atau pilih Ubah pada produk.', 'Kategori: Atur kategori › Pilih barang; tombol kategori menyaring daftar di sini dan di Kasir (Langkah 92).', '+ Varian untuk barang berukuran/berwarna: isi pilihan (mis. Warna: Hitam, Putih · Ukuran: S, M, L), semua kombinasi dibuat sekaligus (Langkah 93).', 'Tekan + Tambah barang: isi nama, pilih Satuan utama (pcs/kg/liter…), harga modal per satuan utama, stok sekarang, dan harga jualnya. Barang yang bisa kedaluwarsa: centang Catat tanggal kedaluwarsa (Langkah 76).', 'Satuan jual lain: ketuk + Kemasan 250 gram / + ½ kg / + Lusin / + Dus, atau + Satuan lain. Isi Nama, Isi, dan Satuan isi (mis. Dus · 24 · botol) — baca baris Hasil (mis. 1 Kemasan 250 gram = 0,25 kg).', 'Tombol Stok: stok opname (isi jumlah fisik), barang rusak, kedaluwarsa, atau koreksi. Semua tercatat di riwayat. Jika opname langsung membetulkan salah ketik stok awal, pemilik dapat memilih Koreksi salah input pada catatan opname yang terkait.', 'Isi peringatan stok minimum agar barang muncul di daftar Menipis dan di lonceng Pengingat.', 'Stok minus per lokasi muncul meski total semua lokasi masih positif. Ketuk barang untuk melihat kartu stok lokasi tanpa mengganti Lokasi kerja.', 'Pindai foto produk: pilih barang dari tulisan kemasan yang terbaca. Simpan teks kemasan lama dan baru di Ubah barang › Nama lain di kemasan.', 'Barcode per satuan: pilih Pindai. Pakai mode Barcode garis untuk barcode produk, atau pilih QR bila memang itu kodenya. Gunakan Pindai dari foto dari foto dekat yang tajam bila kamera kesulitan membaca. Periksa kolom dan simpan barang.', 'Tanda ☆ = jadikan tombol cepat di Kasir (maks 24). Cetak label: label barcode untuk barang tanpa barcode pabrik.', 'Bila PPN aktif: tombol Kena PPN / Bebas PPN di tiap barang (mis. sembako yang tidak dikenai PPN).', 'Ubah barang → + Foto: foto produk untuk katalog halaman bisnis (Langkah 71).', 'Ubah Barang › Harga & Satuan: periksa HPP, laba kotor dan margin per kemasan. Pemilik dapat mengubah target simulasi dan menerapkan harga saran ke formulir sebelum menyimpan.', 'Ubah barang → Harga bertingkat: mis. beli ≥ 10 pcs Rp 9.500 — Kasir menurunkan harga otomatis (Langkah 96).', 'Stok › Pisahkan: rusak / karantina — barang tetap tercatat tapi tidak dijual; putuskan di tab Kesehatan stok (Langkah 101).', 'Tab Kesehatan stok: barang cepat laku, lambat, tidak bergerak, baru, habis, dan yang lewat stok maksimum (Langkah 103).', 'Ubah barang › Harga per outlet (bila punya lebih dari satu outlet) dan Riwayat harga — khusus pemilik/keuangan (Langkah 107).', 'Atur merek / + Merek: kelompokkan per merek & saring daftar; Ubah › Barcode tambahan untuk kode kemasan lain (Langkah 123).', 'Ubah › Harga dari supplier & minimal pesan: harga sepakat, MOQ, supplier utama (Langkah 124).', '+ Paket: barang paket yang stoknya diambil dari barang isinya (Langkah 125).', 'Ubah › Catat nomor seri / IMEI & garansi untuk barang elektronik (Langkah 126).'],
    warn: ['Jumlah barang aktif mengikuti paket (Gratis/Dasar 100, Bisnis 1.000, Pro 5.000). Saat penuh, nonaktifkan barang yang tidak dijual lagi atau naik paket; barang lama tetap bisa diubah.', 'Bila ada cabang/gudang: stok "di sini" = lokasi kerja Anda (kotak 📍); hitung ulang dan barang rusak tercatat di lokasi itu.', 'Harga modal dipakai untuk menghitung laba. Kalau kosong, laba barang itu terlihat terlalu tinggi.', 'Isi dihitung otomatis ke satuan utama (1 kg = 1.000 gram, 1 liter = 1.000 ml). Berat ↔ volume hanya bila Berat 1 liter diisi.', 'Satuan utama tidak bisa diganti setelah ada stok/riwayat.', 'Satu barcode hanya untuk satu satuan barang.', 'Jika izin kamera ditolak di Safari iPhone, buka menu halaman › Pengaturan Situs Web › Kamera, izinkan akses, lalu tekan Coba kamera lagi. Kolom manual tetap tersedia.'],
  },
  kasir: {
    title: 'Kasir', step: 26,
    steps: ['Pilih Eceran atau Grosir dari baris aksi. Printer, panduan, dan demo ada di menu nama kasir.', 'Tanpa barcode: buka mode Visual. Hadapkan tulisan nama atau varian ke kotak hijau dan tahan sebentar. Nama dicocokkan dengan katalog meskipun barang belum punya foto. Jika merek dan varian menunjuk tepat ke satu produk katalog, pilihan dapat muncul meski sebagian tulisan terlewat. Ketuk kandidat yang benar, lalu pilih satuan jual jika diminta. Jika tulisan masih samar, miringkan kemasan untuk mengurangi pantulan.', 'Pilih kategori atau cari barang, ketuk + pada kartunya (barang beberapa satuan: pilih satuannya). Ketuk ikon hati untuk mengatur favorit jika Anda punya akses stok.', 'Barang belum ada? Tekan + di samping tombol barcode (atau + Barang baru saat pencarian kosong), isi Nama Produk dan Satuan jual. Gunakan Pindai untuk mengisi barcode lewat kamera, Ambil foto untuk foto produk, dan + Tambah satuan lain untuk satuan seperti dus isi 24 pcs. Tekan Hapus satuan di bawah kolom barcode satuan bila perlu, lalu tekan Simpan & Tambahkan — barang tersimpan dan masuk keranjang bila Harga Jual diisi (perlu akses Barang & stok dan internet).', 'Keranjang di kanan pada desktop. Di HP ketuk ringkasan di atas navigasi bawah untuk membuka Detail Keranjang. Ringkasan atas menampilkan produk, Subtotal, dan Hemat. Kartu barang ringkas: nama & harga per satuan di atas, stok & isi di bawahnya. Di tiap barang ketik jumlah langsung dan pilih satuan lewat Satuan Cepat (satu ketukan; hanya satuan yang terdaftar; harga & subtotal ikut berubah, harga grosir otomatis bila jumlah mencapai isi kemasan). Ketuk nominal harga untuk mengubah harga satu baris tanpa mengganti harga master. Menu ⋯ di kanan atas menyediakan Ekspor PDF dan Bagikan untuk ringkasan keranjang sebelum bayar. Rincian & Promo: Pakai Promo, Diskon Manual, Total Pembayaran. Ganti satuan = jumlah dikonversi (24 pcs → 1 Box; 30 pcs → 1 Box + sisa 6 pcs; kurang dari 1 kemasan → dijadikan 1). Simpan Keranjang menahan transaksi di perangkat. Catatan dan Riwayat ada di menu nama kasir. Tahan membuka daftar transaksi yang bisa disimpan atau dilanjutkan. Pintasan laptop F2/F3/F4/F5/F6 dan F10 untuk bayar tetap tersedia.', 'Tekan Bayar, lalu pilih Tunai, Transfer/QRIS, Kasbon, atau Campuran (isi bagian tiap cara bayar sampai Terbagi = total; tombol Sisa mengisi kekurangan).', 'Saat keyboard HP terbuka, gulir isi lembar Bayar tanpa kembali otomatis ke kolom yang sedang diisi. Judul, tombol Tutup, dan tombol Proses Pembayaran tetap bisa diakses.', 'Simpan dan buka struk. Pilih Bagikan Link Struk untuk menyalin atau membagikan tautan pribadi yang berlaku 30 hari. Tombol Kirim via WhatsApp juga menyertakan tautan. Preview pesan menampilkan bisnis dan jenis dokumen. Dari struk digital, pembeli bisa mengunduh PDF atau mencetak. Jika Portal Bisnis sudah terbit, pembeli bisa memilih Belanja Lagi untuk membuka katalog. Gunakan Cetak ulang untuk struk fisik. Struk offline dapat dibagikan setelah sinkron.', 'Barcode: tekan tombol barcode — layar pindai penuh terbuka. Arahkan barcode ke kotak hijau (±15–20 cm; bila buram jauhkan sedikit atau tekan 2×). Kartu Produk ditemukan menampilkan harga jual (ketuk pensil untuk harga manual), stok, Jumlah, dan Satuan; tekan + Keranjang, atau langsung pindai barang berikutnya — barang sebelumnya otomatis tertumpuk ke keranjang (juga saat Selesai). Barang yang masuk tampil di Terakhir dipindai (⋮ = Tambah 1/Kurangi 1/Hapus) bersama Total Belanja; tekan Selesai untuk kembali lalu Bayar. Flash = senter, Ganti = kamera depan/belakang, Opsi = Langsung masuk keranjang (tanpa menekan + Keranjang) atau ketik kode. Pemindai cadangan aktif jika pemindai browser tidak berfungsi atau beberapa detik tidak menemukan kode. Tembakan alat scan tidak masuk? Pastikan alat dalam mode keyboard (HID) dan mengirim Enter di akhir kode (lihat buku panduan alat: "suffix CR/Enter"). Ketik kode atau pakai scanner Bluetooth/USB lalu tekan Gunakan kode. Kode yang belum terdaftar tidak menutup pemindai: pilih Cari Produk yang Mirip / Tambahkan Barcode ini ke Produk → Hubungkan ke Produk yang Sudah Ada (pilih satuan) atau Buat Produk Baru → Simpan & Tambahkan; Pada form Buat Produk Baru, Anda juga bisa mengambil foto dan menambahkan satuan lain dengan barcode sendiri. Setelah menyimpan, barang masuk keranjang dan kamera aktif lagi (perlu akses Barang & stok). Alat scan USB/Bluetooth juga bisa langsung ditembakkan di layar Kasir tanpa mengetuk kotak cari. Bunyi bip = barang masuk; dua bunyi rendah = kode belum terdaftar atau harga belum diisi (di iPhone, matikan mode senyap agar bunyi terdengar). Harga satuan itu belum diisi? Pemilik atau karyawan dengan akses Barang & stok bisa mengetik harga jual di kartu peringatan lalu menekan Simpan & Tambahkan — harga eceran tersimpan, barang masuk keranjang, dan kamera aktif lagi (harga yang sudah ada tetap diubah di Barang & stok). Isi harga dari Kasir perlu internet. Bip kadang hilang? Ketuk layar pindai sekali lalu coba Tes bip di Opsi.', 'Barang bertanda ☆ di Barang & stok tampil paling depan (tanda ★). Struk transaksi terakhir: tombol Struk terakhir di atas.', 'Harga beli banyak: harga turun otomatis saat jumlah mencapai batasnya (tulisan hijau di keranjang).', 'Pelanggan (opsional) di layar Bayar: pilih untuk semua cara bayar — harga mengikuti daftar harga khusus pelanggan bila ada (Langkah 104).', 'Barang bernomor seri: isi/scan Nomor seri / IMEI di keranjang (boleh menyusul) (Langkah 126).', 'Pakai nota kredit: ketik nomor NK-…, nota memotong total, sisanya dibayar biasa (Langkah 127).', 'Internet putus: Kasir menampilkan kotak Offline — pilih barang, tekan Bayar, lalu Simpan di HP; transaksi dikirim otomatis saat online (Langkah 130). Antrean HP menunjukkan transaksi yang menunggu, tersimpan, perlu dicek, atau gagal dicatat. Bila kiriman ditolak dan masih di HP, periksa alasannya sebelum mengirim ulang. Pemilik atau pengelola yang berwenang juga bisa menangani kiriman akun lain yang masih menunggu.'],
    warn: ['Bila ada cabang/gudang, pastikan 📍 Lokasi kerja benar: stok yang tampil dan berkurang adalah stok lokasi itu.', 'Jika tunai kurang, pilih Catat sisa sebagai kasbon, pilih atau tambah pelanggan, lalu konfirmasi persetujuannya sebelum menyimpan. Pelanggan baru juga bisa ditambahkan pada transaksi lunas.', 'Bila PPN aktif (Pengaturan › Pajak), harga di kasir dianggap sudah termasuk PPN; bagian PPN tampil di layar bayar dan struk.', 'Tombol Simpan aman ditekan dua kali — transaksi tidak tercatat ganda.', 'Melebihi stok: tergantung aturan di Pengaturan › Stok minus — tetap bisa dijual (bawaan) atau ditolak sampai stok dicatat masuk.', 'Urutan harga: diubah manual › daftar harga pelanggan › harga outlet/umum › harga beli banyak › promo (Langkah 104).', 'Bila pemilik memasang batas diskon/margin, transaksi di atas batas tidak tersimpan; pemilik/pengelola bisa Izinkan & simpan dengan alasan (Langkah 106).', 'Kasbon yang melewati batas kredit atau pelanggan yang punya piutang lewat tempo hanya diberi peringatan kuning — tetap bisa disimpan (Langkah 108).', 'Kasir offline: buka Kasir sekali saat online di setiap HP kasir (pasang ke Layar Utama), jangan Keluar akun & jangan hapus data browser (Langkah 129).', 'Saat offline promo otomatis & nota kredit tidak bisa dipakai; diskon di atas batas wajib diberi alasan dan diperiksa pemilik.'],
  },
  penjualan: {
    title: 'Penjualan', step: 26,
    steps: ['Lihat transaksi per hari dengan tombol ‹ ›: omzet, laba kotor, dan kasbon.', 'Ketuk transaksi untuk melihat rincian, struk, atau membatalkannya.', 'Barang dikembalikan pelanggan: ketuk transaksinya › Retur barang, isi jumlah yang kembali, pilih uang tunai / transfer balik / potong kasbon, isi alasan, lalu Simpan retur.', 'Retur barang rusak: centang Barang rusak — barang masuk daftar ditahan dan tidak dijual lagi (Langkah 101).', 'Retur bisa dikembalikan sebagai Nota kredit (saldo belanja); tab Nota kredit = daftar & sisa nota (Langkah 127).', 'Tukar barang: kembalikan barang lama & pilih pengganti dalam satu langkah; selisih dibayar/dikembalikan (Langkah 128).', 'Isi/ubah nomor seri barang yang sudah terjual lewat tombol Isi di baris barangnya (Langkah 126).', 'Tab Offline (pemilik/keuangan): transaksi dari Kasir offline yang perlu dicek — temuan harga, promo, stok minus, diskon, shift/tutup harian; Tandai sudah dicek (Langkah 131).'],
    warn: ['Transaksi dari Kasir offline tercatat pada tanggal & jam aslinya (bukan saat terkirim).', 'Laba kotor = omzet − harga modal barang. Isi harga modal di Barang & stok agar akurat.', 'Retur menambah stok lagi dan mengurangi penjualan pada hari retur. Penjualan yang sudah diretur tidak bisa dibatalkan.', 'Retur dan pembatalan hanya untuk pemilik & pengelola.'],
  },
  belanja: {
    title: 'Belanja', step: 27,
    steps: ['Perubahan formulir tersimpan otomatis sebagai Draf. Di filter Draf, buka aksi untuk lanjutkan, duplikat, ekspor, atau hapus. Ekspor ke PDF, PNG, JPG, atau teks dan pilih informasi yang akan dibagikan.', 'Riwayat Harga: bandingkan faktur pemasok yang sudah diposting setelah diskon dan konversi satuan. Pemilik dapat menyimpan batas persen, membuka kedua faktur, dan menyetujui harga dasar Kasir dari simulasi. (Langkah 88).', 'Tab Permintaan: staf mengajukan barang → pemilik/keuangan menyetujui → Buat pesanan ke supplier (Langkah 87).', 'Tab Faktur supplier: catat faktur, sistem mencocokkan Dipesan · Diterima · Ditagih; selisih perlu alasan pemilik; PPN masukan dicatat di sini (Langkah 88–89).', 'Saran Belanja (Langkah 77): lihat Anggaran belanja tersedia (saldo Kas/Bank − kewajiban jatuh tempo − cadangan, atau batas manual), periksa Asumsi perhitungan, lalu bandingkan Hemat Kas, Seimbang, dan Stok Lebih Lama. Ketuk produk untuk Kenapa disarankan?', 'Tekan + Belanja untuk membuka formulir Catat Belanja. Pilih apakah barang sudah diterima atau masih dipesan, lalu isi tanggal dan supplier.', 'Di tahap Barang yang Dibeli, buka Pilih Barang untuk mencari nama, SKU, atau barcode dan menyaring kategori. Centang beberapa barang, atur satuan, jumlah, dan harga, lalu tambahkan ke pembelian.', 'Di Saran Belanja, tekan Pakai pilihan ini, lalu ubah jumlah, satuan, atau harga di Keranjang belanja (sisa anggaran langsung berubah). Simpan daftar atau Buat pesanan per pemasok — stok baru bertambah saat barang diterima.', 'Di tahap Pembayaran, pilih Tunai, Transfer, atau Utang ke supplier. Periksa total setelah diskon, lalu simpan.', 'Ketuk produk dari detail Belanja untuk melihat stok saat penerimaan, riwayat mutasi, harga supplier, HPP, dan jurnal sesuai izin. Stok terkini disajikan terpisah.', 'Barang rusak/salah kirim: ketuk belanjanya › Retur ke supplier, isi jumlah, pilih potong utang atau uang kembali, tulis alasan.', 'Harga terisi dari harga sepakat supplier; ada peringatan di bawah minimal pesan & info supplier lebih murah (Langkah 124).'],
    warn: ['Stok bertambah dan harga modal dihitung ulang (rata-rata) otomatis.', 'Faktur yang sama dengan barang diterima tidak mengubah utang; hanya PPN dan selisih harga yang menambah utang ke supplier.', 'Retur ke supplier tidak bisa dibatalkan; belanja yang sudah diretur tidak bisa dibatalkan. Potong utang hanya untuk belanja utang dan maksimal sebesar sisa utang.', 'Bila ada beberapa lokasi, belanja dicatat di lokasi kerja Anda (kotak 📍).', 'Buka Penerimaan Barang dari deretan tombol utama. Jika daftar kosong, pilih Buat pesanan pemasok untuk langsung membuka mode Pesan dulu. Jika ada pesanan, pilih pesanan lalu pindai barcode atau pilih produk. Catat jumlah baik, rusak, dan harga dalam satuan katalog. Setelah konfirmasi, barang baik yang memenuhi sisa pesanan masuk stok. Cek Belum Diterima dan selisih di Riwayat penerimaan (Langkah 28). Untuk PO terkait, buka pesanan pelanggan dari detail Belanja (Langkah 74).', 'Barang baru ditambahkan dulu di Barang & stok.'],
  },
  kas: {
    title: 'Kas & kasbon', step: 29,
    steps: ['Pertama kali: + Uang masuk/keluar lain › Setor modal sebesar uang di laci (dan bank).', '+ Biaya untuk listrik, gaji, bensin, dll. Prive untuk uang yang diambil pribadi.', 'Cari catatan kas lewat kotak cari (jenis, akun, keterangan); 📎 = foto nota, ✕ = hapus/batalkan.', 'Tab Kasbon pelanggan: Terima bayar (boleh dicicil) atau Ingatkan WA.', 'Tab Utang supplier: Bayar saat melunasi belanja utang.', 'Punya cabang/gudang: lihat Uang kas per lokasi; setoran laci antar lokasi lewat Pindahkan uang kas.', 'Foto nota biaya: tombol 📎 di baris biaya (Langkah 63).', 'Tab Pinjaman: daftarkan pinjaman (pokok, bunga, tenor, cicilan, jatuh tempo), catat Dana diterima, lalu Bayar cicilan dengan memisahkan bagian bunga.'],
    warn: ['Pinjaman bukan pendapatan dan pokoknya bukan biaya; hanya bunga yang mengurangi laba.', 'Saldo dihitung dari catatan. Kalau kas minus, berarti ada uang masuk (mis. modal awal) yang belum dicatat.', 'Prive tidak mengurangi laba, tetapi mengurangi kas.'],
  },
  'laporan-toko': {
    title: 'Laporan toko', step: 30,
    steps: ['Pilih bulan dengan ‹ ›.', 'Laba rugi: penjualan − modal barang − biaya − selisih stok = laba bersih.', 'Grafik penjualan harian: ketuk kolom untuk melihat angka hari itu.', 'Produk: Terlaris atau Paling untung. Tidak laku: barang berstok yang tidak terjual bulan itu.', 'Paket Standar: Unduh Excel dan Cetak / PDF.', 'PPN aktif: bagian PPN keluaran (DPP, PPN penjualan, PPN retur, PPN bersih). Penjualan & laba sudah tanpa PPN.', 'Perlu diperiksa: harga di bawah modal, diskon manual besar, kasir dengan banyak pembatalan/laci kurang, susut terbesar, hari berubah setelah ditutup (Langkah 99).', 'Indikator grosir (modul Pesanan grosir/Kredit aktif): lama penagihan, pemenuhan pesanan, kirim tepat waktu, per pelanggan & per sales (Langkah 122).', 'Penjualan per merek: omzet, laba, margin tiap merek (Langkah 123).'],
    warn: ['Prive, setoran modal, dan belanja barang tidak dihitung sebagai laba atau biaya.', 'Ekspor Excel & cetak PDF dihitung per bulan sesuai paket (Dasar 10, Bisnis 100, Pro 500); sisa kuota tampil di dekat tombol. Bisnis yang ditutup tetap bisa mengunduh tanpa dihitung.'],
  },
  label: {
    title: 'Cetak label barcode', step: 35,
    steps: ['Barang tanpa kode: tekan Buat kode otomatis (B0001, B0002, …) atau isi kode sendiri di Ubah barang.', 'Tekan + pada barang untuk menentukan jumlah label.', 'Tekan Cetak, pilih printer atau simpan PDF. Tempel label di rak/kemasan, lalu scan di Kasir.'],
    warn: ['Barcode memakai format Code 128 yang dibaca semua scanner umum.', 'Coba scan satu label dulu sebelum mencetak banyak.'],
  },
  pengingat: {
    title: 'Pengingat toko', step: 34,
    steps: ['Ketuk lonceng di kanan atas: stok minus, habis atau menipis, pesanan yang lewat perkiraan datang, kasbon dan utang yang jatuh tempo ≤3 hari.', 'Di Stok minus per lokasi, ketuk baris barang untuk membuka kartu stok dan melihat mutasi lokasi tersebut.', 'Ingatkan WA untuk kasbon; Pesan / belanja barang untuk stok.', 'Pemilik bisa menyalakan email pengingat setiap pagi pukul 07.00 (paket Standar).', 'Transaksi offline perlu dicek: buka Penjualan › Offline (Langkah 131).'],
    warn: ['Stok menipis memakai "peringatan stok minimum" di setiap barang.', 'Email hanya dikirim bila ada yang perlu ditindaklanjuti.'],
  },
  shift: {
    title: 'Shift kasir', step: 33,
    steps: ['Sebelum jualan: hitung uang di laci, isi Uang awal, lalu Buka shift.', 'Selama shift, "Seharusnya di laci" bertambah dari penjualan tunai Anda (dikurangi retur tunai).', 'Selesai: hitung uang di laci, isi jumlahnya, lalu Tutup shift. Hasil: Pas, Lebih, atau Kurang.'],
    warn: ['Shift tidak wajib. Satu kasir hanya punya satu shift terbuka.', 'Selisih hanya dicatat; uang laci yang dipakai untuk biaya tetap dicatat di Kas & kasbon.'],
  },
  persetujuan: {
    title: 'Persetujuan', step: 37,
    steps: ['Menunggu: ketuk permintaan untuk melihat siapa, alasan, data terdampak, dan estimasi nilai.', 'Pemilik: Setujui & jalankan (sistem langsung menjalankan dan mencatat hasilnya) atau Tolak. Karyawan: bisa membatalkan permintaannya sendiri.', 'Aturan (pemilik): pilih tindakan karyawan yang wajib disetujui. Paket Pro: pilih 1 atau 2 tingkat dan nominal mulai tingkat 2.', 'Penyetuju tingkat 1 (Paket Pro): buka permintaan karyawan lain, Setujui tingkat 1 (diteruskan ke pemilik) atau Tolak.'],
    warn: ['Status "Gagal dijalankan" berarti tindakan ditolak sistem saat dijalankan (mis. data sudah berubah) — baca sebabnya di detail.', 'Mengubah aturan sendiri: mulai Paket Bisnis (bisnis lama tetap bisa). Aturan bawaan berlaku di semua paket.', 'Persetujuan bertingkat & penyetuju tingkat 1: Paket Pro. Pemilik selalu bisa langsung memutuskan; peminta tidak bisa menyetujui permintaannya sendiri.'],
  },
  otomatisasi: {
    title: 'Otomatisasi', step: 38,
    steps: ['Baca pemicu → syarat → tindakan tiap resep, lalu Nyalakan. Berjalan setiap pagi 07.00.', 'Hasil muncul di tab Pemberitahuan (angka di tab = belum dibaca); draf pesanan ke supplier masuk ke Persetujuan. Kartu ringkasan di atas menunjukkan resep yang menyala, pemberitahuan baru, dan resep yang dijeda karena gagal.', 'Jalankan sekarang untuk mencoba; Riwayat jalan menunjukkan hasil atau kesalahan.'],
    warn: ['Menyalakan resep: mulai Paket Bisnis (bisnis lama tetap bisa); mematikan selalu bisa.', 'Dijeda otomatis setelah 3 kali gagal; nyalakan lagi setelah penyebabnya diperbaiki.', 'Email hanya untuk paket berbayar atau masa coba. WhatsApp otomatis belum tersedia.', 'Resep bertanda Pro (penjualan turun, biaya mendekati anggaran, sewa segera berakhir, ringkasan mingguan) dan pilihan hari jalan: Paket Pro.'],
  },
  mutasi: {
    title: 'Mutasi stok', step: 40,
    steps: ['Pilih lokasi Dari dan Ke.', 'Cari barang, ketuk untuk menambah, isi jumlah (pilih satuan bila ada dus/pak).', 'Tekan Pindahkan. Riwayat mutasi mencatat nomor, asal–tujuan, waktu, dan siapa.', 'Pengiriman yang butuh waktu: pilih Kirim (dalam perjalanan). Stok asal berkurang sekarang; di lokasi tujuan tekan Terima, isi yang benar-benar datang, dan pilih kekurangan kembali ke asal atau hilang di jalan (Langkah 102).'],
    warn: ['Jumlah tidak boleh melebihi stok di lokasi asal. Total stok dan harga modal tidak berubah.', 'Pemilik selalu melihat menu ini (Persediaan › Mutasi stok). Selama baru ada satu lokasi, isinya tombol + Tambah gudang / cabang. Karyawan melihatnya setelah ada lebih dari satu lokasi.'],
  },
  aktivitas: {
    title: 'Riwayat aktivitas', step: 73,
    steps: ['Pilih bagian (Semua, Penjualan & pesanan, Stok & belanja, Uang, Sewa & tagihan) atau tanggal.', 'Setiap baris: jenis peristiwa, jam, ringkasan, siapa yang melakukan, dan nilainya. Ketuk penjualan/pesanan untuk membuka struk/nota.', 'Muat lebih banyak untuk melihat yang lebih lama.'],
    warn: ['Dicatat otomatis oleh database saat transaksi terjadi dan tidak bisa diubah atau dihapus.', 'Karyawan hanya melihat aktivitas di bagian yang boleh ia buka. "Sistem / pelanggan" = dari jadwal otomatis atau halaman publik.', 'Riwayat dimulai sejak fitur ini aktif (14 Nov 2026).'],
  },
  konsolidasi: {
    title: 'Konsolidasi', step: 140,
    steps: ['Di tiap bisnis: Pelanggan & supplier → kontak bisnis Anda yang lain → Kontak ini bisnis saya sendiri? → pilih bisnisnya.', '+ Grup: centang minimal dua bisnis dan isi persen kepemilikan Anda.', 'Pilih periode (maks. 400 hari), baca Laba rugi & Neraca gabungan (per bisnis, eliminasi, gabungan).', 'Isi % barang antarbisnis yang sudah dijual lagi; tambah Eliminasi manual (wajib alasan) untuk pinjaman atau kasus lain.'],
    warn: ['Paket Pro (minimal satu bisnis Pro di grup). Anda perlu akses keuangan di semua bisnis grup.', 'Bisnis tanpa neraca (paket di bawah Bisnis) → neraca gabungan & ekuitas pemilik lain ditahan.', 'Penjualan antarbisnis dieliminasi sebesar yang dicatat pembeli sebagai pembelian barang; sisanya perlu eliminasi manual.', 'Kos = basis kas, toko/jasa = saat transaksi; tanpa goodwill; bukan laporan konsolidasi yang diaudit.'],
  },
  'laporan-investor': {
    title: 'Laporan Investor', step: 137,
    steps: ['+ Laporan baru: judul & periode (maks. 400 hari) → Buat draf.', 'Ubah isi: tulis ringkasan eksekutif, pembahasan manajemen, prospek; pilih skenario & valuasi tersimpan; centang bagian yang disertakan.', 'Keuangan: Ajukan ke pemilik. Pemilik: Finalkan (angka dibekukan) atau Tolak dengan alasan.', 'Unduh PDF (A4) lalu kirim ke investor. Perlu perubahan setelah final? Buat revisi.'],
    warn: ['Paket Pro. Laporan final tidak bisa diubah atau dihapus (arsip).', 'Bukan laporan keuangan yang diaudit; proyeksi & valuasi adalah estimasi.'],
  },
  risiko: {
    title: 'Daftar Risiko', step: 136,
    steps: ['Saran dari data: Masukkan ke daftar (bisa diubah) atau Abaikan 90 hari — tidak ada yang tercatat tanpa keputusan Anda.', '+ Risiko baru: judul, kategori, kemungkinan & dampak (1–5), cara menangani, rencana penanganan, PIC, target selesai, jarak tinjau.', 'Peta risiko 5×5: ketuk kotak untuk menyaring daftar.', 'Tanggal tinjau merah = waktunya Tinjau ulang (nilai ulang kemungkinan & dampak).', 'PIC menekan Tulis perkembangan untuk memperbarui status penanganan.'],
    warn: ['Skor = kemungkinan × dampak: 1–4 rendah, 5–9 sedang, 10–14 tinggi, 15–25 sangat tinggi.', 'Dikelola pemilik/pengelola (izin Keuangan atau Pengaturan); PIC aktif hanya melihat & memperbarui risiko miliknya. Tanpa izin Keuangan, saran hanya dari tagihan/piutang lewat jatuh tempo. Mulai Paket Bisnis.'],
  },
  'tindak-lanjut': {
    title: 'Pusat Tindak Lanjut', step: 171,
    steps: ['Pilih tab Semua, Prioritas, Lainnya, atau Ditunda. Setiap kartu menunjukkan prioritas, alasan terdeteksi, rekomendasi, dan status.', 'Ketuk temuan untuk membuka Detail (data terdampak), Rekomendasi, dan Riwayat. Ketuk baris data untuk membuka transaksi atau barangnya.', 'Tekan tombol utama untuk menyelesaikan, mis. Buat Pembelian Sekarang untuk stok menipis → periksa supplier, jumlah, satuan, harga → Simpan & Buat Pembelian (Langkah 172).', 'Produk tanpa barcode: foto produk tampil di tiap baris (ketuk untuk memperbesar) agar barang mudah dicocokkan. Tekan Pindai di baris barang untuk memakai kamera HP — kode yang terbaca langsung disimpan sebagai barcode satuan itu. Bisa juga ketik atau tembak alat pemindai ke kotak Barcode lalu Simpan.', 'Atur status: Sedang diproses, Tunda… (1–90 hari), atau Sudah ditangani. Batal proses / Aktifkan lagi mengembalikannya.', 'Riwayat tindak lanjut: saring Semua, Selesai, Proses, Ditunda; kartu Dampak Tindak Lanjut menghitung masalah selesai 7 & 30 hari (Langkah 173).'],
    warn: ['Temuan dihitung ulang dari data setiap kali dibuka; yang sudah tidak terdeteksi otomatis Selesai. Daftar mengikuti hak akses Anda.', 'Pembelian dari tindak lanjut berstatus Dipesan: stok, kas, dan utang baru berubah saat barang diterima di Belanja.'],
  },
  rekap: {
    title: 'Rekap Bisnis', step: 138,
    steps: ['Pilih Harian, Mingguan, Bulanan, Kuartalan, Tahunan, atau Kustom; geser dengan ‹ › atau ketuk nama periode untuk memilih tanggal.', 'Kotak atas: pendapatan, HPP, total beban selain HPP, laba bersih, dan transaksi. Rentang pembanding terlihat di atas kartu dan bisa diubah di Filter.', 'Ketuk angka, baris tabel, atau titik grafik: cara hitung, transaksi sumber, baris jurnal, dan tombol ke modul asal dengan periode yang sama.', 'Tren: Dalam periode (per hari/bulan) atau Antarperiode (beberapa periode terakhir).', 'Arsip: buka rekap yang sudah diarsipkan (otomatis tiap minggu/bulan/kuartal/tahun) atau arsipkan periode yang sudah lewat. Pilih versi untuk membandingkan angka arsip. PDF dan Excel mencantumkan lokasi, periode, dan versi.'],
    warn: ['Angka uang dari jurnal Pembukuan, sama dengan Laporan & Analisis Bisnis. Kas masuk bukan pendapatan; setoran modal & prive mengubah modal, bukan laba.', 'Rekonsiliasi bank, tutup buku, dan kelengkapan data dapat diperiksa secara terpisah. Arsip tidak bisa diubah: koreksi angka membuat versi baru. Perubahan status tutup buku saja tidak membuat versi baru.', 'Rekap per cabang & peta jam aktivitas: Paket Pro. Penutupan periode tetap di Pembukuan.'],
  },
  analisis: {
    title: 'Analisis Bisnis', step: 72,
    steps: ['Untuk toko, buka Ringkasan › Buka Saran Belanja Stok. Periksa prioritas dan tingkat kecukupan data. Ketuk produk untuk melihat stok, penjualan, musim, dan dokumen pembelian yang mendasari saran (Langkah 77).', 'Ketuk tombol periode untuk memilih Hari ini … Tahun ini atau Kustom, pembanding (periode sebelumnya / tahun lalu), cabang, dan kategori produk. Di HP filter muncul di lembar bawah.', 'Skor Kesehatan Bisnis (0–100) dari profitabilitas, likuiditas, pertumbuhan, efisiensi, dan risiko — ketuk Lihat Detail Penilaian untuk rumus tiap komponen.', 'Insight Utama: apa yang berubah, penyebabnya dari data, dan tindakan yang disarankan. Panel Analisis & Tindak Lanjut berisi 8 analisis mendalam.', 'Ketuk angka, batang, titik grafik, produk, atau segmen pelanggan untuk melihat cara hitung, baris jurnal, dan bukti transaksinya.', 'Ekspor = Excel/PDF sesuai filter; Bagikan = ringkasan teks.', 'Tab modul di atas: Laporan Keuangan (laba rugi bertingkat sampai EBITDA/EBIT, neraca dengan cek seimbang, perubahan ekuitas, rasio keuangan, riwayat 12 bulan), Arus Kas per aktivitas, Pajak (PPN), Anggaran vs realisasi, Skenario, KPI Industri, Investasi & Valuasi, Laporan & Portofolio, dan Peta Modul (status jujur tiap modul).', 'Investasi & Valuasi › Valuasi Multiple & Aset: pilih dasar (laba bersih/EBITDA/pendapatan setahun), isi kelipatan bawah–tengah–atas + SUMBER (wajib), sesuaikan nilai aset, lalu Simpan (versi baru).', 'Tab Profitabilitas (Langkah 150–151): Ringkas, Profitabilitas, Margin, Biaya, Titik Impas, Kebocoran, Peluang, dan Pendorong Omzet — setiap angka bertanda AKTUAL/ESTIMASI/PROYEKSI dan bisa ditelusuri sampai transaksi asal. BEP butuh kategori pengeluaran bertanda Biaya tetap bulanan (Anggaran).', 'Tab Skenario: ubah asumsi Pesimis/Dasar/Optimis (pendapatan, margin, biaya, piutang terlambat, bunga, biaya mendadak; kos = hunian, jasa = jumlah pesanan) → baca laba, kas, kas terendah, dan rasio lancar 12 bulan + tujuh stress test → beri nama → Simpan (setiap simpan = versi baru).'],
    warn: ['Angka uang dari jurnal Pembukuan (sebelum pajak), sama dengan laporan keuangan. Skor & insight memakai aturan tertulis; proyeksi bukan angka aktual.', 'Skor tidak ditampilkan bila data belum cukup (tanpa pendapatan atau kurang dari 5 transaksi).', 'Paket Dasar: bulan ini & bulan lalu. Paket Bisnis: periode bebas, tren 12 bulan, produk, pelanggan, persediaan. Paket Pro: per cabang & jam ramai.', 'Rasio yang komponennya belum tercatat ditampilkan “—” dengan alasannya, bukan angka kira-kira. Neraca & rasio mulai Paket Bisnis.', 'Tab Pajak: atur profil pajak (jenis wajib pajak, NPWP, tahun terdaftar, mulai dihitung) agar PPh final UMKM 0,5% dihitung per bulan dari jurnal dan dijurnal otomatis; catat Setor tiap masa pajak. Ini perhitungan internal — penyetoran & pelaporan resmi tetap lewat DJP.', 'Skenario adalah PROYEKSI dari rata-rata 3 bulan penuh terakhir di Pembukuan, bukan angka aktual: persediaan & utang usaha dianggap tetap; setoran modal, ambil pribadi, pembelian aset, dan musim tidak dihitung. Mulai Paket Bisnis.'],
  },
  anggaran: {
    title: 'Anggaran', step: 39,
    steps: ['Pilih bulan dengan tombol ‹ ›.', 'Isi anggaran tiap kategori biaya, lalu ketuk di luar kotak untuk menyimpan (kosongkan untuk menghapus).', 'Baca bilah: hijau aman, kuning ≥80%, merah melebihi; angka Sisa/Melebihi di bawahnya.', 'Bulan baru: Salin anggaran bulan lalu, atau Pakai Rp … (realisasi bulan lalu).', 'Kartu Rencana: Isi target pendapatan → Ajukan ke pemilik → pemilik Setujui / Tolak (alasan wajib). Mengubah anggaran yang sudah diajukan/disetujui = revisi, kembali Draf.', 'Baca proyeksi akhir bulan (laju harian, perkiraan; kategori Biaya tetap bulanan = realisasi atau anggaran yang lebih besar) dan dampak ke laba (di luar HPP & penyusutan). Bulan yang sudah tutup buku terkunci.', 'Ubah anggaran kategori → centang Biaya tetap bulanan untuk sewa, gaji tetap, langganan.'],
    warn: ['Mulai Paket Bisnis. Di paket lain halaman ini tetap menampilkan pengeluaran per kategori.', 'Realisasi = pengeluaran yang tercatat pada bulan itu; pengeluaran tanpa kategori tidak bisa dianggarkan.', 'Setiap perubahan tercatat di Konfigurasi › Riwayat.'],
  },
  pencarian: {
    title: 'Pencarian Bisnis', step: 169,
    steps: ['Ketik pertanyaan dengan bahasa sehari-hari di kotak cari, mis. "penjualan minggu ini", "stok hampir habis", "pelanggan belum bayar", nama barang, nomor nota, atau No. HP.', 'Pilih saran (Riwayat, Contoh, Fitur) dengan ketuk, atau ↑/↓ lalu Enter. Salah ketik ringan dibetulkan otomatis.', 'Saring hasil dengan tab Semua, Data, Fitur, dan Laporan (Langkah 170).', 'Ketuk kartu ringkasan, baris data, atau halaman terkait untuk langsung membuka detailnya dengan filter yang sesuai.', 'Kolom Pencarian Terkait dan Aksi Cepat membantu langkah berikutnya; Hapus riwayat ada di bawah kotak cari saat kosong.'],
    warn: ['Angka ringkasan berasal dari laporan yang sama dengan menunya, mengikuti hak akses Anda; yang tidak boleh dilihat ditandai terkunci.', 'Riwayat pencarian hanya tersimpan di perangkat ini.'],
  },
  dana: {
    title: 'Manajemen Dana', step: 166,
    steps: ['Ringkasan: baca Laba Bersih, Saldo Kas Aktual, Kas Bebas, dan Keuntungan Aman Dibagikan; ketuk angka untuk cara hitung & jurnal sumbernya.', 'Pos Dana › Buat pos usulan (atau Pos Baru), lalu atur peran, target, saldo minimum, dan Terproteksi (Langkah 167).', 'Aturan Alokasi: isi persen laba per pos (maks. 100%), pilih Manual atau Otomatis, Simpan Aturan.', 'Alokasi Laba: pilih bulan yang sudah selesai › periksa usulan › Alokasikan Laba. Batalkan (alasan wajib) bila ingin mengulang.', 'Riwayat Penggunaan › Uang keluar › Tandai untuk memilih pos sumber tiap pengeluaran/belanja/prive (Langkah 168).', 'Pengambilan Pemilik: catat prive dan pilih pos sumbernya; batas aman ditampilkan di atas formulir.'],
    warn: ['Pos dana = label di atas saldo Kas + Bank. Alokasi, isi, lepas, dan transfer tidak membuat jurnal, beban, pendapatan, atau catatan kas.', 'Ringkasan, Kas Bebas, Keuntungan Aman, dan Pengambilan Pemilik untuk semua paket; pos, aturan, target, transfer, proteksi & proyeksi mulai Paket Bisnis.', 'Melebihi saldo pos atau batas aman tetap boleh dicatat, tetapi ditandai dan butuh alasan.'],
  },
  pembukuan: {
    title: 'Pembukuan', step: 39,
    steps: ['Laporan: laba rugi bulan ini (atau sejak awal tahun) dan neraca per akhir bulan; baca kotak cakupan & status kelengkapan di atasnya.', 'Buku besar: pilih akun untuk melihat mutasi & saldo; ketuk "lihat …" untuk membuka transaksi asal. Jurnal: semua jurnal debit/kredit.', 'Periode & manual (pemilik): tutup bulan yang sudah diperiksa; jurnal manual untuk saldo awal atau penyesuaian.', 'Neraca saldo: debit, kredit & saldo akhir semua akun; status Seimbang (Langkah 119).', 'Toko: Umur piutang & utang menurut jatuh tempo (Langkah 120) dan Nilai persediaan per tanggal dibanding buku besar (Langkah 121).'],
    warn: ['Arus kas: semua paket melihat saldo awal, uang masuk/keluar, saldo akhir; Paket Bisnis melihat per aktivitas (operasi, investasi, pendanaan).', 'Neraca per akun, rincian buku besar, laba rugi per lokasi, dan gabungan badan usaha: mulai Paket Bisnis (bisnis lama tetap). Paket lain melihat laba rugi lengkap & neraca ringkas.', 'Rekonsiliasi bank (Paket Bisnis): isi saldo rekening koran akhir bulan, centang baris yang sudah ada di rekening koran; selesai hanya bila selisih 0.', 'Jurnal manual: mulai Paket Bisnis (bisnis lama tetap bisa). Jurnal otomatis berjalan di semua paket.', 'Jurnal dibuat otomatis dari transaksi dan tidak bisa dihapus; pembatalan menghasilkan jurnal pembalikan.', 'Selisih di "Cek kecocokan" hanya ditampilkan — periksa sumbernya sebelum membuat jurnal manual.'],
  },
  konfigurasi: {
    title: 'Pusat konfigurasi', step: 36,
    steps: ['Modul: cari atau saring per jenis. Status tiap modul: Aktif, Tersedia, Disarankan (dari jawaban profil usaha, alasannya tertulis), Perlu paket lebih tinggi, atau Dalam rencana. Ketuk untuk melihat fungsi, menu, data, prasyarat, paket, dan dampak menonaktifkan; lalu Aktifkan/Nonaktifkan (alasan wajib).', 'Saran: rekomendasi dari data 30 hari terakhir — baca alasannya, lalu Terapkan atau Abaikan 30 hari (Langkah 41).', 'Profil: kelompok bisnis, karakteristik usaha, badan usaha. Cabang & gudang: daftar lokasi (pemilik).', 'Permintaan pengelola (mis. ubah modul) diputuskan di menu Persetujuan. Riwayat: semua perubahan tercatat.', 'Isian tambahan: tambahkan isian sendiri ke Penghuni/Barang/Pesanan/Kontak (Langkah 62).'],
    warn: ['Jumlah cabang mengikuti paket (Gratis/Dasar 1, Bisnis 3, Pro 10; lokasi utama ikut dihitung, gudang tidak). Saat penuh muncul penawaran naik paket.', 'Menonaktifkan modul tidak menghapus data; aktifkan lagi kapan saja.', 'Modul dengan transaksi terbuka harus diselesaikan dulu sebelum dinonaktifkan.'],
  },
  halaman: {
    title: 'Portal Bisnis', step: 44,
    steps: ['Buka Portal Bisnis untuk memeriksa kunjungan, status publikasi, dan tautan. Di website pendidikan, navigasi utama tersedia di bagian bawah layar. Gunakan Tampilan & Branding atau Pratinjau untuk meninjau halaman sebelum terbit.', 'Untuk pendidikan, atur program yang tayang di Katalog Program & Paket dan tinjau permintaan melalui Pendaftaran Online. Unggah foto di detail program pada bagian Foto Katalog Publik. Pada Pendaftaran Online, unggah foto calon peserta pada langkah pertama. Pilih kartu paket dan periksa harganya sebelum memilih kelas atau sesi. Booking ditinjau pengelola. Kuota diperiksa saat formulir dikirim.', 'Di Tampilan Link, pilih jenis tautan dan ubah banner, judul, serta deskripsinya. Banner Custom bisa diganti, dipotong, atau dihapus. Periksa pratinjau WhatsApp lalu Simpan Perubahan. Terapkan ke semua tautan mengganti pengaturan setiap jenis (Langkah 71).', 'Rekening/QRIS untuk pelanggan (opsional, semua jenis bisnis): nyalakan Tampilkan rekening/QRIS di halaman bisnis — isinya dari Pengaturan › Cara bayar & QRIS.', 'Isi alamat halaman, tagline, tentang, alamat, jam buka, dan WhatsApp.', 'Pilih barang/kamar yang tampil dan apakah harga ditampilkan.', 'Checkout toko: terbitkan katalog dan harga, lalu aktifkan modul Penawaran & pesanan pelanggan. Ketuk Pemberitahuan portal di Beranda untuk membuka pesanan atau penawaran yang masih perlu tindakan. Pembeli melacaknya di browser yang dipakai saat checkout (tahap, kurir, resi, estimasi tiba) dan menekan Hubungi Toko untuk chat; balas dari menu Chat pelanggan (Langkah 148–149). Deskripsi dan komposisi diisi dari menu Barang.', 'Tautan: + Lokasi (Google Maps), Instagram, Foto, atau tautan lain (maks 6) — salin lewat Bagikan › Salin tautan di aplikasinya, lalu tempel.', 'Terbitkan (atau langsung dari ikon Bagikan › Terbitkan sekarang). Lalu dari menu mana pun ketuk ikon Bagikan (pojok kanan atas): QR code, Bagikan…, WhatsApp, Salin tautan, Simpan gambar QR, Cetak poster QR.', 'Permintaan masuk ke Prospek & tindak lanjut (jasa: langsung jadi pesanan). Kos: calon penghuni bisa mendaftar lengkap (data diri, kamar, booking/langsung huni, DP/lunas) — Langkah 70.', 'Kos: centang "Tampilkan rekening/QRIS di formulir pendaftaran penghuni" agar calon penghuni bisa langsung transfer.'],
    warn: ['Menerbitkan halaman (Portal bisnis: katalog, pendaftaran & pemesanan online, QR) tersedia di Paket Pro; bisnis yang dibuat sebelum 14 Nov 2026 tetap bisa. Di paket lain isinya bisa disiapkan & disimpan dulu.', 'Harga modal, laba, stok persis, dan data pelanggan tidak pernah tampil.', 'Permintaan baru jadi booking/pesanan/penjualan setelah Anda tekan Konfirmasi. Jasa/laundry: pelanggan yang memilih layanan langsung membuat pesanan berstatus Permintaan masuk (Langkah 66).', 'Logo: unggah di bagian atas; tampil di halaman & aplikasi.', 'Hanya pemilik yang bisa menerbitkan atau menyembunyikan halaman.'],
  },
  crm: {
    title: 'Prospek & tindak lanjut', step: 43,
    steps: ['Kos — pendaftaran penghuni: ketuk → Data pendaftar & Lihat bukti transfer → cek mutasi → Uang sudah masuk → isi → Konfirmasi (Langsung huni: penghuni + sewa + tagihan + pembayaran otomatis; Booking: masuk Booking kamar) (Langkah 70).', 'Permintaan dari halaman bisnis berlabel Perlu konfirmasi: ketuk → lihat hasil cek otomatis (kamar kosong, stok, harga, No. HP ganda) → Konfirmasi (kos: jadi booking; toko: keranjang Kasir terisi) → kabari lewat WA.', '+ Prospek baru: nama, No. HP, kebutuhan, sumber, perkiraan nilai.', 'Ketuk prospek: pindahkan tahap (Dihubungi, Penawaran, Jadi, Tidak jadi), tulis catatan, dan jadwalkan tindak lanjut.', 'Tab Tindak lanjut: kerjakan yang merah (hari ini/terlewat), Kirim WA, lalu Selesai.'],
    warn: ['Prospek toko yang Jadi otomatis masuk daftar pelanggan, dicocokkan lewat No. HP.', 'Tidak jadi wajib diberi alasan. Catatan tidak bisa dihapus.', 'Jangan simpan data sensitif (KTP, kesehatan, dll.).'],
  },
  chat: {
    title: 'Chat pelanggan', step: 149,
    steps: ['Pertanyaan dari Detail Produk muncul di chat umum pelanggan bersama kartu produk dan satuan yang ditanyakan.', 'Saring percakapan (Belum dibaca, Ditugaskan ke saya, Menunggu dibalas, Sedang ditangani, Menunggu pelanggan, Prioritas tinggi, Selesai) atau cari nama, nomor pesanan, No. HP.', 'Pilih percakapan › ketik balasan (di HP/tablet layar penuh, kolom ketik tetap di atas keyboard; ‹ = kembali). Pilih Catatan internal untuk menulis catatan tim (kuning, tidak pernah terlihat pelanggan).', 'Ketuk + untuk Foto, Kamera, Dokumen, Produk, Buat Pesanan, Penawaran, Tagihan, Tracking, Catatan Internal, Profil Pelanggan, Lokasi, atau Kirim Link. Di Buat Pesanan, pilih produk atau layanan dari katalog dan isi jumlah. Harga akhir dihitung saat konfirmasi. Riwayat transaksi ada di ringkasan pelanggan. Jika percakapan gagal dimuat, ketuk Coba lagi.', 'Detail: ubah Status, Ditangani oleh (karyawan berakses kasir/operasional, mendapat notifikasi), Prioritas tinggi, dan isi tracking pesanan toko (disiapkan, kurir, resi, estimasi tiba).', 'Setelan chat (pemilik/pengaturan): nyalakan/matikan chat pelanggan & susun maksimal 10 balasan cepat.'],
    warn: ['Status Online yang dilihat pelanggan berasal dari aplikasi yang sedang dibuka tim (3 menit terakhir); waktu respons = median balasan 30 hari. Keduanya tidak bisa diatur manual.', 'Pelanggan belum menerima push/WhatsApp otomatis saat Anda membalas — mereka melihatnya saat membuka portal.'],
  },
  'pesanan-online': {
    title: 'Pesanan Online', step: 138,
    steps: ['Buka Pesanan Online dari menu Penjualan, atau dari Pesanan Grosir. Cari pelanggan, nomor pesanan, atau nama produk.', 'Ketuk kartu status, nilai pembayaran, atau grafik tujuh hari untuk melihat daftar sumber. Gunakan Filter untuk tanggal, jenis, dan pembayaran.', 'Setelah konfirmasi, stok direservasi otomatis. Buka Checklist Persiapan dan centang barang yang sudah dikemas. Semua barang siap akan memperbarui tracking pelanggan.', 'Buka Pemenuhan pesanan untuk stok siap dan PO supplier. Pembayaran berasal dari faktur dan piutang yang sudah tercatat.'],
  },
  grosir: {
    title: 'Pesanan grosir', step: 74,
    steps: ['Detail pesanan › Chat pelanggan membuka percakapan pesanan itu; centang Barang sedang disiapkan dan isi kurir/resi/estimasi tiba di Tracking untuk pelanggan (Langkah 149).', '+ Penawaran: pilih pelanggan (lihat piutang, batas kredit, daftar harga), tambah barang — harga otomatis dari daftar harga pelanggan → grosir → eceran.', 'Simpan penawaran, Kirim WA / Cetak. Pelanggan setuju → jadikan pesanan.', 'Stok kurang: buka Pemenuhan pesanan dan cek Perlu dipesan. Pilih + Pesanan supplier, isi supplier, jumlah, dan harga beli. Gunakan Buka Belanja › Terima barang untuk mencatat kedatangan sebagian atau penuh.', 'Buat surat jalan (boleh bertahap): pilih piutang/tunai/transfer → stok berkurang & faktur terbit. Buka Surat jalan atau Faktur sesuai nomor dokumen. Gunakan Bagikan PDF, atau unduh lalu lampirkan di WhatsApp.', 'Faktur Grosir: saring periode, cari nomor atau pelanggan, lalu buka detail atau Ekspor Excel. Catat pembayaran piutang sesuai izin; pembayaran mengikuti faktur tertua.', 'Barang sampai: Sudah diterima. Gagal: Gagal kirim (faktur batal, stok & piutang kembali).', 'Daftar harga: buat harga khusus (mis. Reseller) lalu pasangkan ke pelanggan di Pelanggan & supplier › Syarat pelanggan.', 'Portal pelanggan (Paket Pro): buat link pribadi per pelanggan, kirim lewat WA — pelanggan memesan dengan harga miliknya, melihat surat jalan & tagihan (Langkah 137).', 'Pesanan dari portal masuk ke tab Penawaran bertanda “Baru dari portal” → periksa → Konfirmasi pesanan pelanggan (Langkah 138).', 'Untuk permintaan penawaran publik, tinjau lampiran dan ubah harga, lalu pilih Kirim penawaran ke portal. Pelanggan bisa bernegosiasi atau menyetujui versi terbaru. Persetujuan mengubah penawaran yang sama menjadi pesanan.'],
    warn: ['Melewati batas kredit hanya bisa dikonfirmasi pemilik/pengelola dengan alasan.', 'Penawaran belum mengubah stok atau uang. Pesanan yang dikonfirmasi MENYISIHKAN stok (dipesan) sampai dikirim — Kasir melihat stok yang bisa dijual sudah dikurangi; faktur terbit saat surat jalan dibuat (Langkah 100).', 'Pembayaran piutang dicatat di Kas & kasbon; melunasi faktur terlama lebih dulu.', 'Daftar harga bisa diberi masa berlaku (Berlaku mulai/Berakhir); di luar masa itu pelanggan kembali ke harga biasa, juga di Kasir (Langkah 105).', 'Piutang pelanggan yang lewat jatuh tempo hanya memberi peringatan saat konfirmasi pesanan, tidak menahan pesanan.'],
  },
  kedaluwarsa: {
    title: 'Kedaluwarsa', step: 76,
    steps: ['Barang › Ubah › centang Catat tanggal kedaluwarsa. Stok yang sudah ada tercatat "tanggal belum diisi".', 'Isi tanggal & no. batch saat belanja/terima barang. Stok keluar otomatis dari yang paling cepat kedaluwarsa.', 'Barang › Kedaluwarsa: sudah lewat, ≤ 30/60 hari, atau semua batch. Ketuk untuk Ubah tanggal, Pisahkan sebagian, atau Buang (kedaluwarsa/rusak).'],
    warn: ['Barang yang sudah lewat tetap bisa terjual di Kasir — singkirkan dari rak lalu Buang.', 'Mutasi stok membawa tanggal batchnya.'],
  },
  'tutup-hari': {
    title: 'Tutup harian', step: 94,
    steps: ['Pilih tanggal (bawaan hari ini). Periksa penjualan, cara bayar, per kasir, shift, dan saldo kas menurut catatan.', 'Hitung uang tunai dan isi di Uang tunai yang dihitung (opsional) — selisihnya langsung tampil.', 'Tekan Tutup hari. Riwayat menandai hari yang Berubah setelah ditutup; buka lalu Tutup ulang.'],
    warn: ['Tutup harian tidak mengunci transaksi; koreksi tetap bisa dilakukan dan tercatat.', 'Bila ada beberapa lokasi, yang ditutup adalah lokasi kerja Anda.'],
  },
  garansi: {
    title: 'Garansi & nomor seri', step: 126,
    steps: ['Scan atau ketik nomor seri / IMEI, ketuk Cek: lihat barang, pembeli, tanggal beli, dan sisa garansi.', '+ Catat klaim: tulis keluhannya; nomor klaim GRS-… dibuat otomatis.', 'Perbarui klaim: Diproses → Selesai atau Ditolak, tulis hasilnya (diperbaiki, diganti, ditolak karena jatuh).', 'Nomor seri didaftarkan di Barang & stok › Ubah › Nomor seri & garansi, dan diisi saat dijual di Kasir.'],
    warn: ['Klaim di luar masa garansi tetap bisa dicatat — ditandai "di luar garansi".', 'Unit diganti baru? Pakai Penjualan › Tukar barang agar stok & nomor seri ikut benar.'],
  },
  komisi: {
    title: 'Komisi kasir', step: 98,
    steps: ['+ Aturan: pilih untuk semua kasir atau satu orang, semua barang atau satu kategori, lalu isi persennya.', 'Pilih bulan: lihat penjualan bersih dan komisi tiap kasir.', 'Buat draf gaji periode itu di SDM & gaji › Gaji. Di Komisi Kasir, pemilik membuka Tinjau Komisi, lalu menyetujui penambahan komisi sebagai bonus ke draf gaji.'],
    warn: ['Dasar komisi = penjualan tanpa PPN setelah diskon, promo, dan retur; penjualan batal tidak dihitung.', 'Akun kasir harus ditautkan di data karyawan agar komisinya bisa masuk gaji.', 'Komisi tiap orang per bulan hanya dimasukkan sekali.'],
  },
  konsinyasi: {
    title: 'Konsinyasi (titip jual)', step: 90,
    steps: ['Barang titipan baru: buat dulu di Barang & stok dengan stok awal 0 dan harga jualnya.', '+ Terima titipan: pilih penitip, pilih barang, isi jumlah dan harga titip (yang nanti disetor). Stok bertambah, belum ada utang.', 'Jual lewat Kasir seperti biasa. Yang terjual otomatis masuk "Harus disetor".', 'Ketuk penitip › Setor ke penitip (boleh sebagian) atau Kembalikan barang yang tidak laku.'],
    warn: ['Laba toko = harga jual − harga titip.', 'Barang titipan yang rusak atau hilang di toko dihitung harus disetor juga.', 'Barang titipan tidak dibeli lewat Belanja; harga titip berubah hanya lewat Terima titipan.'],
  },
  promo: {
    title: 'Promo & bundling', step: 85,
    steps: ['+ Promo: beri nama, pilih jenis — Diskon barang, Beli X gratis Y, Paket bundling, atau Minimal belanja.', 'Isi rinciannya dan baca hitungan hematnya; atur tanggal, hari, dan harga eceran/grosir.', 'Di Kasir, promo yang berlaku muncul otomatis saat Bayar dan tercetak di struk.', 'Ketuk promo untuk mengubah, mematikan, atau menghapus; daftar menampilkan berapa kali dipakai & total potongannya.'],
    warn: ['Satu barang hanya kena satu promo: paket → beli X gratis Y → diskon barang → minimal belanja.', 'Barang yang harganya diubah manual di kasir dan Pesanan grosir tidak ikut promo.', 'Potongan promo mengurangi penjualan di laporan, sama seperti diskon.'],
  },
  resep: {
    title: 'Resep & biaya bahan', step: 83,
    steps: ['Catat bahan di Bahan & stok dengan satuan takarannya (mis. Beras: kg + gram; Minyak: liter + ml) dan harga modalnya.', 'Ketuk menu/layanan › + Tambah bahan › pilih bahan, isi jumlah untuk 1 porsi (mis. 150 gram). Baca biaya bahan, persen, dan untung kotornya, lalu Simpan.', 'Daftar menampilkan persen biaya bahan, untung, dan cukup untuk berapa porsi dari stok sekarang.', 'Laporan biaya bahan: food cost % per periode dan per menu, plus bahan terbuang.'],
    warn: ['Bahan terpotong otomatis saat pesanan selesai. Stok kurang tidak menghalangi pesanan — stok menjadi minus dan ditandai.', 'Mengubah resep hanya berlaku untuk pesanan berikutnya.', 'Persen di daftar memakai harga modal bahan hari ini; laporan memakai modal saat pesanan selesai.'],
  },
  event: {
    title: 'Beranda Event', step: 161,
    steps: ['Atas: sapaan + pemilih bulan ‹ ›. Kartu berwarna: Event Aktif, Booking Masuk, Event Bulan Ini, Pendapatan Bulan Ini — dibanding bulan lalu; ketuk kartu untuk membuka menunya.', 'Event Mendatang: 5 event terdekat dengan cover, tanggal, lokasi, klien, status & progres. Ketuk untuk membuka.', 'Aksi Cepat: Buat Event, Buat Penawaran (Paket Bisnis), Buat Invoice (pilih event → formulir tagihan terbuka), Tambah Pelanggan, Kelola Tim, Tambah Inventaris.', 'Kalender: ketuk tanggal bertitik untuk melihat event hari itu.', 'Tugas & Persiapan: centang untuk menandai selesai.'],
    warn: ['Angka uang hanya untuk pemilik & bagian keuangan. Pendapatan = termin/milestone yang diserahkan (sama dengan Pembukuan), bukan DP yang baru diterima.'],
  },
  'booking-event': {
    title: 'Booking & Pesanan', step: 162,
    steps: ['+ Booking baru: nama event, kategori, peserta, tanggal & jam, lokasi, klien, perkiraan nilai.', 'Status otomatis: Draft → Penawaran → Menunggu Konfirmasi → Terkonfirmasi → Berlangsung → Selesai/Dibatalkan.', 'Klien setuju: tekan Konfirmasi. Penawaran yang disetujui juga mengonfirmasi event.', 'Ubah tahap manual di halaman event › Tahap event (Otomatis dari data = kembali otomatis).'],
    warn: ['Booking = event yang belum dikonfirmasi (bukan data terpisah). Formulir booking publik belum tersedia.'],
  },
  jadwal: {
    title: 'Jadwal & Tim', step: 163,
    steps: ['Kalender event bulanan; ketuk tanggal untuk event & agenda rundown hari itu.', 'Agenda: kegiatan rundown semua event di tanggal itu; PIC bisa Mulai/Selesai dari sini.', 'Beban kerja tim: tugas terbuka & terlambat per orang — ketuk kartu orang untuk menyaring.', 'Tugas persiapan: saring Terlambat / 7 hari ke depan / per orang; centang untuk menyelesaikan.'],
    warn: ['Agenda = rundown semua event pada tanggal terpilih; rundown diisi di halaman event › tab Rundown (Langkah 164). Tugas dibuat di tab Tim & Tugas setiap event.', 'Pelanggan & Vendor (modul Kontak) menyala otomatis untuk bisnis berkategori Event; bisnis kustom lain bisa menyalakannya sendiri di Konfigurasi › Modul.'],
  },
  rundown: {
    title: 'Rundown event', step: 164,
    steps: ['Buka event › tab Rundown › + Item: tanggal, jam mulai, jam selesai atau durasi, kegiatan, lokasi, PIC, pengisi acara, technical cue, alat.', 'Rundown kosong? Pakai kerangka (Pernikahan/Seminar/Workshop/Konser/Umum) lalu sesuaikan.', 'Timeline · Agenda · Checklist (tugas persiapan). Cetak = dokumen rundown untuk PDF/WA.', 'Simpan versi saat disepakati; Riwayat versi untuk melihat/pulihkan.', 'Hari-H: Mulai → Selesai ✓ / Lewati; Geser jadwal bila acara molor (Langkah 165).'],
    warn: ['PIC bentrok di event lain hanya diberi peringatan. Status pelaksanaan tidak membuat versi baru.'],
  },
  proyek: {
    title: 'Proyek', step: 132,
    steps: ['+ Proyek baru: nama, jenis (event/kreatif/produksi/umum), tahap (sudah deal / masih penawaran), klien (pilih atau ketik klien baru), tanggal, PIC, lokasi.', 'Buka proyek › + Milestone untuk tahap besar (DP, Hari H, Pelunasan) dengan target tanggal & rencana nilai termin; centang saat selesai.', '+ Tugas: beri penanggung jawab & tenggat. Penanggung jawab melihatnya di Tugas saya dan menekan Mulai → Selesai ✓ dari HP-nya.', '+ Anggota agar orang lain bisa melihat proyek; + Subproyek untuk memecah pekerjaan besar; lampirkan kontrak/brief di Dokumen proyek.', 'Ubah status: Tandai selesai, Tunda, Batalkan (alasan wajib), atau Buka lagi (alasan wajib).', 'Tab Penawaran (pemilik/keuangan): + Penawaran baru → rincian, termin, scope, batas revisi → Kirim WA/PDF → Klien setuju = proyek & milestone dibuat otomatis (Langkah 134).', 'Tambahan pekerjaan dari klien: buka proyek › + Perubahan scope; setelah disetujui nilai kontrak, batas revisi, dan jadwal ikut bertambah.', 'Anggaran & biaya (pemilik/keuangan): + Anggaran per kategori → Setujui anggaran → + Catat biaya atau Tandai biaya lama → baca perkiraan laba. Tab Laba proyek = semua proyek (Langkah 135).', 'Tagihan & pembayaran: Tagihkan termin → Cetak/Kirim WA → Catat bayar (atau + Terima pembayaran untuk DP tanpa tagihan); centang milestone saat diserahkan agar menjadi pendapatan (Langkah 136).'],
    warn: ['Proyek inti (proyek/event, tugas, tagihan DP & pelunasan) memakai Paket Dasar; penawaran, anggaran & laba memakai Paket Bisnis. Bila paket turun, proyek lama tetap bisa dibuka, ditandai, dan diselesaikan/dibatalkan.', 'Uang klien sebelum milestone diserahkan = uang muka; centang milestone bernilai = pendapatan (kekurangannya piutang). Tagihan sendiri belum mengubah Pembukuan.', 'Biaya proyek = pengeluaran/belanja biasa yang ditandai; tidak mengubah kas atau jurnal. Lepas tanda tidak menghapus pengeluaran.', 'Nilai uang hanya terlihat oleh pemilik & bagian keuangan. Karyawan lain hanya melihat proyek tempat ia anggota atau diberi tugas (bagian proses melihat semua).'],
  },
  aset: {
    title: 'Aset tetap', step: 81,
    steps: ['+ Tambah aset: Baru dibeli (harga, tanggal, kas/bank) atau Sudah dimiliki (perkiraan nilai sekarang).', 'Pengeluaran modal yang sudah dicatat muncul di kotak atas — tekan Jadikan aset.', 'Isi umur manfaat (1/2/4/8/20 tahun) dan nilai sisa bila ada; baca hitungan penyusutan per bulannya. Tanah: hapus centang Disusutkan.', 'Ketuk aset untuk riwayat penyusutan, Ubah, Jual / lepas aset (untung/rugi dihitung dari nilai buku), atau Hapus (salah catat).'],
    warn: ['Penyusutan dicatat otomatis tiap bulan yang sudah lewat ke Pembukuan; bukan uang keluar, saldo kas tidak berubah.', 'Pengeluaran pembelian aset tidak bisa dihapus dari menu Pengeluaran selama asetnya terdaftar.', 'Umur manfaat adalah perkiraan Anda sendiri; untuk laporan pajak ikuti ketentuan yang berlaku.'],
  },
  sdm: {
    title: 'SDM & gaji', step: 78,
    steps: ['Karyawan: + Tambah karyawan — sistem gaji bulanan/harian/per jam, tunjangan, upah lembur, rekening. Tautkan akun aplikasi agar bisa absen sendiri.', 'Jadwal: Atur jadwal untuk beberapa orang & tanggal sekaligus (Pagi/Siang/Malam/Libur).', 'Absensi: tandai Hadir/Izin/Sakit/Alpa/Libur per hari, koreksi jam & lembur. Karyawan tertaut menekan Absen masuk/pulang.', 'Gaji: catat kasbon; Hitung gaji per bulan, ubah bonus/potongan, Bayar gaji (kas/bank), lalu cetak/kirim Slip.'],
    warn: ['Gaji & kasbon tercatat sebagai pengeluaran "Gaji karyawan" (masuk laporan & pembukuan).', 'Salah hitung setelah dibayar: Batalkan penggajian (alasan wajib), lalu hitung ulang.', 'Hanya pemilik/pengelola karyawan/keuangan yang melihat data gaji.'],
  },
  kontak: {
    title: 'Pelanggan & supplier', step: 32,
    steps: ['Pilih tab Pelanggan atau Supplier; cari dengan nama atau nomor.', 'Pelanggan grosir: Syarat pelanggan — batas kredit, tempo, daftar harga khusus, alamat kirim, NPWP, dan faktur yang belum lunas.', 'Ketuk nama untuk melihat sisa kasbon/utang, riwayat transaksi, dan mengubah nama atau nomor WA.', 'Sisa kasbon: Terima bayar di Kas, atau Ingatkan WA.', 'Pelanggan: tulis catatan & jadwalkan tindak lanjut di bagian bawah (Langkah 43).', 'Syarat pelanggan › Tipe pelanggan (Umum/Reseller/Distributor/Institusi) & Sales yang memegang › Simpan tipe & sales (Langkah 108).', 'Riwayat syarat (pemilik/pengelola): perubahan batas kredit, tempo, daftar harga, tipe & sales tercatat sebelum → sesudah.'],
    warn: ['Jumlah kontak mengikuti paket: pelanggan 500 / 5.000 / 20.000 dan supplier 100 / 1.000 / 5.000 (Gratis·Dasar / Bisnis / Pro). Kontak yang diarsipkan tidak dihitung.', 'Staf gudang hanya melihat supplier, tanpa saldo.', 'Hapus: kontak tanpa transaksi dihapus permanen; yang sudah punya riwayat diarsipkan (riwayat & laporan tetap utuh, bisa dipulihkan lewat Lihat arsip). Sisa kasbon/utang harus lunas dulu.'],
  },
  karyawan: {
    title: 'Karyawan', step: 31,
    steps: ['Ketuk Undang Karyawan (atau gulir ke kartu Undang karyawan), isi email karyawan, pilih peran, lalu Undang. Kartu ringkasan di atas menunjukkan kuota terpakai, karyawan aktif, dan undangan yang menunggu.', 'Kirim cara masuk via WA: karyawan Daftar dengan email itu di halaman Masuk, lalu langsung bekerja di bisnis Anda.', 'Ubah peran, Nonaktifkan, atau Hapus dari daftar. Bersihkan = hapus semua email nonaktif & undangan kedaluwarsa.', 'Atur akses: pilih modul tiap karyawan (Paket Bisnis), izin per tindakan dan penyetuju tingkat 1 (Paket Pro), lalu Simpan.'],
    warn: ['Punya cabang/gudang: pilih 📍 Lokasi kerja tiap karyawan agar transaksinya selalu tercatat di lokasi itu.', 'Batas karyawan: Gratis/Dasar 1, Bisnis 5, Pro 15. Saat batas penuh, tombol Undang membuka pilihan upgrade paket. Undangan berlaku 14 hari.', 'Hak tiap peran diperiksa di database, bukan hanya disembunyikan dari menu.', 'Paket turun: pengaturan akses tidak dihapus, hanya tidak berlaku (kembali ke hak peran) sampai paket naik.'],
  },
  // ---- Business Builder (Langkah 55–60) ----
  builder: {
    title: 'Business Builder', step: 55,
    steps: ['Tidak wajib: bisnis dari template sudah siap pakai. Builder hanya untuk menyesuaikan.', 'Usaha lain / belum ada catatan: Mulai dari template siap pakai › pilih jenis usaha yang paling mirip (bisa diganti selama belum ada catatan).', '1. Profil: deskripsi, model pendapatan, proses utama, lokasi.', '2. Data & formulir: + Jenis data, + Field (tipe, wajib, pilihan, rujukan, sembunyikan dari peran), pilih field judul.', '3. Alur & peran: status (awal/akhir/batas jam) dan aturan langkah per peran, wajib catatan, perlu persetujuan.', '4. Laporan: metrik jumlah/total/rata-rata per status/bulan/field.', '5. Validasi & aktifkan: perbaiki yang Wajib, lalu pemilik menekan Aktifkan bisnis.'],
    warn: ['Field yang sudah berisi data tidak bisa diganti tipenya; nonaktifkan lalu buat baru (isi lama tidak hilang).', 'Atur 💰 Uang masuk di jenis data yang menghasilkan uang agar Kas & laporan keuangan terisi (Langkah 61).', 'Foto/file bukan tipe field: setiap catatan punya panel 📎 Lampiran (Langkah 63).'],
  },
  alur: {
    title: 'Alur kerja', step: 114,
    steps: ['Peta proses: urutan kerja bisnis Anda dengan status tiap langkah dari data 90 hari — Berjalan, Otomatis, Belum dipakai, Belum diatur, Fitur nonaktif. Ketuk langkah untuk membukanya.', 'Alur: daftar alur aktif (Bisa diatur / Kustom / Standar) dengan jumlah per status. Ketuk untuk detail, persetujuan, dan versi.', 'Detail Pesanan / jenis data kustom › + Aturan: pilih langkah, syarat (sisa bayar, total, isian), lalu Maka: Tidak diizinkan, Perlu persetujuan pemilik, atau Wajib catatan (Langkah 115).', 'Pesanan jasa: pilih alur siap pakai (mis. Laundry kiloan, Servis perangkat) → Pakai alur ini. Tahap lama dinonaktifkan, tidak dihapus (Langkah 116).', 'Saran: Terapkan, Nanti, atau Tidak perlu. Riwayat: semua versi alur; Pulihkan dari detail alur.'],
    warn: ['Aturan hanya berlaku untuk karyawan — pemilik tetap bisa mencatat apa pun yang terjadi.', 'Aturan yang meminta persetujuan mulai Paket Bisnis; "Tidak diizinkan" & "Wajib catatan" di semua paket.', 'Alur standar (penjualan, belanja, sewa, dll.) tidak bisa diberi aturan agar stok, kas, dan pembukuan tetap benar.'],
  },
  integrasi: {
    title: 'Integrasi', step: 117,
    steps: ['+ Sambungan baru: beri nama pengingat (mis. "Formulir website"), isi nama kolom khusus hanya bila aplikasi pengirim tidak memakai name/phone/message/email.', 'Alamat sambungan hanya tampil SEKALI — tekan Salin lalu simpan. Tempel di aplikasi pengirim (Zapier, Make, n8n, Apps Script, bot, server website) sebagai POST.', 'Tekan Kirim contoh untuk menguji: muncul prospek "Contoh Uji PRASARA" di menu Prospek (sumber Integrasi) yang boleh dibatalkan.', 'Kartu sambungan: Ubah, Jeda/Aktifkan, Kode baru (alamat lama berhenti), Hapus, Riwayat. Tab Riwayat kiriman menampilkan tiap kiriman beserta alasan bila ditolak.', 'Tab Asisten Bisnis (pemilik): tekan Aktifkan akses, pilih mode Baca saja atau Baca + Pratinjau, lalu salin alamat server di Cara menghubungkan. Di Claude: Settings → Connectors → Add custom connector. Di ChatGPT: Settings → Apps → Developer mode. Masuk ke PRASARA (periksa Masuk sebagai, tekan Ganti akun bila bukan akun pemilik), pilih bisnis, tekan Izinkan akses. Draf dari asisten muncul di Draf dari asisten: tekan Periksa (kartu pemeriksaan terbuka tepat di bawah draf itu) lalu Simpan transaksi atau Tolak. Sesuai jenis bisnis, draf bisa berupa biaya, pembelian dari nota, penjualan, stok, barang baru/harga, bayar kasbon/utang, setoran modal, setor/tarik bank, atau bayar tagihan peserta; kartu Periksa menampilkan jurnal yang akan terbentuk. Koneksi diperbarui otomatis sampai 30 hari; putuskan kapan saja dengan tombol Putuskan. Untuk mencatat dari foto dengan ChatGPT Plus, buka Kas › Biaya atau Belanja › Pembelian baru, muat hasil JSON dari foto, periksa dan simpan di PRASARA.'],
    warn: ['Khusus Paket Pro. Bila paket turun, kiriman ditolak (tercatat di Riwayat); sambungan tetap bisa dijeda, diubah namanya, atau dihapus.', 'Jangan menaruh alamat di JavaScript halaman web publik — bila bocor, tekan Kode baru.', 'Butuh modul Prospek (CRM) aktif. Maks. 5 sambungan, 60 kiriman/jam dan 300 prospek/hari per sambungan; nomor sama dalam 10 menit dihitung kiriman ulang.', 'Prospek dari integrasi belum berarti pelanggan setuju dihubungi — pastikan sumbernya meminta izin. WhatsApp resmi, kabar keluar, pembayaran online & marketplace masih Dalam rencana.'],
  },
  pengalaman: {
    title: 'Pusat Pengalaman', step: 110,
    steps: ['Kinerja (Langkah 118): menu & aksi cepat yang paling sering dipakai, aksi yang belum pernah diketuk, fitur aktif yang jarang dibuka, dan hasil rekomendasi — 7/30/90 hari, hanya jumlah, tidak per karyawan.', 'Profil bisnis: centang model bisnis, sumber pendapatan, karakter operasional, kanal, skala → Simpan. Menu, dashboard, tombol (+), dan saran fitur menyesuaikan.', 'Fitur saya: lihat fitur Aktif, Direkomendasikan, Tersedia, Tidak aktif, Terkunci paket, Dalam rencana beserta skor & alasannya; Aktifkan atau Nonaktifkan (lihat dampak, isi alasan).', 'Rekomendasi: baca alasan & manfaat, lalu Terima & aktifkan, Tunda 7 hari, atau Tolak (Langkah 111).', 'Navigasi: menu utama di menu bawah, urutan kelompok, sembunyikan menu, pintasan (maks. 8). Aksi cepat: urutan, ★ favorit (maks. 6), sembunyikan/tampilkan. Dashboard: bagian yang tampil & urutannya (Langkah 112).', 'Perkembangan: tahap bisnis dari data nyata, riwayat semua perubahan, dan tombol Pulihkan.'],
    warn: ['Sistem hanya menyarankan — tidak ada fitur yang diaktifkan atau dimatikan otomatis. Fitur berbayar tetap butuh paket.', 'Menyembunyikan menu/bagian tidak menghapus data dan tidak mencabut akses; tombol (+) tidak bisa dihilangkan.', 'Hanya pemilik & pengelola yang bisa membuka halaman ini; perubahan modul oleh pengelola menunggu persetujuan pemilik.'],
  },
  konfirmasi: {
    title: 'Pusat Konfirmasi', step: 64,
    steps: ['Lihat kelengkapan data dan semua yang disiapkan PRASARA (profil, layanan, alur, modul, halaman pelanggan). Bisnis jenis lain (Event, Klinik, Bengkel, dll.): tampilan siap pakai sudah otomatis disetujui.', 'Lengkapi/Ubah isinya, lalu Simpan & setujui. Putuskan bagian lain: Setujui, Tunda, atau Tolak. Modul: Setujui semua yang disarankan.', 'Tinjau seluruh konfigurasi & aktifkan: hanya yang disetujui yang diaktifkan.', 'Pratinjau workspace: lihat menu samping, menu bawah, dan isi tombol (+) yang akan didapat dari modul yang Anda setujui.'],
    warn: ['Harga, kapasitas, dan jumlah karyawan tidak diisi otomatis — isi sesuai kenyataan.', 'Selama draf, transaksi ditolak. Halaman bisnis tetap draf sampai Anda terbitkan.', 'Keputusan setujui/tolak/tunda & aktivasi hanya oleh pemilik; semua tercatat di Riwayat.'],
  },
  'kas-kustom': {
    title: 'Kas & biaya', step: 61,
    steps: ['Saldo kas & bank = uang masuk catatan (diatur di Builder › Uang masuk) − biaya + uang lain.', 'Pertama kali: + Uang masuk/keluar lain › Setor modal sebesar uang di laci (dan bank).', '+ Biaya untuk gaji, sewa, bahan, listrik, dll. Tambahkan foto nota lewat 📎 (Langkah 63).'],
    warn: ['Uang masuk dihitung saat catatan mencapai status yang diatur; dibatalkan/diarsipkan = tidak dihitung.', 'Prive mengurangi kas, bukan laba.'],
  },
  pendaftaran: {
    title: 'Pendaftaran Peserta', step: 60,
    steps: ['Pada halaman Pendaftaran, gunakan Panduan Pendaftaran di banner atau tekan Pendaftaran Baru tepat di bawahnya. Foto calon peserta dapat dipilih dari formulir. Isi data calon dan wali, pilih paket, kelas, dan sesi bila tersedia, lalu periksa biaya.',
      'Pada Detail Pendaftaran, tinjau dokumen atau pindahkan ke daftar tunggu. Tekan Terima & Buat Peserta bila sudah siap.',
      'Setelah diterima, buka tautan peserta dan tagihan dari detail. Portal online mengikuti penerbitan dan pengaturan tarif Halaman Bisnis.'],
    warn: ['Tarif saat mendaftar disimpan sebagai biaya pendaftaran. Kelas yang penuh harus menunggu tempat.'],
  },
  'portal-peserta': {
    title: 'Portal Peserta',
    steps: ['Ketuk Portal Peserta di bagian atas Absensi, lalu pilih nama peserta untuk membuat tautan, QR, atau undangan akun wali.', 'Gunakan email wali yang sama untuk undangan setiap anak. Wali masuk, membuka kembali undangan, lalu menautkan profil.', 'Di Aktivitas, buka kartu Kelas Saya atau ketuk Lihat Semua pada daftar sesi. Kartu sesi mencantumkan pengajar, lokasi, dan materi jika tersedia. Gunakan Perkembangan untuk penilaian, serta Tagihan & Layanan untuk kuitansi dan permintaan melalui chat.'],
  },
  'komunikasi-pendidikan': {
    title: 'Komunikasi Pendidikan',
    steps: ['Pilih peserta atau gunakan pencarian dan filter program atau kelas untuk membuka percakapan dan melihat konteks belajar peserta.', 'Pengelola dapat membuat pengumuman, mengunggah lampiran pada draf, lalu memilih penerima, jadwal, dan saluran pengiriman.', 'Peserta atau wali membalas melalui tautan pribadi Portal Peserta. Catatan internal hanya terlihat oleh tim yang berhak.'],
  },
  'tagihan-pendidikan': {
    title: 'Tagihan & Pembayaran Pendidikan',
    steps: ['Buka Buat Tagihan, pilih peserta dan program, lalu isi biaya, diskon, jatuh tempo, dan jumlah periode bulanan bila berulang.', 'Buka Detail Tagihan, catat cicilan atau pelunasan, pilih akun Kas atau Bank, lalu unduh kuitansi dan unggah bukti.', 'Buka Piutang untuk sisa tagihan. Peserta melihat tagihan dan kuitansi lewat Portal Peserta.'],
  },
  'sertifikat-pendidikan': {
    title: 'Sertifikat & Kelulusan',
    steps: ['Pilih program dan simpan Template & Kriteria. Syarat dengan nilai 0 bersifat opsional.', 'Buka peserta dan tinjau kehadiran, progres kompetensi, materi, dan tugas sebelum menetapkan kelulusan.', 'Aktifkan sertifikat jika diperlukan. Terbitkan sampai 50 sertifikat per proses dan pilih apakah dokumen tampil di Portal Peserta.'],
  },
  'evaluasi-pendidikan': {
    title: 'Evaluasi & Progres',
    steps: ['Pilih program, peserta, dan penilai. Isi indikator, metode, skala, target, dan bobot dengan jumlah 100%.', 'Simpan sebagai evaluasi tertunda jika nilai belum lengkap. Gunakan nama indikator yang konsisten agar capaian bisa dibandingkan.', 'Terbitkan laporan yang lengkap ke portal dan gunakan Sertifikat & Kelulusan untuk memeriksa syarat program.'],
  },
  'materi-pendidikan': {
    title: 'Materi Pelatihan',
    steps: ['Pilih program dan susun bab, target kompetensi, serta prasyarat.', 'Tambahkan konten atau lampiran, atur akses, dan pilih waktu terbit.', 'Dari detail Tugas atau Ujian, buka Progres Peserta untuk menilai jawaban dan mencatat hasil ke Evaluasi & Progres.'],
  },
  'absensi-pendidikan': {
    title: 'Absensi Pendidikan',
    steps: ['Pilih sesi, lalu catat status peserta dan pengajar. Gunakan tombol tandai hadir untuk peserta yang belum dicatat.', 'Buka Rekap untuk menyaring kehadiran dan mengekspor Excel atau mencetak PDF.', 'Pemilik dapat mengatur kuota, keterlambatan, sesi pengganti, dan waktu buka check-in. Bagikan QR pribadi dari detail peserta.'],
  },
  pengajar: {
    title: 'Pengajar',
    steps: ['Tautkan karyawan yang sudah ada atau tambahkan pengajar baru. Pilih peran, keahlian, dan program.', 'Di Detail Pengajar, tekan Ubah Foto untuk mengganti foto profil tanpa mengubah jadwal.', 'Gunakan nama yang sama dengan catatan lama agar jadwal dan sesi terdahulu muncul pada profil.', 'Pilih bulan di Kinerja & Honor, tinjau hasilnya, lalu masukkan honor ke draf SDM & Gaji.'],
  },
  'program-paket': {
    title: 'Program & Paket', step: 60,
    steps: ['Tekan + Program. Atur level, jumlah sesi, durasi, kapasitas, kurikulum, dan evaluasi.',
      'Buka Paket & Tarif untuk membuat satu atau beberapa paket bagi program yang sama.',
      'Buka Detail Program untuk melihat kelas, pelatih, dan peserta, atau buat kelas baru.'],
    warn: [],
  },
  'jadwal-pendidikan': {
    title: 'Jadwal & Sesi', step: 60,
    steps: ['Pilih Harian, Mingguan, Bulanan, atau Manajemen. Cari kelas, lokasi, dan pengajar, atau saring status.',
      'Tekan Tambah Jadwal / Sesi. Pilih kelas atau program tanpa kelas, waktu, pengulangan, peserta, dan pengingat di PRASARA.',
      'Periksa bentrok sebelum konfirmasi. Buka Detail Sesi untuk mencatat absensi, membuka evaluasi, membatalkan atau menjadwalkan ulang sesi.'],
    warn: ['Bentrok kelas, pengajar, peserta, dan lokasi dicek kembali saat jadwal disimpan. Pengingat masuk ke Pusat Notifikasi tim sesuai izin.'],
  },
  kelas: {
    title: 'Kelas & Kelompok', step: 60,
    steps: ['Di Kelas & Kelompok, tekan Tambah Kelas. Pilih program, tipe, metode, kapasitas, pengajar, dan lokasi.',
      'Atur hari dan jam rutin. Dari Detail Kelas → Jadwal, gunakan rentang tanggal untuk membuat sesi, lalu buka Catat Absensi.',
      'Buka Peserta untuk menempatkan atau memindahkan peserta, melihat kehadiran dan progres, serta mengelola daftar tunggu.',
      'Pilih Tanpa kelas / individual bila peserta mengikuti pembelajaran mandiri.'],
    warn: ['Kapasitas Privat 1:1 adalah satu peserta. Kelas penuh tetap bisa menerima peserta ke daftar tunggu.'],
  },
  peserta: {
    title: 'Peserta Pendidikan & Pelatihan', step: 60,
    steps: ['Buka Beranda Pendidikan → Siswa atau Peserta. Cari berdasarkan nama atau nomor peserta, atau saring kelas yang tersedia.',
      'Tekan Tambah Peserta di bawah banner, isi data peserta dan wali, pilih program/kelas sesuai formulir, lalu periksa Konfirmasi dan simpan.',
      'Di Detail Peserta, tekan Ubah Foto untuk mengganti foto tanpa membuat peserta baru.',
      'Buat Program, lalu buat Kelas yang menunjuk program tersebut. Tambahkan sesi di Jadwal untuk kelas itu.',
      'Buka peserta dan pilih Riwayat Absensi atau Evaluasi & Perkembangan untuk menambah catatan yang langsung terhubung ke profil.',
      'Gunakan Tagihan & Pembayaran, Materi & Tugas, atau Sertifikat untuk membuka catatan terkait. Catatan & Riwayat menampilkan perubahan data peserta.'],
  },
  catatan: {
    title: 'Catatan', step: 60,
    steps: ['Setiap jenis data punya menu sendiri (mis. Acara, Klien, Tugas persiapan) — atau pilih di deretan atas.', 'Tekan + [nama jenis], isi formulir, simpan.', 'Ketuk catatan › → [status] untuk memindahkan sesuai alur.', 'Saring per status/field atau cari; Ubah isi; lihat Riwayat dan Dipakai di.', 'Data salah: Arsipkan (pemilik/pengelola); arsip bisa dilihat lewat Lihat arsip.', 'Foto/PDF (mis. kondisi kendaraan, nota): ketuk catatan › 📎 Lampiran › + Foto / file (Langkah 63).'],
    warn: ['Langkah yang tidak diizinkan alur/peran akan ditolak.', 'Langkah "perlu persetujuan" dikirim ke pemilik di menu Persetujuan.'],
  },
  'beranda-pendidikan': {
    title: 'Beranda Pendidikan', step: 60,
    steps: ['Ringkasan utama menampilkan siswa aktif, kelas aktif, pendapatan bulan ini, dan tagihan belum bayar sesuai izin.',
      'Ikon di Menu PRASARA membedakan modul pendidikan. Buka Jadwal Hari Ini untuk melihat sesi dan pengajar. Perhatian Khusus merangkum tagihan jatuh tempo, absensi yang perlu dicek, dan tugas belum diperiksa.',
      'Pilih Semua Modul untuk membuka katalog dan melihat fitur yang terkunci berdasarkan paket. Gunakan Atur dashboard untuk mengatur bagian yang tampil.'],
    warn: ['Grafik kehadiran dihitung dari absensi tercatat. Sesi yang sudah mulai tanpa catatan muncul di Perhatian Khusus.'],
  },
  kerja: {
    title: 'Dashboard bisnis kustom', step: 60,
    steps: ['Untuk les, bimbel, kursus, dan pelatihan, buka Beranda Pendidikan. Ketuk Siswa atau Tagihan les untuk membuka catatan yang sudah ada.', 'Dashboard mengikuti jenis usaha: mis. Event = acara bulan ini, nilai kontrak, penawaran, acara terdekat, tugas persiapan; Klinik = kunjungan & jadwal hari ini; Bengkel = antrean servis & siap diambil.', 'Ketuk baris di daftar untuk membuka catatannya; Lihat semua membuka menunya.', 'Lewat batas waktu, Tugas saya, Uang masuk bulan ini (pemilik/pengelola keuangan), jumlah per status.', 'Atur dashboard: sembunyikan atau ubah urutan bagian (pemilik: berlaku untuk seluruh bisnis & bisa dipulihkan di Pusat Pengalaman; karyawan: hanya di perangkatnya).', 'Ketuk tombol jenis data untuk membuka Catatan; ketuk catatan di daftar untuk membukanya.', 'Jumlah per status untuk tiap jenis data yang memakai alur.', 'Periode (Hari ini / 7 hari / Bulan ini), Denyut bisnis (dibanding rata-rata 30 hari), dan Angka utama pilihan — atur lewat Atur dashboard (Langkah 113).'],
    warn: ['Batas waktu diatur per status di Business Builder › Alur.', 'Email/WhatsApp otomatis untuk bisnis kustom belum tersedia.'],
  },
  'laporan-kustom': {
    title: 'Laporan kustom', step: 58,
    steps: ['Pilih laporan dan periode (bulan ini, 30 hari, 12 bulan, semua, atau tanggal sendiri).', 'Lihat total dan rincian per kelompok dengan batang perbandingan.', 'Paket Standar: Unduh Excel.'],
    warn: ['Ekspor Excel & cetak PDF dihitung per bulan sesuai paket (Dasar 10, Bisnis 100, Pro 500); sisa kuota tampil di dekat tombol. Bisnis yang ditutup tetap bisa mengunduh tanpa dihitung.', 'Dihitung dari catatan yang tidak diarsipkan, berdasarkan tanggal catatan dibuat.', 'Angka uang bisnis kustom belum menjadi pembukuan resmi.'],
  },
  // ---- Kos lanjutan (Langkah 51–53) ----
  perbaikan: {
    title: 'Keluhan & perbaikan', step: 52,
    steps: ['+ Catat keluhan: pilih kamar atau area umum, jenis, masalahnya, prioritas, dan siapa yang menangani.', 'Kamar kosong yang rusak bisa ditutup sementara (status Perbaikan); otomatis Tersedia lagi saat selesai.', 'Ketuk keluhan: Mulai dikerjakan, Menunggu…, lalu Selesai dengan apa yang dikerjakan dan biayanya (centang Catat biaya di Pengeluaran).', 'Laporan dari portal penghuni masuk ke sini sebagai "dari penghuni". Kabari penghuni dengan WA penghuni.', 'Foto kerusakan sebelum/sesudah dan nota bahan: 📎 Foto kerusakan / nota di detail keluhan (Langkah 63).'],
    warn: ['Biaya hanya masuk laporan bila dicatat di Pengeluaran (pemilik/pengelola).', 'Batal & buka kembali wajib alasan; semua perubahan tercatat di Riwayat.'],
  },
  booking: {
    title: 'Booking kamar', step: 54,
    steps: ['+ Booking: pilih kamar, isi calon penghuni, tanggal masuk, sewa yang disepakati, dan DP bila ada.', 'Kirim WA konfirmasi. Kamar ditandai Dibooking dan tidak bisa diisi orang lain.', 'Saat penghuni datang: ketuk booking › Check-in. Isi sewa bulan pertama yang sudah dibayar, atau pilih batas bayarnya (Hari masuk / +3 / +7 hari). DP jadi deposit atau langsung bayar tagihan pertama.', 'Tidak jadi: Batalkan booking, isi DP yang dikembalikan; sisanya hangus.'],
    warn: ['DP bukan pendapatan sampai check-in atau hangus.', 'Kamar masih terisi: isi rencana selesai sewa penghuninya dulu (Penghuni › ketuk nama › Rencana selesai › ubah), lalu booking untuk tanggal setelahnya.', 'Booking ber-DP hanya bisa dibatalkan pemilik/pengelola.'],
  },
  meteran: {
    title: 'Meteran listrik & air', step: 53,
    steps: ['Pertama kali: + Listrik (kWh) atau + Air (m³), isi tarif dan tagihan minimal bila ada.', 'Bulan pertama: isi angka awal tiap kamar (belum ditagih).', 'Bulan berikutnya: isi angka sekarang, cek pemakaian & jumlahnya, isi jatuh tempo, lalu Simpan & buat tagihan.', 'Salah angka: Batalkan di kamar itu lalu isi ulang (tagihan ikut batal bila belum dibayar).'],
    warn: ['Angka lebih kecil dari bulan lalu ditolak — centang Meteran baru bila meteran diganti.', 'Kamar kosong dicatat tanpa tagihan. Ubah tarif hanya memengaruhi catatan berikutnya.'],
  },
  // ---- Jasa & Laundry (Langkah 45–50) ----
  toko: {
    title: 'Dashboard toko', step: 30,
    steps: ['Kotak angka: penjualan & laba kotor hari ini, penjualan bulan ini dibanding bulan lalu (penuh), nilai stok, stok menipis.', 'Tren penjualan harian bulan ini dan Barang terlaris (pemilik/pengelola keuangan) — angkanya sama dengan Laporan toko.', 'Transaksi terakhir, Perlu perhatian (ketuk stok minus per lokasi untuk membuka kartu stok; cek juga stok di bawah minimum, barang tanpa harga modal, dan belanja menunggu diterima), Stok menipis, Aktivitas terbaru, Aksi cepat.', 'Atur dashboard: sembunyikan atau ubah urutan bagian (pemilik: berlaku untuk seluruh bisnis & bisa dipulihkan di Pusat Pengalaman; karyawan: hanya di perangkatnya).', 'Periode (Hari ini / 7 hari / Bulan ini), Denyut bisnis (dibanding rata-rata 30 hari), dan Angka utama pilihan — atur lewat Atur dashboard (Langkah 113).'],
    warn: ['Bulan berjalan dibandingkan dengan bulan lalu PENUH, jadi di awal bulan persentasenya wajar terlihat turun.', 'Laba kotor belum dikurangi biaya operasional; laba bersih ada di Laporan toko.'],
  },
  jasa: {
    title: 'Dashboard jasa', step: 47,
    steps: ['Kotak angka: pesanan baru hari ini, menunggu penjemputan, siap diambil, dalam pengantaran, terlambat, pendapatan, dan pembayaran tertunda.', 'Ringkasan pesanan: menunggu jemput, belum diproses, sedang per tahap (dicuci, dikeringkan, disetrika…), siap, dalam pengantaran, selesai hari ini.', 'Daftar Terlambat, Harus selesai hari ini, Perlu dijemput, dan Siap diantar — ketuk untuk membuka Pesanan.', 'Pemilik/pengelola juga melihat grafik pendapatan harian bulan ini dan layanan/menu teratas (sama dengan Laporan).', 'Atur dashboard: sembunyikan atau ubah urutan bagian (pemilik: berlaku untuk seluruh bisnis & bisa dipulihkan di Pusat Pengalaman; karyawan: hanya di perangkatnya).', 'Periode (Hari ini / 7 hari / Bulan ini), Denyut bisnis (dibanding rata-rata 30 hari), dan Angka utama pilihan — atur lewat Atur dashboard (Langkah 113).'],
    warn: ['Semua angka dari pesanan nyata; bila belum ada pesanan, dashboard menunjukkan langkah awal (bukan angka contoh).', 'Pendapatan = pesanan yang sudah diserahkan. Uang masuk hari ini = pembayaran diterima (termasuk DP). Pembayaran tertunda = sisa bayar semua pesanan.'],
  },
  pesanan: {
    title: 'Pesanan', step: 46,
    steps: ['Detail pesanan › Chat pelanggan: buka percakapan dengan pelanggan pesanan ini. Pelanggan melacak tahap & chat dari Cek status pesanan (Langkah 148–149).', 'Permintaan masuk (dari halaman bisnis): ketuk → periksa → Konfirmasi atau Tolak, lalu WA pelanggan (Langkah 66).', 'Kuliner: pilih Makan di tempat (ketuk meja) / Bungkus / Diantar, ketuk menu & jumlah, catatan (pedas, tanpa bawang), lalu Simpan (Langkah 67).', '+ Pesanan baru: pilih/isi pelanggan, ketuk + pada kartu layanan (laptop: katalog kiri, pesanan kanan), isi berat atau − / + jumlah, ⋯ untuk catatan, antar-jemput (wilayah, alamat, tanggal & jam), diskon, janji selesai, DP, lalu Simpan.', 'Pesanan dijemput: tekan Sudah dijemput dulu, baru bisa diproses. Pesanan diantar: Berangkat antar → Sudah diantar.', 'Ketuk pesanan › tombol → [tahap berikutnya] setiap pindah tahap; setelah tahap terakhir → Siap.', 'Siap: WA: sudah siap, + Bayar, lalu Sudah diambil / Sudah diantar.', 'Nota: cetak atau kirim lewat WhatsApp. Catat keluhan bila ada (bisa cuci ulang tanpa biaya).', 'Foto barang saat diterima (noda, kerusakan): 📎 Lampiran di detail pesanan — petugas proses juga bisa menambah (Langkah 63).'],
    warn: ['Harga dihitung server dari Layanan & tahap; minimal (mis. 3 kg) berlaku otomatis.', 'Mundur tahap wajib alasan. Batalkan pesanan & batal pembayaran wajib alasan dan bisa perlu persetujuan pemilik.', 'Petugas proses hanya memindahkan tahap & mencatat keluhan; tidak melihat uang.', 'Pemilik bisa memasang aturan di Alur kerja (mis. wajib lunas sebelum diserahkan, persetujuan bila langsung siap). Bila muncul "perlu persetujuan", tekan OK untuk mengirim permintaan; langkah dijalankan setelah pemilik setuju (Langkah 115).'],
  },
  layanan: {
    title: 'Layanan & tahap', step: 45,
    steps: ['Kuliner: menu ini bernama Menu & tahap — harga per porsi/gelas/cup, tahap dapur Dimasak → Siap saji, dan Jumlah meja untuk QR per meja (Langkah 67).', 'Ketuk layanan untuk mengubah harga per kg/pcs, minimal, lama pengerjaan (jam), deskripsi, persyaratan, info tambahan, dan Tersedia/Tidak tersedia sementara.', '+ Layanan untuk menambah (kelompok: Kiloan, Satuan, dll.).', 'Tahap proses: ubah nama, urutkan ↑ ↓, nonaktifkan, + Tahap, lalu Simpan tahap. Alur siap pakai, aturan untuk karyawan & versi tahap ada di Alur kerja (Langkah 114–116).', 'Ketuk layanan/menu → + Foto: foto tampil di halaman bisnis (Langkah 71).'],
    warn: ['Jumlah layanan/menu aktif mengikuti paket (Gratis/Dasar 100, Bisnis 1.000, Pro 5.000). Saat penuh, tandai Tidak tersedia yang tidak dipakai atau naik paket.', 'Harga baru hanya berlaku untuk pesanan berikutnya; pesanan lama tetap harga lamanya.', 'Tahap yang sedang dipakai pesanan tidak bisa dinonaktifkan.'],
  },
  antar: {
    title: 'Antar jemput', step: 65,
    steps: ['Tab Jemput: cucian yang harus dijemput (Terlewat / Hari ini / Besok / Belum dijadwalkan). Peta, WA, Jadwal, lalu Sudah dijemput.', 'Tab Antar: pesanan siap diantar. Berangkat antar → Sudah diterima pelanggan (pesanan selesai).', 'Gagal jemput/antar: tekan Gagal, tulis alasan, jadwalkan ulang.', 'Pemilik: tab Wilayah & jadwal — + Wilayah (dengan biaya) dan + Jam (jemput/antar, kapasitas per hari).'],
    warn: ['Hanya wilayah di daftar yang bisa dipilih saat menerima pesanan.', 'Petugas proses hanya bisa menyerahkan pesanan yang sudah lunas; penagihan oleh kasir/pemilik.', 'Pesanan tidak otomatis lunas — pembayaran dicatat terpisah.'],
  },
  meja: {
    title: 'Meja & reservasi', step: 69,
    steps: ['Tab Meja: ketuk meja → lihat pesanan, + Pesanan untuk meja ini.', 'Menagih: Bayar semua, Bagi rata (isi jumlah orang → Catat bayar 1 orang, ulangi), atau Per item (centang makanan satu orang → bayar).', 'Tamu selesai: Tutup meja — pesanan yang Siap diserahkan.', 'Tab Reservasi: + Reservasi, atau konfirmasi Permintaan dari halaman bisnis (pilih meja → Konfirmasi → WA). Saat tiba: Tamu datang.'],
    warn: ['Meja yang sudah dipesan di jam bertumpuk ditolak otomatis.', 'Tutup meja dengan sisa tagihan = piutang.', 'Reservasi tanpa uang muka (DP dalam rencana).'],
  },
  dapur: {
    title: 'Dapur', step: 67,
    steps: ['Pesanan terlama di atas; merah bila lebih dari 30 menit. Judul kartu: nomor meja, Bungkus, atau Antar.', 'Baca jumlah, menu, dan catatan (↳ pedas, tanpa bawang…).', 'Tekan tombol besar → [tahap berikutnya]; setelah tahap terakhir → Siap.', 'Pesanan siap diserahkan & dibayar oleh kasir di menu Pesanan.'],
    warn: ['Layar memuat ulang sendiri tiap 20 detik; tekan Muat ulang bila perlu.', 'Pesanan dari QR meja tampil di atas sebagai pemberitahuan dan baru masuk antrean setelah kasir Konfirmasi.', 'Petugas dapur tidak melihat uang.'],
  },
  'laporan-jasa': {
    title: 'Laporan jasa', step: 50,
    steps: ['Pilih bulan dengan ‹ ›.', 'Pendapatan = pesanan yang diserahkan bulan itu. Laba (perkiraan) = pendapatan − pemakaian bahan − biaya operasional.', 'Per layanan (batang + persen), pelanggan teratas, grafik harian (ketuk kolom; tabel di Lihat tabel harian), ketepatan waktu, dan keluhan.', 'Paket Standar: Unduh Excel.'],
    warn: ['Ekspor Excel & cetak PDF dihitung per bulan sesuai paket (Dasar 10, Bisnis 100, Pro 500); sisa kuota tampil di dekat tombol. Bisnis yang ditutup tetap bisa mengunduh tanpa dihitung.', 'Uang masuk bisa berbeda dengan pendapatan: DP dicatat sebagai uang muka sampai pesanan diserahkan.', 'Biaya bahan hanya terhitung bila pemakaian dicatat di Bahan & stok.'],
  },
  bahan: {
    title: 'Bahan & stok', step: 50,
    steps: ['+ Tambah bahan: nama (deterjen, pewangi, plastik), satuan, harga modal, stok sekarang.', 'Beli bahan lewat Belanja agar stok & harga modal ikut diperbarui.', 'Tombol Stok › Pemakaian bahan saat bahan dipakai; Stok opname (hitung ulang) untuk mencocokkan dengan fisik.'],
    warn: ['Isi harga modal agar biaya bahan di laporan benar.', 'Isi stok minimum agar diingatkan sebelum habis.'],
  },
  'kas-jasa': {
    title: 'Kas', step: 50,
    steps: ['Pertama kali: + Uang masuk/keluar lain › Setor modal sebesar uang di laci (dan bank).', '+ Biaya untuk listrik, gas, gaji, ganti rugi pelanggan, dll. Foto nota lewat 📎 di baris biaya (Langkah 63).', 'Tab Utang supplier: Bayar saat melunasi belanja utang.'],
    warn: ['Pembayaran pesanan otomatis masuk saldo kas/bank. Sisa bayar pelanggan ada di Pesanan, bukan di sini.', 'Prive tidak mengurangi laba, tetapi mengurangi kas.'],
  },
  // ---- Management Center (khusus staf PRASARA; tidak ada di panduan pelanggan) ----
  admin: {
    title: 'Dashboard bisnis', admin: true,
    steps: ['Angka dari database: bisnis terdaftar, berlangganan, MRR, pembayaran masuk, konversi, langganan habis.', 'Peringatan diurutkan per prioritas (Tinggi/Sedang/Rendah); ketuk Buka untuk menindaklanjuti.', 'Tindakan cepat membawa langsung ke daftar pelanggan yang perlu disapa atau verifikasi pembayaran.'],
    warn: ['Bisnis milik akun admin tidak dihitung.', 'Staf hanya melihat bagian sesuai perannya; izin diperiksa di database.'],
  },
  'admin-pelanggan': {
    title: 'Pelanggan', admin: true,
    steps: ['Cari nama bisnis atau email; saring per kondisi (skor rendah, coba hampir habis, tidak aktif) dan jenis bisnis.', 'Ketuk pelanggan untuk profil: skor kesehatan, alasan risiko, chat cepat, override akses, catatan internal, kronologi.', 'Override akses (tambah masa coba, beri paket, jadikan Gratis) wajib alasan dan tercatat di audit.', 'Akses bantuan: ringkasan angka lihat-saja, hanya bila pemilik memberi izin dari Pusat bantuan (24 jam). Setiap pembukaan terlihat oleh pemilik.', 'Tangguhkan akun (Super Admin) wajib alasan; data tidak dihapus dan bisa diaktifkan lagi.'],
    warn: ['Permintaan hapus akun ada di atas daftar: Diproses, Selesai (boleh dengan catatan), atau Tolak (wajib alasan). Hanya Super Admin yang bisa memutuskan. Data yang wajib disimpan menurut retensi tidak dihapus otomatis.', 'Skor kesehatan versi awal: penggunaan laporan belum dilacak.', 'Data penghuni dan pelanggan toko tidak ditampilkan ke admin.'],
  },
  'admin-langganan': {
    title: 'Langganan & pembayaran', admin: true,
    steps: ['Tab Menunggu: cocokkan nominal & nomor invoice dengan mutasi rekening/QRIS, lalu Uang masuk, aktifkan — atau Tolak. Bisa oleh Super Admin dan staf Keuangan. Tiap tagihan punya ID transaksi (TRX-…).', 'Bagian Pembayaran perlu dicocokkan (di atas daftar): pembayaran Lynk.id yang belum cocok otomatis. Pilih tagihan menunggu dengan nominal sama, isi alasan (minimal 5 huruf), lalu Cocokkan — atau Abaikan bila bukan pembayaran langganan.', 'Tab Riwayat untuk semua pembayaran; tab Langganan aktif diurutkan dari yang paling dulu berakhir.', 'Tab Perubahan paket: siapa mengubah paket siapa, sebelum → sesudah, dan alasannya.'],
    warn: ['Aktifkan hanya setelah uang benar-benar masuk.'],
  },
  'admin-tiket': {
    title: 'Tiket bantuan', admin: true,
    steps: ['Tab Perlu dibalas diurutkan dari prioritas tertinggi dan tiket terlama.', 'Buka tiket: pilih Balas pelanggan (juga dikirim ke email pemilik) atau Catatan internal (hanya tim).', 'Atur status, prioritas, dan penanggung jawab. Tandai Selesai bila masalah beres.'],
    warn: ['Jangan pernah meminta kata sandi pelanggan.', 'Waktu balas pertama dihitung otomatis dari balasan pertama ke pelanggan.'],
  },
  'admin-pengumuman': {
    title: 'Pengumuman', admin: true,
    steps: ['Pilih jenis: Layanan penting (pemeliharaan, perubahan) atau Info (fitur, tips).', 'Pilih sasaran paket & jenis bisnis; jumlah sasaran tampil otomatis.', 'Pilih saluran banner dan/atau email, cek pratinjau, lalu Terbitkan (ada konfirmasi).'],
    warn: ['Email info hanya ke yang tidak mematikan email PRASARA, maks 1 per 7 hari per bisnis.', 'Satu kiriman maksimal 250 email (kuota Gmail ±500/hari); sisanya kirim besok lewat Kirim sisa email.'],
  },
  'admin-staf': {
    title: 'Staf & hak akses', admin: true,
    steps: ['Tambahkan email staf dan pilih perannya (Support, Keuangan, dll.).', 'Staf membuka halaman PRASARA yang sama › Masuk › Daftar dengan email itu, lalu konfirmasi email.', 'Setelah masuk, staf yang tidak punya bisnis sendiri langsung dibawa ke Management Center — tidak perlu membuat bisnis.'],
    warn: ['Nonaktifkan staf yang sudah tidak bertugas; aksesnya langsung tertutup.'],
  },
  'admin-kategori': {
    title: 'Kategori bisnis',
    steps: ['Kategori & subkategori tampil di pendaftaran ("Apa jenis bisnis Anda?").', 'Tiap kategori memakai mesin (Properti, Retail, Jasa, Business Builder) dan template yang sudah ada.', 'Ubah nama/ikon/catatan, sembunyikan, atau tambah subkategori; kategori baru tidak butuh perubahan kode.'],
    warn: ['Hanya Super Admin yang bisa mengubah; semua perubahan tercatat di Catatan audit.', 'Jangan menjanjikan mesin yang belum ada — pakai catatan "dalam rencana".'],
  },
  'admin-paket': {
    title: 'Paket & harga', admin: true,
    steps: ['Setiap paket: harga per bulan per bisnis, harga normal (dicoret), batas (kamar terisi, karyawan, ruang foto), dan fitur.', 'Paket jangka panjang (mis. Pro Tahunan): harga total sekali bayar + harga pembanding; ubah lewat Paket jangka panjang, alasan wajib.', 'Ubah harga / fitur = versi baru dengan alasan wajib; riwayat versi tersimpan dan tercatat di audit.', 'Pilih aturan pelanggan lama: ikut harga baru atau tetap harga lama saat perpanjang.', '+ Paket baru: dibuat tersembunyi dengan harga Rp 0; atur harga & fitur, lalu tampilkan.', 'Pengaturan: masa tenggang, lama masa coba (hari), paket selama masa coba, dan tanggal akhir promosi (kosong = berlaku sampai Anda ubah).'],
    warn: ['Fitur & batas versi baru langsung berlaku untuk semua bisnis di paket itu. Harga baru hanya untuk pembelian berikutnya.', 'Hanya Super Admin yang bisa mengubah; staf lain hanya melihat.'],
  },
  'admin-pertumbuhan': {
    title: 'Pertumbuhan', admin: true,
    steps: ['Pilih periode 7, 30, atau 90 hari. Semua angka dihitung dari data nyata (pemilik baru, bisnis aktif, masa coba, pembayaran, perpanjangan).', 'Konversi: masa coba → berbayar, bisnis berbayar, dan pendapatan yang disetujui. Upgrade: Dasar → Bisnis, Bisnis → Pro, dan Pro bulanan → tahunan.', 'Kinerja pemicu: tiap penawaran dihitung tampil, diklik, ditolak, checkout, dan bayar. Ringkasan menyebut yang paling efektif dan yang paling sering ditolak.'],
    warn: ['Kunjungan = jumlah buka halaman publik per hari (beranda, panduan, tentang, masuk, daftar bisnis), bukan orang unik, tanpa data pribadi; data mulai terkumpul sejak fitur ini aktif. Konversi pendaftaran = pemilik baru ÷ kunjungan beranda.', 'Perpanjangan & churn dihitung dari riwayat aktivasi: masa bayar yang jatuh tempo dalam periode dianggap diperpanjang bila ada pembayaran baru paling lambat 3 hari setelahnya. Tidak aktif = pelanggan aktif tanpa transaksi 14 hari.', 'Alasan berhenti hanya ada bila pemilik memilih mengisinya (opsional).', 'MRR dan ARR adalah perkiraan dari harga paket per bulan, bukan laporan keuangan. Pembayaran tetap dicatat di Langganan & pembayaran.'],
  },
  'admin-kampanye': {
    title: 'Kampanye', admin: true,
    steps: ['Setiap penawaran menyebut kapan ditawarkan, paket asal → tujuan, pesan, tombol, frekuensi, dan prioritas.', 'Ketuk Ubah untuk mengganti pesan, paket tujuan, frekuensi, atau periode. Lihat Pratinjau desktop dan mobile sebelum Simpan kampanye.', 'Aktifkan atau Nonaktifkan untuk menghentikan penawaran tanpa menghapusnya. + Kampanye baru membuat penawaran baru.'],
    warn: ['Harga tidak diatur di sini; harga mengikuti Paket & harga. Penawaran hanya tampil bila pemilik memenuhi syarat dan frekuensinya belum habis.', 'Hanya Super Admin yang bisa mengubah. Setiap perubahan tercatat di Catatan audit.'],
  },
  'admin-modul': {
    title: 'Registry modul', admin: true,
    steps: ['Semua modul platform dengan jenis, status pengembangan (Siap pakai / Direncanakan / Dihentikan), dan jumlah bisnis yang memakainya.', 'Ketuk modul: dependensi wajib & opsional, modul yang bergantung padanya, fitur paket, izin area, menu, dan versi.', 'Saring dengan pencarian, status, atau jenis.'],
    warn: ['Hanya metadata & jumlah bisnis — tidak menampilkan data transaksi pelanggan.', 'Status pengembangan berbeda dari status aktif di tiap bisnis (diatur pemilik bisnis di Pusat konfigurasi).'],
  },
  'admin-sistem': {
    title: 'Status sistem', admin: true,
    steps: ['Database, jadwal otomatis 07.00 WIB, dan jumlah email hari ini.', 'Daftar layanan hanya menunjukkan Terpasang/Belum — nilai kunci rahasia tidak pernah ditampilkan.', 'Riwayat jadwal: ✓/✗ untuk pengingat, pendampingan, dan ringkasan.', 'Peristiwa transaksi (7 hari): jumlah per jenis dan pemeriksaan kelengkapan — merah bila ada dokumen tanpa peristiwa (trigger bermasalah).'],
    warn: ['Bila jadwal "Periksa", buka Vercel › Logs untuk detail galat.'],
  },
};
