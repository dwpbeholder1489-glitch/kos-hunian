# Owner Terminal · Phase 01

Rute privat tambahan di PRASARA Business. Tidak mengubah isi modul operasional, ledger, saldo, atau data transaksi. Menu muncul hanya setelah pengecekan izin server. Deep link menampilkan gerbang netral hingga server memvalidasi sesi PRASARA. Navigasi antarmenu berbagi satu shell yang tetap aktif; validasi ulang berjalan saat token berganti, tab kembali aktif, dan tiap menit. Semua permintaan data tetap dicek server. Akun yang ditolak tidak menerima menu, preferensi, atau konteks privat.

## Aktivasi terkontrol

1. Jalankan workflow Owner Terminal Phase 01. Workflow menguji kebijakan aktual pada PostgreSQL 17 terisolasi, membangun aplikasi, dan menjalankan uji browser dengan layanan auth fixture. Tidak memakai data produksi.
2. Terapkan migration `supabase/migrations/20261216134821_owner_terminal_phase01.sql` di staging lebih dahulu. Migration tidak memberi akses ke siapa pun. Jangan menjalankan fixture/test di produksi.
3. Operator berwenang menambahkan satu user ID pemilik yang sudah diverifikasi ke `owner_terminal_access` setelah deployment disetujui. Jangan memasukkan daftar role, email pengguna, atau kredensial ke repositori.
4. Verifikasi dari sesi pemilik dan sesi tanpa grant. Verifikasi akses akun pada route dan API, konteks bisnis yang benar, dan perilaku setelah revoke. Revoke dengan mengisi `revoked_at`; API mengecek izin lagi setiap request. Aplikasi tidak mendukung akses offline ke terminal.
5. Phase 01 tidak menampilkan nominal, jangan mengaktifkan data contoh. Pengaturan mata uang hanya preferensi tampilan, tidak mengonversi uang atau melakukan transaksi.

Akun ditentukan dari Supabase Auth tervalidasi server dan grant eksplisit. Data bisnis adalah metadata katalog workspace dari tabel bisnis existing di bawah RLS aktif, tidak memuat angka keuangan. Akses audit hanya menyimpan ID internal, event buka, dan waktu dari database; bukan token, preferensi atau nominal.
