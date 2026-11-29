-- Uji Manajemen Dana Bisnis (migrasi 20261129100000). Jalankan di database yang sudah memuat semua migrasi:
--   psql -X -A -d <db> -f supabase/tests/dana_bisnis.sql
-- Lulus = setiap kolom bernilai t, semua NOTICE diawali OK (tanpa GAGAL), tanpa ERROR.
\set ON_ERROR_STOP off
\set K 'f0d0f0d0-0000-0000-0000-00000000000a'
\set D 'f0d0f0d0-0000-0000-0000-00000000000d'
\set O 'f0d0f0d0-0000-0000-0000-000000000001'
\set X 'f0d0f0d0-0000-0000-0000-000000000003'
\set U 'f0d0f0d0-0000-0000-0000-000000000009'
insert into auth.users(id,email) values (:'O','dana-own@x.com'), (:'X','dana-kasir@x.com'), (:'U','dana-luar@x.com') on conflict do nothing;
insert into kos(id,name,owner_id,plan,paid_until,setup_status,business_type) values
  (:'K','Toko Dana',:'O','bisnis',(now() at time zone 'Asia/Jakarta')::date + 20,'active','retail'),
  (:'D','Toko Dana Dasar',:'O','dasar',(now() at time zone 'Asia/Jakarta')::date + 20,'active','retail') on conflict do nothing;
insert into kos_members(kos_id,user_id,role) values (:'K',:'O','pemilik'), (:'K',:'X','kasir'), (:'D',:'O','pemilik') on conflict do nothing;
select date_trunc('month', (now() at time zone 'Asia/Jakarta')::date - interval '1 month')::date as lm,
       date_trunc('month', (now() at time zone 'Asia/Jakarta')::date)::date as cm,
       (now() at time zone 'Asia/Jakarta')::date as today \gset
-- Bulan lalu: jual tunai 10 jt, biaya 1,5 jt → laba 8,5 jt. Bulan ini: jual 2 jt, biaya 500 rb → laba 1,5 jt. Kas = 10 jt.
insert into sales(kos_id,number,sale_date,subtotal,total,cost_total,pay_method,status) values
  (:'K','DS-1',:'lm'::date + 3,10000000,10000000,0,'tunai','selesai'), (:'K','DS-2',:'cm',2000000,2000000,0,'tunai','selesai');
insert into expenses(id,kos_id,date,amount,description) values
  ('f0d0f0d0-0000-0000-0000-0000000000e1',:'K',:'lm'::date + 4,1500000,'Sewa'), ('f0d0f0d0-0000-0000-0000-0000000000e2',:'K',:'cm',500000,'Listrik');
\o /dev/null
select set_config('request.jwt.claim.sub', :'O', false), set_config('request.jwt.claims', '{"sub":"f0d0f0d0-0000-0000-0000-000000000001","email":"dana-own@x.com"}', false);
\o

\echo == A. Ringkasan dari jurnal
select (fund_overview(:'K')->>'kas')::numeric = 10000000 a_kas,
       (fund_overview(:'K')->>'laba')::numeric = 1500000 a_laba_bulan_ini,
       (fund_overview(:'K')->>'laba_bulan_lalu')::numeric = 8500000 a_laba_bulan_lalu,
       (fund_overview(:'K')->>'belum_dialokasikan')::numeric = 10000000 a_belum_dialokasikan,
       (fund_overview(:'K')->>'fitur')::boolean a_fitur_bisnis,
       (fund_overview(:'D')->>'fitur')::boolean = false a_dasar_tanpa_fitur,
       (fund_overview(:'D')->'aman') is not null a_dasar_tetap_ringkasan;
do $$ begin perform fund_pots_seed('f0d0f0d0-0000-0000-0000-00000000000d'); raise notice 'GAGAL a: paket Dasar bisa membuat pos';
exception when others then raise notice 'OK a: paket Dasar ditolak (%)', left(sqlerrm, 40); end $$;

