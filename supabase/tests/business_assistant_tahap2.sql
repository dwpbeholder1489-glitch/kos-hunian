-- Asisten Bisnis tahap 2: produk & stok, pembelian dari nota, penjualan, kasbon/utang, setoran modal, kas <-> bank.
-- Jalankan di database uji yang sudah memuat semua migrasi. Lulus = tidak ada ERROR (semua assert lolos). Data dibatalkan di akhir.
\set ON_ERROR_STOP on
begin;
insert into auth.users(id, email) values
  ('0be00000-0000-0000-0000-000000000001', 'asisten2-owner@example.test'),
  ('0be00000-0000-0000-0000-000000000002', 'asisten2-other@example.test');
insert into public.kos(id, name, owner_id, plan, paid_until, setup_status, business_type) values
  ('0be00000-0000-0000-0000-000000000010', 'Simulasi Toko Asisten 2', '0be00000-0000-0000-0000-000000000001', 'pro', current_date + 30, 'active', 'retail'),
  ('0be00000-0000-0000-0000-000000000020', 'Simulasi toko lain', '0be00000-0000-0000-0000-000000000002', 'pro', current_date + 30, 'active', 'retail'),
  ('0be00000-0000-0000-0000-000000000030', 'Simulasi kos asisten', '0be00000-0000-0000-0000-000000000001', 'pro', current_date + 30, 'active', 'properti');
insert into public.kos_members(kos_id, user_id, role) values
  ('0be00000-0000-0000-0000-000000000010', '0be00000-0000-0000-0000-000000000001', 'pemilik'),
  ('0be00000-0000-0000-0000-000000000020', '0be00000-0000-0000-0000-000000000002', 'pemilik'),
  ('0be00000-0000-0000-0000-000000000030', '0be00000-0000-0000-0000-000000000001', 'pemilik')
on conflict do nothing;
insert into public.business_modules(kos_id, module_code, active)
select k, m, true from unnest(array['0be00000-0000-0000-0000-000000000010', '0be00000-0000-0000-0000-000000000030']::uuid[]) k,
  unnest(array['u_akuntansi', 'r_barang', 'r_belanja', 'r_kontak', 'r_kasir', 'r_kas']) m
on conflict (kos_id, module_code) do update set active = true;
insert into public.contacts(id, kos_id, kind, name) values
  ('0be00000-0000-0000-0000-0000000000a1', '0be00000-0000-0000-0000-000000000010', 'supplier', 'CV Sumber Beras'),
  ('0be00000-0000-0000-0000-0000000000a2', '0be00000-0000-0000-0000-000000000010', 'pelanggan', 'Bu Sari'),
  ('0be00000-0000-0000-0000-0000000000a9', '0be00000-0000-0000-0000-000000000020', 'pelanggan', 'Pelanggan toko lain');

create temp table t_state(key text primary key, val text);
grant all on t_state to anon, authenticated;

create function pg_temp.as_owner() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', '0be00000-0000-0000-0000-000000000001', true);
  perform set_config('request.jwt.claims', '{"sub":"0be00000-0000-0000-0000-000000000001","role":"authenticated"}', true);
end $$;
create function pg_temp.bal(c uuid) returns numeric language sql security definer as $$ select public.contact_balance(c) $$;
grant execute on function pg_temp.bal(uuid) to anon, authenticated;
create function pg_temp.as_anon() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
end $$;

