-- Uji Pusat Tindak Lanjut (migrasi 20261205120000). Database baru (semua migrasi + stub Supabase).
-- Lulus = setiap kolom pernyataan bernilai t, tanpa ERROR. Periksa dengan psql -A (kolom 'f' terlihat jelas).
\set ON_ERROR_STOP on
insert into auth.users(id,email,raw_user_meta_data) values
  ('7d000000-0000-0000-0000-000000000001','pemilik-tl@x.com','{"name":"Dewo"}'), ('7d000000-0000-0000-0000-000000000002','kasir-tl@x.com','{}'),
  ('7d000000-0000-0000-0000-000000000003','gudang-tl@x.com','{}'), ('7d000000-0000-0000-0000-000000000004','luar-tl@x.com','{}'),
  ('7d000000-0000-0000-0000-000000000005','pemilik-kos-tl@x.com','{}') on conflict do nothing;
insert into kos(id,name,owner_id,plan,paid_until,setup_status,business_type) values
  ('7d000000-0000-0000-0000-00000000000a','Toko Tindak Lanjut','7d000000-0000-0000-0000-000000000001','bisnis',(now() at time zone 'Asia/Jakarta')::date + 20,'active','retail'),
  ('7d000000-0000-0000-0000-00000000000b','Toko Lain','7d000000-0000-0000-0000-000000000004','bisnis',(now() at time zone 'Asia/Jakarta')::date + 20,'active','retail'),
  ('7d000000-0000-0000-0000-00000000000c','Kos Tindak Lanjut','7d000000-0000-0000-0000-000000000005','bisnis',(now() at time zone 'Asia/Jakarta')::date + 20,'active','properti');
insert into kos_members(kos_id,user_id,role) values
  ('7d000000-0000-0000-0000-00000000000a','7d000000-0000-0000-0000-000000000001','pemilik'),
  ('7d000000-0000-0000-0000-00000000000a','7d000000-0000-0000-0000-000000000002','kasir'),
  ('7d000000-0000-0000-0000-00000000000a','7d000000-0000-0000-0000-000000000003','gudang'),
  ('7d000000-0000-0000-0000-00000000000b','7d000000-0000-0000-0000-000000000004','pemilik'),
  ('7d000000-0000-0000-0000-00000000000c','7d000000-0000-0000-0000-000000000005','pemilik');
\set K '7d000000-0000-0000-0000-00000000000a'
\set KK '7d000000-0000-0000-0000-00000000000c'
\set KO '7d000000-0000-0000-0000-000000000001'
\set KS '7d000000-0000-0000-0000-000000000002'
\set KG '7d000000-0000-0000-0000-000000000003'
\set KL '7d000000-0000-0000-0000-000000000004'
\set KP '7d000000-0000-0000-0000-000000000005'
create or replace function pg_temp.sebagai(u text) returns void language sql as $$
  select set_config('request.jwt.claim.sub', u, false), set_config('request.jwt.claims', json_build_object('sub', u)::text, false); select null::void $$;
create or replace function pg_temp.gagal(q text) returns text language plpgsql as $$
begin execute q; return 'TIDAK_DITOLAK'; exception when others then return sqlerrm; end $$;
create or replace function pg_temp.f(j jsonb, c text) returns jsonb language sql as $$ select x from jsonb_array_elements(j->'items') x where x->>'code' = c $$;

set role authenticated;
select pg_temp.sebagai(:'KO');
-- Indomie: stok 12, min 50 (menipis). Susu: stok 0, min 40 (habis). Teh: harga 1.000 < modal 2.000. Air: punya barcode, min 0.
select product_save(:'K', null, 'Indomie Goreng', 'pcs', 2800, 50, '[{"name":"pcs","price_retail":3500},{"name":"Dus","content_qty":40,"content_unit":"pcs","price_retail":120000}]', 12, null) as mie \gset
select product_save(:'K', null, 'Susu UHT', 'pcs', 5000, 40, '[{"name":"pcs","price_retail":6500}]', 0, null) as susu \gset
select product_save(:'K', null, 'Teh Gelas', 'pcs', 2000, 0, '[{"name":"pcs","price_retail":1000}]', 10, null) as teh \gset
select product_save(:'K', null, 'Air Mineral', 'pcs', 2000, 0, '[{"name":"pcs","price_retail":3000,"barcode":"8990000000017"}]', 30, null) as air \gset
select contact_save(:'K', null, 'pelanggan', 'Bu Sari', '0812') as sari \gset
select contact_save(:'K', null, 'supplier', 'PT Maju Sejahtera', '0813') as sup \gset
-- Kasbon jatuh tempo 2 hari lagi (≤ 3 hari = terdeteksi)
select sale_create(gen_random_uuid(), :'K', 'ecer', jsonb_build_array(jsonb_build_object('product_id', :'air', 'unit', 'pcs', 'qty', 5)), 0, 'kasbon', null, :'sari',
  (now() at time zone 'Asia/Jakarta')::date + 2) is not null as siap_kasbon;

