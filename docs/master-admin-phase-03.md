# Master Admin — Tahap 3: Pendapatan dan Penagihan

Menu Pendapatan Langganan memperluas sistem billing yang sudah ada. Tagihan, tarif, masa aktif, verifikasi manual, webhook, dan rekonsiliasi tetap pada alurnya. Tidak ada tabel atau penyedia pembayaran baru.

- Penerimaan: satu transaksi berstatus paid per tagihan disetujui, tanggal bayar di periode WIB, nominal tepat, bisnis sama, dan IDR. Status refunded/terbuka tidak dihitung. Apabila ada lebih dari satu transaksi paid, kasus dikeluarkan untuk pemeriksaan, bukan dihitung dua kali.
- Perlu pemeriksaan: jumlah tagihan dengan transaksi paid di periode tetapi tidak memenuhi kriteria. Antrean rekonsiliasi yang ada tetap merupakan jalur tindakan, bukan angka yang identik dengan metrik ini.
- Tagihan terbuka dan lewat jatuh tempo: snapshot semua periode; overdue adalah bagian dari terbuka. Tidak menambah angka penerimaan.
- Ringkasan per paket memakai label paket saat ini dengan nominal pembayaran yang tercatat saat transaksi, bukan harga terbaru.
- Akses: Finance dan izin melihat pembayaran di backend. Data yang dikembalikan agregat tanpa email pembayar, catatan pelanggan, transaksi bisnis atau saldo kas tenant.
- Ini rekap pembayaran langganan dari sistem, bukan saldo bank, laba, atau pendapatan akrual/MRR. Pembayaran nyata dari penyedia baru belum diuji dan tidak diaktifkan.