-- 0. Data awal lewat jalur aplikasi (pemilik): barang + kasbon Bu Sari 50rb.
do $$
declare k constant uuid := '0be00000-0000-0000-0000-000000000010'; v_id uuid;
begin
  perform pg_temp.as_owner();
  set local role authenticated;
  v_id := public.product_save(k, null, 'Beras Pandan Wangi', 'kg', 12000, 5,
    '[{"price_retail":15000},{"name":"Karung 5 kg","content_qty":5,"price_retail":72000}]'::jsonb, 20, 'BRS-01');
  insert into t_state values ('beras', v_id);
  v_id := public.product_save(k, null, 'Gula Pasir', 'kg', 14000, 0, '[{"price_retail":17000}]'::jsonb, 10, null);
  insert into t_state values ('gula', v_id);
  perform public.sale_create('0be00000-0000-0000-0000-0000000000f1', k, 'ecer',
    jsonb_build_array(jsonb_build_object('product_id', (select val from t_state where key = 'beras'), 'unit', 'kg', 'qty', 2, 'price', 25000)),
    0, 'kasbon', null, '0be00000-0000-0000-0000-0000000000a2', null, 'Kasbon awal uji', null);
  assert pg_temp.bal('0be00000-0000-0000-0000-0000000000a2') = 50000, 'Kasbon awal 50rb';
  reset role;
end $$;

-- 1. Akses + dua klien; mode pratinjau dinyalakan.
do $$
declare
  k constant uuid := '0be00000-0000-0000-0000-000000000010';
  verifier constant text := repeat('c', 43);
  challenge constant text := rtrim(translate(encode(extensions.digest(verifier, 'sha256'), 'base64'), '+/', '-_'), '=');
  code text; t jsonb;
begin
  perform pg_temp.as_owner();
  set local role authenticated;
  perform public.assistant_read_set(k, true);
  code := public.assistant_oauth_issue(k, challenge, 'claude');
  reset role;
  perform pg_temp.as_anon();
  set local role anon;
  t := public.assistant_oauth_exchange(code, verifier, 'claude');
  insert into t_state values ('tok', t->>'access_token');
  reset role;
end $$;

-- 2. Kemampuan per jenis bisnis + alat baca.
do $$
declare
  tok text := (select val from t_state where key = 'tok');
  r jsonb;
begin
  perform pg_temp.as_anon();
  set local role anon;
  r := public.assistant_mcp_call(tok, null, null);
  assert r->'tools' ? 'cari_produk' and r->'tools' ? 'draf_pembelian' and r->'tools' ? 'draf_penjualan'
     and r->'tools' ? 'kontak' and r->'tools' ? 'draf_bayar_kontak' and not (r->'tools' ? 'pendidikan'), 'Kemampuan toko: ' || (r->'tools')::text;
  r := public.assistant_mcp_call(tok, 'info_bisnis', '{}');
  assert r->'jenis_transaksi' @> '[{"kode":"setoran_modal"},{"kode":"setor_bank"}]' and r->'kemampuan' ? 'saran_belanja', 'Info bisnis tahap 2';

  r := public.assistant_mcp_call(tok, 'cari_produk', '{"cari":"beras"}');
  assert (r->>'ok')::boolean and jsonb_array_length(r->'produk') = 1, 'Cari produk: ' || r::text;
  assert r->'produk'->0->'satuan' @> '[{"nama":"Karung 5 kg","isi":5,"harga_ecer":72000}]', 'Satuan & harga ikut';
  assert (r->'produk'->0->>'stok')::numeric = 18, 'Stok 20 - 2 terjual';
  r := public.assistant_mcp_call(tok, 'cari_produk', '{"cari":"BRS-01"}');
  assert jsonb_array_length(r->'produk') = 1, 'Cari dengan kode';
  r := public.assistant_mcp_call(tok, 'riwayat_stok', jsonb_build_object('produk_id', (select val from t_state where key = 'beras')));
  assert (r->>'ok')::boolean and jsonb_array_length(r->'riwayat') = 2, 'Riwayat stok awal + jual: ' || r::text;
  r := public.assistant_mcp_call(tok, 'kontak', '{"jenis":"pelanggan"}');
  assert r->'kontak' @> '[{"nama":"Bu Sari","saldo":50000}]' and not (r::text like '%Pelanggan toko lain%'), 'Kontak & kasbon, tanpa bocor';
  r := public.assistant_mcp_call(tok, 'penjualan', jsonb_build_object('from', (now() at time zone 'Asia/Jakarta')::date - 7, 'to', (now() at time zone 'Asia/Jakarta')::date));
  assert (r->>'ok')::boolean and r->'data' is not null, 'Laporan penjualan: ' || left(r::text, 300);
  r := public.assistant_mcp_call(tok, 'saran_belanja', '{}');
  assert (r->>'ok')::boolean, 'Saran belanja';
  r := public.assistant_mcp_call(tok, 'pendidikan', '{}');
  assert r->>'code' = 'tidak_tersedia', 'Alat pendidikan tidak berlaku untuk toko';
  r := public.assistant_mcp_call(tok, 'draf_pembelian', '{}');
  assert r->>'code' = 'mode_baca_saja', 'Draf ditolak di mode baca saja';
  reset role;
  perform pg_temp.as_owner();
  set local role authenticated;
  perform public.assistant_mode_set('0be00000-0000-0000-0000-000000000010', true);
  reset role;