\echo == A0. Menandai temuan sebelum daftar dibuka tetap mencatat 'muncul' lebih dulu
select followup_set(:'K', 'tanpa_barcode', 'proses') is not null as a0_set;
reset role;
select (select array_agg(event order by id) from followup_log where kos_id = :'K' and code = 'tanpa_barcode') = array['muncul', 'proses'] as a0_muncul_dulu,
       (select count(*) from followup_log where kos_id = :'K' and event = 'muncul') = 4 as a0_semua_tercatat;
set role authenticated;
select pg_temp.sebagai(:'KO');
select followup_set(:'K', 'tanpa_barcode', 'baru') is not null as a0_kembali;

\echo == A. Pemilik: temuan terdeteksi dengan prioritas, alasan & status baru
select followup_list(:'K') as l \gset
select pg_temp.f(:'l', 'stok_menipis')->>'priority' = 'tinggi' as a_menipis_tinggi,
       (pg_temp.f(:'l', 'stok_menipis')->>'count')::int = 2 as a_menipis_dua,
       (pg_temp.f(:'l', 'stok_menipis')->'summary'->>'habis')::int = 1 as a_habis_satu,
       pg_temp.f(:'l', 'stok_menipis')->>'status' = 'baru' as a_status_baru,
       (pg_temp.f(:'l', 'harga_bawah_modal')->>'count')::int = 1 as a_bawah_modal,
       (pg_temp.f(:'l', 'harga_bawah_modal')->'items'->0->>'modal')::numeric = 2000 as a_modal,
       (pg_temp.f(:'l', 'tanpa_barcode')->>'count')::int = 3 and pg_temp.f(:'l', 'tanpa_barcode')->>'priority' = 'rendah' as a_tanpa_barcode,
       pg_temp.f(:'l', 'piutang_jatuh_tempo')->>'priority' = 'sedang' and (pg_temp.f(:'l', 'piutang_jatuh_tempo')->'summary'->>'total')::numeric = 15000 as a_piutang,
       pg_temp.f(:'l', 'utang_jatuh_tempo') is null as a_tanpa_utang,
       (:'l'::jsonb->>'open')::int = 4 as a_open_empat,
       :'l'::jsonb->'sync_error' = 'null'::jsonb as a_sync_ok,
       pg_temp.f(:'l', 'stok_menipis')->'keys' is null as a_kunci_tidak_dikirim,
       jsonb_array_length(pg_temp.f(:'l', 'tanpa_barcode')->'items') <= 5 as a_daftar_ringkas;
reset role;
select (select count(*) from followup_log where kos_id = :'K' and event = 'muncul') = 4 as a_log_muncul,
       (select count(*) from followup_states where kos_id = :'K') = 4 as a_state;
set role authenticated;
select pg_temp.sebagai(:'KO');
select followup_get(:'K', 'stok_menipis') as g \gset
select jsonb_array_length(:'g'::jsonb->'item'->'items') = 2 and :'g'::jsonb->'state'->>'status' = 'baru'
       and :'g'::jsonb->'log'->0->>'event' = 'muncul' as a_detail;
-- kedua kalinya: tidak ada log ganda
select followup_list(:'K') is not null as a_ulang;
reset role;
-- 4 muncul + 2 kejadian dari A0 (proses, dibuka)
select (select count(*) from followup_log where kos_id = :'K') = 6 as a_tanpa_log_ganda;

\echo == B. Hak akses per area
set role authenticated;
select pg_temp.sebagai(:'KS');
select followup_list(:'K') as ls \gset
select jsonb_array_length(:'ls'::jsonb->'items') = 0 as b_kasir_tidak_melihat_stok_uang,
       pg_temp.gagal($$select followup_get('$$ || :'K' || $$', 'stok_menipis')$$) like 'Tidak punya akses%' as b_kasir_get_ditolak,
       pg_temp.gagal($$select followup_set('$$ || :'K' || $$', 'piutang_jatuh_tempo', 'proses')$$) like 'Tidak punya akses%' as b_kasir_set_ditolak;
