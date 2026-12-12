# Audit Smart Visual Scanner PRASARA

## Pembaruan 12 Desember 2026 — kenali kemasan dari gambar (model DINOv2-small)

**Masalah (audit 11–12 Des):** mode Visual produksi hanya mencocokkan TULISAN kemasan (OCR); warna dipakai sekadar mengurutkan kandidat yang tulisannya sudah terbaca. Tulisan kecil, miring, mengkilap, atau bergaya artistik = tidak ada saran sama sekali walaupun kemasannya jelas. Pemilik meminta: cukup arahkan kamera ke produk, tanpa barcode dan tanpa memotret.

**Keputusan pemilik:** pengenalan di HP (tanpa biaya per pindaian, tetap jalan saat offline setelah model & katalog termuat, gambar kamera tidak keluar dari HP).

**Pemilihan model** — uji 300 produk ritel nyata dari set RP2K (2 foto referensi + 2 foto uji per produk, 600 foto uji; set ini sulit karena banyak varian satu merek dengan kemasan mirip), satu bingkai, CPU Cloud:

| Model | Unduhan | Benar urutan 1 | Ada di 5 teratas | Waktu/gambar | Catatan |
| --- | ---: | ---: | ---: | ---: | --- |
| CLIP ViT-B/32 q8 (percobaan lama) | 89 MB | 38,2% | 55,0% | 16 ms | |
| MobileCLIP-S0 uint8 | 12 MB | ±35% (sampel 20) | — | 90 ms | versi int8 tidak didukung ONNX Runtime |
| **DINOv2-small q8 (dipakai)** | **24 MB** | **58,7%** | **76,2%** | **35 ms** | lewat jalur simpan int8 hasilnya sama (352/600) |

Dengan bingkai yang diberi gangguan (miring, latar, blur, terang/gelap) DINOv2: 43,8% / 64,5%.

**Ambang (`VISUAL_RULES`)**: saran bila skor gambar ≥ 0,55 (kandidat dalam selisih 0,06 dari teratas, maks. 5); "paling mungkin" bila ≥ 0,60 dan selisih ≥ 0,05 → 252 dari 289 benar (87%). Barang di luar katalog lolos ±15–19% per bingkai pada ambang itu; ditekan dengan syarat kandidat teratas sama pada 2 bingkai berturut-turut. Tetap WAJIB konfirmasi kasir.

**Arsitektur**: sidik jari foto katalog dihitung sekali (bergiliran oleh HP yang memakai Visual, juga saat kasir sedang memilih saran) lalu disimpan di server (`product_visual_vectors`, int8 384 byte/foto, ±0,5 MB per 1.000 foto) sehingga HP lain tidak menghitung ulang. Foto diganti → dihitung ulang otomatis. OCR berjalan tiap bingkai ke-3 sebagai pelengkap.

**Belum terverifikasi**: kamera fisik di iPhone/Android (Cloud tidak punya kamera), waktu unduh pertama di jaringan seluler (model ±24 MB + runtime ±21 MB tanpa kompresi), akurasi pada katalog toko nyata (foto katalog sering berlatar putih, berbeda dengan bingkai kamera), serta kemasan yang hanya beda ukuran. Ambang perlu ditinjau ulang setelah data uji dari toko nyata tersedia.

---

Catatan lama (11 Des): Mode Visual produksi kemudian disederhanakan menjadi OCR teks dan angka dengan warna dari foto maksimal lima kandidat sebagai pembeda opsional. Pemindaian tidak lagi memuat CLIP atau membangun indeks foto. Temuan dan hasil benchmark di bawah mendokumentasikan implementasi hybrid sebelumnya.

Audit dilakukan pada 11 Desember 2026 terhadap basis commit `32a64e8` pada `main`, proyek Supabase PRASARA yang terhubung, dan perubahan pada workspace ini. Status fitur adalah **kandidat pilot dengan konfirmasi kasir**. Penambahan otomatis belum diaktifkan. Audit produksi menggunakan akses baca dan perubahan kode belum dideploy ke produksi.

