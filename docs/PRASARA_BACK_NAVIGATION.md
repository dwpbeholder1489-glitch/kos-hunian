# Riwayat kembali PRASARA

## Hasil audit

Sebelumnya aplikasi tidak punya satu definisi “kembali”. Shell HP/desktop tidak menyediakan aksi bersama; detail barang, nota, proyek, notifikasi, formulir belanja, dan pengaturan tertentu menunjuk ke tujuan tetap. Portal ritel mencatat perubahan layar di riwayat browser, tetapi sebagian tombolnya menambah entri katalog/halaman induk baru. Chat sebelumnya mengganti URL daftar dengan percakapan tanpa menyimpan langkah. Dialog standar dan scanner mempunyai jalur penutupan tersendiri; tombol sistem tidak mengetahui lapisannya. Beberapa halaman menyimpan filter, urutan, dan draft di state lokal yang hilang ketika komponennya dilepas.

## Kontrak implementasi

- Riwayat asli browser adalah satu-satunya mesin traversal. Metadata non-sensitif membedakan entri halaman, penggantian URL, slot lapisan, dan batas konteks. History state Next.js tetap dipertahankan. Header, BackLink, browser Back/Forward dan perangkat/gesture yang memicu traversal browser menggunakan jalur yang sama.
- Tombol kembali menggunakan tujuan fallback satu origin hanya jika tidak ada entri yang valid. Fallback mengganti, bukan menambah entri. Navigasi ke tujuan eksplisit, breadcrumb, penyelesaian aksi, dan langkah mundur dalam wizard bukan tombol kembali halaman.
- `useBackLayer` mendaftarkan lapisan. `SmartDetailSheet` dan Sheet standar memakainya, begitu pula pemindai, tautkan barcode, suara, editor produk baru, dan quick view publik. Back menutup lapisan aktif dari atas. Slot manual yang sudah mati tidak dianggap halaman; Forward tidak membuka lagi dialog yang telah ditutup. Tombol sistem mengikuti perilaku browser ketika tidak ada riwayat internal dan browser hendak meninggalkan dokumen.
- `pushNavigationQuery` untuk layar/submodul, bukan pencarian per keystroke. Perubahan filter dapat memakai `useNavigationState` atau `replaceState`. `useNavigationState` menyimpan input UI terpilih dalam memori tab untuk masing-masing entri, dengan batas 64 tampilan. Jangan masukkan token, file, elemen DOM, identitas pembayaran, atau hasil query server. Gunakan mekanisme draft server yang sudah ada untuk lintas perangkat atau setelah reload.
- Penggantian bisnis atau akun memulai batas baru, membuang snapshot lama, dan tidak memilih ulang bisnis dari riwayat. Konteks bisnis tetap mengikuti otorisasi aplikasi. Window scroll dipulihkan; scroll container yang perlu dipulihkan beri `data-nav-scroll` dengan kunci stabil. Tabel bersama otomatis menyimpan urutan, halaman, ukuran, dan scroll; berikan `navigationKey` bila dua tabel identik ada pada satu layar.
- Filter dan draft sudah dihubungkan pada alur terpilih (Barang, Belanja, Finance, Chat, Pendidikan, Laporan, Kasir, dan daftar lintas modul). Riwayat global tidak otomatis menyimpan semua `useState` lama, data yang dimuat ulang, file upload, atau modal kustom yang belum menggunakan hook. Audit alur baru dengan matriks QA sebelum mengklaim cakupan penuh.

## Pelepasan

Tidak ada migrasi database. Jalankan build, suite runtime dan uji autentikasi di preview dengan tenant yang diizinkan. Wajib uji gesture iOS Safari/PWA dan Android sistem Back pada perangkat fisik sebelum merge untuk perubahan global ini. Lihat `PRASARA_BACK_NAVIGATION_QA.md`.
