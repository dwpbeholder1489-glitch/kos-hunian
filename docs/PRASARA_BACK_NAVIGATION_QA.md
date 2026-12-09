# Uji navigasi kembali PRASARA

Gunakan URL preview dari commit yang diuji, workspace **staging**, dan data dummy. Jangan membuat/posting transaksi maupun mengubah konfigurasi produksi. ID dalam tabel adalah placeholder; masuk melalui kontrol UI yang disebutkan, tidak dengan mengetik URL, kecuali pada baris direct link. Catat commit, browser/OS, ukuran layar, jalur masuk, URL aktual yang muncul, bisnis aktif, dan hasil tiap baris. Status awal matriks: **belum dijalankan di staging**.

## Jalur yang harus diuji

| ID | Jalur dan persiapan | Langkah kembali | Hasil wajib |
| --- | --- | --- | --- |
| N01 · Retail | `/barang` → tab Daftar Barang, pilih kategori, ubah sorting, isi pencarian, geser halaman/daftar → `/barang/produk-baru` melalui fitur Produk Baru. | Kembali dari layar Produk Baru (ulang dengan browser Back). | Kembali ke URL awal yang persis sama, termasuk query bila ada. Nilai pencarian, kategori, sorting, pagination dan posisi daftar tidak reset. |
| N02 · Pembelian dari dua induk | `/belanja` → pilih periode/tab, buka transaksi yang punya baris barang dan buka detailnya `/belanja/produk/[id]`. Ulangi dari halaman lain yang punya tautan detail yang sama, bila tersedia di fixture. | Kembali di layar detail, lalu uji Back dan Forward browser. | Kembali ke entri aktual sebelum detail, bukan tab Belanja baku. Satu ketukan satu transisi; Forward tidak mengulang transaksi atau mengubah data. |
| N03 · Draf pembelian | `/belanja` → `/belanja/baru`. Isi supplier, jumlah, dan catatan dummy tanpa simpan/posting. Dari form gunakan tombol tambah barang yang membuka `/barang?baru=1&belanja=…`, jika tersedia. | Back dari editor/Barang hingga kembali ke form; ulang dengan header. | Draf form yang sama pulih; supplier, jumlah, dan catatan tetap. Menutup satu lapisan tidak membuang nilai yang ditulis di lapisan di bawahnya. |
| N04 · Keuangan dan tindak lanjut | `/finance?m=intelligence` dan `/tindak-lanjut`: dari masing-masing jalur buka detail/tugas keuangan yang tersedia (`/tindak-lanjut/keuangan`, termasuk query pilihan bila ada). | Kembali dari task; ulang masuk dari riwayat `/tindak-lanjut/riwayat` jika fixture menautkannya. | Detail yang sama kembali ke sumber yang berbeda sesuai kunjungan. Periode/filter/tab keuangan sebelumnya pulih. |
| N05 · Proyek/event bertingkat | `/proyek` → `/proyek/[id]` → tab penawaran atau bagian Subproyek → `/proyek/penawaran/[id]` atau subproyek. | Tombol kembali detail, lalu Back browser. | Kembali ke proyek induk yang **benar-benar dikunjungi**, tab dan posisi tetap; navigasi kedua kembali ke daftar proyek. Coba juga detail yang dibuka dari daftar terpisah, jika tersedia. |
| N06 · Modal bertumpuk | `/barang` → Ubah barang → **+ Foto** → Unggah foto baru. Jangan unggah atau simpan. | Back perangkat/browser sekali tiap lapisan, ulangi dengan tombol Tutup/Escape dan swipe iOS. | Pemilih foto menutup dulu; Ubah Barang dan semua inputnya tetap. Lapisan baru ditutup pada tindakan berikutnya, baru kemudian halaman. Fokus pulih ke pemicu; tidak ada penghalang/interaksi latar yang tertinggal. |
| N07 · Kasir/kuliner | `/kasir` → pilih barang dummy tanpa menyelesaikan pembayaran → buka pemindai atau panel suara; untuk workspace kuliner ulangi dari `/meja`/layar pesanan jika tersedia. | Back perangkat atau header pemindai. | Overlay teratas tertutup, kembali ke Kasir, keranjang dan mode tetap; sumber kamera/mikrofon berhenti sesuai alur penutupan normal. Tidak ada izin kamera/mikrofon yang diperlukan untuk menguji navigasi dasar. |
| N08 · Pendidikan & admin | Workspace pendidikan: dari `/catatan/kelas` buka kelas lalu sesi/materi terkait. Akun staging staf PRASARA: dari daftar terfilter `/admin/tiket` buka `/admin/tiket/[id]`. | Back dari detail. | Sumber masuk yang sebenarnya, beserta tab/filter dan posisi semula, pulih. Selain staf tidak mendapat akses admin. |
| N09 · Portal publik | Tab baru tanpa login: `/b/[slug]` → tampilan katalog → detail produk dan keranjang bila tersedia; untuk pendidikan buka halaman pendaftaran dari portal. | Back browser dari sublayar; buka juga langsung melalui URL yang mengandung query. | History yang sudah dipakai portal tidak menggandakan entri; satu Back memulihkan mode sebelumnya. Header Back direct link memakai tujuan aman saat tidak ada riwayat valid. |
| N10 · Direct link & redirect | Tab baru: buka `/belanja/produk/[id]`, `/pusat-notifikasi/[id]`, dan dokumen yang tersedia; ulangi dari tautan eksternal dan setelah reload. Uji tautan login pada browser terpisah. | Header Back; secara terpisah coba Back browser. | Header Back memakai fallback aman hanya jika entri PRASARA sebelumnya tidak valid; tidak mendorong ulang halaman detail. Back browser pada entri pertama tetap perilaku browser (dapat keluar dari situs). Login/redirect tidak membuat siklus atau menampilkan layar berizin ke akun salah. |
| N11 · Dedup & batas tenant | Dari A → B → C, klik menu aktif berulang, buka/tutup overlay yang sama beberapa kali, lalu Back dan Forward; jalankan juga A → B → Back → D. Dari workspace pertama ganti secara eksplisit ke workspace kedua yang memiliki rute bernama sama. | Back cepat dua kali, browser Forward, serta buka tautan dalam tab kedua. | Tidak ada halaman duplikat, lompatan tak disengaja, atau riwayat Forward cabang lama setelah D. Kembali/Forward tidak memindah bisnis tanpa pilihan pengguna atau membocorkan data/filter/draf bisnis lain. State antar-tab tidak tercampur. |
| N12 · Scroll & aksesibilitas | Uji halaman panjang, daftar yang baru tampil setelah data dimuat, panel scroll internal, mode landscape, dan field saat keyboard virtual terbuka. | Masuk detail lalu kembali, sekali ketika halaman sumber masih memuat. | Posisi pulih setelah konten siap dan tidak melompat setelah interaksi pengguna. Keyboard tidak mengambil aksi Back kedua secara tidak terduga, serta Escape menutup hanya lapisan teratas. |

