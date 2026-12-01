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

MCP Supabase standar menyediakan alat pengembangan dan administrasi proyek, termasuk eksekusi SQL. Gunakan MCP khusus untuk produksi agar ChatGPT hanya mendapatkan daftar operasi bisnis yang sudah diizinkan. Gunakan OAuth 2.1 dengan PKCE, discovery metadata, validasi audience dan token yang dibatasi ke API Asisten. Pertahankan sesi login PRASARA pada pihak yang menerbitkan persetujuan. Supabase Auth OAuth menerbitkan JWT dengan claim `client_id` dan kebijakan RLS yang sudah ada tetap berlaku. Sebelum menggunakan JWT tersebut secara langsung, isolasi seluruh permukaan Data API dan RPC lama dari token OAuth. Pilot ini menolak token dengan claim `client_id`.

Sumber [Supabase MCP](https://supabase.com/docs/guides/getting-started/mcp), [Supabase OAuth token security](https://supabase.com/docs/guides/auth/oauth-server/token-security), dan [OpenAI Apps SDK authentication](https://developers.openai.com/apps-sdk/build/auth).

## Pengujian

Jalankan `supabase/tests/business_assistant_read.sql` pada PostgreSQL uji yang sudah memuat semua migrasi PRASARA. Fixture ritel lokal mencakup listrik Rp200.000, prive Rp20.000, dan pendapatan lain Rp150.000. Skrip membandingkan laporan pilot dengan RPC aplikasi, memeriksa jumlah dokumen sumber dan jurnal seimbang, serta menguji izin lintas bisnis, akses anonim, pencabutan, batas panggilan, dan rollback jurnal saat penyusunan laporan gagal. Fixture sengaja dibatalkan pada akhir pengujian.

Sebelum pilot operasional dengan TOKO SUBUR, dapatkan persetujuan pemilik dan gunakan lingkungan simulasi terpisah. Inventarisasi transaksi simulasi terdahulu dari referensi, tanggal, dan sumber sebelum pengujian ulang. Verifikasi ChatGPT → koneksi → RPC → jurnal dan laporan → tautan detail pada tampilan HP dan desktop sebelum rilis.
