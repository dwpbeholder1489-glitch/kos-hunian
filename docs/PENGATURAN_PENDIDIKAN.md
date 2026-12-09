# Modul 16 — Pengaturan Pendidikan & Pelatihan

Buka **Pengaturan → Pengaturan Pendidikan** pada bisnis Pendidikan & Pelatihan yang sudah aktif. Semua subkategori menggunakan sistem yang sama. Memilih preset mengisi nilai awal yang bisa diedit; tidak mengganti jenis bisnis atau memasukkan data contoh.

- **Konfigurasi:** sembilan preset, mode kelas/jadwal, metode belajar, satuan, dan periode.
- **Modul:** menu dan tautan langsung mengikuti pilihan. Dependensi diperiksa, dan tindakan modul pada RPC tidak menghapus riwayat. Inventaris Pendidikan belum dirilis.
- **Aturan operasional:** nilai awal untuk formulir baru, bobot dan skala pada instrumen evaluasi baru, pengaturan sesi pengganti, serta tautan ke sumber data asli kurikulum, kelulusan, dan honor. Riwayat, harga dan nilai lama tidak dihitung ulang.
- **Personalisasi:** istilah peserta/pengajar, pendaftar mandiri, kolom tambahan pendaftaran, pengingat sesi, dan tampilan portal. Hak akses pegawai dan branding dikelola lewat menu yang sudah ada. Kolom tambahan disimpan pada riwayat pendaftaran, bukan disalin ke struktur profil peserta lama.

## Akses dan rilis

Pemilik dapat menyimpan; anggota bisnis pendidikan dapat membaca preferensi operasional. Pengaturan terpisah per bisnis dan memakai nomor revisi untuk mencegah timpa perubahan. Sakelar tidak memberikan hak akses yang sebelumnya ditolak oleh peran, paket, atau pengaturan portal bisnis. Kartu sertifikat yang sudah diterbitkan masih dapat diverifikasi publik. Menonaktifkan akses wali menghentikan undangan baru dan akses akun wali; untuk mencabut tautan peserta lama yang pernah dibagikan, putar tokennya atau matikan Portal Peserta.

Terapkan ketiga migrasi Pengaturan Pendidikan berurutan di staging sebelum mencoba rilis. Uji akun pemilik/pengurus dan akses publik di dua workspace terpisah, termasuk satu tanpa pengaturan lama. Coba pindah preset, simpan silang akun, modul nonaktif, pendaftaran mandiri, dan portal peserta sebelum mengaktifkan rilis. Jangan lakukan smoke test dengan peserta atau transaksi produksi. Uji unit: `node --test tests/education-*.test.mjs`.
