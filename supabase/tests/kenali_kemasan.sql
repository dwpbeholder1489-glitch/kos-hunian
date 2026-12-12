-- Uji Kasir › Visual: vektor foto katalog (product_visual_vectors, visual_catalog, visual_vector_save).
-- Database baru (mock_supabase + semua migrasi); lulus = semua kolom t, tanpa ERROR.
\set ON_ERROR_STOP on
insert into auth.users(id,email) values ('ab000000-0000-0000-0000-000000000001','pemilik-vis@x.com'), ('ab000000-0000-0000-0000-000000000002','kasir-vis@x.com'),
  ('ab000000-0000-0000-0000-000000000003','gudang-vis@x.com'), ('ab000000-0000-0000-0000-000000000004','penjaga-vis@x.com'),
  ('ab000000-0000-0000-0000-000000000005','orang-lain-vis@x.com') on conflict do nothing;
insert into kos(id,name,owner_id,plan,paid_until,setup_status,business_type) values
  ('ab000000-0000-0000-0000-00000000000a','Toko Visual','ab000000-0000-0000-0000-000000000001','bisnis',(now() at time zone 'Asia/Jakarta')::date + 20,'active','retail'),
  ('ab000000-0000-0000-0000-00000000000b','Toko Lain','ab000000-0000-0000-0000-000000000005','bisnis',(now() at time zone 'Asia/Jakarta')::date + 20,'active','retail');
insert into kos_members(kos_id,user_id,role) values ('ab000000-0000-0000-0000-00000000000a','ab000000-0000-0000-0000-000000000001','pemilik'),
  ('ab000000-0000-0000-0000-00000000000a','ab000000-0000-0000-0000-000000000002','kasir'),
  ('ab000000-0000-0000-0000-00000000000a','ab000000-0000-0000-0000-000000000003','gudang'),
  ('ab000000-0000-0000-0000-00000000000a','ab000000-0000-0000-0000-000000000004','penjaga'),
  ('ab000000-0000-0000-0000-00000000000b','ab000000-0000-0000-0000-000000000005','pemilik');
\set K 'ab000000-0000-0000-0000-00000000000a'
\set K2 'ab000000-0000-0000-0000-00000000000b'
\set KO 'ab000000-0000-0000-0000-000000000001'
\set KS 'ab000000-0000-0000-0000-000000000002'
\set KG 'ab000000-0000-0000-0000-000000000003'
\set KP 'ab000000-0000-0000-0000-000000000004'
\set KL 'ab000000-0000-0000-0000-000000000005'
create or replace function pg_temp.sebagai(u text) returns void language sql as $$
  select set_config('request.jwt.claim.sub', u, false), set_config('request.jwt.claims', json_build_object('sub', u)::text, false); select null::void $$;
create or replace function pg_temp.gagal(q text) returns text language plpgsql as $$
begin execute q; return 'TIDAK_DITOLAK'; exception when others then return sqlerrm; end $$;
-- vektor contoh 384 byte (base64), dan yang panjangnya salah
select encode(decode(repeat('7f', 384), 'hex'), 'base64') as v384, encode(decode(repeat('01', 100), 'hex'), 'base64') as v100 \gset

-- Data awal (sebagai postgres): 3 barang, foto: m1→Teh (2 barang memakai m1 juga Kopi), m2→Kopi, m3 = foto produk belum ditautkan,
-- m4 = barang tidak aktif, m5 = foto bisnis lain.
insert into products(id,kos_id,name) values ('ab000000-0000-0000-0000-0000000000c1',:'K','Teh Botol'),
  ('ab000000-0000-0000-0000-0000000000c2',:'K','Kopi Kaleng'), ('ab000000-0000-0000-0000-0000000000c3',:'K','Sabun Lama'),
  ('ab000000-0000-0000-0000-0000000000c4',:'K','Roti Tawar'), ('ab000000-0000-0000-0000-0000000000c9',:'K2','Barang Lain');
update products set active = false where id = 'ab000000-0000-0000-0000-0000000000c3';
insert into media(id,kos_id,category,path,thumb_path,size,uploaded_at) values
  ('ab000000-0000-0000-0000-0000000000e1',:'K','produk','k/e1.jpg','k/e1_t.jpg',100,'2026-12-01 10:00+07'),
  ('ab000000-0000-0000-0000-0000000000e2',:'K','produk','k/e2.jpg','k/e2_t.jpg',100,'2026-12-01 10:00+07'),
  ('ab000000-0000-0000-0000-0000000000e3',:'K','produk','k/e3.jpg','k/e3_t.jpg',100,'2026-12-01 10:00+07'),
  ('ab000000-0000-0000-0000-0000000000e4',:'K','produk','k/e4.jpg','k/e4_t.jpg',100,'2026-12-01 10:00+07'),
  ('ab000000-0000-0000-0000-0000000000e5',:'K2','produk','k2/e5.jpg','k2/e5_t.jpg',100,'2026-12-01 10:00+07'),
  ('ab000000-0000-0000-0000-0000000000e6',:'K','produk','k/e6.jpg','k/e6_t.jpg',100,null);
