# PRASARA Business Assistant API

## Pilot baca

Buka Pengaturan → Integrasi → Asisten Bisnis dengan akun pemilik. Akses uji dimulai dalam keadaan nonaktif. Pilot memakai izin Paket Pro Integrasi yang sudah ada dan membutuhkan modul Pembukuan aktif. Izin melekat pada pemilik dan bisnis yang dipilih. Status paket, modul, bisnis, dan keanggotaan diperiksa ulang pada setiap permintaan.

`POST /api/business-assistant/report?business_id=<uuid>&report=<jenis>&from=<YYYY-MM-DD>&to=<YYYY-MM-DD>` menerima Bearer sesi masuk PRASARA. Endpoint meneruskan identitas pemilik ke Supabase Data API memakai anon key proyek. Jangan menyalin token sesi PRASARA ke ChatGPT. Respons berisi `ok`, `mode`, `report`, `business_id`, `currency` dan `data`. Gunakan `financials` untuk laba rugi dan neraca atau `cashflow` untuk arus kas. Laba bersih memakai perhitungan `incomeStatement` dari layar PRASARA.

RPC memakai `biz_financials` dan `acct_cashflow` untuk memperoleh angka yang sama dengan aplikasi. Kedua fungsi menjalankan sinkronisasi jurnal rutin untuk transaksi yang sudah tercatat. Mode baca hanya membatasi tindakan eksternal. Proses laporan tetap menjalankan sinkronisasi internal yang sama seperti saat pemilik membuka laporan di aplikasi.

Batas periode mengikuti RPC laporan (selisih maksimal 400 hari dan tanggal akhir paling lambat hari ini WIB). Batas panggilan laporan adalah 10 per menit untuk satu bisnis dan pemilik. Aktivitas menyimpan periode, waktu, sumber pilot, pengguna, bisnis, jenis laporan, dan hasil. Kegagalan saat menyusun laporan membatalkan perubahan subtransaksi sebelum disimpan sebagai `report_failed`. Tabel akses dan audit memakai RLS dan hanya bisa diakses melalui RPC yang membatasi bisnis dan pengguna. HTTP 429 menyertakan `Retry-After`.

## Audit fungsi operasional

| Operasi | Jalur aplikasi yang ditemukan | Pekerjaan sebelum akses eksternal |
| --- | --- | --- |
| Pengeluaran | Form Pengeluaran dan Kas melakukan insert ke `expenses`; trigger menangani kejadian domain | Bentuk RPC bersama dengan kedua form, uji aturan kategori, periode, persetujuan, lampiran dan sinkronisasi |
| Prive | Manajemen Dana memakai `fund_owner_draw`; Kas juga menyimpan `cash_entries` | Satukan jalur yang akan dibuka, termasuk peringatan batas aman, penjelasan pemilik dan verifikasi jurnal |
| Pendapatan lain | Form Kas menyimpan `cash_entries` | Bentuk RPC bersama dengan Kas, memakai akun eksplisit dan aturan periode yang sama |
| Transfer kas dan pembayaran kasbon | `cash_move`, `debt_pay` | Ikat pratinjau ke nilai, akun dan dokumen yang disetujui. Verifikasi kas, piutang dan jurnal |
| Pembelian | `purchase_direct`, `purchase_draft_save`, `purchase_draft_finish` | Cocokkan produk dan satuan sebelum menyimpan draf, lalu pastikan stok, HPP, utang dan jurnal cocok dengan hasil aplikasi |

Preview dan Execute memerlukan kontrak penyimpanan draf serta persetujuan di PRASARA. Ikat persetujuan ke payload, identitas, bisnis, dan masa berlaku. Gunakan kunci idempotensi per bisnis, pengguna, dan tindakan. Periksa ulang izin, periode, dan status dokumen saat Execute. Simpan referensi sumber, perubahan dan hasil verifikasi dalam transaksi yang sama dengan eksekusi bisnis. Untuk kegagalan, batalkan subtransaksi bisnis terlebih dahulu sebelum mencatat status gagal. Gunakan sesi pemilik untuk konfirmasi, termasuk tindakan yang diprakarsai ChatGPT.

## Koneksi ChatGPT

Konektor MCP produksi menggunakan `https://prasara-id.vercel.app/api/assistant/mcp`. Di ChatGPT web, gunakan fitur custom app pada akun yang menyediakan Developer mode. Pilih autentikasi OAuth. PRASARA meminta pemilik memilih satu bisnis dan menyetujui akses baca. Akun harus memenuhi syarat paket, modul, dan akses pilot.

Konektor menerbitkan dua alat baca, `prasara_laporan_keuangan` dan `prasara_arus_kas`. Keduanya menerima tanggal awal dan akhir. Identitas bisnis berasal dari persetujuan yang sudah tersimpan. Token OAuth opak hanya dapat dipakai pada konektor tersebut. Sesi Supabase tetap berada di PRASARA. Tidak diperlukan OpenAI API key.

