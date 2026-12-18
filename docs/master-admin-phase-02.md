# Master Admin Core — Tahap 2

- Navigasi Master Admin memakai sidebar desktop dan pintasan bawah pada ponsel. Menu yang sudah ada dipertahankan; navigasi tidak menggantikan otorisasi backend.
- Pusat Kendali Platform memakai angka asli dari admin_overview. Akses ke bagian keuangan ditentukan izin; dashboard tidak lagi memuat daftar lengkap pelanggan untuk menampilkan pintasan tindak lanjut.
- Direktori pelanggan menambah filter paket. Status langganan, tipe usaha, pencarian dan alur permintaan penghapusan akun tetap tersedia.
- Antrean Pendaftaran menampilkan metadata draf atau ruang bisnis 90 hari terakhir dan dibatasi 25 baris per halaman pada UI. Izin ditentukan di database. Tidak mengambil isi draf, detail transaksi, atau informasi internal bisnis. “Ruang bisnis sudah ada” hanya fakta keberadaan, bukan persetujuan manual.
- Tahap ini tidak menambah tabel atau mengubah data, tidak mengaktifkan akun, tidak mengirim notifikasi, dan tidak mengubah alur pendaftaran yang berjalan. Otomasi persetujuan/aktivasi, Approval Center, konfigurasi provider serta skenario uji perangkat fisik bukan bagian dari perubahan ini.

## Verifikasi sebelum rilis

Jalankan workflow Master Admin Foundation dan Materi dan panduan PRASARA. Terapkan migrasi fondasi dan antrean hanya di lingkungan yang disetujui. Verifikasi akun yang diizinkan dan yang ditolak di staging dengan data sintetis, serta tata letak 390 px dan desktop.
