# Pendidikan — Fasilitas & slot latihan

Aktif pada jadwal pendidikan yang sudah ada, khusus preset Pelatihan Renang (atau nama bisnis renang/swim) menggunakan label Data Kolam. Tidak ada workspace, peserta, paket, absensi, gaji, atau pembukuan duplikat.

- Beranda Pendidikan → Slot Pelatih / Data Kolam. Jadwal & Sesi juga memiliki tab Slot Kosong dan Fasilitas.
- Daftar fasilitas: nama unik per workspace, alamat, kapasitas, tarif sewa estimasi per sesi dan status aktif. Nama tetap karena jadwal lama menyimpan lokasi sebagai teks. Untuk nama baru, buat fasilitas baru dan nonaktifkan yang lama; riwayat tidak dihapus.
- Slot kosong mengecek rentang tanggal/jam WIB terhadap shift SDM dan sesi yang tidak dibatalkan. Hari tersedia tanpa jam shift dianggap belum pasti; pilih pelatih yang tersedia untuk mengisi formulir jadwal. Slot lokasi mengecek sesi pada lokasi yang sama; satu fasilitas dianggap eksklusif untuk satu sesi pada waktu yang sama.
- Pemilihan fasilitas mengisi lokasi asli sesi. Pemeriksaan bentrok kalender yang sudah ada tetap berlaku, termasuk pengulangan. Kapasitas dan status fasilitas diperiksa oleh validator preview/save dan guard catatan jadwal Builder. Perubahan anggota kelas setelah sesi disimpan tetap memerlukan pemeriksaan kapasitas saat berikutnya menyunting jadwal.
- Estimasi tarif sewa tidak otomatis membuat pengeluaran. Biaya nyata dicatat sekali via Kas & Biaya; pemasukan peserta via Tagihan dan Pembayaran. Honor tetap memakai Kinerja & Honor → SDM & Gaji.
- Migrasi aditif: tabel edu_facilities, RPC dengan izin ops/settings dan isolasi kos_id, audit perubahan, dan kait ke validator jadwal. Tidak ada pengubahan data lama. Terapkan migrasi sebelum mengaktifkan versi baru.
- Uji: `node --test tests/education-*.test.mjs tests/adaptive-navigation.test.mjs tests/event-navigation.test.mjs`; fixture PostgreSQL WASM `PGLITE_MODULE=/path/to/pglite/dist/index.js node tests/education-training-facilities.db.mjs`. Fixture bukan database produksi dan memodelkan dependensi kalender/izin; tetap lakukan uji dengan skema lokal lengkap sebelum rilis.
