# Modul A — Accounting Core PRASARA

Mulai dari `/finance?m=accounting&accounting=core` atau tombol **Buka Pembukuan Inti** di Accounting Center. Uji dari satu unit bisnis pada satu periode; filter tanggal, unit bisnis, dan cabang adalah milik workspace Finance. Konsolidasi entitas memakai modul terpisah karena laporan per unit/cabang tidak boleh dicampur dengan konsolidasi. Persediaan, aset tetap, laporan keuangan, dan tutup buku hanya pintasan. Tidak ada ledger baru, transaksi simulasi yang ditanam atau perubahan produksi dari draf ini.

## Lima submodul

1. **COA:** pengelompokan menurut tipe akun asli dan pencarian kode/nama. Kode khusus tidak diberi induk dari tebakan. Akun membuka Buku Besar di cakupan yang sama. Pengelompokan tampilan belum menambah relasi parent-child atau wewenang mengubah akun.
2. **Jurnal Umum:** daftar jurnal terposting, filter server yang sudah tersedia, dan pencarian nomor atau uraian lintas halaman pada cakupan aktif. Draf dan menunggu persetujuan membuka alur manual native, bukan baris fiktif dalam daftar posted. Sheet baris akun menelusuri bukti secara terpisah dari navigasi utama. Koreksi otomatis berbeda dari jurnal pembalik manual; jurnal asli tidak berubah.
3. **Buku Besar:** pilih akun, lihat saldo, mutasi, rincian, dan dokumen sumber yang dapat diakses. Saldo awal dan akhir membaca RPC buku besar. Total debit/kredit ditampilkan bila data satu cakupan lengkap serta cocok dengan saldo berjalan, bukan total sebagian halaman.
4. **Buku Pembantu:** membuka piutang/utang dan bukti sumber yang sudah tersedia. Kandidat rekonsiliasi ritel hanya-baca menggunakan kontrol ledger yang setara, tidak menggandakan buku; belum diaktifkan. Untuk uji staging, pasang proposal di database terisolasi dan build dengan `NEXT_PUBLIC_PRASARA_CORE_SUBLEDGER=1`. Perbandingan baru untuk posisi hari ini, satu unit bisnis ritel seluruh cabang; data historis, cabang, dan yang belum lengkap tidak dianggap cocok.
5. **Neraca Saldo:** gunakan total setelah penyesuaian dan selisih persis ketika tersedia. Status hilang tidak dianggap nol atau seimbang. Akun dapat ditelusuri ke Buku Besar; ekspor PDF/Excel tetap memakai kontrol akses, kuota, dan cakupan server yang ada.

Ringkasan mengambil aset/liabilitas/ekuitas dari laporan posisi keuangan dan jurnal terposting; label **Jurnal terposting** tidak disamakan dengan jumlah transaksi operasional. Komposisi hanya ditampilkan jika baris akun aset lengkap, jumlahnya cocok ke total aset, dan tiap kelompok bersih tidak negatif. Akumulasi penyusutan mengurangi aset tetap, bukan menjadi irisan terpisah.

## Validasi referensi simulasi

- Neraca: Rp1.842 juta = Rp728 juta + Rp1.114 juta. Kas buku besar: Rp577,5 juta + Rp125 juta − Rp182,5 juta = Rp520 juta.
- Persentase komposisi aset pada ilustrasi berjumlah 100,0%; tetapi 25,9% dari Rp1.842 juta ≈ Rp477,1 juta, berbeda dari nilai persediaan Rp475 juta bila keduanya untuk cakupan sama.
- HPP Rp320 juta pada panel persediaan berbeda dari HPP Rp600 juta pada laporan laba rugi untuk label bulan yang sama; jangan anggap cakupannya sama. Laporan laba rugi sendiri konsisten: 1.000 − 600 − 200 − 20 − 40 = Rp140 juta. Aset tetap: Rp820 juta − Rp265 juta = Rp555 juta dan biaya penyusutannya 4 + 1,5 + 0,5 = Rp6 juta.
- Empat dari lima langkah tutup buku yang ditandai berarti 80% jika bobotnya sama, bukan 85%; tidak ditayangkan sebagai progress riil.
- Total transaksi 1.248 dan jurnal terposting 1.236 tidak berarti 12 transaksi belum masuk. Satu transaksi bisa punya beberapa versi jurnal atau belum memenuhi status posting; pakai bukti diagnostik, bukan pengurangan antar angka yang berbeda jenis.

## Gerbang tahap berikutnya

Proposal pengaman posting dari tahap sebelumnya tetap tidak otomatis dijalankan. Uji lintas transaksi yang ada di draf terpisah tidak membuktikan setiap adapter, tidak membuktikan konkurensi PostgreSQL, dan bukan uji memakai transaksi produksi. Masih perlu uji browser fisik, hierarki akun yang dapat dikelola, jadwal jurnal berulang yang hanya membuat draf, persetujuan bertingkat yang dikonfigurasi (workflow aktif saat ini adalah satu tingkat peninjauan), dan cakupan entitas/cabang historis yang benar sebelum dinyatakan lengkap. Jangan menyebut sinkronisasi berkala native sebagai posting seketika untuk seluruh sumber. Saldo awal tetap melalui akun native dan workflow yang ada, tanpa mengisi jurnal dari gambar.

## Pencarian lintas halaman

`supabase/migrations/20261210013319_finance_accounting_journal_search.sql` menambah RPC baca-saja tanpa mengubah jurnal yang tersimpan. Terapkan migrasi sebelum menayangkan UI. Pencarian lintas halaman aktif secara bawaan; build dengan `NEXT_PUBLIC_PRASARA_JOURNAL_SEARCH=0` untuk mengembalikan pencarian lokal dengan label cakupan yang jujur. Uji 2–128 karakter menelusuri nomor jurnal atau uraian secara literal sebelum membagi hasil menjadi halaman 40 jurnal. Jenis, bisnis, cabang dan tanggal memakai kontrol akses laporan yang sama; pencarian tidak menulis jurnal dan tidak memperluas izin. Belum mengukur latensi pada volume produksi atau menguji iPhone fisik.

Jurnal berulang: bila diteruskan, pisahkan templat berversi dari jurnal. Jadwal harus membuat draf untuk persetujuan native saja, dengan kunci unik (jadwal, kejadian) dan validasi akun serta periode; tidak ada posting otomatis. Rilis pencarian ini tidak membuat tabel atau jadwal jurnal berulang.

Uji offline: `tests/finance-accounting-diagnostics.test.cjs` menjalankan SQL pada PGlite dengan data buatan, termasuk jurnal di luar halaman pertama, pencarian literal, paging, cabang terkunci, dan larangan akses lintas bisnis. Dengan `esbuild`, `playwright-core`, dan `CHROMIUM_PATH` tersedia, jalankan `node tests/accounting-core-mobile.browser.cjs`. Fixture browser 390 px memasang komponen Accounting Center dan layer Back yang sebenarnya, menggunakan respons RPC simulasi dan memblokir semua jaringan eksternal; bukan uji iOS fisik atau sesi produksi.
