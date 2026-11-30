// Dijalankan Vercel Cron setiap pagi (lihat vercel.json): pengingat jatuh tempo, email arahan pengguna baru,
// ringkasan mingguan (Senin) dan bulanan (tanggal 1), pembersihan file lampiran yang dihapus.
import { runReminders } from '@/lib/reminders';
import { runOnboarding } from '@/lib/onboarding';
import { runSummaries } from '@/lib/summaries';
import { runRetailAlerts } from '@/lib/retailAlerts';
import { runAutomations } from '@/lib/automation';
import { adminDb } from '@/lib/reminders';
import { dispatch } from '@/lib/notifServer';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function GET(req) {
  const secret = process.env.CRON_SECRET;
  if (secret && req.headers.get('authorization') !== `Bearer ${secret}`) return Response.json({ error: 'unauthorized' }, { status: 401 });
  const origin = process.env.APP_URL || new URL(req.url).origin;
  const safe = (p) => p.catch((e) => ({ ok: false, error: e.message }));
  const [reminders, onboarding, summaries, toko, otomatisasi] = await Promise.all([safe(runReminders({ origin })), safe(runOnboarding({ origin })), safe(runSummaries({ origin })), safe(runRetailAlerts({ origin })), safe(runAutomations({ origin }))]);
  // Pembukuan: posting jurnal dari transaksi kemarin (halaman Pembukuan juga memposting saat dibuka)
  let pembukuan = { ok: true, skipped: 'belum dikonfigurasi' };
  try { const sb = adminDb(); if (sb) { const r = await sb.rpc('acct_sync_all'); pembukuan = r.error ? { ok: false, error: r.error.message } : { ok: !(r.data?.gagal > 0), ...r.data }; } } catch (e) { pembukuan = { ok: false, error: e.message }; }
  // Rekap Bisnis: arsip otomatis periode yang baru selesai (minggu/bulan/kuartal/tahun) + versi koreksi bila data periode lama berubah.
  // Dijalankan SESUDAH posting jurnal agar arsip memakai jurnal terbaru.
  let rekap = { ok: true, skipped: 'belum dikonfigurasi' };
  try { const sb = adminDb(); if (sb) { const r = await sb.rpc('recap_auto_tick', { p_limit: 300 }); rekap = r.error ? { ok: false, error: r.error.message } : { ok: !(r.data?.gagal > 0), ...r.data }; } } catch (e) { rekap = { ok: false, error: e.message }; }
  // Manajemen Dana: alokasi laba bulan lalu untuk bisnis bermode otomatis (sesudah posting jurnal; tanpa jurnal/kas baru)
  let dana = { ok: true, skipped: 'belum dikonfigurasi' };
  try { const sb = adminDb(); if (sb) { const r = await sb.rpc('fund_auto_tick', { p_limit: 300 }); dana = r.error ? { ok: false, error: r.error.message } : { ok: !(r.data?.gagal > 0), ...r.data }; } } catch (e) { dana = { ok: false, error: e.message }; }
  // Portal bisnis (Pro): sembunyikan halaman bisnis yang tidak berhak lagi (turun paket); isi halaman tidak dihapus
  let portal = { ok: true, skipped: 'belum dikonfigurasi' };
  try { const sb = adminDb(); if (sb) { const r = await sb.rpc('portal_unpublish_lapsed'); portal = r.error ? { ok: false, error: r.error.message } : { ok: true, disembunyikan: r.data }; } } catch (e) { portal = { ok: false, error: e.message }; }
  // Adaptive Experience: evaluasi ulang rekomendasi fitur dari profil & data terbaru (tidak mengaktifkan apa pun)
  let pengalaman = { ok: true, skipped: 'belum dikonfigurasi' };
  try { const sb = adminDb(); if (sb) { const r = await sb.rpc('experience_tick'); pengalaman = r.error ? { ok: false, error: r.error.message } : { ok: true, ...r.data }; } } catch (e) { pengalaman = { ok: false, error: e.message }; }
  // Integrasi: riwayat kiriman webhook disimpan 60 hari (percobaan tautan salah 7 hari)
  let integrasi = { ok: true, skipped: 'belum dikonfigurasi' };
  try { const sb = adminDb(); if (sb) { const r = await sb.rpc('integ_logs_purge'); integrasi = r.error ? { ok: false, error: r.error.message } : { ok: true, dihapus: r.data }; } } catch (e) { integrasi = { ok: false, error: e.message }; }
  let pemakaian = { ok: true, skipped: 'belum dikonfigurasi' };
  try { const sb = adminDb(); if (sb) { const r = await sb.rpc('exp_usage_purge'); pemakaian = r.error ? { ok: false, error: r.error.message } : { ok: true, dihapus: r.data }; } } catch (e) { pemakaian = { ok: false, error: e.message }; }
  // Notifikasi: pengingat harian (tagihan jatuh tempo, pesanan terlambat), retensi, lalu kirim antrean push yang tertunda
  // (cadangan bila pg_net/pg_cron tidak tersedia; sekaligus mendaftarkan alamat aplikasi untuk pg_net)
  let notifikasi = { ok: true, skipped: 'belum dikonfigurasi' };
  try {
    const sb = adminDb();
    if (sb) {
      await sb.rpc('transaction_links_purge');
      const t = await sb.rpc('notif_daily_tick'); const p = await sb.rpc('notif_purge');
      const d = await dispatch({ origin, reason: 'cron', budgetMs: 20000 });
      notifikasi = { ok: !t.error && !p.error && d.ok !== false, harian: t.error ? t.error.message : t.data, retensi: p.error ? p.error.message : p.data, kirim: d };
    }
  } catch (e) { notifikasi = { ok: false, error: e.message }; }
  // Lampiran: hapus file yang sudah dihapus pengguna / unggahan yang tidak selesai dari penyimpanan
  let lampiran = { ok: true, skipped: 'belum dikonfigurasi' };
  try {
    const sb = adminDb();
    if (sb) {
      const { data: rows, error } = await sb.rpc('att_purge_list', { p_limit: 500 });
      if (error) throw error;
      if (rows?.length) { const r = await sb.storage.from('lampiran').remove(rows.map((x) => x.path)); if (r.error && !/not found/i.test(r.error.message)) throw r.error; await sb.rpc('att_purged', { p_ids: rows.map((x) => x.id) }); }
      lampiran = { ok: true, dibersihkan: rows?.length || 0 };
    }
  } catch (e) { lampiran = { ok: false, error: e.message }; }
  let lampiranPenawaran = { ok: true, skipped: 'belum dikonfigurasi' };
  try {
    const sb = adminDb();
    if (sb) {
      const { data: paths, error } = await sb.rpc('portal_quote_orphan_paths');
      if (error) throw error;
      if (paths?.length) {
        const { error: removal } = await sb.storage.from('portal-quote').remove(paths);
        if (removal) throw removal;
      }
      lampiranPenawaran = { ok: true, dibersihkan: paths?.length || 0 };
    }
  } catch (e) { lampiranPenawaran = { ok: false, error: e.message }; }
  // Lampiran chat pelanggan yang tersimpan tapi pesannya gagal dikirim (> 1 hari)
  let lampiranChat = { ok: true, skipped: 'belum dikonfigurasi' };
  try {
    const sb = adminDb();
    if (sb) {
      const { data: paths, error } = await sb.rpc('cx_orphan_paths');
      if (error) throw error;
      const list = (paths || []).map((x) => (typeof x === 'string' ? x : x?.cx_orphan_paths)).filter(Boolean);
      if (list.length) { const { error: removal } = await sb.storage.from('customer-chat').remove(list); if (removal) throw removal; }
      lampiranChat = { ok: true, dibersihkan: list.length };
    }
  } catch (e) { lampiranChat = { ok: false, error: e.message }; }
  // Media (foto publik): file lama setelah diganti/dihapus + unggahan yang tidak selesai
  let media = { ok: true, skipped: 'belum dikonfigurasi' };
  try {
    const sb = adminDb();
    if (sb) {
      const { data: rows, error } = await sb.rpc('media_purge_list', { p_limit: 1000 });
      if (error && !/media_purge_list/.test(error.message)) throw error;
      const paths = (rows || []).map((x) => x.path).filter(Boolean);
      if (paths.length) { const r = await sb.storage.from('media').remove(paths); if (r.error && !/not found/i.test(r.error.message)) throw r.error; await sb.rpc('media_purged', { p_paths: paths }); }
      media = { ok: true, dibersihkan: paths.length };
    }
  } catch (e) { media = { ok: false, error: e.message }; }
  const res = { ok: reminders.ok && onboarding.ok && summaries.ok && toko.ok && otomatisasi.ok && pembukuan.ok && rekap.ok && dana.ok && portal.ok && pengalaman.ok && integrasi.ok && pemakaian.ok && notifikasi.ok && lampiran.ok && lampiranPenawaran.ok && lampiranChat.ok && media.ok, reminders, onboarding, summaries, toko, otomatisasi, pembukuan, rekap, dana, portal, pengalaman, integrasi, pemakaian, notifikasi, lampiran, lampiranPenawaran, lampiranChat, media };
  console.log('[cron daily]', JSON.stringify(res));
  try { await adminDb()?.from('cron_runs').insert({ ok: res.ok, result: res }); } catch {} // untuk halaman Status sistem
  return Response.json(res, { status: res.ok ? 200 : 500 });
}