## Temuan berdasarkan alur

| Bagian | Kondisi awal dan bukti | Perubahan |
| --- | --- | --- |
| Kamera dan izin | `openBarcodeCamera` di `lib/barcode-scanner.mjs` meminta kamera belakang dan melakukan fallback constraints. `previewBarcodeCamera` menunggu frame. `useBarcodeCamera` mengelola pratinjau, fokus kontinu jika ditawarkan perangkat, zoom, senter, dan pelepasan track. Mode Visual melewati dekoder barcode. | Penyebab kegagalan kamera membawa kode error perangkat ke diagnostik. Pemuatan model dimulai selagi kamera dibuka. Pratinjau memakai video inline yang sama. |
| Frame dan crop | `useLiveVisualProduct` memang menyalin frame video melalui canvas. `liveVisualCrop` di `lib/kasir-visual-session.mjs` memetakan area panduan ke piksel sensor. Crop lama adalah area panduan tetap, sehingga latar dan orientasi sangat memengaruhi deskriptor. | Frame unik diproses berurutan. Pemeriksaan luminans, clipping, dan energi tepi memberi petunjuk saat gelap, silau, atau detail rendah. Proposal foreground berbasis tepi dapat mempersempit crop. Area panduan tetap dipakai secara berkala untuk pembanding dan saat proposal kurang informatif. |
| Preprocessing, OCR dan inference | OCR Tesseract.js/WASM nyata berjalan dari aset `/ocr-v6/`. Loop lama menunggu OCR sebelum merangking dan berhenti dengan pesan generik jika pembaca gagal. Foto dibandingkan lewat grid warna, luminans dan histogram, dengan asumsi kedua gambar mempunyai komposisi serupa. | `lib/kasir-visual.worker.js` menjalankan CLIP ViT-B/32 q8 melalui ONNX Runtime/WASM. `loadVisualEncoder` mempertahankan rasio kemasan dengan padding dan menormalkan 512 dimensi ke panjang satu. OCR tetap memakai preprocessing kontras dan polaritas bergantian. Model dan OCR berinisialisasi terpisah dan dapat memberi kandidat secara independen. |
| Referensi, storage dan database | `useThumbs` memanggil `media_thumbs` yang memilih satu foto per produk. `matchLiveVisual` menyaring kandidat lewat identitas OCR, lalu `loadThumbs` hanya mengunduh foto kandidat teratas. Teks yang gagal dibaca membuat foto produk yang benar tidak pernah masuk pencarian. Thumbnail juga dapat gagal dimuat tanpa alasan yang terlihat. Produksi tidak memiliki kolom embedding produk, prosedur visual terkait, atau ekstensi `vector`. | `catalogReferences` membaca semua tautan foto produk terunggah melalui PostgREST, dengan filter bisnis untuk tabel tautan dan media. `indexReference` mengekstrak vektor secara bertahap dan memakai foto asli jika thumbnail gagal. Pencarian cosine exact mengambil nilai terbaik per produk. IndexedDB menyimpan vektor dengan kunci akun, bisnis, dan versi encoder. |
| Pemeringkatan | Skor warna dan OCR, bukti varian/ukuran dan gate multi-frame telah ada. Deskriptor bergantung susunan piksel dan OCR menghalangi pencarian visual. Ada perbaikan OCR spesifik merek dalam matcher lama. | `rankVisualFrame` menggabungkan cosine, OCR exact/fuzzy, konflik varian dan ukuran, selisih skor, serta histori dua frame terdahulu yang konsisten. Jalur aktif memakai bukti teks generik. Matcher lama tersedia untuk benchmark dan regresi. Jika skor belum cukup, scanner mengambil frame lagi. Hingga lima kandidat yang layak dapat dikonfirmasi. |
| Keranjang | `KasirScanScreen.presentVisual` memakai aksi keranjang kasir yang sama dengan Voice. Pemilihan satuan dasar bisa menganggap satu kemasan sebagai satuan jual dasar meskipun produk mempunyai bentuk jual lain. Keranjang dimiliki halaman Kasir di atas mode scanner. | Konfirmasi dapat langsung menambah produk bila hanya ada satu satuan jual dengan harga. Jika ada beberapa satuan, kasir memilih satuan dan menekan tombol Keranjang. Nama, harga dan status stok tetap berasal dari katalog dan aksi kasir. Gate menahan penambahan berulang selama kemasan tetap di depan kamera. Tampilan konfirmasi dan bip memakai jalur umpan balik kasir yang sudah ada. |
| Pembelajaran adaptif | Konfirmasi lama dapat menyimpan deskriptor lokal yang sensitif terhadap latar, tanpa bukti independen bahwa frame memang menggambarkan produk terpilih. | Sebuah exemplar lokal dapat disimpan jika konfirmasi kasir didukung kesesuaian varian/ukuran dari teks, kecocokan dengan foto resmi, kotak foreground dan indeks referensi yang lengkap. Simpan vektor saja, satu per produk, maksimal 36 per akun dan bisnis. Kontribusi skor dibatasi, hanya berlaku untuk kandidat dengan bukti foto resmi, dan kedaluwarsa saat set referensi berubah. |
| Diagnostik | Pesan pengguna hanya membedakan sebagian error kamera, OCR dan hasil lemah. | Buka `/kasir?scannerDebug=1`, pilih Visual dan buka panel diagnostik. Panel menunjukkan kamera, resolusi, laju frame, unduhan model, OCR, crop, inference, embedding, pencarian, top-5 dengan tiga skor, margin, latensi frame, cakupan katalog, dan 12 error terakhir. Log tetap di sesi tersebut. |

