-- Uji Pencarian Bisnis (biz_search). Database baru; lulus = semua kolom t, tanpa ERROR tak terduga.
-- Memeriksa: entitas (barang + salah ketik, pelanggan, supplier, nota), ringkasan memakai angka laporan yang sama (retail_report,
-- receivable_open_core), hak akses per peran (kasir tidak melihat uang & kontak; ringkasan terkunci tanpa angka), isolasi antar bisnis.
\set ON_ERROR_STOP off
insert into auth.users(id,email) values ('5eac0000-0000-0000-0000-000000000001','src1@x.com'), ('5eac0000-0000-0000-0000-000000000002','kasir-src@x.com'),
  ('5eac0000-0000-0000-0000-000000000003','luar-src@x.com'), ('5eac0000-0000-0000-0000-000000000004','kos-src@x.com') on conflict do nothing;
insert into kos(id,name,owner_id,plan,paid_until,setup_status,business_type) values
  ('5eac0000-0000-0000-0000-00000000000a','Toko Subur Uji','5eac0000-0000-0000-0000-000000000001','bisnis',(now() at time zone 'Asia/Jakarta')::date + 20,'active','retail'),
  ('5eac0000-0000-0000-0000-00000000000b','Toko Lain','5eac0000-0000-0000-0000-000000000003','bisnis',(now() at time zone 'Asia/Jakarta')::date + 20,'active','retail'),
  ('5eac0000-0000-0000-0000-00000000000c','Kos Uji Cari','5eac0000-0000-0000-0000-000000000004','bisnis',(now() at time zone 'Asia/Jakarta')::date + 20,'active','properti');
insert into kos_members(kos_id,user_id,role) values ('5eac0000-0000-0000-0000-00000000000a','5eac0000-0000-0000-0000-000000000001','pemilik'),
  ('5eac0000-0000-0000-0000-00000000000a','5eac0000-0000-0000-0000-000000000002','kasir'),
  ('5eac0000-0000-0000-0000-00000000000b','5eac0000-0000-0000-0000-000000000003','pemilik'),
  ('5eac0000-0000-0000-0000-00000000000c','5eac0000-0000-0000-0000-000000000004','pemilik');
\set K '5eac0000-0000-0000-0000-00000000000a'
\set L '5eac0000-0000-0000-0000-00000000000b'
\set P '5eac0000-0000-0000-0000-00000000000c'
create or replace function pg_temp.sebagai(u text) returns void language sql as $$
  select set_config('request.jwt.claim.sub', u, false), set_config('request.jwt.claims', json_build_object('sub', u)::text, false); select null::void $$;
create or replace function pg_temp.gagal(q text) returns text language plpgsql as $$
begin execute q; return 'TIDAK_DITOLAK'; exception when others then return sqlerrm; end $$;
create or replace function pg_temp.types(r jsonb) returns text[] language sql as $$ select coalesce(array_agg(distinct e->>'type'), '{}') from jsonb_array_elements(r->'entities') e $$;
create or replace function pg_temp.titles(r jsonb) returns text[] language sql as $$ select coalesce(array_agg(e->>'title'), '{}') from jsonb_array_elements(r->'entities') e $$;
set role authenticated;
select pg_temp.sebagai('5eac0000-0000-0000-0000-000000000001');

\echo == Data toko
select product_save(:'K', null, 'Le Minerale 1500 ml', 'dus', 40000, 0, '[{"name":"dus","price_retail":52000}]', 0, 'LM1500') as air \gset
select product_save(:'K', null, 'Indomie Goreng', 'dus', 100000, 0, '[{"name":"dus","price_retail":115000}]', 0, null) as mie \gset
select product_save(:'K', null, 'Gula Pasir 1 kg', 'pcs', 12000, 4, '[{"name":"pcs","price_retail":15000}]', 5, null) as gula \gset
select product_save(:'K', null, 'Beras Premium 5 kg', 'pcs', 60000, 0, '[{"name":"pcs","price_retail":72000}]', 5, null) as beras \gset
select contact_save(:'K', null, 'pelanggan', 'Budi Santoso', '081234567890') as budi \gset
select contact_save(:'K', null, 'supplier', 'CV Sumber Rejeki', '0217654321') as sup \gset
select sale_create('5eac0000-0000-0000-0000-0000000000e1', :'K', 'ecer', jsonb_build_array(jsonb_build_object('product_id', :'beras', 'unit', 'pcs', 'qty', 3)), 0, 'tunai', 216000, null, null, null) \g /dev/null
select sale_create('5eac0000-0000-0000-0000-0000000000e2', :'K', 'ecer', jsonb_build_array(jsonb_build_object('product_id', :'gula', 'unit', 'pcs', 'qty', 2)), 0, 'kasbon', null, :'budi', (now() at time zone 'Asia/Jakarta')::date - 1, null) \g /dev/null
select number as nota1 from sales where id = '5eac0000-0000-0000-0000-0000000000e1' \gset

