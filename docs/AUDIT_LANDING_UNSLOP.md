# Audit Halaman Depan (landing) dengan skill `unslop`

Tanggal: 27 Des 2026 · Kode: commit `c22f76a` · Status: **bagian A (A1–A7) sudah diperbaiki 27 Des 2026; B dan C belum, menunggu keputusan pemilik.**
Skill: unslop oleh Damir Sokolovsky ([@heydamir](https://x.com/heydamir)), https://github.com/heydamir/unslop, CC BY 4.0.

**Cara periksa:** halaman dijalankan lokal, dibuka di Chromium 390×844 (HP) dan 1440×900 (laptop), semua 14 bagian difoto, lalu ukuran huruf, kontras, dan tinggi sentuh diukur dari halaman yang tampil.
**Belum diperiksa:** iPhone/Safari nyata, mode "kurangi gerakan", dan harga dari database (lokal memakai daftar cadangan di `lib/plan.js`).

## Kesimpulan
Tergolong **ringan** (mode polish): identitas sudah jelas, tanpa gradien ungu, emoji, atau klaim palsu. Tidak perlu dirombak.

## A. Salah atau mengganggu pengguna
| # | Temuan | Bukti | Usulan |
|---|---|---|---|
| A1 | Menu **Modul** mendarat dengan judul tertutup bilah atas | Judul di 31px, bilah berakhir di 64px; `#biaya` sama (titik navigasi laptop). `#demo`, `#bisnis`, `#harga` aman | `scroll-margin-top` untuk bagian ber-`paddingTop: 0` |
| A2 | Tulisan putih di tombol utama kurang kontras, dan warnanya bukan warna aksi resmi | Putih di `#22A06B` = 3,33:1 (minimal 4,5:1). Design System menetapkan aksi utama `#15803D` | `.cx-btn.pri` dan label "Paling sesuai" memakai `--green` |
| A3 | Konstruksi ditulis "modul proyek dalam rencana", padahal sudah ada | `components/cine/Explorer.jsx` vs `lib/plan.js:103` (event organizer, kontraktor) | Perbarui label |
| A4 | Event dan Pendidikan/Kursus tidak ada di pilihan jenis bisnis | `CATS` di `Explorer.jsx`; ruang kerja Event dan demo `/demo/kursus` sudah ada | Tambahkan keduanya (isi disetujui pemilik) |
| A5 | "Setup otomatis (15 kategori)" sudah usang | `lib/plan.js:32`; uji `adaptive_experience.sql` mensyaratkan ≥20 kategori aktif | Perbarui angka setelah dicek di database |
| A6 | Kartu Dasar: "Semua fitur Gratis, ditambah: akun karyawan 1 orang", padahal Gratis juga 1 orang | `cardRows` di `app/page.jsx` selalu memuat batas berupa teks | Sembunyikan batas yang sama dengan Gratis |
| A7 | FAQ menyebut bayar QRIS/transfer saja, bagian Langganan juga menyebut halaman pembayaran | `FAQ` vs `SUBS` di `app/page.jsx` | Samakan |

**Hasil perbaikan A** (diukur ulang di Chromium, memakai data paket dari database): A1 label bagian kini di 96px, di bawah bilah 64px · A2 tombol utama `#15803D` (±5:1) · A3 "modul Proyek mulai Paket Dasar" · A4 Event & Acara dan Kursus & Pendidikan ditambahkan, pilihan di laptop menjadi 2 baris × 6 agar tidak terpotong, FAQ ikut diperbarui · A5 "lebih dari 20 kategori" (database: 21 aktif) · A6 batas yang sama dengan Gratis tidak lagi ditulis sebagai tambahan (karyawan, produk, pelanggan, supplier) · A7 FAQ menyebut halaman pembayaran dan QRIS/transfer.

## B. Tanda "kelihatan buatan AI"
| # | Temuan | Bukti | Usulan |
|---|---|---|---|
| B1 | Label kecil KAPITAL berjarak lebar di atas hampir semua judul | `.cx-kick` (jarak .2em, hero .28em) | Huruf biasa tanpa jarak lebar; hapus bila hanya mengulang judul |
| B2 | Judul utama bisa dipakai produk mana pun | "Bisnis Anda Bisa Lebih Teratur. Keputusan Anda Bisa Lebih Terarah." | Sebut hal nyata, mis. "Kasir, stok, tagihan, dan pembukuan dalam satu aplikasi" |
| B3 | Hampir semua judul berpola dua kalimat pendek + Huruf Besar Tiap Kata + titik | "Satu Platform. Berbagai Jenis Bisnis." dan sejenisnya | Kalimat biasa, satu gagasan |
| B4 | Cincin menyala, panel kaca, dan kartu miring 3D di hero | `.cx-ring`, `.cx-panel`, `.cx-dash-3d` | Hapus cincin; tampilkan layar tegak |
| B5 | Hero memakai layar rekaan generik, teksnya 9,5–10,5px | `.cx-kpi`, `.cx-box` | Satu layar yang mirip aplikasi asli (mis. Kasir), teks minimal 11px, tetap berlabel DATA CONTOH |
| B6 | Huruf sangat tebal di mana-mana sehingga tidak ada yang menonjol | 115 elemen berbobot 800 dan 87 berbobot 700 dari 571 (HP) | Judul 700, isi kartu 600, sisanya 400–500 |
| B7 | Ukuran huruf terlalu beragam | 27 ukuran berbeda di HP, mis. 13 / 13,5 / 14 / 14,5 / 15 | Ringkas menjadi sekitar 8 ukuran |
| B8 | Ikon tetikus bergerak terus di hero laptop | `cxBob … infinite` | Diamkan atau hapus |

## C. Panjang halaman
HP: 21.564px, sekitar **25 kali layar**. Yang terpanjang: Harga 4.362px, Masalah 2.394px, Sebelum–sesudah 1.941px, FAQ 1.562px.
Usulan (perlu keputusan pemilik karena mengubah isi): kartu paket di HP menampilkan 4 fitur utama lalu "Lihat semua", dan bagian Masalah diringkas.

## Arah desain (usulan)
- **Produk:** aplikasi pengelolaan usaha kecil–menengah yang dipakai dari HP.
- **Karakter:** jujur, teliti, dekat dengan pemilik usaha.
- **Dunia:** meja kasir, nota, buku kas, rak barang.
- **Momen berwarna:** hanya layar aplikasi di hero dan grafik di bagian Analisis; sisanya tenang.
- **Ciri khas:** garis putus-putus nota sebagai pemisah, dipakai konsisten.

## Urutan pengerjaan yang disarankan
1. A1–A7. 2. B1, B4, B6, B7, B8. 3. B2, B3, B5, dan C setelah pemilik menyetujui kalimat dan isinya.

## Yang sengaja tidak diikuti dari unslop
Mengganti font Inter, menghapus latar hijau tua hero, baris sentuh 32–36px, bobot judul 400–500, dan gambar hero buatan AI.
