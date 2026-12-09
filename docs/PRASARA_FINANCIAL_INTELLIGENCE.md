# PRASARA Finance · Modul 8: Financial Intelligence

Rute `/finance?m=intelligence` menampung sembilan tampilan. Layout ponsel mengikuti contoh: menu 3×3, ringkasan eksekutif, grafik, kartu temuan dan tindakan. Header, navigasi bawah, tema hijau, dan pemilih bisnis Finance dipakai ulang.

## Bukti dan batas hitungan
- Deskriptif membaca jurnal terposting; diagnosis memeriksa pembanding kalender setara, HPP, selisih margin dan beban, serta rekonsiliasi faktor perubahan laba. Statistik mengabaikan bulan parsial; anomali menggunakan median/MAD, korelasi menggunakan perubahan bulanan dan **tidak membuktikan sebab-akibat**.
- Forecast dan skenario berasal dari Budgeting & Forecasting, bukan mesin baru. Angka aktual, proyeksi dan simulasi dibedakan. Jika riwayat tidak mencukupi, proyeksi ditahan.
- Rekomendasi tidak membuat perubahan transaksi. Dampak yang tampil adalah jumlah historis atau hasil model yang sudah dibedakan, bukan penghematan atau kenaikan laba yang dijanjikan. Produk/kelompok hanya dinilai jika atribusi dan HPP memenuhi syarat.
- Benchmark mencakup periode setara dan pemilihan cabang sesuai akses. Unit bisnis yang memiliki pembukuan berbeda dianalisis lewat pemilih bisnis; tidak mencampur definisi atau jurnal bisnis yang berbeda. Tidak memakai standar industri tanpa sumber yang tervalidasi.
- Peta Kinerja memiliki empat perspektif. Indikator yang tidak punya sumber/target yang terhubung ditandai belum tersedia, termasuk hasil pelatihan tim. Skor internal memakai Financial Health & Risk, bukan penilaian resmi.
- Ekspor eksekutif PDF/XLSX memakai periode harian, mingguan, bulanan, kuartalan, tahunan, atau rentang khusus; tidak ada pengiriman laporan terjadwal.

## Tindak lanjut dan alert
- Pembuatan tugas eksplisit membutuhkan indikator yang dapat diverifikasi, tujuan, PIC berhak, dan tenggat. Nilai dasar dan hasil setelah tindakan dihitung dari sumber yang sama. Periode evaluasi harus berdurasi setara, sesudah periode dasar, dan tidak berada di masa depan. Selisih tidak dianggap bukti bahwa tindakan menyebabkannya.
- Rapikan ambang temuan saat laporan dibuka di Alert → Ambang; tersimpan per akun/perangkat, bisnis, cabang. Pemantauan mingguan terpisah, **opt-in** dan tersimpan di server. Memeriksa dua minggu lengkap terakhir untuk HPP kosong, margin kotor menurun, porsi OPEX naik, dan pendapatan menurun. Rasio lancar tidak diawasi oleh jadwal ini.
- Jadwal pg_cron menulis ke Pusat Notifikasi asli, menghormati preferensi notifikasi Keuangan, status bisnis, izin aktif, dan batas cabang. Satu temuan per aturan/minggu/cakupan. Pengingat PIC untuk tugas jatuh tempo disimpan maksimal sekali per tugas. Tidak mengirim email, push, atau WhatsApp. Jika penjadwal tidak ada, temuan saat membuka laporan tetap tersedia.
- Tidak mengubah jurnal, posting, pembelian, kas, piutang, atau pembayaran. Fungsi cron tidak dapat dipanggil pengguna.

## Uji
- `node --test tests/finance-{intelligence,workspace,budgeting,performance,risk}.test.mjs`
- `PGLITE_ENTRY=/path/to/pglite/dist/index.js node tests/finance-insight-followups.test.mjs` untuk ACL, baseline/evaluasi, pengingat, opt-in mingguan, deduplikasi, dan aturan data kosong. Dataset fixture terpisah dari produksi.
- `npm run build`