## Perangkat dan bukti

- **Desktop Chromium** (Chrome/Edge): N01–N12; klik Back/Forward browser dan tombol Back PRASARA. Gunakan profil baru untuk direct link dan jalankan juga dua tab dari profil yang sama.
- **Desktop Firefox atau Safari**: setidaknya N01, N03, N06, N09–N12; bandingkan fokus dan posisi scroll.
- **iPhone fisik**: Safari dan, jika digunakan pelanggan, versi Add to Home Screen. Uji swipe dari tepi kiri yang selesai **dan dibatalkan** pada N01, N03, N06, N07, N09–N12. Tidak boleh ada aksi pada swipe yang dibatalkan. Mode WebKit atau viewport iPhone di desktop tidak menguji gesture sistem iOS.
- **Android fisik**: Chrome dan, bila digunakan, versi terpasang. Gunakan tombol/gesture Back perangkat saat keyboard tampil dan saat sheet bertumpuk pada N03, N06–N07, N10–N12. Viewport Android di desktop tidak menguji tombol perangkat.
- Untuk hasil “lulus”, bubuhkan URL sebelum dan sesudah, nama bisnis, jumlah lapisan, dan bukti state yang pulih (tanpa data pribadi). Untuk “tidak dapat diuji”, catat penyebabnya (fitur tidak aktif, fixture kosong, engine/perangkat tidak tersedia); jangan hitung sebagai lulus.

## Tes otomatis runtime browser (tanpa akun)

Fixture `tests/fixtures/global-back-qa/runtime.browser.mjs` memuat file runtime aplikasi yang sama melalui halaman HTML terisolasi, tanpa login, basis data, atau akses produk. Dengan Playwright dan engine terpasang di direktori sementara:

```sh
PLAYWRIGHT_MODULE=/lokasi/playwright/index.mjs \
PLAYWRIGHT_BROWSERS_PATH=/lokasi/browser \
PLAYWRIGHT_ENGINES=chromium,webkit \
node --test tests/fixtures/global-back-qa/runtime.browser.mjs
```

Untuk Chromium yang sudah tersedia dari paket/OS, set `PLAYWRIGHT_CHROMIUM_EXECUTABLE` ke executable absolut. Tanpa `PLAYWRIGHT_MODULE` tes ditandai *skip*, bukan lulus. Tidak ada dependensi Playwright yang ditambahkan ke aplikasi.

Hasil terisolasi: **8 skenario runtime lulus di Chromium headless (1280×800)** dan **8 lulus di WebKit WPE headless (390×844)**. Ini mencakup entri aktual + query yang diganti, deduplikasi, Back/Forward, modal bertumpuk, penutupan manual/keluar dari modal melalui rute lain, fallback pada direct link, batas bisnis, serta pemulihan snapshot dan scroll. Fixture tidak memverifikasi integrasi router Next.js, kontrol modul nyata, atau gesture sistem perangkat fisik. Untuk itu jalankan matriks staging di atas.

Smoke test tambahan di aplikasi Next.js 15.5.29 sementara menggunakan komponen PRASARA yang sama tanpa database. Pada Chromium dan WebKit WPE, alur `next/link` dari pencarian ke detail, Back dari UI, Forward browser, dua `SmartDetailSheet` bertumpuk, lalu link dari sheet ke modul ketiga berhasil. Back berikutnya kembali ke masing-masing rute aktual dan memulihkan nilai input yang berbeda per kunjungan. State bawaan App Router tetap ada. Ini bukan smoke test modul produksi/staging.

Skenario submodul pada pathname yang sama juga diuji ulang di kedua engine: `pushNavigationQuery` membuka entri baru dengan nilai draf default (tidak menyalin input dari entri sebelumnya), Back mengembalikan input sumber, dan Forward memulihkan draf submodul. Scope tes ini adalah state default yang tidak memakai opsi `carry`.
