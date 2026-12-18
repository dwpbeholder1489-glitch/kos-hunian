# PRASARA Master Admin · Tahap 4: Business Builder

## Audit dan keputusan
- `/admin/kategori` memakai kategori dan subkategori bisnis yang sudah ada. Operasi pengaturan kategori tetap di sana.
- `/admin/modul` memakai registry modul yang sudah ada, termasuk kesiapan, dependensi, dan paket.
- `/admin/template` adalah template komunikasi, bukan konfigurasi bisnis.
- Onboarding memakai `biz_templates`; bisnis yang berjalan memakai konfigurasi mereka sendiri. Tidak ada perubahan terhadap jalur itu.

## Implementasi
- `/admin/builder`: daftar template dari database, mesin, kategori induk (aktif/nonaktif), jumlah agregat bisnis aktif yang merujuk template, rekomendasi modul aktif, dan riwayat draf.
- Owner Platform dapat membuat versi dari konfigurasi aktif dengan pilihan rekomendasi modul, atau menyalin snapshot lama sebagai draf baru. Versi tidak ditimpa. Tidak ada operasi terbit, rollback konfigurasi aktif, atau perubahan pada bisnis pelanggan.
- Registry masih menjadi sumber daftar modul; draft tidak memberikan entitlement, mengubah modul wajib, atau mengaktifkan modul di tenant.
- `system.view` diwajibkan untuk melihat; simpan atau salin juga memerlukan allowlist Owner Platform. Guard MFA existing berlaku. Perubahan draf dicatat ke `admin_log`; log tidak mencatat isi template atau catatan draf.

## Database
- Satu tabel baru khusus riwayat, `admin_builder_versions`; RLS aktif dan tidak ada grant akses tabel langsung kepada sesi aplikasi.
- Tiga RPC terbatas untuk katalog, detail berpaginasi, dan penyimpanan versi. Tidak ada tabel kategori, modul, pengguna, atau bisnis baru.

## Pengujian dan batasan
- CI menjalankan uji PostgreSQL sintetis untuk penolakan akses pelanggan, Owner tanpa validasi MFA, pemisahan izin staf baca dan Owner tulis, integritas versi, snapshot draf, audit, dan tidak berubahnya template aktif.
- Publikasi versi global, perubahan konfigurasi wajib, dan penerapan ke bisnis pelanggan belum diaktifkan. Sebelum fungsi tersebut ditambahkan, perlu review dampak, kebijakan persetujuan, dan mekanisme rollback rilis yang teruji.