insert into media_links(kos_id,media_id,entity,entity_id) values
  (:'K','ab000000-0000-0000-0000-0000000000e1','product','ab000000-0000-0000-0000-0000000000c1'),
  (:'K','ab000000-0000-0000-0000-0000000000e1','product','ab000000-0000-0000-0000-0000000000c2'),
  (:'K','ab000000-0000-0000-0000-0000000000e2','product','ab000000-0000-0000-0000-0000000000c2'),
  (:'K','ab000000-0000-0000-0000-0000000000e4','product','ab000000-0000-0000-0000-0000000000c3'),
  (:'K','ab000000-0000-0000-0000-0000000000e6','product','ab000000-0000-0000-0000-0000000000c4'),
  (:'K2','ab000000-0000-0000-0000-0000000000e5','product','ab000000-0000-0000-0000-0000000000c9');

set role authenticated;

\echo == A. Kasir membaca katalog foto: hanya foto produk aktif bisnis ini yang sudah terunggah, vektor belum ada
select pg_temp.sebagai(:'KS');
select visual_catalog(:'K', 'dino-test') as cat \gset
select jsonb_array_length(:'cat'::jsonb->'refs') = 2 as a_dua_foto,
       (select jsonb_agg(r->>'media_id' order by r->>'media_id') from jsonb_array_elements(:'cat'::jsonb->'refs') r)
         = '["ab000000-0000-0000-0000-0000000000e1","ab000000-0000-0000-0000-0000000000e2"]'::jsonb as a_foto_benar,
       (select bool_and(r->'vec' = 'null'::jsonb) from jsonb_array_elements(:'cat'::jsonb->'refs') r) as a_vektor_kosong,
       (select jsonb_array_length(r->'products') = 2 from jsonb_array_elements(:'cat'::jsonb->'refs') r where r->>'media_id' like '%e1') as a_satu_foto_dua_barang,
       (:'cat'::jsonb->>'products')::int = 3 and (:'cat'::jsonb->>'with_photo')::int = 2 as a_cakupan,
       (select r->>'path' = 'k/e1_t.jpg' and r->>'full' = 'k/e1.jpg' from jsonb_array_elements(:'cat'::jsonb->'refs') r where r->>'media_id' like '%e1') as a_jalur;

\echo == B. Kasir menyimpan vektor; yang salah dilewati (panjang, versi lama, bisnis lain, belum ditautkan, isian rusak)
select visual_vector_save(:'K', 'dino-test', 384, jsonb_build_array(
  jsonb_build_object('media_id','ab000000-0000-0000-0000-0000000000e1','version','2026-12-01 10:00+07','vec',:'v384'),
  jsonb_build_object('media_id','ab000000-0000-0000-0000-0000000000e2','version','2026-12-01 10:00+07','vec',:'v100'),
  jsonb_build_object('media_id','ab000000-0000-0000-0000-0000000000e2','version','2026-11-01 10:00+07','vec',:'v384'),
  jsonb_build_object('media_id','ab000000-0000-0000-0000-0000000000e5','version','2026-12-01 10:00+07','vec',:'v384'),
  jsonb_build_object('media_id','ab000000-0000-0000-0000-0000000000e3','version','2026-12-01 10:00+07','vec',:'v384'),
  jsonb_build_object('media_id','bukan-uuid','version','x','vec','%%%'))) as hasil \gset
select (:'hasil'::jsonb->>'saved')::int = 1 and (:'hasil'::jsonb->>'skipped')::int = 5 as b_hanya_yang_sah;
select visual_catalog(:'K', 'dino-test') as cat \gset
select (select r->>'vec' = :'v384' from jsonb_array_elements(:'cat'::jsonb->'refs') r where r->>'media_id' like '%e1') as b_vektor_terbaca,
       (select r->'vec' = 'null'::jsonb from jsonb_array_elements(:'cat'::jsonb->'refs') r where r->>'media_id' like '%e2') as b_lain_kosong,
       (select jsonb_array_length(refs) from (select visual_catalog(:'K', 'model-lain')->'refs' refs) x) = 2
         and (select bool_and(r->'vec' = 'null'::jsonb) from jsonb_array_elements(visual_catalog(:'K', 'model-lain')->'refs') r) as b_per_model;