Akar masalah utama adalah **OCR menjadi syarat sebelum pencarian foto**. Bahkan dengan referensi yang tersimpan dan kamera yang berjalan, model lama tidak mencari seluruh katalog berdasarkan citra. Deskriptor warna yang digunakan juga rentan terhadap latar, kemiringan, perubahan pencahayaan dan perubahan desain paket. Gangguan foto dan OCR sering berakhir dengan gejala yang sama di UI. Implementasi baru menghilangkan ketergantungan tersebut dengan encoder gambar yang benar-benar menjalankan inferensi.

## Audit database dan storage produksi

| Pemeriksaan | Hasil pada 11 Desember 2026 |
| --- | ---: |
| Bisnis dengan produk aktif | 2 |
| Produk aktif | 644 |
| Produk aktif dengan ≥1 foto tertaut dan terunggah | 424 (65,8%) |
| Produk aktif dengan ≥2 foto | 99 |
| Produk aktif tanpa foto | 220 (34,2%) |
| Referensi foto untuk produk aktif | 530 |
| Thumbnail referensi yang tercatat di `storage.objects` | 530 dari 530 |
| Tautan produk yang menunjuk media dari bisnis berbeda | 0 |
| Thumbnail produksi yang diuji dengan HTTP GET | 3 dari 3 mengembalikan HTTP 200 dan JPEG |

Role `authenticated` memiliki hak SELECT pada `media` dan `media_links`, dengan kebijakan baca berbasis `is_member(kos_id)`. Permintaan PostgREST tanpa sesi kasir dengan join yang sama mengembalikan HTTP 200 dan nol baris. Pemeriksaan ini membuktikan akses anonim tidak menerima tautan lewat kueri tersebut. Bucket foto memang publik sesuai rancangan aplikasi, sehingga objek masih dapat dibaca oleh siapa pun yang mengetahui URL-nya. Tidak ada akun pilot yang dipakai untuk memeriksa kedua tenant melalui autentikasi aplikasi.