select pg_temp.sebagai(:'KG');
select followup_list(:'K') as lg \gset
select pg_temp.f(:'lg', 'stok_menipis') is not null and pg_temp.f(:'lg', 'tanpa_barcode') is not null as b_gudang_stok,
       pg_temp.f(:'lg', 'piutang_jatuh_tempo') is null as b_gudang_tanpa_piutang,
       (select count(*) from jsonb_array_elements(followup_history(:'K')->'log') x where x->>'code' = 'piutang_jatuh_tempo') = 0 as b_riwayat_tersaring;
select pg_temp.sebagai(:'KL');
select pg_temp.gagal($$select followup_list('$$ || :'K' || $$')$$) like 'Tidak punya akses%' as b_luar_list,
       pg_temp.gagal($$select followup_history('$$ || :'K' || $$')$$) like 'Tidak punya akses%' as b_luar_riwayat,
       pg_temp.gagal($$select followup_set('$$ || :'K' || $$', 'stok_menipis', 'selesai')$$) like 'Tidak punya akses%' as b_luar_set,
       pg_temp.gagal($$select count(*) from followup_states$$) like 'permission denied%' as b_tabel_tertutup,
       pg_temp.gagal($$select count(*) from followup_log$$) like 'permission denied%' as b_log_tertutup,
       pg_temp.gagal($$select followup_scan('$$ || :'K' || $$')$$) like 'permission denied%' as b_scan_tertutup;

\echo == C. Ditunda: validasi, tidak dihitung, kembali saat masa tunda habis
select pg_temp.sebagai(:'KO');
select pg_temp.gagal($$select followup_set('$$ || :'K' || $$', 'tanpa_barcode', 'ditunda', (now() at time zone 'Asia/Jakarta')::date)$$) like 'Pilih tanggal tunda%' as c_hari_ini_ditolak,
       pg_temp.gagal($$select followup_set('$$ || :'K' || $$', 'tanpa_barcode', 'ditunda', (now() at time zone 'Asia/Jakarta')::date + 91)$$) like 'Tunda paling lama%' as c_lama_ditolak,
       pg_temp.gagal($$select followup_set('$$ || :'K' || $$', 'tidak_ada', 'proses')$$) like 'Tindak lanjut tidak dikenal%' as c_kode_ditolak,
       pg_temp.gagal($$select followup_set('$$ || :'K' || $$', 'stok_menipis', null)$$) like 'Isi catatan%' as c_aksi_wajib_catatan;
select followup_set(:'K', 'tanpa_barcode', 'ditunda', (now() at time zone 'Asia/Jakarta')::date + 3, 'Tunggu printer label')->>'status' = 'ditunda' as c_tunda;
select followup_list(:'K') as l \gset
select pg_temp.f(:'l', 'tanpa_barcode')->>'status' = 'ditunda' and pg_temp.f(:'l', 'tanpa_barcode')->>'note' = 'Tunggu printer label' as c_tampil_ditunda,
       (:'l'::jsonb->>'open')::int = 3 as c_tidak_dihitung;
reset role;
update followup_states set snooze_until = (now() at time zone 'Asia/Jakarta')::date where kos_id = :'K' and code = 'tanpa_barcode';
set role authenticated;
select pg_temp.sebagai(:'KO');
select pg_temp.f(followup_list(:'K'), 'tanpa_barcode')->>'status' = 'baru' as c_kembali_baru;
reset role;
select exists (select 1 from followup_log where kos_id = :'K' and code = 'tanpa_barcode' and event = 'tunda_habis') as c_log_tunda_habis,
       (select actor from followup_log where kos_id = :'K' and code = 'tanpa_barcode' and event = 'ditunda') = :'KO' as c_pelaku_tercatat;

