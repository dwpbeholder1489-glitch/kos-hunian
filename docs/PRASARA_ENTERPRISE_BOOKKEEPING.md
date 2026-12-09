# Pembukuan Perusahaan PRASARA

## Tahap 1 — dashboard dan alur pengajuan

Rilis ini tidak membawa migrasi database aktif. Kandidat SQL berada di `supabase/proposals/accounting_posting_integrity.sql` untuk uji tambahan; jalur tersebut tidak diambil oleh runner migrasi.

Workspace utama: `/finance?m=accounting`; ada pintasan dari `/pembukuan`. Kontrol tanggal, unit bisnis, dan cabang adalah kontrol Finance yang sama dengan Financial Overview dan Financial Statements. Ketiga modul memakai `finance_workspace_overview` dan jurnal terposting; tidak ada buku jurnal kedua. Grafik menunjukkan hingga enam bulan yang benar-benar tersedia, dengan titik bulan terakhir sampai tanggal akhir yang dipilih. Detail angka membuka sumber jurnal, bukan halaman contoh. Perpindahan submodul merupakan entri navigasi sehingga tombol Kembali dapat memulihkan konteks.

- Pemetaan COA, jurnal, buku besar, neraca saldo, dan penyesuaian memakai tampilan Finance yang sudah ada. Buku Pembantu tahap ini terbatas pada piutang dan utang, bukan subledger serbaguna. Riwayat umur tagihan mengikuti tanggal yang memang didukung sumber.
- Persediaan/HPP memakai bukti jurnal dan neraca; posisi stok saat ini dibedakan dari saldo jurnal historis. Kas & Bank, aset tetap, anggaran, dan pajak memakai modul yang ada. Tautan yang memiliki pengaturan cakupan tersendiri diberi keterangan; filter cabang tidak dilepas secara diam-diam untuk laporan native bank atau tutup buku.
- Konsolidasi adalah modul `/konsolidasi` yang terpisah dengan grup dan eliminasi sendiri. Ringkasan satu unit bisnis tidak disebut konsolidasi. Gabungan bisnis dari satu badan usaha pada Pembukuan lama tidak disamakan dengan konsolidasi resmi.
- Jurnal manual dari pembukuan diarahkan ke draf–pengajuan–persetujuan yang sudah ada. Pemilik tunggal merupakan pengecualian yang dicatat sistem. RPC langsung `acct_manual` dipertahankan sementara untuk kompatibilitas klien lama, sehingga pengajuan belum menjadi satu-satunya jalur API; pencabutan grant adalah langkah rilis tersendiri. Tidak ada penghapusan/penulisan ulang jurnal lama.
- Peringatan berbasis bukti mempertahankan rujukan ke sumber dan jalur Financial Intelligence. Cakupannya tidak membuktikan semua transaksi telah terposting. Pemeriksaan transaksi yang belum masuk jurnal saat ini spesifik POS; jumlah isu bank bukan jumlah rekening.
- Tutup Buku menampilkan status dan bukti validasi. Tidak menampilkan angka progres buatan; tutup buku lama mengunci periode, bukan otomatis menjurnal penutupan. Tautan penguncian hanya muncul untuk bulan utuh, akses pemilik, dan seluruh unit bisnis.

## Audit risiko dan peta sumber

Ledger native `acct_entries` dan `acct_lines` bersifat tidak dapat diedit. `acct_desired` memproyeksikan dokumen sumber dan `acct_sync_internal` memposting delta berdasarkan dokumen dan akun untuk idempotensi. Migrasi sumber memperluas pemetaan POS/retur, pembelian/retur supplier, kas/biaya/stok, piutang/utang, properti/booking/deposit, jasa/laundry, aset, pembayaran campuran/PPN, konsinyasi, tagihan proyek, pinjaman/bunga, PPh final dan tagihan pendidikan. Pemetaan yang ada tidak membuktikan setiap skenario, terutama koreksi, pembatalan, dan pemisahan cabang. Native `acct_report` dan rekonsiliasi bank dapat memanggil sinkronisasi; jangan gunakan keduanya sebagai uji baca-saja atas data pengguna. Dashboard Finance tidak memanggil sinkronisasi.

Kandidat pengaman posting menserialkan posting manual, sinkronisasi, dan penguncian dengan kunci yang sama per bisnis. Periode diperiksa setelah kunci diperoleh. Nilai di luar ketelitian dua desimal, baris posting hilang, jurnal kosong atau tidak seimbang, dan tujuan posting terkunci ditolak. Koreksi ke periode berjalan tetap mengikuti kebijakan native. Jangan mengubah kebijakan tanggal koreksi tanpa persetujuan akuntansi.

## Simulasi referensi, bukan angka produksi

- Laba: 12,50 − 7,60 − 2,30 = 2,60. Neraca: 36,80 = 14,20 + 22,60. Gross margin: (12,50 − 7,60) ÷ 12,50 = 39,2%.
- Arus kas bersih: 3,20 − 1,10 + 0,50 = 2,60; arus kas **operasional** tetap 3,20.
- ROA/ROE pada gambar hanya cocok jika memakai saldo akhir; Finance memakai rata-rata saldo awal dan akhir yang positif, sehingga tidak dihitung tanpa keduanya.
- Tiga dari lima langkah yang ditandai berarti 60% bila bobotnya sama, bukan 73%. Grafik gambar juga tidak mengikat titik Desember pada angka ringkasan. PRASARA memakai nilai aktual per bulan, tanpa angka pengganti untuk data yang tidak ada.

## Gerbang rilis lanjutan

1. Uji urutan migrasi pada salinan database terisolasi; bandingkan total debit/kredit, saldo, neraca, dan jurnal tertutup sebelum/sesudah. Inventaris adapter dan cek bukti posting pada semua siklus transaksi, termasuk kesalahan pemetaan dan status pending. Jangan backfill atau menghapus jurnal di produksi sebagai bagian draf ini.
2. Validasi tahap pengajuan manual dari kedua pintu aplikasi dan aktivitas klien lama. Setelah jalur lama tidak dipakai, tarik izin RPC langsung untuk pengguna dan pertahankan hanya pemanggilan internal oleh workflow. Perlu aturan persetujuan bertingkat yang dipetakan ke peran nyata, bukan label tombol.
3. Tetapkan dimensi entitas/unit/cabang/departemen/proyek pada sumber dan jurnal. Biarkan yang tidak bertanda tetap tidak dialokasikan; jangan gunakan satu filter yang seolah berlaku untuk seluruh dimensi sebelum cakupan lengkap. Rekonsiliasi subledger dengan general ledger sebelum mengaktifkan cakupan lintas dimensi.
4. Buat gerbang tutup buku yang memeriksa versi laporan, jurnal draf/pending, saldo, rekonsiliasi, dan hak penutupan; pisahkan keputusan jurnal penutup dan eliminasi. Uji pembalikan lintas periode dan jejak audit. Tidak ada penutupan produksi sebagai tes.
5. Verifikasi desain, kontrol akses, dan kompatibilitas PWA pada iOS/Android, ukuran layar sempit dan desktop; verifikasi laporan operasi dan jurnal pada tenant simulasi. Audit pengakuan, pengukuran dan pengungkapan per kebijakan, bukan hanya label standar. Pemilihan profil yang ada di Financial Statements bukan bukti kepatuhan terhadap [kerangka IAI](https://web.iaiglobal.or.id/SAK-IAI/Kerangka%2520Standar%2520Pelaporan%2520Keuangan%25C2%25A0Indonesia).