Indeks dibangun sewaktu scanner dipakai pada perangkat, dengan penjadwalan satu foto per SKU sebelum sudut tambahan. Katalog dan manifest diperiksa berkala selama pemindaian. Path dan waktu unggah dipakai untuk invalidasi foto. Vektor dipergunakan setelah manifest bisnis dan produk aktif dicocokkan. Audit produksi ini belum mengukur vektor yang sudah di-backfill untuk semua 424 produk secara terpusat. Foto katalog mendukung sudut, pencahayaan dan revisi kemasan berbeda jika referensi relevan diunggah. Cakupan kondisi tersebut belum ditinjau satu per satu. Foto lama tanpa barcode tetap menjadi referensi yang sah.

## Hasil pengujian

### Foto nyata

Benchmark CPU pada Cloud menggunakan foto kemasan Open Food Facts yang terpisah dari foto referensi. Empat SKU di katalog uji adalah Ruffles Cheddar & Sour Cream, Coca-Cola Original, Coca-Cola Zero, dan Nutella. Empat gambar Chocapic diperlakukan sebagai SKU di luar katalog. Sampel mencakup sisi depan dan belakang, kemasan sebagian, orientasi berbeda, latar asli, serta pantulan. Baseline memproses OCR dan thumbnail pertama sesuai jalur lama. Versi baru memakai dua foto per SKU, OCR nyata, embedding CLIP nyata, dan ranking. Ini adalah pengukuran satu frame dengan indeks hangat. Waktu kamera, unduhan, backfill, stabilisasi antarframe, dan checkout berada di luar pengukuran tersebut.

| Metrik | Sebelum | Sesudah |
| --- | ---: | ---: |
| Top-1, 14 gambar berlabel dalam katalog | 1/14 (7,1%) | 12/14 (85,7%) |
| Top-5, 14 gambar berlabel dalam katalog | 1/14 (7,1%) | 13/14 (92,9%) |
| Kegagalan menghasilkan saran untuk SKU dalam katalog | 13/14 (92,9%) | 1/14 (7,1%) |
| Median pipeline satu frame pada Cloud CPU | 365 ms | 621 ms |
| SKU di luar katalog yang mendapat saran | 0/4 | 1/4 |
| SKU di luar katalog yang lolos penambahan otomatis | 0/4 | 0/4, penambahan otomatis dinonaktifkan |

Dalam katalog empat SKU, Top-5 menguji apakah SKU benar muncul di daftar, dengan daya pembeda yang terbatas. Satu foto Coca-Cola Zero tidak mendapat saran dan foto Coca-Cola Zero lain menempatkan Coca-Cola Original di posisi pertama. Satu foto SKU di luar katalog memunculkan saran Coca-Cola. Sampel ini tidak cukup untuk menaksir false positive rate penambahan otomatis atau memilih ambangnya.

Uji terpisah di Chromium desktop headless menggunakan worker hasil build produksi. Pemuatan awal bobot dan runtime berlangsung sekitar **78,6 detik** pada jaringan Cloud. Build terakhir memuat worker dan model sekitar **3,4 detik** setelah bobot tersedia di cache browser. Worker OCR browser juga memuat aset dan menghasilkan teks, meskipun bacaan pada foto Ruffles tersebut bising. Empat inferensi browser memerlukan **1.222, 612, 389, dan 234 ms** dari piksel ke vektor. Salah satu foto Coca-Cola dari sisi lain lebih mirip dengan foto Coca-Cola referensi (cosine 0,760) daripada dengan Ruffles (0,523) dan Nutella (0,596). Angka tersebut tidak mewakili latensi pengenalan multi-frame di ponsel.

Benchmark bisa diulang dengan `node scripts/benchmark-visual-scan.mjs /path/manifest.json`. Manifest berisi `products` dengan `id`, `name`, dan array path `references`, serta `samples` dengan `path` dan `productId` yang bernilai `null` untuk produk di luar katalog. Gunakan file foto yang berbeda untuk referensi dan sampel. Untuk mengulang set audit, gunakan nomor gambar berikut dari URL `https://images.openfoodfacts.org/images/products/<path>/<nomor>.400.jpg`.

