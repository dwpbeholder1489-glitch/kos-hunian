# PRASARA Master Admin — Tahap 1

Baseline audit: main `328adf7`; pencocokan produksi dilakukan lewat metadata skema saja. Desain referensi bukan bukti integrasi. Tahap ini memperkuat sistem yang ada, bukan membuat aplikasi atau database baru.

| Area | Yang dipakai kembali | Celah / tahap berikutnya |
|---|---|---|
| Admin & akses | `app/admin/layout.jsx`, `admin_staff`, `app_admins`, `admin_can`, `admin_me`, MFA Supabase, `admin_log` | Akses pengelolaan staf khusus Owner; peran kustom dan approval tindakan lintas modul belum tersedia. MFA yang telah terdaftar tetap diwajibkan; kewajiban pendaftaran MFA butuh rollout terpisah. |
| Pelanggan & tenant | `/admin/pelanggan`, `kos`/keanggotaan, RLS, `support_access` | Jangan perluas default ke transaksi, persediaan rinci atau keuangan tenant. Pertahankan izin bantuan terbatas waktu dan dapat dicabut. Verifikasi policy dan RPC tiap domain sebelum rilis. |
| Registrasi | `app/masuk`, `reg_draft_*`, `smart_setup_create`, checklist dan email onboarding | Antrean khusus admin dan status aktivasi perlu integrasi, bukan pembuatan akun paralel. Uji ulang idempotensi setup. |
| Billing | `/admin/langganan`, `/admin/paket`, plan versions/terms, rekonsiliasi, `app/api/bayar/[provider]` | Verifikasi penyedia, duplikasi webhook dan harga pelanggan lama di staging; keberadaan handler bukan bukti provider siap. |
| Builder & modul | `app/(app)/builder`, `/admin/kategori`, `/admin/modul`, `biz_templates`, registry | `/admin/template` mengelola template komunikasi, bukan versi konfigurasi Builder. Versi, pratinjau dampak, dan pemulihan belum diverifikasi. |
| Support | `/admin/tiket`, `ticket_messages`, `support_access`, `/api/tickets/notify` | Eskalasi dan WhatsApp resmi belum selesai; tautan WhatsApp bukan integrasi pesan. |
| Monitoring | `/admin/sistem`, `/api/admin/status`, `admin_system`, catatan cron | Status konfigurasi bukan cek uptime, insiden, atau bukti backup bisa dipulihkan. |
| Analitik & komunikasi | `/admin/pertumbuhan`, `/admin/pengumuman`, `/api/admin/announce` | Validasi definisi MRR/churn, jadwal dan persetujuan pengumuman, serta status rilis sebelum mengaktifkan fitur baru. |

## Perubahan fondasi

- Pakai allowlist Owner `app_admins` yang sudah ada. Pengelolaan staf dicek pada RPC lewat `admin_can('staff.manage')`; role Super Admin biasa bukan Owner.
- Sesi MFA dan pemeriksaan izin sebelumnya tetap berlaku. Jangan membuat akun atau memberi peran secara otomatis.
- Pertahankan `admin_log` dan jalur audit resmi; tolak mutasi langsung dari peran aplikasi.
- Diagnostik bantuan tetap perlu izin pelanggan, tetap tercatat, dan tidak lagi mengembalikan saldo kas.
- Tidak ada tabel, perubahan data pelanggan, atau deployment produksi dalam tahap review ini.

## Gerbang tahap berikutnya

Uji akses di staging dengan akun Owner, Super Admin non-Owner, Support, dan pelanggan dari dua tenant. Pastikan Owner yang berwenang dapat mengelola staf sebelum rollout. Tahap 2 memprioritaskan konsolidasi navigasi dan antrean registrasi, tanpa membuka akses ke isi data bisnis. Perubahan harga, pengumuman massal, dan deployment produksi menunggu prosedur persetujuan. Tidak ada integrasi berbayar atau AI baru.