\echo == B. Pos bawaan & aturan
select (fund_pots_seed(:'K')->>'dibuat')::int = 7 b_pos_bawaan;
select count(*) = 7 b_tujuh_pos, bool_and(not protected) filter (where role in ('modal_kerja','pengembangan')) b_tak_terproteksi,
       bool_and(protected) filter (where role in ('darurat','kewajiban')) b_darurat_terproteksi from fund_pots where kos_id = :'K';
do $$ begin perform fund_pots_seed('f0d0f0d0-0000-0000-0000-00000000000a'); raise notice 'GAGAL b: pos bawaan dobel';
exception when others then raise notice 'OK b: pos bawaan tidak dobel'; end $$;
select id as p_mk from fund_pots where kos_id = :'K' and role = 'modal_kerja' \gset
select id as p_op from fund_pots where kos_id = :'K' and role = 'operasional' \gset
select id as p_dd from fund_pots where kos_id = :'K' and role = 'darurat' \gset
select id as p_pg from fund_pots where kos_id = :'K' and role = 'pengembangan' \gset
select id as p_iv from fund_pots where kos_id = :'K' and role = 'investasi' \gset
select id as p_pm from fund_pots where kos_id = :'K' and role = 'pemilik' \gset
do $$ begin perform fund_rules_save('f0d0f0d0-0000-0000-0000-00000000000a', 'manual',
   (select jsonb_agg(jsonb_build_object('pot_id', id, 'pct', 30)) from fund_pots where kos_id = 'f0d0f0d0-0000-0000-0000-00000000000a' and role in ('modal_kerja','operasional','darurat','pengembangan')), null);
  raise notice 'GAGAL b: aturan 120%% diterima';
exception when others then raise notice 'OK b: aturan >100%% ditolak'; end $$;
select (fund_rules_save(:'K', 'manual', jsonb_build_array(
   jsonb_build_object('pot_id', :'p_mk', 'pct', 40), jsonb_build_object('pot_id', :'p_op', 'pct', 25), jsonb_build_object('pot_id', :'p_dd', 'pct', 15),
   jsonb_build_object('pot_id', :'p_pg', 'pct', 10), jsonb_build_object('pot_id', :'p_pm', 'pct', 10)), null)->>'total_pct')::numeric = 100 b_aturan_100;
select count(*) >= 2 b_riwayat_konfigurasi from config_history where kos_id = :'K' and action in ('buat_pos_dana','ubah_aturan_dana');

\echo == C. Alokasi laba tidak membuat jurnal/kas ganda
select count(*) as n_lines from acct_lines where kos_id = :'K' \gset
select count(*) as n_cash from cash_entries where kos_id = :'K' \gset
select (fund_alloc_preview(:'K', :'lm')->>'total')::numeric = 8500000 c_usulan_total,
       (fund_alloc_preview(:'K', :'lm')->>'capped')::boolean = false c_tidak_dipotong;
do $$ begin perform fund_alloc_run('f0d0f0d0-0000-0000-0000-00000000000a', date_trunc('month', (now() at time zone 'Asia/Jakarta')::date)::date);
  raise notice 'GAGAL c: bulan berjalan bisa dialokasikan';
exception when others then raise notice 'OK c: bulan berjalan ditolak'; end $$;
select (fund_alloc_run(:'K', :'lm')->>'total')::numeric = 8500000 c_alokasi;
do $$ begin perform fund_alloc_run('f0d0f0d0-0000-0000-0000-00000000000a', date_trunc('month', (now() at time zone 'Asia/Jakarta')::date - interval '1 month')::date);
  raise notice 'GAGAL c: alokasi bulan sama dobel';
exception when others then raise notice 'OK c: alokasi dobel ditolak'; end $$;
select fund_pot_balance(:'K', :'p_mk') = 3400000 c_modal_kerja_40, fund_pot_balance(:'K', :'p_op') = 2125000 c_operasional_25,
       fund_pot_balance(:'K', :'p_dd') = 1275000 c_darurat_15, fund_pot_balance(:'K', :'p_iv') = 0 c_investasi_0;
