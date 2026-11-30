-- Uji Saran Belanja v2: laju jual bersih (retur, batal, konversi dus→botol), hari stok kosong seharian dikeluarkan dari pembagi,
-- produk baru, anggaran dari Kas/Bank + kewajiban (sama dengan Manajemen Dana), akses, dan TIDAK ada perubahan stok/kas.
-- Lulus = semua kolom pernyataan bernilai t (jalankan: psql -X -A -d <db> -f supabase/tests/saran_belanja_anggaran.sql).
begin;
insert into auth.users(id,email) values
  ('5a5a0001-0000-4000-8000-000000000001','saran-owner@example.test'),
  ('5a5a0001-0000-4000-8000-000000000002','saran-kasir@example.test'),
  ('5a5a0001-0000-4000-8000-000000000003','saran-luar@example.test');
insert into kos(id,name,owner_id,plan,paid_until,setup_status,business_type) values
  ('5a5a0001-0000-4000-8000-000000000010','Toko Saran','5a5a0001-0000-4000-8000-000000000001','bisnis',current_date+30,'active','retail');
insert into kos_members(kos_id,user_id,role) values
  ('5a5a0001-0000-4000-8000-000000000010','5a5a0001-0000-4000-8000-000000000001','pemilik');
insert into kos_members(kos_id,user_id,role) values
  ('5a5a0001-0000-4000-8000-000000000010','5a5a0001-0000-4000-8000-000000000002','gudang');

create temp table t_out(name text, ok boolean);
grant all on t_out to public;

do $$
declare
  k constant uuid := '5a5a0001-0000-4000-8000-000000000010';
  d constant date := (now() at time zone 'Asia/Jakarta')::date;
  units constant jsonb := '[{"name":"botol","qty":1,"price_retail":6000},{"name":"dus","qty":12,"price_retail":70000}]';
  p uuid; baru uuid; sup uuid; po uuid; line uuid; s1 uuid := gen_random_uuid(); s2 uuid := gen_random_uuid(); s3 uuid := gen_random_uuid();
  sv uuid := gen_random_uuid(); r jsonb; row_data jsonb; st jsonb; b jsonb; stock_before numeric; moves_before int; cash_before int;
  at_day timestamptz;