end $$;

delete from public.assistant_read_activity where kos_id = '0be00000-0000-0000-0000-000000000010';
-- 3. Draf: tidak ada yang tercatat; data kurang ditolak (tidak ditebak); jurnal hasil uji coba fungsi resmi.
do $$
declare
  k constant uuid := '0be00000-0000-0000-0000-000000000010';
  tok text := (select val from t_state where key = 'tok');
  beras text := (select val from t_state where key = 'beras');
  gula text := (select val from t_state where key = 'gula');
  today text := ((now() at time zone 'Asia/Jakarta')::date)::text;
  r jsonb; r2 jsonb;
  n_p int := (select count(*) from public.purchases where kos_id = k);
  n_s int := (select count(*) from public.sales where kos_id = k);
  n_m int := (select count(*) from public.stock_moves where kos_id = k);
  n_l int := (select count(*) from public.acct_lines where kos_id = k);
  n_d int := (select count(*) from public.debt_payments where kos_id = k);
  n_c int := (select count(*) from public.cash_entries where kos_id = k);
  n_pr int := (select count(*) from public.products where kos_id = k);
begin
  perform pg_temp.as_anon();
  set local role anon;
  -- Pembelian dari nota: cara bayar / status / harga tidak boleh ditebak.
  r := public.assistant_mcp_call(tok, 'draf_pembelian', jsonb_build_object('tanggal', today, 'supplier_id', '0be00000-0000-0000-0000-0000000000a1',
         'baris', jsonb_build_array(jsonb_build_object('produk_id', beras, 'satuan', 'Karung 5 kg', 'jumlah', 4))));
  assert r->>'code' = 'perlu_dilengkapi' and r->'problems' @> '[{"field":"cara_bayar"},{"field":"status"}]'
     and r::text like '%harga beli dari nota wajib%', 'Pembelian tanpa cara bayar/status/harga ditolak: ' || r::text;
  r := public.assistant_mcp_call(tok, 'draf_pembelian', jsonb_build_object('tanggal', today, 'supplier_id', '0be00000-0000-0000-0000-0000000000a1',
         'cara_bayar', 'utang', 'status', 'terima', 'nomor_nota', 'INV-778', 'jatuh_tempo', ((now() at time zone 'Asia/Jakarta')::date + 14)::text,
         'baris', jsonb_build_array(jsonb_build_object('produk_id', beras, 'satuan', 'Sak', 'jumlah', 4, 'harga', 70000))));
  assert r->>'code' = 'perlu_dilengkapi' and r::text like '%Karung 5 kg%', 'Satuan salah ditolak dengan pilihan';
  r := public.assistant_mcp_call(tok, 'draf_pembelian', jsonb_build_object('tanggal', today, 'supplier_id', '0be00000-0000-0000-0000-0000000000a1',
         'cara_bayar', 'utang', 'status', 'terima', 'nomor_nota', 'INV-778', 'jatuh_tempo', ((now() at time zone 'Asia/Jakarta')::date + 14)::text,
         'baris', jsonb_build_array(jsonb_build_object('produk_id', beras, 'satuan', 'Karung 5 kg', 'jumlah', 4, 'harga', 70000),
                                    jsonb_build_object('produk_id', gula, 'satuan', 'kg', 'jumlah', 10, 'harga', 14000))));
  assert (r->>'ok')::boolean and (r->>'total')::numeric = 420000, 'Draf pembelian 420rb: ' || r::text;
  assert r->'peringatan' @> '[{"code":"harga_modal_berubah"}]', 'Harga beli beras naik (60rb → 70rb per karung) terdeteksi';
  assert r->'jurnal' @> '[{"debit":420000}]' and r->'jurnal' @> '[{"kredit":420000}]', 'Jurnal uji coba persediaan ↔ utang: ' || (r->'jurnal')::text;
  insert into t_state values ('d_beli', r->'draf'->>'id');
  r2 := public.assistant_mcp_call(tok, 'draf_pembelian', jsonb_build_object('tanggal', today, 'supplier_id', '0be00000-0000-0000-0000-0000000000a1',
         'cara_bayar', 'utang', 'status', 'terima', 'nomor_nota', 'INV-778', 'jatuh_tempo', ((now() at time zone 'Asia/Jakarta')::date + 14)::text,
         'baris', jsonb_build_array(jsonb_build_object('produk_id', beras, 'satuan', 'Karung 5 kg', 'jumlah', 4, 'harga', 70000),
                                    jsonb_build_object('produk_id', gula, 'satuan', 'kg', 'jumlah', 10, 'harga', 14000))));
  assert r2->'draf'->>'id' = r->'draf'->>'id' and (r2->'draf'->>'sudah_ada')::boolean, 'Kirim ulang = draf sama';

  -- Penjualan: harga dari aturan PRASARA, bukan dari asisten.
  r := public.assistant_mcp_call(tok, 'draf_penjualan', jsonb_build_object('cara_bayar', 'kasbon',
         'baris', jsonb_build_array(jsonb_build_object('produk_id', beras, 'satuan', 'Karung 5 kg', 'jumlah', 1))));
  assert r->>'code' = 'perlu_dilengkapi' and r->'problems' @> '[{"field":"pelanggan_id"}]', 'Kasbon tanpa pelanggan ditolak';
  r := public.assistant_mcp_call(tok, 'draf_penjualan', jsonb_build_object('cara_bayar', 'tunai',
         'baris', jsonb_build_array(jsonb_build_object('produk_id', beras, 'satuan', 'Karung 5 kg', 'jumlah', 1),
                                    jsonb_build_object('produk_id', gula, 'satuan', 'kg', 'jumlah', 2))));
  assert (r->>'ok')::boolean and (r->>'total')::numeric = 106000, 'Total penjualan dari harga katalog 72rb + 2×17rb: ' || r::text;
  assert r->'jurnal' @> '[{"debit":106000}]', 'Jurnal penjualan uji coba';
  insert into t_state values ('d_jual', r->'draf'->>'id');

  -- Terima kasbon Bu Sari: melebihi sisa ditolak.
  r := public.assistant_mcp_call(tok, 'draf_bayar_kontak', jsonb_build_object('kontak_id', '0be00000-0000-0000-0000-0000000000a2', 'jumlah', 60000, 'tanggal', today, 'akun', 'kas'));
  assert r->>'code' = 'perlu_dilengkapi', 'Bayar melebihi sisa kasbon ditolak';
  r := public.assistant_mcp_call(tok, 'draf_bayar_kontak', jsonb_build_object('kontak_id', '0be00000-0000-0000-0000-0000000000a9', 'jumlah', 1000, 'tanggal', today, 'akun', 'kas'));
  assert r->>'code' = 'perlu_dilengkapi', 'Kontak bisnis lain ditolak';
  r := public.assistant_mcp_call(tok, 'draf_bayar_kontak', jsonb_build_object('kontak_id', '0be00000-0000-0000-0000-0000000000a2', 'jumlah', 30000, 'tanggal', today, 'akun', 'kas'));
  assert (r->>'ok')::boolean and r->'rincian' @> '[{"label":"Sisa sesudah","value":20000}]', 'Draf terima kasbon 30rb: ' || r::text;
  insert into t_state values ('d_kasbon', r->'draf'->>'id');

  -- Stok rusak 1 kg gula; produk baru tanpa harga ditolak; ubah harga beras.
  r := public.assistant_mcp_call(tok, 'draf_stok', jsonb_build_object('produk_id', gula, 'alasan', 'rusak', 'jumlah', 1, 'keterangan', 'Bocor'));
  assert (r->>'ok')::boolean and r->'rincian' @> '[{"label":"Perubahan stok","value":"-1"}]', 'Draf stok rusak: ' || r::text;
  insert into t_state values ('d_stok', r->'draf'->>'id');
  r := public.assistant_mcp_call(tok, 'draf_produk', '{"nama":"Minyak Goreng 1L","satuan_utama":"botol"}');
  assert r->>'code' = 'perlu_dilengkapi' and r->'problems' @> '[{"field":"harga_ecer"}]', 'Produk baru tanpa harga jual ditolak';
  r := public.assistant_mcp_call(tok, 'draf_produk', '{"nama":"Minyak Goreng 1L","satuan_utama":"botol","harga_ecer":18000,"modal":15500,"satuan_lain":[{"nama":"Dus","isi":12}]}');
  assert r->>'code' = 'perlu_dilengkapi' and r->'problems' @> '[{"field":"satuan_lain"}]', 'Satuan lain tanpa harga ditolak: ' || r::text;
  r := public.assistant_mcp_call(tok, 'draf_produk', '{"nama":"Minyak Goreng 1L","satuan_utama":"botol","harga_ecer":18000,"modal":15500,"satuan_lain":[{"nama":"Dus","isi":12,"harga_ecer":205000}]}');
  assert (r->>'ok')::boolean, 'Draf produk baru: ' || r::text;
  insert into t_state values ('d_produk', r->'draf'->>'id');
  r := public.assistant_mcp_call(tok, 'draf_produk', jsonb_build_object('produk_id', beras, 'satuan_lain', jsonb_build_array(jsonb_build_object('nama', 'Karung 5 kg', 'harga_ecer', 80000))));
  assert (r->>'ok')::boolean and r->'baris' @> '[{"nama":"Karung 5 kg","harga_ecer":80000},{"nama":"kg","harga_ecer":15000}]', 'Draf ubah harga: ' || r::text;
  insert into t_state values ('d_harga', r->'draf'->>'id');
  r := public.assistant_mcp_call(tok, 'draf_produk', jsonb_build_object('produk_id', beras, 'satuan_utama', 'karung'));
  assert r->>'code' = 'perlu_dilengkapi', 'Satuan utama tidak diubah lewat asisten';

  -- Kas: setoran modal, setor ke bank.
  r := public.assistant_mcp_call(tok, 'pratinjau_transaksi', jsonb_build_object('jenis', 'setoran_modal', 'jumlah', 1000000, 'tanggal', today, 'akun', 'bank'));
  assert (r->>'ok')::boolean and r->'jurnal'->1->>'akun' = 'Modal pemilik', 'Setoran modal: ' || r::text;
  insert into t_state values ('d_modal', r->'draf'->>'id');
  r := public.assistant_mcp_call(tok, 'pratinjau_transaksi', jsonb_build_object('jenis', 'setor_bank', 'jumlah', 50000, 'tanggal', today));
  assert (r->>'ok')::boolean and r->'jurnal'->0->>'akun' = 'Bank' and r->'jurnal'->1->>'akun' = 'Kas', 'Setor kas ke bank: ' || r::text;
  insert into t_state values ('d_setor', r->'draf'->>'id');
  reset role;

  assert (select count(*) from public.purchases where kos_id = k) = n_p, 'Tidak ada pembelian tercatat';
  assert (select count(*) from public.sales where kos_id = k) = n_s, 'Tidak ada penjualan tercatat';
  assert (select count(*) from public.stock_moves where kos_id = k) = n_m, 'Stok tidak berubah';
  assert (select count(*) from public.acct_lines where kos_id = k) = n_l, 'Jurnal tidak berubah';
  assert (select count(*) from public.debt_payments where kos_id = k) = n_d, 'Pembayaran tidak tercatat';
  assert (select count(*) from public.cash_entries where kos_id = k) = n_c, 'Kas tidak berubah';
  assert (select count(*) from public.products where kos_id = k) = n_pr, 'Produk tidak bertambah';
  assert not exists (select 1 from prasara_private.invoice_intake_receipts where business_id = k), 'Nomor nota belum dipesan';