select (fund_overview(:'K')->>'kas')::numeric = 10000000 c_kas_tetap, (fund_overview(:'K')->>'belum_dialokasikan')::numeric = 1500000 c_sisa_belum,
       (fund_overview(:'K')->>'total_pos')::numeric = 8500000 c_total_pos;
select count(*) = :n_lines c_tanpa_jurnal_baru from acct_lines where kos_id = :'K';
select count(*) = :n_cash c_tanpa_kas_baru from cash_entries where kos_id = :'K';
select (fund_overview(:'K')->>'laba_bulan_lalu')::numeric = 8500000 c_laba_tidak_berubah;

\echo == D. Transfer, isi, lepas
select fund_move(:'K', jsonb_build_object('kind','transfer','from_pot',:'p_mk','to_pot',:'p_iv','amount',2000000)) is not null d_transfer;
select fund_pot_balance(:'K', :'p_mk') = 1400000 d_asal_berkurang, fund_pot_balance(:'K', :'p_iv') = 2000000 d_tujuan_bertambah,
       (fund_overview(:'K')->>'total_pos')::numeric = 8500000 d_total_tetap;
do $$ begin perform fund_move('f0d0f0d0-0000-0000-0000-00000000000a', jsonb_build_object('kind','transfer',
   'from_pot',(select id from fund_pots where kos_id='f0d0f0d0-0000-0000-0000-00000000000a' and role='pengembangan'),
   'to_pot',(select id from fund_pots where kos_id='f0d0f0d0-0000-0000-0000-00000000000a' and role='investasi'),'amount',1000000));
  raise notice 'GAGAL d: transfer melebihi saldo pos diterima';
exception when others then raise notice 'OK d: transfer melebihi saldo ditolak (%)', left(sqlerrm, 40); end $$;
do $$ begin perform fund_move('f0d0f0d0-0000-0000-0000-00000000000a', jsonb_build_object('kind','transfer',
   'from_pot',(select id from fund_pots where kos_id='f0d0f0d0-0000-0000-0000-00000000000a' and role='darurat'),
   'to_pot',(select id from fund_pots where kos_id='f0d0f0d0-0000-0000-0000-00000000000a' and role='investasi'),'amount',100000));
  raise notice 'GAGAL d: pos terproteksi tanpa alasan';
exception when others then raise notice 'OK d: pos terproteksi wajib alasan'; end $$;
select fund_move(:'K', jsonb_build_object('kind','transfer','from_pot',:'p_dd','to_pot',:'p_iv','amount',100000,'note','Perlu beli rak'))->'flags' ? 'pos_terproteksi' d_proteksi_ditandai;
do $$ begin perform fund_move('f0d0f0d0-0000-0000-0000-00000000000a', jsonb_build_object('kind','isi',
   'to_pot',(select id from fund_pots where kos_id='f0d0f0d0-0000-0000-0000-00000000000a' and role='pengembangan'),'amount',1500001));
  raise notice 'GAGAL d: isi melebihi kas belum dialokasikan';
exception when others then raise notice 'OK d: isi dibatasi kas belum dialokasikan'; end $$;
select fund_move(:'K', jsonb_build_object('kind','isi','to_pot',:'p_pg','amount',1000000)) is not null d_isi;
select fund_move(:'K', jsonb_build_object('kind','lepas','from_pot',:'p_pg','amount',300000)) is not null d_lepas;
select fund_pot_balance(:'K', :'p_pg') = 1550000 d_pengembangan, (fund_overview(:'K')->>'belum_dialokasikan')::numeric = 800000 d_belum;
select count(*) = :n_lines d_tanpa_jurnal_baru from acct_lines where kos_id = :'K';

