-- Uji Kasir › daftarkan barcode dari layar pindai (termasuk konsistensi lintas format). Database baru; lulus = semua kolom t, tanpa ERROR.
\set ON_ERROR_STOP on
insert into auth.users(id,email) values ('bc000000-0000-0000-0000-000000000001','pemilik-bc@x.com'), ('bc000000-0000-0000-0000-000000000002','kasir-bc@x.com'),
  ('bc000000-0000-0000-0000-000000000003','gudang-bc@x.com'), ('bc000000-0000-0000-0000-000000000004','orang-lain@x.com') on conflict do nothing;
insert into kos(id,name,owner_id,plan,paid_until,setup_status,business_type) values
  ('bc000000-0000-0000-0000-00000000000a','Toko Barcode','bc000000-0000-0000-0000-000000000001','bisnis',(now() at time zone 'Asia/Jakarta')::date + 20,'active','retail'),
  ('bc000000-0000-0000-0000-00000000000b','Toko Lain','bc000000-0000-0000-0000-000000000004','bisnis',(now() at time zone 'Asia/Jakarta')::date + 20,'active','retail');
insert into kos_members(kos_id,user_id,role) values ('bc000000-0000-0000-0000-00000000000a','bc000000-0000-0000-0000-000000000001','pemilik'),
  ('bc000000-0000-0000-0000-00000000000a','bc000000-0000-0000-0000-000000000002','kasir'),
  ('bc000000-0000-0000-0000-00000000000a','bc000000-0000-0000-0000-000000000003','gudang'),
  ('bc000000-0000-0000-0000-00000000000b','bc000000-0000-0000-0000-000000000004','pemilik');
\set K 'bc000000-0000-0000-0000-00000000000a'
\set K2 'bc000000-0000-0000-0000-00000000000b'
\set KO 'bc000000-0000-0000-0000-000000000001'
\set KS 'bc000000-0000-0000-0000-000000000002'
\set KG 'bc000000-0000-0000-0000-000000000003'
\set KL 'bc000000-0000-0000-0000-000000000004'
create or replace function pg_temp.sebagai(u text) returns void language sql as $$
  select set_config('request.jwt.claim.sub', u, false), set_config('request.jwt.claims', json_build_object('sub', u)::text, false); select null::void $$;
create or replace function pg_temp.gagal(q text) returns text language plpgsql as $$
begin execute q; return 'TIDAK_DITOLAK'; exception when others then return sqlerrm; end $$;

set role authenticated;
select pg_temp.sebagai(:'KO');
select product_save(:'K', null, 'Beng-Beng 22G', 'pcs', 2000, 0, '[{"name":"pcs","price_retail":2500,"barcode":"8992756021402"},{"name":"Box","content_qty":24,"content_unit":"pcs","price_retail":55000}]', 48, null) as beng \gset
select product_save(:'K', null, 'Choki Stix', 'pcs', 1500, 0, '[{"name":"pcs","price_retail":2000,"barcode":"8996001313626"}]', 10, null) as choki \gset

\echo == A. Pemilik menambah barcode ke satuan Box (barcode lama tetap)
select (barcode_link(:'beng', 'Box', ' 18992756021409 ')->>'added')::boolean as a_tambah;
select (barcode_find(:'K', '18992756021409')->>'product_id') = :'beng' and barcode_find(:'K', '18992756021409')->>'unit' = 'Box' as a_dikenali,
       (select barcode from product_units where product_id = :'beng' and name = 'pcs') = '8992756021402' as a_utama_tetap;
select (barcode_link(:'beng', 'Box', 'BOX-2')->>'added')::boolean as a_kedua;
select (select count(*) from product_barcodes where product_id = :'beng' and unit = 'Box') = 2 as a_tidak_menimpa,
       (select bool_or(u->'codes' ? 'BOX-2') from jsonb_array_elements(kasir_catalog(:'K')->'units') u) as a_kasir_catalog;

\echo == B. Kode yang sama ke satuan yang sama = tidak berubah; utama satuan itu = tidak berubah
select (barcode_link(:'beng', 'Box', 'box-2')->>'added')::boolean = false as b_sama,
       (barcode_link(:'beng', 'pcs', '8992756021402')->>'added')::boolean = false as b_utama_sendiri;
select (select count(*) from product_barcodes where product_id = :'beng') = 2 as b_tanpa_dobel;