\echo == A. Entitas
select 'Indomie Goreng' = any(pg_temp.titles(biz_search(:'K', 'indomie'))) a_nama_tepat;
select 'Indomie Goreng' = any(pg_temp.titles(biz_search(:'K', 'indomi'))) a_salah_ketik_1;
select 'Le Minerale 1500 ml' = any(pg_temp.titles(biz_search(:'K', 'minral'))) a_salah_ketik_2;
select 'Le Minerale 1500 ml' = any(pg_temp.titles(biz_search(:'K', 'lm1500'))) a_kode_barang;
select 'Budi Santoso' = any(pg_temp.titles(biz_search(:'K', 'budi'))) and 'customer' = any(pg_temp.types(biz_search(:'K', 'budi'))) a_pelanggan;
select 'CV Sumber Rejeki' = any(pg_temp.titles(biz_search(:'K', 'sumber rejeki'))) and 'supplier' = any(pg_temp.types(biz_search(:'K', 'sumber'))) a_supplier;
select 'Budi Santoso' = any(pg_temp.titles(biz_search(:'K', '0812 3456'))) a_nomor_hp;
select :'nota1' = any(pg_temp.titles(biz_search(:'K', :'nota1'))) a_nomor_nota;
select not ('Indomie Goreng' = any(pg_temp.titles(biz_search(:'K', 'sabun')))) a_tidak_asal_cocok;
select jsonb_array_length(biz_search(:'K', 'x')->'entities') = 0 a_satu_huruf_kosong;

\echo == B. Ringkasan = angka laporan
select (s->'summaries'->'penjualan'->>'omzet')::numeric = (r->>'omzet')::numeric and (s->'summaries'->'penjualan'->>'trx')::int = 2
   and (s->'summaries'->'penjualan'->>'kasbon')::numeric = 30000 b_penjualan_sama_laporan
from (select biz_search(:'K', '', array['penjualan'], (now() at time zone 'Asia/Jakarta')::date, (now() at time zone 'Asia/Jakarta')::date) s,
             retail_report(:'K', (now() at time zone 'Asia/Jakarta')::date, (now() at time zone 'Asia/Jakarta')::date) r) z;
select (x->>'habis')::int = 2 and (x->>'menipis')::int = 1 and jsonb_array_length(x->'items') = 2 b_stok_habis
from (select biz_search(:'K', '', array['stok_habis'])->'summaries'->'stok_habis' x) z;
select (x->'items'->0->>'title') = 'Gula Pasir 1 kg' b_stok_menipis from (select biz_search(:'K', '', array['stok_menipis'])->'summaries'->'stok_menipis' x) z;
select (x->>'total')::numeric = 30000 and (x->>'pelanggan')::int = 1 and (x->>'jatuh_tempo')::int = 1 b_kasbon
from (select biz_search(:'K', '', array['kasbon'])->'summaries'->'kasbon' x) z;
select (x->'items'->0->>'title') = 'Beras Premium 5 kg' and (x->'items'->0->>'qty')::numeric = 3 b_terlaris
from (select biz_search(:'K', '', array['terlaris'])->'summaries'->'terlaris' x) z;
select (x->>'total') is not null b_utang from (select biz_search(:'K', '', array['utang'])->'summaries'->'utang' x) z;
select (x->>'laba') is not null b_laba_jurnal from (select biz_search(:'K', '', array['laba'])->'summaries'->'laba' x) z;
select jsonb_typeof(biz_search(:'K', '', array['kamar_kosong'])->'locked') = 'array' and biz_search(:'K', '', array['kamar_kosong'])->'locked' ? 'kamar_kosong' b_maksud_tak_relevan_terkunci;

\echo == C. Hak akses kasir
select pg_temp.sebagai('5eac0000-0000-0000-0000-000000000002');
select (r->'summaries') = '{}'::jsonb and r->'locked' ? 'penjualan' and r->'locked' ? 'kasbon' c_kasir_tanpa_angka_uang
from (select biz_search(:'K', '', array['penjualan', 'kasbon', 'laba']) r) z;
select not ('customer' = any(pg_temp.types(biz_search(:'K', 'budi')))) c_kasir_tanpa_kontak;
select 'Indomie Goreng' = any(pg_temp.titles(biz_search(:'K', 'indomie'))) c_kasir_bisa_cari_barang;
select not (:'nota1' = any(pg_temp.titles(biz_search(:'K', :'nota1')))) c_kasir_tidak_melihat_nota_orang_lain;

\echo == D. Isolasi antar bisnis
select pg_temp.sebagai('5eac0000-0000-0000-0000-000000000003');
select pg_temp.gagal(format($$select biz_search(%L, 'indomie')$$, :'K')) like '%akses%' d_orang_luar_ditolak;
select jsonb_array_length(biz_search(:'L', 'indomie')->'entities') = 0 d_bisnis_sendiri_tidak_bocor;
reset role;
select pg_temp.sebagai('');
set role anon;
select pg_temp.gagal(format($$select biz_search(%L, 'indomie')$$, :'K')) <> 'TIDAK_DITOLAK' d_anon_ditolak;
reset role;
set role authenticated;

\echo == E. Properti
select pg_temp.sebagai('5eac0000-0000-0000-0000-000000000004');
insert into rooms(kos_id, code, rent, status) values (:'P', 'A01', 750000, 'tersedia'), (:'P', 'A02', 800000, 'tersedia');
select (x->>'tersedia')::int = 2 e_kamar_kosong from (select biz_search(:'P', '', array['kamar_kosong'])->'summaries'->'kamar_kosong' x) z;
select (r->'summaries') ? 'tagihan' e_kasbon_di_kos_jadi_tagihan from (select biz_search(:'P', '', array['kasbon']) r) z;
select 'room' = any(pg_temp.types(biz_search(:'P', 'a01'))) e_cari_kamar;
reset role;