\echo == E. Pemakaian = tanda pada transaksi lama
select (fund_use(:'K', 'expense', 'f0d0f0d0-0000-0000-0000-0000000000e2', :'p_op', null)->>'balance_after')::numeric = 1625000 e_pakai_operasional;
select fund_pot_balance(:'K', :'p_op') = 1625000 e_saldo_turun, (fund_overview(:'K')->>'kas')::numeric = 10000000 e_kas_tidak_dobel;
do $$ begin perform fund_use('f0d0f0d0-0000-0000-0000-00000000000a', 'expense', 'f0d0f0d0-0000-0000-0000-0000000000e2',
   (select id from fund_pots where kos_id='f0d0f0d0-0000-0000-0000-00000000000a' and role='modal_kerja'), 1);
  raise notice 'GAGAL e: tanda melebihi nilai transaksi';
exception when others then raise notice 'OK e: tanda dibatasi nilai transaksi'; end $$;
select (fund_use(:'K', 'expense', 'f0d0f0d0-0000-0000-0000-0000000000e1', :'p_pg', null)->'flags') ? 'melebihi_saldo' = false e_cukup;
select jsonb_array_length(fund_outflows(:'K', :'lm', :'today', true)) = 0 e_semua_ditandai;
select (fund_outflows(:'K', :'lm', :'today')->0->>'tagged')::numeric > 0 e_daftar_keluar;
-- Sumber dihapus → tanda tidak lagi mengurangi saldo pos
delete from expenses where id = 'f0d0f0d0-0000-0000-0000-0000000000e2';
select fund_pot_balance(:'K', :'p_op') = 2125000 e_sumber_hapus_saldo_pulih;
select (fund_history(:'K', :'lm', :'today')::text like '%"src_ok": false%') e_riwayat_tandai_hilang;
select (fund_suggest(:'K', 'operasional', 100000)->>'pot_id')::uuid = :'p_op' e_saran_sesuai_peran;
select (fund_suggest(:'K', 'operasional', 50000000)->>'alasan') = 'sesuai_peran' e_saran_tetap_bila_tak_ada_cukup;

\echo == F. Kas Bebas & Keuntungan Aman Dibagikan
select fund_overview(:'K')->'aman' as aman \gset
select (:'aman'::jsonb->>'kas_bebas')::numeric = (:'aman'::jsonb->>'kas')::numeric - (:'aman'::jsonb->>'modal_kerja')::numeric - (:'aman'::jsonb->>'operasional')::numeric
         - (:'aman'::jsonb->>'kewajiban')::numeric - (:'aman'::jsonb->>'terproteksi')::numeric - (:'aman'::jsonb->>'min_cash')::numeric f_rumus_kas_bebas,
       (:'aman'::jsonb->>'aman')::numeric = greatest(least((:'aman'::jsonb->>'kas_bebas')::numeric, (:'aman'::jsonb->>'laba_tersedia')::numeric), 0) f_rumus_aman,
       (:'aman'::jsonb->>'laba_tersedia')::numeric = 10500000 f_laba_tersedia,
       (:'aman'::jsonb->>'modal_kerja')::numeric = 1400000 f_modal_kerja_dari_pos,
       (:'aman'::jsonb->>'kewajiban')::numeric = fund_pot_balance(:'K', (select id from fund_pots where kos_id = :'K' and role = 'kewajiban')) f_kewajiban,
       (:'aman'::jsonb->>'terproteksi')::numeric = 1175000 f_darurat_terproteksi;
select fund_rules_save(:'K', 'manual', (select lines from fund_config where kos_id = :'K'), 500000) is not null f_min_kas;
select ((fund_overview(:'K')->'aman'->>'kas_bebas')::numeric = (:'aman'::jsonb->>'kas_bebas')::numeric - 500000) f_min_kas_mengurangi;
select jsonb_array_length(fund_config_history(:'K')) >= 2 f_riwayat_aturan_ada,
       (select bool_and(coalesce(x->>'summary', '') <> '') from jsonb_array_elements(fund_config_history(:'K')) x) f_riwayat_aturan_ringkas;