end $$;

-- 4. Isolasi: pemilik lain tidak bisa membuka/menyimpan draf.
do $$
begin
  perform set_config('request.jwt.claim.sub', '0be00000-0000-0000-0000-000000000002', true);
  perform set_config('request.jwt.claims', '{"sub":"0be00000-0000-0000-0000-000000000002","role":"authenticated"}', true);
  set local role authenticated;
  begin
    perform public.assistant_draft_decide((select val from t_state where key = 'd_beli')::uuid, 'simpan');
    raise exception 'Pengguna lain bisa menyimpan draf';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.assistant_draft_get((select val from t_state where key = 'd_jual')::uuid);
    raise exception 'Pengguna lain bisa membuka draf';
  exception when insufficient_privilege then null;
  end;
  reset role;
end $$;

-- 5. Pemilik menyimpan: hasil sama dengan jalur aplikasi; simpan ulang tidak dobel.
do $$
declare
  k constant uuid := '0be00000-0000-0000-0000-000000000010';
  beras uuid := (select val from t_state where key = 'beras');
  gula uuid := (select val from t_state where key = 'gula');
  r jsonb; g jsonb;
begin
  perform pg_temp.as_owner();
  set local role authenticated;
  g := public.assistant_draft_get((select val from t_state where key = 'd_beli')::uuid);
  assert (g->'check'->>'ok')::boolean and jsonb_array_length(g->'check'->'journal') >= 2, 'Pemilik melihat pemeriksaan & jurnal: ' || g::text;

  r := public.assistant_draft_decide((select val from t_state where key = 'd_beli')::uuid, 'simpan');
  assert (r->>'ok')::boolean and r->>'ref_table' = 'purchases' and (r->>'jurnal_seimbang')::boolean and (r->>'jurnal_baris')::int >= 2, 'Pembelian tersimpan: ' || r::text;
  assert (select stock from public.products where id = beras) = 38, 'Stok beras 18 + 4 karung × 5 kg';
  assert (select cost from public.products where id = beras) = round((18 * 12000 + 20 * 14000) / 38.0, 2), 'HPP rata-rata bergerak';
  assert pg_temp.bal('0be00000-0000-0000-0000-0000000000a1') = 420000, 'Utang supplier 420rb';
  reset role;
  assert exists (select 1 from prasara_private.invoice_intake_receipts where business_id = k and kind = 'purchase' and reference_key = 'inv-778'), 'Nomor nota dipesan';
  set local role authenticated;
  r := public.assistant_draft_decide((select val from t_state where key = 'd_beli')::uuid, 'simpan');
  assert (r->>'sudah_disimpan')::boolean, 'Simpan ulang idempoten';
  assert (select count(*) from public.purchases where kos_id = k) = 1, 'Tetap satu pembelian';

  r := public.assistant_draft_decide((select val from t_state where key = 'd_jual')::uuid, 'simpan');
  assert r->>'ref_table' = 'sales' and (r->'hasil'->>'total')::numeric = 106000 and (r->>'jurnal_seimbang')::boolean, 'Penjualan tersimpan: ' || r::text;
  r := public.assistant_draft_decide((select val from t_state where key = 'd_kasbon')::uuid, 'simpan');
  assert r->>'ref_table' = 'debt_payments' and pg_temp.bal('0be00000-0000-0000-0000-0000000000a2') = 20000, 'Kasbon tersisa 20rb';
  r := public.assistant_draft_decide((select val from t_state where key = 'd_stok')::uuid, 'simpan');
  assert r->>'ref_table' = 'stock_moves' and (select stock from public.products where id = gula) = 10 + 10 - 2 - 1, 'Stok gula 17: ' || r::text;
  r := public.assistant_draft_decide((select val from t_state where key = 'd_produk')::uuid, 'simpan');
  assert r->>'ref_table' = 'products' and exists (select 1 from public.product_units u join public.products p on p.id = u.product_id
    where p.kos_id = k and p.name = 'Minyak Goreng 1L' and u.name = 'Dus' and u.qty = 12 and u.price_retail = 205000), 'Produk baru tersimpan';
  r := public.assistant_draft_decide((select val from t_state where key = 'd_harga')::uuid, 'simpan');
  assert (select price_retail from public.product_units where product_id = beras and name = 'Karung 5 kg') = 80000
     and (select price_retail from public.product_units where product_id = beras and name = 'kg') = 15000
     and (select sku from public.products where id = beras) = 'BRS-01', 'Harga karung berubah, lainnya tetap';
  r := public.assistant_draft_decide((select val from t_state where key = 'd_modal')::uuid, 'simpan');
  assert r->>'ref_table' = 'cash_entries' and (r->>'jurnal_seimbang')::boolean, 'Setoran modal tersimpan';
  r := public.assistant_draft_decide((select val from t_state where key = 'd_setor')::uuid, 'simpan');
  assert exists (select 1 from public.cash_entries where id = (r->>'ref_id')::uuid and kind = 'setor_bank' and account = 'kas'), 'Setor bank seperti form Kas';

  reset role;
  assert (select count(*) from public.assistant_read_activity where kos_id = k and action = 'simpan_draf' and outcome = 'saved') = 8, 'Audit 8 simpan';
  assert (select coalesce(sum(debit), 0) = coalesce(sum(credit), 0) from public.acct_lines where kos_id = k), 'Buku besar tetap seimbang';
