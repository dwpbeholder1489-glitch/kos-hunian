# PRASARA Finance

Buka **Menu → Keuangan → PRASARA Finance** pada bisnis aktif yang memiliki akses Pembukuan. Header dan navigasi bawah aplikasi tidak berubah. Delapan submodul berbagi bisnis, periode, dan cabang yang sama. Angka tidak bersumber dari mockup.

## Sumber dan cakupan

- Dua RPC read-only membaca jurnal terposting yang sudah ada, tanpa membentuk ulang jurnal atau menyalin data. Ukuran arus kas, neraca terperinci dan tren mengikuti akses Laporan Lanjutan yang sudah berlaku. Ekspor PDF dan Excel memakai kuota laporan yang sama.
- Pendapatan dan laba mengikuti basis jurnal bisnis. EBIT menambahkan beban bunga dan pajak penghasilan yang tercatat ke laba bersih. EBITDA juga menambahkan penyusutan dan amortisasi yang dapat dikenali.
- FCF dihitung sebagai kas bersih dari operasi dikurangi belanja aset **tunai** yang tertaut ke aset tetap. Saldo Kas Bebas Manajemen Dana, penjualan aset, dan perolehan nonkas tidak masuk CAPEX. Pembayaran yang belum dapat diklasifikasi tidak diestimasi. Periksa modal barang nol yang diberi penanda dalam catatan.
- Filter multicabang hanya mencakup transaksi dengan cabang yang dapat dibuktikan dari sumber jurnal. Angka cabang yang tidak dapat ditentukan tampil sebagai “—”; anggaran dari laporan yang hanya tersedia tingkat bisnis tidak dicampur ke cabang.
- Perubahan ekuitas memakai saldo pembukaan, laba periode, pergerakan akun ekuitas aktual, dan saldo penutupan. Catatan laporan memuat dasar hitung serta keterbatasan data, bukan CaLK formal siap audit.
- Anggaran memakai laporan sumber yang sudah ada. Proyeksi sederhana menggunakan minimal tiga bulan tutup buku berturut-turut, ditandai sebagai perkiraan. Analisis kesehatan dan rekomendasi hanya memakai aturan yang ditampilkan, bukan AI generatif atau standar penilaian kredit.

## Pengujian dan penerapan

Uji build lalu jalankan `node --test tests/finance-workspace.test.mjs`. Setelah seluruh migrasi diterapkan di lingkungan uji, jalankan `supabase/tests/finance_workspace.sql` pada database uji; fixtures di-rollback oleh skrip. Coba dua bisnis dan lokasi terkunci, periode kosong, koreksi aset, angka tanpa modal, ekspor PDF/Excel, dan perubahan filter sambil memuat data. Permintaan transaksi sumber harus mematuhi izin modul sumber. Jangan menebak atau mengisi angka contoh pada bisnis yang belum punya jurnal.