begin
  perform set_config('request.jwt.claim.sub','5a5a0001-0000-4000-8000-000000000001',true);
  perform set_config('request.jwt.claims','{"sub":"5a5a0001-0000-4000-8000-000000000001"}',true);
  -- min_stock kosong (0 = belum diatur)
  p := product_save(k,null,'Teh Botol','botol',5000,null,units,34,null);
  baru := product_save(k,null,'Produk Baru','botol',5000,null,units,10,null);
  sup := contact_save(k,null,'supplier','Agen Minuman',null);
  update products set created_at = (d-40)::timestamp at time zone 'Asia/Jakarta' where id = p;
  update stock_moves set created_at = (d-40)::timestamp at time zone 'Asia/Jakarta' + interval '8 hours' where product_id = p;

  -- d-20: terjual 34 botol → stok 0 sampai barang datang d-8
  perform sale_create(s1,k,'ecer',jsonb_build_array(jsonb_build_object('product_id',p,'unit','botol','qty',34)),0,'tunai');
  at_day := (d-20)::timestamp at time zone 'Asia/Jakarta' + interval '10 hours';
  update sales set sale_date = d-20, number = s1::text where id = s1; update stock_moves set created_at = at_day where ref_id = s1;
  -- d-8: diterima 2 dus (24 botol)
  po := gen_random_uuid();
  perform purchase_order_create(po,k,d-10,sup,jsonb_build_array(jsonb_build_object('product_id',p,'unit','dus','qty',2,'price',60000)),'utang',d+5,null,d-8);
  select id into strict line from purchase_lines where purchase_id = po;
  perform purchase_receive_matched(po,gen_random_uuid(),jsonb_build_array(jsonb_build_object('line_id',line,'unit','dus','good',2)));
  update stock_moves set created_at = (d-8)::timestamp at time zone 'Asia/Jakarta' + interval '9 hours' where product_id = p and kind = 'beli';
  -- d-6: 1 dus (= 12 botol, konversi satuan); d-5: 12 botol lalu retur 2 botol di d-4; d-3: 1 dus BATAL
  perform sale_create(s2,k,'ecer',jsonb_build_array(jsonb_build_object('product_id',p,'unit','dus','qty',1)),0,'tunai');
  update sales set sale_date = d-6, number = s2::text where id = s2; update stock_moves set created_at = (d-6)::timestamp at time zone 'Asia/Jakarta' + interval '11 hours' where ref_id = s2;
  perform sale_create(s3,k,'ecer',jsonb_build_array(jsonb_build_object('product_id',p,'unit','botol','qty',12)),0,'tunai');
  update sales set sale_date = d-5, number = s3::text where id = s3; update stock_moves set created_at = (d-5)::timestamp at time zone 'Asia/Jakarta' + interval '11 hours' where ref_id = s3;
  perform sale_return_create(gen_random_uuid(), s3, jsonb_build_array(jsonb_build_object('line_id',(select id from sale_lines where sale_id = s3),'qty',2)),'tunai','salah ambil');
  update stock_moves set created_at = (d-4)::timestamp at time zone 'Asia/Jakarta' + interval '12 hours' where product_id = p and kind = 'retur_jual';
  perform sale_create(sv,k,'ecer',jsonb_build_array(jsonb_build_object('product_id',p,'unit','dus','qty',1)),0,'tunai');
  perform sale_void(sv,'Salah catat');
  update sales set sale_date = d-3, number = sv::text where id = sv; update stock_moves set created_at = (d-3)::timestamp at time zone 'Asia/Jakarta' + interval '13 hours' where ref_id = sv;
  -- penjualan hari ini (belum penuh) tidak masuk rata-rata
  perform sale_create(gen_random_uuid(),k,'ecer',jsonb_build_array(jsonb_build_object('product_id',p,'unit','botol','qty',1)),0,'tunai');

  select stock into stock_before from products where id = p;
  select count(*) into moves_before from stock_moves where kos_id = k;
  select count(*) into cash_before from cash_entries where kos_id = k;

  r := buy_plan_data(k, 28);
  select x into strict row_data from jsonb_array_elements(r->'rows') x where x->>'id' = p::text;
  st := row_data->'demand28';
  insert into t_out values
    ('periode 28 hari penuh', (r->>'days')::int = 28 and (r->>'from')::date = d-28 and (r->>'to')::date = d-1),
    ('jendela 28 hari tercatat', (st->>'window_days')::int = 28),
    ('11 hari kosong seharian dikeluarkan', (st->>'empty_days')::int = 11 and (st->>'exposure_days')::int = 17),
    ('terjual kotor 34 + 12 (1 dus) + 12, batal & hari ini tidak dihitung', (st->>'sold_gross')::numeric = 58),
    ('retur 2 botol mengurangi', (st->>'returned')::numeric = 2 and (st->>'sold_net')::numeric = 56),
    ('hari ada penjualan = 3', (st->>'sold_days')::int = 3),
    ('stok tetap dari stock_suggestion_data', (row_data->>'stock')::numeric = stock_before),
    ('min_stock kosong = 0 (belum diatur)', (row_data->>'min_stock')::numeric = 0),
    ('pemasok & satuan dus dari pembelian', row_data->>'supplier_id' = sup::text and row_data->'units'->0->>'name' = 'dus');

  select x into strict row_data from jsonb_array_elements(r->'rows') x where x->>'id' = baru::text;
  insert into t_out values ('produk baru ikut dianalisis tanpa penjualan', (row_data->'demand28'->>'sold_net')::numeric = 0
    and (row_data->'demand28'->>'window_days')::int = 0);

  r := buy_plan_data(k, 28, p);
  insert into t_out values ('rincian: 28 baris harian + transaksi sumber', jsonb_array_length(r->'daily') = 28 and jsonb_array_length(r->'sales_sources') >= 2),
    ('rincian: hari d-10 kosong, d-8 tidak', exists (select 1 from jsonb_array_elements(r->'daily') x where (x->>'day')::date = d-10 and (x->>'empty')::boolean)
      and exists (select 1 from jsonb_array_elements(r->'daily') x where (x->>'day')::date = d-8 and not (x->>'empty')::boolean));
  insert into t_out values ('periode tak dikenal → 28', (buy_plan_data(k, 999)->>'days')::int = 28),
    ('periode 14 diterima', (buy_plan_data(k, 14)->>'days')::int = 14);

  b := buy_budget(k, 14);
  insert into t_out values
    ('anggaran: kas+bank = jurnal Manajemen Dana', (b->>'kas')::numeric + (b->>'bank')::numeric = fund_cash_at(k, d)),
    ('anggaran: kewajiban = fund_obligations', b->'kewajiban' = fund_obligations(k, 14)),
    ('anggaran: utang pemasok 120.000 jatuh tempo d+5', (b->'kewajiban'->>'utang_usaha')::numeric = 120000),
    ('anggaran: periode kewajiban', (b->>'until')::date = d+14 and (b->>'days')::int = 14);

  -- melihat saran tidak mengubah stok maupun kas
  insert into t_out values ('tanpa perubahan stok/kas', (select stock from products where id = p) = stock_before
    and (select count(*) from stock_moves where kos_id = k) = moves_before and (select count(*) from cash_entries where kos_id = k) = cash_before);

  -- staf gudang (stock tanpa finance): data stok boleh, anggaran tidak
  perform set_config('request.jwt.claim.sub','5a5a0001-0000-4000-8000-000000000002',true);
  perform set_config('request.jwt.claims','{"sub":"5a5a0001-0000-4000-8000-000000000002"}',true);
  insert into t_out values ('gudang: data saran terbuka', jsonb_array_length(buy_plan_data(k,28)->'rows') = 2 and not (buy_plan_data(k,28)->>'finance')::boolean),
    ('gudang: anggaran tertutup', (buy_budget(k,14)->>'allowed')::boolean = false and buy_budget(k,14)->'kas' is null);

  perform set_config('request.jwt.claim.sub','5a5a0001-0000-4000-8000-000000000003',true);
  perform set_config('request.jwt.claims','{"sub":"5a5a0001-0000-4000-8000-000000000003"}',true);
  begin perform buy_plan_data(k,28); insert into t_out values ('orang luar ditolak (data)', false);
  exception when others then insert into t_out values ('orang luar ditolak (data)', sqlerrm = 'Tidak punya akses ke Saran Belanja Stok'); end;
  begin perform buy_budget(k,14); insert into t_out values ('orang luar ditolak (anggaran)', false);
  exception when others then insert into t_out values ('orang luar ditolak (anggaran)', sqlerrm = 'Tidak punya akses ke Saran Belanja Stok'); end;
end $$;

select name, ok from t_out order by ok, name;
select case when bool_and(ok) and count(*) >= 20 then 'LULUS ' || count(*) else 'GAGAL' end as hasil from t_out;
rollback;