\echo == D. Selesai manual: hilang dari daftar; data BARU membuka lagi; diperbaiki = selesai otomatis
set role authenticated;
select pg_temp.sebagai(:'KO');
select followup_set(:'K', 'harga_bawah_modal', 'selesai', null, 'Promo cuci gudang, sengaja')->>'status' = 'selesai' as d_selesai;
select pg_temp.f(followup_list(:'K'), 'harga_bawah_modal') is null as d_hilang;
select pg_temp.f(followup_list(:'K'), 'harga_bawah_modal') is null as d_tetap_hilang_tanpa_data_baru;
select product_save(:'K', null, 'Kopi Sachet', 'pcs', 1500, 0, '[{"name":"pcs","price_retail":1200}]', 10, null) as kopi \gset
select followup_list(:'K') as l \gset
select pg_temp.f(:'l', 'harga_bawah_modal')->>'status' = 'baru' and (pg_temp.f(:'l', 'harga_bawah_modal')->>'count')::int = 2 as d_dibuka_lagi;
select product_save(:'K', :'teh', 'Teh Gelas', 'pcs', 2000, 0, '[{"name":"pcs","price_retail":2500}]', 0, null) is not null as d_ubah_teh;
select product_save(:'K', :'kopi', 'Kopi Sachet', 'pcs', 1500, 0, '[{"name":"pcs","price_retail":2000}]', 0, null) is not null as d_ubah_kopi;
select pg_temp.f(followup_list(:'K'), 'harga_bawah_modal') is null as d_selesai_otomatis;
reset role;
select (select status from followup_states where kos_id = :'K' and code = 'harga_bawah_modal') = 'selesai'
       and exists (select 1 from followup_log where kos_id = :'K' and code = 'harga_bawah_modal' and event = 'muncul_lagi')
       and exists (select 1 from followup_log where kos_id = :'K' and code = 'harga_bawah_modal' and event = 'selesai_otomatis') as d_log;

\echo == E. Stok menipis: pembelian dipesan untuk semua barang → proses otomatis; barang baru menipis → kembali baru
set role authenticated;
select pg_temp.sebagai(:'KG');
select purchase_order_create(gen_random_uuid(), :'K', null, :'sup', jsonb_build_array(
  jsonb_build_object('product_id', :'mie', 'unit', 'Dus', 'qty', 3, 'price', 112000),
  jsonb_build_object('product_id', :'susu', 'unit', 'pcs', 'qty', 60, 'price', 5000)), 'tunai') as po \gset
select followup_set(:'K', 'stok_menipis', null, null, 'Pembelian dibuat ' || (:'po'::jsonb->>'number'),
  jsonb_build_object('type', 'purchase', 'id', :'po'::jsonb->>'id', 'number', :'po'::jsonb->>'number'))->>'status' = 'proses' as e_aksi_dicatat;  -- disinkron dulu: semua barang sudah dipesan
select followup_list(:'K') as l \gset
select pg_temp.f(:'l', 'stok_menipis')->>'status' = 'proses' and pg_temp.f(:'l', 'stok_menipis')->>'proses_by' = 'auto' as e_proses_otomatis,
       (pg_temp.f(:'l', 'stok_menipis')->'summary'->>'dipesan')::int = 2 as e_dipesan;
select (followup_get(:'K', 'stok_menipis')->'log') @> jsonb_build_array(jsonb_build_object('event', 'aksi', 'ref', jsonb_build_object('type', 'purchase', 'number', :'po'::jsonb->>'number'))) as e_ref_di_riwayat,
       pg_temp.gagal($$select followup_set('$$ || :'K' || $$', 'stok_menipis', null, null, 'x', '{"type":"jahat","id":"1"}')$$) like 'Rujukan tidak dikenal%' as e_ref_dicek;
select pg_temp.sebagai(:'KO');
select product_save(:'K', null, 'Gula 1 kg', 'pcs', 14000, 20, '[{"name":"pcs","price_retail":16000,"barcode":"8990000000024"}]', 5, null) as gula \gset
select pg_temp.f(followup_list(:'K'), 'stok_menipis')->>'status' = 'baru' as e_kembali_baru;

\echo == F. Barcode didaftarkan → tanpa barcode selesai otomatis
select pg_temp.sebagai(:'KG');
select (barcode_link(:'mie', 'pcs', '8990000000031')->>'added')::boolean and (barcode_link(:'susu', 'pcs', '8990000000048')->>'added')::boolean
   and (barcode_link(:'teh', 'pcs', '8990000000055')->>'added')::boolean and (barcode_link(:'kopi', 'pcs', '8990000000062')->>'added')::boolean as f_daftar;
select pg_temp.f(followup_list(:'K'), 'tanpa_barcode') is null as f_selesai;

\echo == G. Piutang lewat jatuh tempo → prioritas tinggi
reset role;
update sales set due_date = (now() at time zone 'Asia/Jakarta')::date - 5 where kos_id = :'K' and pay_method = 'kasbon';
set role authenticated;
select pg_temp.sebagai(:'KO');
select pg_temp.f(followup_list(:'K'), 'piutang_jatuh_tempo') as p \gset
select :'p'::jsonb->>'priority' = 'tinggi' and (:'p'::jsonb->'items'->0->>'late')::int = 5 and (:'p'::jsonb->'summary'->>'lewat')::numeric = 15000 as g_piutang_lewat;