end $$;

delete from public.assistant_read_activity where kos_id = '0be00000-0000-0000-0000-000000000010' and action <> 'simpan_draf';
-- 6. Nomor nota yang sama ditolak; bisnis properti tidak mendapat alat Kasir.
do $$
declare
  k constant uuid := '0be00000-0000-0000-0000-000000000010';
  tok text := (select val from t_state where key = 'tok');
  today text := ((now() at time zone 'Asia/Jakarta')::date)::text;
  r jsonb;
begin
  perform pg_temp.as_anon();
  set local role anon;
  r := public.assistant_mcp_call(tok, 'draf_pembelian', jsonb_build_object('tanggal', today, 'supplier_id', '0be00000-0000-0000-0000-0000000000a1',
         'cara_bayar', 'tunai', 'status', 'terima', 'nomor_nota', 'inv-778',
         'baris', jsonb_build_array(jsonb_build_object('produk_id', (select val from t_state where key = 'gula'), 'satuan', 'kg', 'jumlah', 1, 'harga', 14000))));
  assert r->>'code' = 'perlu_dilengkapi' and r::text like '%sudah pernah dicatat%', 'Nota dobel ditolak: ' || r::text;
  reset role;
  assert not (prasara_private.assistant_caps((select x from public.kos x where id = '0be00000-0000-0000-0000-000000000030')) @> array['draf_penjualan']),
    'Bisnis properti tanpa alat Kasir';
  assert prasara_private.assistant_caps((select x from public.kos x where id = '0be00000-0000-0000-0000-000000000030')) @> array['draf_pembelian'],
    'Bisnis properti tetap bisa pembelian';