\echo == G. Pengambilan pemilik
select (fund_overview(:'K')->'aman'->>'aman')::numeric as aman_now \gset
do $$ begin perform fund_owner_draw('f0d0f0d0-0000-0000-0000-00000000000a', jsonb_build_object('amount', 99000000));
  raise notice 'GAGAL g: prive di atas batas aman tanpa alasan';
exception when others then raise notice 'OK g: prive di atas batas aman wajib alasan'; end $$;
select fund_owner_draw(:'K', jsonb_build_object('amount', 1000000, 'pot_id', :'p_pm'))->'flags' as g_flags \gset
select not (:'g_flags'::jsonb ? 'di_atas_batas_aman') g_prive_aman, :'g_flags'::jsonb ? 'melebihi_saldo' g_melebihi_saldo_pos_ditandai;
select count(*) = 1 g_prive_tercatat_di_kas from cash_entries where kos_id = :'K' and kind = 'prive' and amount = 1000000;
select (fund_overview(:'K')->>'kas')::numeric = 9500000 g_kas_turun_lewat_jurnal;
select fund_pot_balance(:'K', :'p_pm') = -150000 g_pos_pemilik_minus_ditandai;
select (fund_owner_draw(:'K', jsonb_build_object('amount', 9000000, 'note', 'Biaya sekolah'))->'flags') ? 'di_atas_batas_aman' g_di_atas_batas_tercatat;
select count(*) = 1 g_log_di_atas_batas from config_history where kos_id = :'K' and action = 'prive_di_atas_batas';
select jsonb_array_length(fund_owner_draws(:'K', :'lm', :'today')->'rows') = 2 g_daftar_prive;

\echo == H. Batal alokasi & pemotongan bila laba belum menjadi kas
do $$ begin perform fund_alloc_void('f0d0f0d0-0000-0000-0000-00000000000a', (select id from fund_runs where kos_id = 'f0d0f0d0-0000-0000-0000-00000000000a' and status = 'aktif'), 'Salah persen');
  raise notice 'GAGAL h: batal alokasi yang dananya sudah dipindah';
exception when others then raise notice 'OK h: batal alokasi ditolak bila dana sudah dipindah/dipakai'; end $$;
-- Bisnis C: laba bulan lalu 5 jt tetapi hanya 1 jt yang tunai (4 jt kasbon) → alokasi dipotong ke 1 jt.
\set C 'f0d0f0d0-0000-0000-0000-00000000000c'
insert into kos(id,name,owner_id,plan,paid_until,setup_status,business_type) values (:'C','Toko Kasbon',:'O','bisnis',:'today'::date + 20,'active','retail') on conflict do nothing;
insert into kos_members(kos_id,user_id,role) values (:'C',:'O','pemilik') on conflict do nothing;
insert into contacts(id,kos_id,name,kind) values ('f0d0f0d0-0000-0000-0000-0000000000c9',:'C','Pak Budi','pelanggan') on conflict do nothing;
insert into sales(kos_id,number,sale_date,subtotal,total,cost_total,pay_method,pay_split,contact_id,status) values
  (:'C','DC-1',:'lm'::date + 2,5000000,5000000,0,'campuran','{"tunai":1000000,"kasbon":4000000}',
   'f0d0f0d0-0000-0000-0000-0000000000c9','selesai');
select (fund_pots_seed(:'C')->>'dibuat')::int = 7 h_c_pos;
select fund_rules_save(:'C', 'manual', jsonb_build_array(jsonb_build_object('pot_id', (select id from fund_pots where kos_id = :'C' and role = 'modal_kerja'), 'pct', 60),
   jsonb_build_object('pot_id', (select id from fund_pots where kos_id = :'C' and role = 'pemilik'), 'pct', 40)), null) is not null h_c_aturan;
select (fund_alloc_preview(:'C', :'lm')->>'profit')::numeric = 5000000 h_c_laba, (fund_alloc_preview(:'C', :'lm')->>'available')::numeric = 1000000 h_c_kas;
select fund_alloc_run(:'C', :'lm') as run_c \gset
select (:'run_c'::jsonb->>'capped')::boolean h_dipotong, (:'run_c'::jsonb->>'total')::numeric = 1000000 h_total_dibatasi_kas,
       (fund_overview(:'C')->>'belum_dialokasikan')::numeric = 0 h_tidak_melebihi_kas,
       (fund_overview(:'C')->'aman'->>'aman')::numeric <= 1000000 h_aman_dibatasi_kas;