\echo == C. Simpan ulang = menimpa, bukan dobel; gudang (stock) juga boleh
select pg_temp.sebagai(:'KG');
select (visual_vector_save(:'K', 'dino-test', 384, jsonb_build_array(
  jsonb_build_object('media_id','ab000000-0000-0000-0000-0000000000e1','version','2026-12-01 10:00+07','vec',:'v384')))->>'saved')::int = 1 as c_gudang_boleh,
       jsonb_array_length(visual_catalog(:'K', 'dino-test')->'refs') = 2 as c_gudang_baca;

\echo == D. Penolakan: penjaga (rent), orang lain, model aneh, kiriman terlalu banyak, tabel langsung
select pg_temp.sebagai(:'KP');
select pg_temp.gagal($$select visual_catalog('ab000000-0000-0000-0000-00000000000a', 'dino-test')$$) like 'Tidak berwenang%' as d_penjaga_baca,
       pg_temp.gagal($$select visual_vector_save('ab000000-0000-0000-0000-00000000000a', 'dino-test', 384, '[]')$$) like 'Tidak berwenang%' as d_penjaga_simpan;
select pg_temp.sebagai(:'KL');
select pg_temp.gagal($$select visual_catalog('ab000000-0000-0000-0000-00000000000a', 'dino-test')$$) like 'Tidak berwenang%' as d_orang_lain;
select pg_temp.sebagai(:'KS');
select pg_temp.gagal($$select visual_catalog('ab000000-0000-0000-0000-00000000000a', 'DINO; drop')$$) = 'Model tidak dikenal' as d_model,
       pg_temp.gagal($$select visual_vector_save('ab000000-0000-0000-0000-00000000000a', 'dino-test', 384,
         (select jsonb_agg('{}'::jsonb) from generate_series(1, 41)))$$) like 'Isian vektor tidak valid%' as d_terlalu_banyak,
       pg_temp.gagal($$select visual_vector_save('ab000000-0000-0000-0000-00000000000a', 'dino-test', 9999, '[]')$$) = 'Ukuran vektor tidak valid' as d_dim,
       pg_temp.gagal($$select count(*) from product_visual_vectors$$) like 'permission denied%' as d_tabel_tertutup,
       pg_temp.gagal($$insert into product_visual_vectors(media_id,model,kos_id,version,vec) values ('ab000000-0000-0000-0000-0000000000e2','x-y-z','ab000000-0000-0000-0000-00000000000a',now(),'\x00')$$) like 'permission denied%' as d_tulis_tertutup;

\echo == E. Foto diganti (uploaded_at berubah) → vektor lama tidak dipakai; foto dihapus → vektor ikut terhapus
reset role;
update media set uploaded_at = '2026-12-05 10:00+07' where id = 'ab000000-0000-0000-0000-0000000000e1';
set role authenticated;
select pg_temp.sebagai(:'KS');
select (select r->'vec' = 'null'::jsonb from jsonb_array_elements(visual_catalog(:'K', 'dino-test')->'refs') r where r->>'media_id' like '%e1') as e_versi_baru_kosong;
reset role;
delete from media where id = 'ab000000-0000-0000-0000-0000000000e1';
select not exists (select 1 from product_visual_vectors where media_id = 'ab000000-0000-0000-0000-0000000000e1') as e_ikut_terhapus;

\echo == F. Bisnis ditutup → simpan ditolak (zz_kos_open_guard)
insert into product_visual_vectors(media_id,model,kos_id,version,vec)
  values ('ab000000-0000-0000-0000-0000000000e2','dino-test',:'K','2026-12-01 10:00+07',decode(repeat('01',384),'hex'));
update kos set closed_at = now() where id = :'K';
set role authenticated;
select pg_temp.sebagai(:'KS');
select pg_temp.gagal($$select visual_vector_save('ab000000-0000-0000-0000-00000000000a', 'dino-test', 384, jsonb_build_array(
  jsonb_build_object('media_id','ab000000-0000-0000-0000-0000000000e2','version','2026-12-01 10:00+07','vec','$$ || :'v384' || $$')))$$)
  like 'Bisnis ini sudah ditutup%' as f_tutup_ditolak;
reset role;
update kos set closed_at = null where id = :'K';
