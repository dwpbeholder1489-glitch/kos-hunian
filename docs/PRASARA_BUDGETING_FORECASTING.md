# PRASARA Finance · Modul 6
Rute: `/finance?m=budget`. Sembilan pintasan mempertahankan shell PRASARA, filter periode/cabang, dan jalur ekspor PDF/Excel yang sudah ada.

## Rencana dan aktual
- Sumber rencana adalah Anggaran native per bulan dan kategori (tidak dibuat buku anggaran kedua). Pemilik dapat mengubah, mengajukan, atau memutuskan melalui `/anggaran?bulan=YYYY-MM&tab=rencana`. Status Draf bukan angka pembanding. Snapshot nominal transaksi persetujuan dimulai setelah fitur diaktifkan; riwayat baru tidak memalsukan snapshot lama. Keputusan versi kedaluwarsa ditolak. Kontrol biaya berbentuk peringatan, tidak memblokir transaksi.
- Kuartal dan tahun adalah agregasi anggaran bulanan yang disetujui, bukan alokasi rata-rata. Selisih ditahan jika periode belum penuh, cakupan tidak lengkap, atau pembanding belum disetujui. Laba target tidak dikarang dari pendapatan dikurangi OPEX bila HPP dan biaya lainnya belum direncanakan.
- Angka aktual dari jurnal terposting. OPEX tidak menduplikasi HPP, biaya modal, atau nonoperasional. CAPEX hanya yang terbukti terhubung ke aset; arus aset yang belum terverifikasi ditampilkan terpisah. Kelompok kategori dan tautan jurnal memberi bukti, bukan klaim otomatis sebab penyimpangan.
- Filter cabang membatasi realisasi sesuai atribusi jurnal dan bukan pembagian anggaran tingkat bisnis. Departemen, proyek dan anggaran akun per cabang belum mempunyai sumber anggaran yang konsisten dalam alur native; nilai tersebut tidak ditaksir. Pilih unit bisnis melalui filter untuk buku yang terpisah.
- Tabel memakai varian nominal aktual − anggaran. Pada pendapatan, nilai positif menguntungkan; pada biaya, nilai positif artinya melebihi rencana. Selisih persentase ditahan jika anggaran nol atau tidak tersedia.

## Proyeksi dan simulasi
- Historis dari sampai 24 bulan kalender lengkap hingga tanggal yang tersedia, menggunakan mesin laporan jurnal yang sama. Dibutuhkan tiga bulan berturut-turut dengan pendapatan. Pusat proyeksi adalah median tiga periode terkini dengan tren terbatas, ditambah pola musiman hanya ketika dua siklus tahunan mendukung. Rentang dari galat historis merupakan indikasi, bukan interval probabilitas.
- Proyeksi 3, 6, dan 12 bulan; pemilihan periode memperbarui Rolling Forecast. Optimistis dan konservatif mengubah volume dasar +10%/−10%, sehingga biaya per unit ikut bergerak. Uji sensitivitas mengubah satu asumsi ±5 poin persentase. Simulasi tidak menyimpan transaksi atau mengubah anggaran resmi.
- Form skenario memisahkan harga, volume, HPP per unit, OPEX, headcount dan gaji, nilai aset satu kali, tambahan biaya dan pendapatan cabang, serta kebijakan penjualan kredit. Modal kerja skenario hanya berubah sebesar estimasi perubahan piutang, membutuhkan saldo awal yang diketahui. Kebutuhan dana bergantung pada saldo awal dan cadangan minimum; tidak dipalsukan ketika data kosong.
- Jatuh tempo aktual piutang/utang ditampilkan terpisah dari proyeksi FCF agar tidak dihitung ganda. FCF yang ditampilkan adalah skenario berbasis kas operasi historis dan perubahan aktivitas/pajak/piutang, bukan proyeksi lengkap seluruh kewajiban di luar sistem.
- Jika riwayat belum cukup, Simulasi Dampak menerima angka dasar manual terpisah (pendapatan, HPP, OPEX, dan input tambahan). Basis manual tidak menambah riwayat dan tidak disajikan sebagai proyeksi historis.
- Ekspor menandai tab aktual/anggaran dan proyeksi/skenario. Tidak ada data gambar yang dimasukkan sebagai data bisnis.

## Uji sebelum rilis
`node --test tests/finance-budgeting.test.mjs`; suite PostgreSQL `finance_budget_workflow.sql` dan `finance_budget_planning.sql`; uji produksi dengan transaksi rollback untuk rekonsiliasi dan isolasi cabang. Mulai dengan nominal jurnal aktual dan data kosong; jangan menayangkan angka contoh.