| SKU | Path produk | Foto referensi | Foto uji |
| --- | --- | --- | --- |
| Ruffles Cheddar & Sour Cream | `002/840/009/0179` | 1, 2 | 6, 3, 4, 5 |
| Coca-Cola Original 355 ml | `544/900/000/0996` | 4, 1 | 2, 3, 5, 6 |
| Coca-Cola Zero | `544/900/013/1805` | 1, 3 | 2, 4 |
| Nutella Hazelnut Spread | `301/762/042/2003` | 1, 2 | 3, 4, 5, 6 |
| Chocapic | `761/303/462/6844` | — | 1, 2, 3, 4 |

[Open Food Facts](https://world.openfoodfacts.org/) · [Bobot encoder yang dipakai](https://huggingface.co/Xenova/clip-vit-base-patch32/tree/6b7c523703ae26e39be4b03774966f8571c7f523)

### Build dan regresi

- `npm ci` berhasil. Opsi proyek melewati unduhan runtime CUDA karena aplikasi menggunakan WASM dan benchmark CPU. npm memperingatkan bahwa opsi konfigurasi paket tersebut akan ditolak pada versi mayor mendatang.
- `npm run build` berhasil. Build menyalin aset OCR dan ONNX Runtime dari dependensi terkunci agar keduanya tersedia dari origin aplikasi.
- 42 pengujian scanner, barcode, dan keyboard wedge lulus. Enam pengujian baru meliputi pencarian tanpa OCR, pembatasan katalog, konflik varian/ukuran, validasi vektor, kualitas frame, dan syarat mode otomatis.
- Seluruh suite berubah dari 224 lulus dan 4 gagal menjadi 230 lulus dan 4 gagal. Kegagalan baseline ada di `adaptive-navigation`, `business-search`, `event-navigation` karena resolusi alias impor Node, serta `finance-insight-followups` karena paket `@electric-sql/pglite` tidak tersedia dalam perintah suite standar.

### Kesiapan terhadap acceptance criteria

- Target Top-1 95% dan Top-5 98% belum tercapai pada sampel ini. Data uji independen yang lebih besar dan mencakup produk lokal dibutuhkan untuk estimasi akurasi yang layak.
- Target false positive ≤1% untuk penambahan otomatis belum terukur. Untuk pilot, hasil medium selalu perlu konfirmasi dan aplikasi belum memasok profil kalibrasi yang mengizinkan hasil high. Keputusan ini juga melindungi produk yang tampak sama dengan satuan jual berbeda.
- Cloud tidak menyediakan kamera fisik. Perizinan kamera dengan perangkat nyata, Safari iOS, Chrome Android, PWA terpasang, suhu, konsumsi memori, masa pakai baterai, perpindahan mode dalam sesi nyata, dan checkout ujung ke ujung dengan akun bisnis belum diperiksa.
- Belum ada uji terkontrol pada sachet kopi, rentengan, minuman gelas/kotak, sabun, dan pasangan SKU yang hanya berbeda ukuran. Ukur pada beberapa jarak, sudut, cahaya, latar, dan tingkat blur, serta saat barcode berada di luar pandangan. Uji produk di luar katalog lintas merek dan kategori. Ukur median dari kemasan masuk area panduan hingga keputusan siap, dengan unduhan model, indeks dingin, dan indeks hangat sebagai kondisi terpisah.

## Arsitektur, prioritas, dan biaya

| Prioritas | Pekerjaan | Alasan |
| --- | --- | --- |
| P0 | Pertahankan konfirmasi sebelum transaksi. Bentuk set uji berlabel per SKU, sudut, perangkat dan sesi, termasuk produk di luar katalog. Pisahkan data kalibrasi dan holdout. Ukur salah-tambah per auto-add serta auto-add keliru untuk produk di luar katalog. | Kemasan serupa dan OCR yang terbatas masih dapat memberi kandidat salah. Selisih skor yang tinggi dapat timbul jika katalog visual belum lengkap. |
| P0 | Isi foto untuk 220 produk dan tambah sudut realistis untuk SKU pilot. Jalankan backfill terpusat dengan encoder yang sama, job idempotent berdasarkan hash foto/model dan retry per foto. Kaitkan perubahan foto dengan antrean re-embedding. | Saat ini setiap perangkat memerlukan foto dan waktu CPU untuk indeks awal. Pengujian dengan katalog 4 SKU belum mencerminkan biaya dan tingkat kemiripan pada katalog produksi. |
| P1 | Simpan embedding terpusat di PostgreSQL/pgvector dengan filter `kos_id`, produk aktif, tipe satuan dan versi model. Lakukan indexing dari proses tepercaya. Gunakan vektor pusat sebagai sumber untuk cache lokal. Bandingkan exact cosine dengan HNSW pada ukuran katalog nyata sebelum memilih jenis indeks. | IndexedDB dan cosine exact cukup ringan untuk pencarian ratusan vektor setelah terisi. Backfill terpusat mengurangi pengulangan inference, memungkinkan audit cakupan bersama, dan menjaga isolasi tenant mengikuti keanggotaan database. |
| P1 | Bandingkan CLIP q8 dengan encoder mobile/kuantisasi lebih kecil dan detektor kemasan yang tervalidasi. Uji model yang di-host dekat pengguna dan prewarm terarah. | Checkpoint saat ini 89,1 MB ditambah runtime WASM sekitar 21 MB sebelum kompresi. Startup pertama masih terlalu lama. Crop foreground saat ini mengukur tepi dan detail, sehingga latar bertekstur, kemasan transparan dan pantulan dapat menyesatkan. Ia belum membedakan motion blur dari fokus buruk. |
| P1 | Uji WASM worker di iOS/Android lebih dulu. Jadikan WebGPU opsional setelah angka akurasi dan kompatibilitas stabil, dan ukur jalur hybrid untuk perangkat yang kesulitan melakukan inference. | WASM single-thread menghindari kebutuhan isolasi lintas origin dan menjaga inference di luar thread UI, dengan biaya memori dan CPU pada perangkat. WebGPU dapat mempercepat inference, bergantung dukungan dan driver. Backend image inference menambah biaya CPU/GPU, upload foto, latensi jaringan dan kebutuhan kontrol privasi. |
| P2 | Jika koreksi perlu disinkronkan, pisahkan contoh terverifikasi dari foto resmi dan gunakan peninjauan serta riwayat penghapusan. | Koreksi server yang salah bisa menyebar ke kasir lain. Desain lokal saat ini membatasi dampak dan tidak mengunggah frame kamera. |

Biaya per perangkat saat penggunaan awal adalah transfer model dan runtime, unduhan foto yang lolos manifest serta inference untuk setiap referensi. Vektor mentah 512 float32 berukuran sekitar 2 KiB, sehingga 530 vektor sekitar 1 MiB sebelum metadata. Pemrosesan lokal menghindari biaya endpoint inference per frame. Pemuatan cache bergantung kapasitas storage browser dan kebijakan retensi perangkat. Backfill pusat akan menambah biaya komputasi per foto baru atau diganti, ruang database, pemantauan antrean dan pengiriman vektor. Biaya produksi belum dapat dihitung tanpa volume perangkat, pemindaian dan perubahan foto harian.

**Keputusan rilis:** jalur pengenalan foto nyata siap diuji sebagai pilot dengan konfirmasi, setelah verifikasi kamera dan checkout di perangkat sasaran. Operasional kasir dengan penambahan otomatis, backfill seluruh katalog dan SLA perangkat mobile belum siap dirilis.
