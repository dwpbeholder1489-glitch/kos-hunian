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

## Tahap 1: ChatGPT + Claude, mode Pratinjau (migrasi `20261204180000`)

**Arsitektur.** Pemilik → aplikasi chat (Claude atau ChatGPT) → server MCP PRASARA `POST /api/assistant/mcp` (Vercel) → RPC `assistant_mcp_call` (token opak, dicek ulang setiap panggilan) → fungsi bisnis PRASARA. Tidak ada API AI berbayar: AI dibayar lewat langganan chat pengguna. Koneksi Supabase standar (SQL admin) TIDAK dipakai untuk pelanggan.

**Klien.** `lib/assistantOAuth.js` `CLIENTS`: `prasara-chatgpt` (callback `https://chatgpt.com/connector_platform_oauth_redirect`) dan `prasara-claude` (callback `https://claude.ai/api/mcp/auth_callback`, berlaku untuk claude.ai, desktop, dan HP). Registrasi dinamis (RFC 7591) hanya menerima callback persis milik satu klien. Parameter `resource` boleh tidak dikirim, tetapi bila ada harus menunjuk server ini. Grant per bisnis × klien (`assistant_chatgpt_grants` PK `business_id, client`), jadi ChatGPT dan Claude bisa terhubung bersamaan. Token akses 8 jam + refresh token 30 hari yang berotasi (`assistant_oauth_refresh`; refresh lama langsung tidak berlaku). Gemini: server MCP khusus di aplikasi Gemini konsumen saat ini hanya untuk akun pribadi di AS, jadi belum didukung.

**Mode.** `assistant_read_access.allow_drafts` (bawaan false = Baca saja; diubah `assistant_mode_set`; mengaktifkan lagi setelah dicabut selalu kembali ke baca saja). Alat MCP: `prasara_info_bisnis`, `prasara_laporan_keuangan`, `prasara_arus_kas`, `prasara_cari_transaksi` (≤92 hari, 60 catatan Pengeluaran + Kas), dan `prasara_pratinjau_transaksi` (hanya tampil/berlaku bila mode Pratinjau).

**Pratinjau = draf, bukan transaksi.** `prasara_pratinjau_transaksi` (jenis biaya/prive/pendapatan_lain) memvalidasi lewat `assistant_tx_check` (SATU sumber untuk pratinjau dan tombol Simpan): jumlah rupiah bulat, tanggal ≤ hari ini WIB, periode pembukuan belum ditutup, akun kas/bank wajib (tidak ditebak), kategori biaya wajib dan milik bisnis itu, keterangan ≤200; peringatan dobel (jumlah sama ±3 hari di Pengeluaran/Kas/draf). Hasilnya baris `prasara_private.assistant_drafts` (berlaku 3 hari, idempoten per bisnis × klien × `kunci`; tanpa kunci = hash isi) + dampak + jurnal yang akan terbentuk + tautan `/integrasi?tab=asisten&draf=<id>`. Tidak ada baris expenses/cash_entries/jurnal yang dibuat (diuji).

**Eksekusi oleh pemilik.** Pemilik membuka tautan (sesi PRASARA) → `assistant_draft_get` → tombol **Simpan transaksi** → `assistant_draft_decide(id, 'simpan', kategori?)`: kunci draf, cek ulang (izin, mode, paket, periode), lalu jalur resmi yang sama dengan form Kas (`expense_record` untuk biaya, insert `cash_entries` untuk prive/pendapatan lain), `acct_sync_internal`, verifikasi baris jurnal seimbang, tandai draf `disimpan` + `ref_table/ref_id`. Simpan ulang mengembalikan referensi yang sama (tidak dobel). `tolak` = draf ditolak.

**Audit.** `assistant_read_activity` + kolom `detail` (jenis, jumlah, tanggal, akun, ref, hasil verifikasi jurnal) dan `ref_id`; `source` = chatgpt/claude/prasara. Batas 20 panggilan non-laporan per menit (laporan tetap 10).