\echo == C. Kode milik barang/satuan lain ditolak (tidak dipindah otomatis)
select pg_temp.gagal($$select barcode_link('$$ || :'choki' || $$', 'pcs', '18992756021409')$$) like 'Barcode 18992756021409 sudah dipakai Beng-Beng 22G (Box)%' as c_tambahan_lain,
       pg_temp.gagal($$select barcode_link('$$ || :'choki' || $$', 'pcs', '8992756021402')$$) like '%sudah dipakai Beng-Beng 22G (pcs)%' as c_utama_lain,
       pg_temp.gagal($$select barcode_link('$$ || :'beng' || $$', 'pcs', 'BOX-2')$$) like '%sudah dipakai Beng-Beng 22G (Box)%' as c_satuan_lain;
select (barcode_find(:'K', 'BOX-2')->>'unit') = 'Box' as c_tetap_box;

\echo == D. Validasi isian
select pg_temp.gagal($$select barcode_link('$$ || :'beng' || $$', 'dus', 'ABC123')$$) like 'Satuan "dus" tidak ada%' as d_satuan,
       pg_temp.gagal($$select barcode_link('$$ || :'beng' || $$', 'pcs', 'ab')$$) like 'Barcode harus 3–40%' as d_pendek;

\echo == E. Hak akses: kasir (tanpa akses stok) & orang bisnis lain ditolak; gudang boleh
select pg_temp.sebagai(:'KS');
select pg_temp.gagal($$select barcode_link('$$ || :'choki' || $$', 'pcs', 'KASIR-1')$$) like 'Hanya pemilik atau karyawan%' as e_kasir_ditolak;
select pg_temp.sebagai(:'KL');
select pg_temp.gagal($$select barcode_link('$$ || :'choki' || $$', 'pcs', 'LAIN-1')$$) like 'Hanya pemilik atau karyawan%' as e_orang_lain_ditolak;
select pg_temp.sebagai(:'KG');
select (barcode_link(:'choki', 'pcs', 'GUDANG-1')->>'added')::boolean as e_gudang_boleh;
reset role;
select (select count(*) from product_barcodes where lower(code) = '8992756021402') = 0 as e_utama_tidak_jadi_tambahan;
select (select count(*) from product_barcodes where code in ('KASIR-1','LAIN-1')) = 0 as e_tidak_tersimpan;

\echo == F. Barang baru dari Kasir: product_save dengan barcode utama lalu langsung dikenali; kode terpakai ditolak
set role authenticated;
select pg_temp.sebagai(:'KO');
select product_save(:'K', null, 'Wafer Coklat', 'pcs', 50000.0/24, 0, '[{"name":"pcs","price_retail":0},{"name":"Box","content_qty":24,"content_unit":"pcs","price_retail":60000,"barcode":"777000111"}]', 0, null) as wafer \gset
select (barcode_find(:'K', '777000111')->>'product_id') = :'wafer' and barcode_find(:'K', '777000111')->>'unit' = 'Box' as f_dikenali;
select pg_temp.gagal($$select product_save('$$ || :'K' || $$', null, 'Dobel', 'pcs', 0, 0, '[{"name":"pcs","price_retail":1000,"barcode":"BOX-2"}]', 0, null)$$) like '%sudah dipakai%' as f_dobel_ditolak;
reset role;

\echo == G. UPC-A dan EAN-13 ekuivalen tidak bisa menunjuk ke dua satuan
set role authenticated;
select pg_temp.sebagai(:'KO');
select product_save(:'K', null, 'UPC Contoh', 'pcs', 0, 0, '[{"name":"pcs","price_retail":1000,"barcode":"036000291452"}]', 0, null) as upc \gset
select (barcode_link(:'upc', 'pcs', '0036000291452')->>'added')::boolean = false as g_utama_sendiri,
       pg_temp.gagal($$select barcode_link('$$ || :'choki' || $$', 'pcs', '0036000291452')$$) like '%sudah dipakai%' as g_link_dobel,
       pg_temp.gagal($$select unit_barcodes_set('$$ || :'choki' || $$', 'pcs', '{0036000291452}')$$) like '%sudah dipakai%' as g_edit_dobel,
       pg_temp.gagal($$select product_save('$$ || :'K' || $$', null, 'Dobel UPC', 'pcs', 0, 0, '[{"name":"pcs","price_retail":1000,"barcode":"0036000291452"}]', 0, null)$$) like '%sudah dipakai%' as g_utama_dobel;
reset role;