select (fund_alloc_void(:'C', (:'run_c'::jsonb->>'id')::uuid, 'Ulang')->>'ok')::boolean h_batal;
select (select count(*) = 0 from fund_moves where kos_id = :'C' and kind = 'alokasi' and voided_at is null) h_gerak_ikut_batal;
do $$ begin perform fund_pot_archive('f0d0f0d0-0000-0000-0000-00000000000a', (select id from fund_pots where kos_id='f0d0f0d0-0000-0000-0000-00000000000a' and role='modal_kerja'));
  raise notice 'GAGAL h: arsip pos bersaldo';
exception when others then raise notice 'OK h: pos bersaldo tidak bisa diarsip'; end $$;
select (fund_pot_save(:'K', jsonb_build_object('name','Renovasi Toko','role','pengembangan','target_amount',10000000))->>'id') is not null h_pos_target;
select fund_pot_archive(:'K', (select id from fund_pots where kos_id = :'K' and name = 'Renovasi Toko')) is not null h_arsip_kosong;

\echo == I. Akses
\o /dev/null
select set_config('request.jwt.claim.sub', :'X', false), set_config('request.jwt.claims', '{"sub":"f0d0f0d0-0000-0000-0000-000000000003","email":"dana-kasir@x.com"}', false);
\o
do $$ begin perform fund_overview('f0d0f0d0-0000-0000-0000-00000000000a'); raise notice 'GAGAL i: kasir bisa melihat dana';
exception when others then raise notice 'OK i: kasir ditolak'; end $$;
\o /dev/null
select set_config('request.jwt.claim.sub', :'U', false), set_config('request.jwt.claims', '{"sub":"f0d0f0d0-0000-0000-0000-000000000009","email":"dana-luar@x.com"}', false);
\o
do $$ begin perform fund_use('f0d0f0d0-0000-0000-0000-00000000000a', 'expense', 'f0d0f0d0-0000-0000-0000-0000000000e1',
   (select id from fund_pots where kos_id='f0d0f0d0-0000-0000-0000-00000000000a' and role='modal_kerja'), 1); raise notice 'GAGAL i: orang luar bisa menandai';
exception when others then raise notice 'OK i: orang luar ditolak'; end $$;
set role authenticated;
do $$ begin perform count(*) from fund_moves; raise notice 'GAGAL i: tabel fund_moves terbaca langsung';
exception when insufficient_privilege then raise notice 'OK i: tabel tidak bisa dibaca langsung'; end $$;
reset role;

\echo == J. Otomatis (cron) & paket turun
\o /dev/null
select set_config('request.jwt.claim.sub', '', false), set_config('request.jwt.claims', '', false);
\o
select (fund_auto_tick()->>'gagal')::int = 0 j_tick_aman;
update kos set plan = 'dasar' where id = :'K';
\o /dev/null
select set_config('request.jwt.claim.sub', :'O', false), set_config('request.jwt.claims', '{"sub":"f0d0f0d0-0000-0000-0000-000000000001","email":"dana-own@x.com"}', false);
\o
select jsonb_array_length(fund_overview(:'K')->'pots') = 7 j_paket_turun_pos_tetap_terbaca;
select fund_move(:'K', jsonb_build_object('kind','lepas','from_pot',:'p_mk','amount',1)) is not null j_lepas_tetap_boleh;
do $$ begin perform fund_pot_save('f0d0f0d0-0000-0000-0000-00000000000a', jsonb_build_object('name','Baru')); raise notice 'GAGAL j: paket turun bisa buat pos';
exception when others then raise notice 'OK j: paket turun tidak bisa buat pos'; end $$;
update kos set plan = 'bisnis' where id = :'K';