**Uji.** `supabase/tests/business_assistant_tahap1.sql` (dua klien, refresh berotasi, mode baca vs pratinjau, tiga transaksi uji listrik 200rb / prive 20rb / pendapatan lain 150rb, isolasi bisnis & pengguna, simpan idempoten, cabut akses) + `node --test tests/business-assistant-oauth.test.mjs`.

**Belum (tahap berikut).** Pembelian dari foto nota lewat MCP, penjualan/stok, pembatalan & koreksi, penanda sumber "Asisten" di daftar Kas, notifikasi draf baru ke HP pemilik.

## Tahap 2: operasional (migrasi `20261204200000`)

**Alat per jenis bisnis.** Daftar alat dihitung `prasara_private.assistant_caps(kos)` dan dikirim di `tools/list` (`visibleTools` di `lib/assistantTools.js`; definisi alat DI SANA, route hanya menerjemahkan). Dasar semua bisnis: info, laporan, arus kas, cari transaksi, pratinjau (biaya/prive/pendapatan lain + **setoran modal**, **setor ke bank**, **tarik dari bank** = `cash_entries` setor_bank/tarik_bank seperti form Kas). Barang (retail/jasa/properti dengan `r_barang`/`r_belanja`): `prasara_cari_produk`, `prasara_riwayat_stok` (≤92 hari), `prasara_draf_produk`, `prasara_draf_stok`; + `r_belanja`: `prasara_saran_belanja` (`reorder_suggest`), `prasara_draf_pembelian`. `r_kontak`: `prasara_kontak` (saldo `contact_balance`), `prasara_draf_bayar_kontak`. Toko dengan Kasir: `prasara_penjualan` (`retail_report`, jasa = `svc_report`), `prasara_draf_penjualan`. Pendidikan (`edu_ready`): `prasara_pendidikan` (tagihan terbuka, tanpa No. HP), `prasara_draf_bayar_peserta`. Alat di luar daftar → `tidak_tersedia`. Batas 60 panggilan/menit untuk alat tahap 2.

**Draf = uji coba fungsi resmi.** `prasara_private.assistant_draft_check` memeriksa isian (TIDAK menebak: cara bayar, status terima, harga beli, satuan, isi kemasan, harga jual produk baru, pelanggan kasbon wajib diisi/dipilih; nota sama per supplier ditolak lewat `invoice_intake_receipts`; peringatan harga modal berubah ≥5%, margin <10%, harga jual di bawah modal), lalu `assistant_dry_run` menjalankan fungsi resmi (`purchase_create`/`purchase_order_create`, `sale_create` [harga dari `price_resolve` bila tidak diisi], `debt_pay`, `stock_adjust`, `product_save`, `edu_bill_pay`) + `acct_sync_internal` di dalam savepoint dan membatalkannya (SQLSTATE `P0099`), sehingga pratinjau menampilkan total, baris, dan jurnal PERSIS seperti saat disimpan tanpa menulis apa pun. Pemanggilan sebagai pemilik lewat `assistant_act_as` (klaim JWT lokal transaksi, hanya setelah token sah). Galat fungsi resmi → `problems` (`assistant_clean_error`).

**Simpan.** `assistant_draft_decide` (jenis baru): kunci draf, cek ulang tanpa uji coba, alat `draf_<jenis>` masih ada di kemampuan bisnis, jalankan fungsi resmi dengan **id draf = id transaksi** (idempoten), sinkron + verifikasi jurnal seimbang, audit. Fungsi tahap 1 dipindah ke `prasara_private.*_v1` dan dibungkus (jenis sederhana tetap jalur lama). Kartu Periksa di Integrasi (`DraftCheck`) menampilkan baris, dampak, jurnal, masalah/peringatan; Simpan nonaktif bila belum lolos. Tautan sumber: `draftSourcePath` (`lib/assistant.js`).