Discovery OAuth tersedia di `/.well-known/oauth-protected-resource` dan `/.well-known/oauth-authorization-server`. Registrasi untuk klien publik hanya menerima alamat callback stabil ChatGPT. Metadata mengiklankan RFC 9207 dan menyertakan issuer pada hasil otorisasi. Permintaan otorisasi dan token harus menunjuk ke resource MCP yang sama. Kode otorisasi berumur lima menit, sekali pakai, dan terikat ke PKCE S256. Hash kode dan token disimpan dalam skema privat dengan RLS. Token berlaku delapan jam, tanpa refresh. Hubungkan lagi setelah kedaluwarsa. Putuskan sambungan untuk menghapus token dan kode yang belum ditukar. Pencabutan akses baca, perubahan pemilik, paket, modul, atau status bisnis diperiksa kembali sebelum membaca laporan.

Laporan menggunakan penguncian dan pembatasan panggilan dari pilot. Log sumber `chatgpt` menandai panggilan dari konektor. Gunakan `ASSISTANT_ISSUER` hanya untuk menguji deployment pada origin lain. Pada produksi default, issuer dan URL MCP memakai `https://prasara-id.vercel.app`.

Sumber [OpenAI Apps SDK authentication](https://developers.openai.com/apps-sdk/build/auth) dan [Supabase OAuth token security](https://supabase.com/docs/guides/auth/oauth-server/token-security).

## Pengujian

Jalankan `supabase/tests/business_assistant_read.sql` pada PostgreSQL uji yang sudah memuat semua migrasi PRASARA. Fixture ritel lokal mencakup listrik Rp200.000, prive Rp20.000, dan pendapatan lain Rp150.000. Skrip membandingkan laporan pilot dengan RPC aplikasi, memeriksa jumlah dokumen sumber dan jurnal seimbang, serta menguji izin lintas bisnis, akses anonim, pencabutan, batas panggilan, dan rollback jurnal saat penyusunan laporan gagal. Fixture sengaja dibatalkan pada akhir pengujian.

Sebelum pilot operasional dengan TOKO SUBUR, dapatkan persetujuan pemilik dan gunakan lingkungan simulasi terpisah. Inventarisasi transaksi simulasi terdahulu dari referensi, tanggal, dan sumber sebelum pengujian ulang. Verifikasi ChatGPT → koneksi → RPC → jurnal dan laporan → tautan detail pada tampilan HP dan desktop sebelum rilis.

## Impor nota dari foto untuk ChatGPT Plus

Formulir Kas dan Belanja menerima JSON yang dibaca dari foto di percakapan. Pengguna menyalin data ke PRASARA, memeriksa pratinjau, dan menyimpan sebagai pengguna PRASARA. Jalur ini tidak memerlukan koneksi MCP atau OpenAI API. GPT Actions memerlukan konfigurasi GPT dan OAuth tersendiri. Jalur impor ini tidak mendaftarkan GPT atau melakukan perubahan dari dalam percakapan.

Kas menerima nota pembayaran yang sudah dilakukan. Kas memakai RPC pengeluaran bersama, sementara jalur impor menambah validasi periode pembukuan, kategori, referensi penerbit dan nomor nota, serta sinkronisasi jurnal. Belanja mencocokkan supplier, barang, dan satuan yang unik di katalog, lalu memakai transaksi penyelesaian draf resmi. Pengguna mengonfirmasi status penerimaan dan metode pembayaran serta memeriksa total. Gunakan formulir faktur biasa untuk PPN, biaya tambahan, atau kasus yang belum tercermin pada harga per baris.

Kunci nota berlaku per bisnis dan jenis, dengan penerbit serta nomor untuk pengeluaran, atau ID supplier serta nomor untuk pembelian. Penguncian keunikan berlaku pada jalur impor. Catatan yang dibuat di luar jalur impor perlu diperiksa manual. Nomor yang sudah direservasi tetap tercatat setelah penghapusan atau pembatalan; gunakan proses koreksi yang sesuai.

Pemilik dapat mengoreksi tanggal, jumlah, akun pembayaran dan keterangan pada pengeluaran impor. PRASARA memperlihatkan nilai sebelum dan sesudah, menolak versi data lama, memeriksa periode pembukuan, dan menyimpan audit sebelum dan sesudah beserta pengguna dan referensi. Koreksi pembelian tetap mengikuti alur Belanja yang sudah ada.

Uji `supabase/tests/invoice_intake.sql` memakai data simulasi untuk memeriksa pengeluaran, koreksi, stok, HPP, utang, jurnal, isolasi bisnis, dan rollback pada faktur ganda.