\echo == H. Riwayat & dampak
select followup_history(:'K') as h \gset
select (:'h'::jsonb->>'selesai_7')::int >= 2 as h_dampak,
       jsonb_array_length(:'h'::jsonb->'log') >= 10 as h_log,
       (select bool_and(x->>'status' = 'ditunda') from jsonb_array_elements(followup_history(:'K', 'ditunda')->'log') x) as h_filter,
       (select x->>'actor' from jsonb_array_elements(:'h'::jsonb->'log') x where x->>'event' = 'ditunda' limit 1) = 'Dewo' as h_nama_pelaku,
       pg_temp.gagal($$select followup_history('$$ || :'K' || $$', 'jahat')$$) like 'Status tidak dikenal%' as h_filter_dicek;

\echo == I. Properti: pembayaran menunggu, tagihan telat, sewa berakhir
select pg_temp.sebagai(:'KP');
reset role;
insert into rooms(id, kos_id, code, name, rent) values ('7d000000-0000-0000-0000-0000000000f1', :'KK', 'A1', 'Kamar A1', 1000000);
insert into occupants(id, kos_id, name) values ('7d000000-0000-0000-0000-0000000000e1', :'KK', 'Rina');
insert into leases(id, kos_id, room_id, occupant_id, start_date, billing_start, end_date, rent, status)
  values ('7d000000-0000-0000-0000-0000000000d1', :'KK', '7d000000-0000-0000-0000-0000000000f1', '7d000000-0000-0000-0000-0000000000e1',
          (now() at time zone 'Asia/Jakarta')::date - 60, (now() at time zone 'Asia/Jakarta')::date - 60, (now() at time zone 'Asia/Jakarta')::date + 5, 1000000, 'aktif');
insert into invoices(id, kos_id, lease_id, room_id, occupant_id, kind, period_start, period_end, due_date, amount, status)
  values ('7d000000-0000-0000-0000-0000000000c1', :'KK', '7d000000-0000-0000-0000-0000000000d1', '7d000000-0000-0000-0000-0000000000f1', '7d000000-0000-0000-0000-0000000000e1',
          'sewa', (now() at time zone 'Asia/Jakarta')::date - 30, (now() at time zone 'Asia/Jakarta')::date - 1, (now() at time zone 'Asia/Jakarta')::date - 10, 1000000, 'terbit');
insert into payments(kos_id, invoice_id, amount, paid_at, method, status)
  values (:'KK', '7d000000-0000-0000-0000-0000000000c1', 500000, (now() at time zone 'Asia/Jakarta')::date, 'transfer', 'menunggu');
set role authenticated;
select followup_list(:'KK') as lk \gset
select pg_temp.f(:'lk', 'bayar_menunggu')->>'priority' = 'tinggi' and pg_temp.f(:'lk', 'bayar_menunggu')->'items'->0->>'name' = 'Rina' as i_bayar_menunggu,
       pg_temp.f(:'lk', 'tagihan_telat')->>'priority' = 'tinggi' and (pg_temp.f(:'lk', 'tagihan_telat')->'items'->0->>'late')::int = 10 as i_tagihan_telat,
       (pg_temp.f(:'lk', 'sewa_berakhir')->'items'->0->>'days')::int = 5 as i_sewa_berakhir,
       pg_temp.f(:'lk', 'stok_menipis') is null as i_tanpa_temuan_toko;

\echo == J. Bisnis ditutup: tetap bisa dibuka, tidak menulis apa pun
reset role;
update kos set closed_at = now() where id = :'K';
select count(*) as n_log from followup_log where kos_id = :'K' \gset
set role authenticated;
select pg_temp.sebagai(:'KO');
select followup_list(:'K') as lt \gset
select jsonb_array_length(:'lt'::jsonb->'items') = 0 and :'lt'::jsonb->'sync_error' = 'null'::jsonb as j_tutup_aman,
       pg_temp.gagal($$select followup_set('$$ || :'K' || $$', 'stok_menipis', 'proses')$$) like '%ditutup%' as j_set_ditolak;
reset role;
select (select count(*) from followup_log where kos_id = :'K') = :n_log as j_tanpa_tulis;