**Uji.** `supabase/tests/business_assistant_tahap2.sql` (toko: pembelian nota 420rb → stok + HPP rata-rata + utang, penjualan 106rb harga server, kasbon, stok, produk baru, ubah harga, setoran modal, setor bank; tidak ada tulisan saat pratinjau; isolasi; simpan ulang tidak dobel; nota dobel ditolak; properti tanpa Kasir; bisnis les: bayar tagihan sebagian) + `node --test tests/business-assistant-tools.test.mjs`.

**Belum.** Pembatalan/koreksi lewat asisten, pesanan jasa/kuliner, sewa kos, penanda sumber "Asisten" di daftar, notifikasi draf baru.

## Pengujian

Jalankan `supabase/tests/business_assistant_read.sql` pada PostgreSQL uji yang sudah memuat semua migrasi PRASARA. Fixture ritel lokal mencakup listrik Rp200.000, prive Rp20.000, dan pendapatan lain Rp150.000. Skrip membandingkan laporan pilot dengan RPC aplikasi, memeriksa jumlah dokumen sumber dan jurnal seimbang, serta menguji izin lintas bisnis, akses anonim, pencabutan, batas panggilan, dan rollback jurnal saat penyusunan laporan gagal. Fixture sengaja dibatalkan pada akhir pengujian.

Sebelum pilot operasional dengan TOKO SUBUR, dapatkan persetujuan pemilik dan gunakan lingkungan simulasi terpisah. Inventarisasi transaksi simulasi terdahulu dari referensi, tanggal, dan sumber sebelum pengujian ulang. Verifikasi ChatGPT → koneksi → RPC → jurnal dan laporan → tautan detail pada tampilan HP dan desktop sebelum rilis.

## Impor nota dari foto untuk ChatGPT Plus

Formulir Kas dan Belanja menerima JSON yang dibaca dari foto di percakapan. Pengguna menyalin data ke PRASARA, memeriksa pratinjau, dan menyimpan sebagai pengguna PRASARA. Jalur ini tidak memerlukan koneksi MCP atau OpenAI API. GPT Actions memerlukan konfigurasi GPT dan OAuth tersendiri. Jalur impor ini tidak mendaftarkan GPT atau melakukan perubahan dari dalam percakapan.

Kas menerima nota pembayaran yang sudah dilakukan. Kas memakai RPC pengeluaran bersama, sementara jalur impor menambah validasi periode pembukuan, kategori, referensi penerbit dan nomor nota, serta sinkronisasi jurnal. Belanja mencocokkan supplier, barang, dan satuan yang unik di katalog, lalu memakai transaksi penyelesaian draf resmi. Pengguna mengonfirmasi status penerimaan dan metode pembayaran serta memeriksa total. Gunakan formulir faktur biasa untuk PPN, biaya tambahan, atau kasus yang belum tercermin pada harga per baris.

Kunci nota berlaku per bisnis dan jenis, dengan penerbit serta nomor untuk pengeluaran, atau ID supplier serta nomor untuk pembelian. Penguncian keunikan berlaku pada jalur impor. Catatan yang dibuat di luar jalur impor perlu diperiksa manual. Nomor yang sudah direservasi tetap tercatat setelah penghapusan atau pembatalan; gunakan proses koreksi yang sesuai.

Pemilik dapat mengoreksi tanggal, jumlah, akun pembayaran dan keterangan pada pengeluaran impor. PRASARA memperlihatkan nilai sebelum dan sesudah, menolak versi data lama, memeriksa periode pembukuan, dan menyimpan audit sebelum dan sesudah beserta pengguna dan referensi. Koreksi pembelian tetap mengikuti alur Belanja yang sudah ada.

Uji `supabase/tests/invoice_intake.sql` memakai data simulasi untuk memeriksa pengeluaran, koreksi, stok, HPP, utang, jurnal, isolasi bisnis, dan rollback pada faktur ganda.
