# PRASARA Finance · Modul 5

Akses: `/finance?m=performance`. Sembilan pintasan menggunakan shell Finance dan navigasi global yang sama. Filter cabang dan unit bisnis tetap mengikuti izin Financial Overview. Satu unit bisnis adalah satu buku independen, bukan konsolidasi tenant.

## Dasar angka
- Nominal laba rugi berasal dari jurnal double-entry terposting. Bila ada penjualan tanpa HPP, nominal jurnal tetap dapat ditelusuri dan diberi catatan; persentase berbasis laba, ROA/ROE, dan perputaran persediaan yang terdampak tidak ditaksir.
- ROA dan ROE memakai rata-rata aset/ekuitas awal dan akhir. Perputaran persediaan, aset tetap neto, dan total aset tidak disetahunkan. Saldo dan utang berbunga yang tidak terklasifikasi tidak diperkirakan. MoM/YoY membandingkan periode sebanding, tanpa menghitung pertumbuhan dari pembagi negatif/nol.
- ROI, margin kontribusi, BEP, CAC, LTV, WACC, NOPAT/ROIC, dan EVA hanya dihitung ketika parameter yang diperlukan diisi. Ini skenario per cakupan laporan, tidak disimpan ke jurnal. Biaya tetap diberi konteks; tag biaya tetap yang tersedia bukan dasar otomatis BEP bila klasifikasi biaya variabel belum lengkap. WACC tahunan dikonversi ke rentang laporan untuk EVA.
- Kelompok produk, kategori, pelanggan, cabang, jenis harga ecer/grosir dan segmen mempertahankan sumber jurnal asli. HPP SKU hanya dikaitkan jika lengkap terhadap jurnal. Koreksi/biaya tanpa bukti atribusi masuk residual yang jelas; laba kotor kelompok tidak dinyatakan sebagai laba bersih. Metadata kategori dan segmen mengikuti master kini, bukan rekonstruksi historis.
- Alokasi biaya operasional proporsional atas pendapatan/laba kotor adalah skenario lokal. Ditahan bila basis tidak lengkap atau negatif. Layanan dan unit yang tidak punya atribusi biaya tervalidasi tidak diberi margin palsu; pemilik bisa membuka unit terpisah melalui filter. Kanal penjualan selain ecer/grosir memerlukan tag asal transaksi yang konsisten.
- Target memakai Anggaran aktif (pendapatan dan biaya). Tidak ada nilai KPI buatan. Ekspor PDF/XLSX memakai penerbit asli; skenario diberi label, rincian segmen ekspor terbatas pada baris yang dimuat.

## Verifikasi
Jalankan `node --test tests/finance-performance.test.mjs`; uji SQL tersedia di `supabase/tests/finance_performance_balances.sql` dan `supabase/tests/finance_sales_profitability.sql`. Sebelum rilis, validasi jurnal bisnis aktif, total per dimensi, nilai pembanding, tautan transaksi, cabang terkunci, kondisi angka kosong, dan PDF/XLSX. Terapkan migrasi hanya setelah persetujuan rilis.
