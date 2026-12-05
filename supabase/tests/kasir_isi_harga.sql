-- Uji unit_price_fill (isi harga kosong dari Kasir). Jalankan di database uji berisi bisnis retail.
-- Lulus = semua kolom ok_* bernilai t.
\set ON_ERROR_STOP 0
create temp table if not exists hasil(k text, ok boolean);
grant all on hasil to authenticated;
create or replace function pg_temp.coba(u uuid, prod uuid, unit text, harga numeric) returns text language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', u::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', u)::text, true);
  perform unit_price_fill(prod, unit, harga);
  return 'ok';
exception when others then return sqlerrm;
end $$;
\set ON_ERROR_STOP 1
begin;
set local role authenticated;
-- kasir (tanpa akses stok) ditolak
select pg_temp.coba('bc000000-0000-0000-0000-000000000002', '13381c29-913b-4a5d-8ebc-93429cd9f442', 'pcs', 3000) like 'Tidak punya akses%' as ok_kasir_ditolak;
-- pemilik bisnis lain ditolak
select pg_temp.coba('bc000000-0000-0000-0000-000000000004', '13381c29-913b-4a5d-8ebc-93429cd9f442', 'pcs', 3000) like 'Tidak punya akses%' as ok_bisnis_lain;
-- harga 0 / minus ditolak
select pg_temp.coba('bc000000-0000-0000-0000-000000000001', '13381c29-913b-4a5d-8ebc-93429cd9f442', 'pcs', 0) like 'Isi harga%' as ok_nol;
-- satuan salah
select pg_temp.coba('bc000000-0000-0000-0000-000000000001', '13381c29-913b-4a5d-8ebc-93429cd9f442', 'xyz', 3000) like 'Satuan%' as ok_satuan;
-- gudang (akses stok) berhasil
select pg_temp.coba('bc000000-0000-0000-0000-000000000003', '13381c29-913b-4a5d-8ebc-93429cd9f442', 'pcs', 3000.4) = 'ok' as ok_gudang_isi;
reset role;
select price_retail = 3000 as ok_tersimpan from product_units where product_id = '13381c29-913b-4a5d-8ebc-93429cd9f442' and name = 'pcs';
select count(*) = 1 as ok_riwayat from price_history where product_id = '13381c29-913b-4a5d-8ebc-93429cd9f442' and new_price = 3000;
set local role authenticated;
-- harga yang sudah terisi tidak bisa ditimpa dari Kasir
select pg_temp.coba('bc000000-0000-0000-0000-000000000001', '13381c29-913b-4a5d-8ebc-93429cd9f442', 'pcs', 5000) like 'Harga pcs sudah terisi%' as ok_tidak_timpa;
reset role;
select price_retail = 3000 as ok_tetap from product_units where product_id = '13381c29-913b-4a5d-8ebc-93429cd9f442' and name = 'pcs';
rollback;