end $$;

-- 7. Bisnis pendidikan (les): alat tagihan peserta, pembayaran sebagian lewat edu_bill_pay resmi.
do $$
declare
  k constant uuid := '0be00000-0000-0000-0000-000000000040';
  verifier constant text := repeat('e', 43);
  challenge constant text := rtrim(translate(encode(extensions.digest(verifier, 'sha256'), 'base64'), '+/', '-_'), '=');
  today text := ((now() at time zone 'Asia/Jakarta')::date)::text;
  code text; tok text; r jsonb; bill uuid; did uuid;
begin
  insert into public.kos(id, name, owner_id, plan, paid_until, setup_status, business_type, category_code)
  values (k, 'Simulasi Les Asisten', '0be00000-0000-0000-0000-000000000001', 'pro', current_date + 30, 'active', 'kustom', 'pendidikan');
  insert into public.kos_members(kos_id, user_id, role) values (k, '0be00000-0000-0000-0000-000000000001', 'pemilik') on conflict do nothing;
  insert into public.business_modules(kos_id, module_code, active) values (k, 'u_akuntansi', true)
  on conflict (kos_id, module_code) do update set active = true;
  perform pg_temp.as_owner();
  set local role authenticated;
  perform public.bb_use_template(k, 'bb_pendidikan');
  did := (public.bb_record_save(gen_random_uuid(), k, (select id from public.bb_objects where kos_id = k and key = 'siswa'), '{"nama":"Andi Uji"}'::jsonb, null)->>'id')::uuid;
  bill := (public.edu_bill_create(k, jsonb_build_object('request_id', gen_random_uuid(), 'period', date_trunc('month', current_date)::date,
    'due', current_date + 7, 'kind', 'Biaya Program', 'cycle', 'Bulanan', 'base', 300000,
    'people', jsonb_build_array(did)))->>0)::uuid;
  perform public.assistant_read_set(k, true);
  perform public.assistant_mode_set(k, true);
  code := public.assistant_oauth_issue(k, challenge, 'chatgpt');
  reset role;

  perform pg_temp.as_anon();
  set local role anon;
  tok := public.assistant_oauth_exchange(code, verifier, 'chatgpt')->>'access_token';
  r := public.assistant_mcp_call(tok, null, null);
  assert r->'tools' ?& array['pendidikan', 'draf_bayar_peserta'] and not (r->'tools' ? 'draf_penjualan') and not (r->'tools' ? 'cari_produk'),
    'Les: alat pendidikan, tanpa Kasir/barang: ' || (r->'tools')::text;
  r := public.assistant_mcp_call(tok, 'pendidikan', '{}'::jsonb);
  assert (r->>'ok')::boolean and jsonb_array_length(r->'tagihan_terbuka') = 1 and (r->'tagihan_terbuka'->0->>'sisa')::numeric = 300000, 'Tagihan terbuka: ' || r::text;
  r := public.assistant_mcp_call(tok, 'draf_bayar_peserta', jsonb_build_object('tagihan_id', bill, 'jumlah', 400000, 'tanggal', today, 'metode', 'Tunai', 'akun', 'kas'));
  assert r->>'code' = 'perlu_dilengkapi', 'Bayar melebihi sisa ditolak: ' || r::text;
  r := public.assistant_mcp_call(tok, 'draf_bayar_peserta', jsonb_build_object('tagihan_id', bill, 'jumlah', 100000, 'tanggal', today, 'metode', 'Tunai', 'akun', 'kas'));
  assert (r->>'ok')::boolean, 'Draf bayar peserta: ' || r::text;
  did := (r->'draf'->>'id')::uuid;
  reset role;
  assert not exists (select 1 from public.cash_entries where kos_id = k), 'Pratinjau tidak mencatat kas';

  perform pg_temp.as_owner();
  set local role authenticated;
  r := public.assistant_draft_decide(did, 'simpan');
  assert (r->>'ok')::boolean and r->>'ref_table' = 'cash_entries' and (r->>'jurnal_seimbang')::boolean, 'Bayar peserta tersimpan: ' || r::text;
  r := public.assistant_draft_decide(did, 'simpan');
  assert (r->>'sudah_disimpan')::boolean, 'Simpan ulang idempoten';
  reset role;
  assert (select balance from public.edu_bill_rows(k, bill)) = 200000 and exists (select 1 from public.cash_entries where id = did and amount = 100000),
    'Sisa tagihan 200rb, kas id = draf';
  assert (select count(*) from public.cash_entries where kos_id = k) = 1, 'Tidak dobel';
end $$;

select 'LULUS business_assistant_tahap2' as hasil;
rollback;
