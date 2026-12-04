-- Asisten Bisnis tahap 1: ChatGPT + Claude, refresh token, mode Pratinjau, draf → simpan di PRASARA.
-- Jalankan di database uji yang sudah memuat semua migrasi. Lulus = tidak ada ERROR (semua assert lolos). Data dibatalkan di akhir.
\set ON_ERROR_STOP on
begin;
insert into auth.users(id, email) values
  ('0bd00000-0000-0000-0000-000000000001', 'asisten-owner@example.test'),
  ('0bd00000-0000-0000-0000-000000000002', 'asisten-other@example.test');
insert into public.kos(id, name, owner_id, plan, paid_until, setup_status, business_type) values
  ('0bd00000-0000-0000-0000-000000000010', 'Simulasi Asisten Tahap 1', '0bd00000-0000-0000-0000-000000000001', 'pro', current_date + 30, 'active', 'retail'),
  ('0bd00000-0000-0000-0000-000000000020', 'Simulasi bisnis lain', '0bd00000-0000-0000-0000-000000000002', 'pro', current_date + 30, 'active', 'retail');
insert into public.kos_members(kos_id, user_id, role) values
  ('0bd00000-0000-0000-0000-000000000010', '0bd00000-0000-0000-0000-000000000001', 'pemilik'),
  ('0bd00000-0000-0000-0000-000000000020', '0bd00000-0000-0000-0000-000000000002', 'pemilik')
on conflict do nothing;
insert into public.business_modules(kos_id, module_code, active)
values ('0bd00000-0000-0000-0000-000000000010', 'u_akuntansi', true)
on conflict (kos_id, module_code) do update set active = true;
insert into public.expense_categories(id, kos_id, name, kind) values
  ('0bd00000-0000-0000-0000-0000000000c1', '0bd00000-0000-0000-0000-000000000010', 'Listrik uji asisten', 'operasional'),
  ('0bd00000-0000-0000-0000-0000000000c2', '0bd00000-0000-0000-0000-000000000020', 'Kategori bisnis lain', 'operasional');

create temp table t_state(key text primary key, val text);
grant all on t_state to anon, authenticated;

-- 1. Pemilik mengaktifkan akses dan menyetujui ChatGPT dan Claude.
do $$
declare
  k constant uuid := '0bd00000-0000-0000-0000-000000000010';
  owner constant uuid := '0bd00000-0000-0000-0000-000000000001';
  verifier constant text := repeat('b', 43);
  challenge constant text := rtrim(translate(encode(extensions.digest(verifier, 'sha256'), 'base64'), '+/', '-_'), '=');
begin
  set local role authenticated;
  perform set_config('request.jwt.claim.sub', owner::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', owner, 'role', 'authenticated')::text, true);
  begin
    perform public.assistant_mode_set(k, true);
    raise exception 'Mode pratinjau aktif sebelum akses dinyalakan';
  exception when insufficient_privilege then null;
  end;
  perform public.assistant_read_set(k, true);
  insert into t_state values ('code_chatgpt', public.assistant_oauth_issue(k, challenge, 'chatgpt')),
                             ('code_claude', public.assistant_oauth_issue(k, challenge, 'claude'));
  begin
    perform public.assistant_oauth_issue(k, challenge, 'gemini');
    raise exception 'Klien tak dikenal diterima';
  exception when invalid_parameter_value then null;
  end;
  reset role;
end $$;

-- 2. Tukar kode (anon), refresh berotasi, kedua klien aktif bersamaan.
do $$
declare
  verifier constant text := repeat('b', 43);
  t1 jsonb; t2 jsonb; r jsonb;
begin
  set local role anon;
  assert public.assistant_oauth_exchange((select val from t_state where key = 'code_claude'), verifier, 'chatgpt') is null,
    'Kode Claude tidak boleh ditukar sebagai ChatGPT';
  t1 := public.assistant_oauth_exchange((select val from t_state where key = 'code_chatgpt'), verifier, 'chatgpt');
  t2 := public.assistant_oauth_exchange((select val from t_state where key = 'code_claude'), verifier, 'claude');
  assert t1->>'access_token' is not null and t2->>'access_token' is not null, 'Token kedua klien terbit';
  assert public.assistant_oauth_exchange((select val from t_state where key = 'code_claude'), verifier, 'claude') is null, 'Kode sekali pakai';
  assert public.assistant_mcp_call(t1->>'access_token', null, null)->>'business_name' = 'Simulasi Asisten Tahap 1', 'Token ChatGPT sah';
  assert public.assistant_mcp_call(t2->>'access_token', null, null) is not null, 'Token Claude sah bersamaan';

  r := public.assistant_oauth_refresh(t2->>'refresh_token', 'claude');
  assert r->>'access_token' is not null and r->>'refresh_token' <> t2->>'refresh_token', 'Refresh berotasi';
  assert public.assistant_oauth_refresh(t2->>'refresh_token', 'claude') is null, 'Refresh lama tidak berlaku lagi';
  assert public.assistant_oauth_refresh(r->>'refresh_token', 'chatgpt') is null, 'Refresh terikat ke klien';
  assert public.assistant_mcp_call(t2->>'access_token', null, null) is null, 'Token akses lama Claude diganti';
  insert into t_state values ('tok_chatgpt', t1->>'access_token'), ('tok_claude', r->>'access_token'), ('ref_claude', r->>'refresh_token');
  reset role;
end $$;

-- 3. Mode baca: info bisnis boleh, pratinjau ditolak; lalu pemilik menyalakan Pratinjau.
do $$
declare
  tok text := (select val from t_state where key = 'tok_claude');
  r jsonb;
  n_exp int := (select count(*) from public.expenses where kos_id = '0bd00000-0000-0000-0000-000000000010');
begin
  set local role anon;
  r := public.assistant_mcp_call(tok, 'info_bisnis', '{}');
  assert (r->>'ok')::boolean and r->'kategori_biaya' @> '[{"nama":"Listrik uji asisten"}]', 'Info bisnis berisi kategori';
  assert not (r->'kategori_biaya' @> '[{"nama":"Kategori bisnis lain"}]'), 'Kategori bisnis lain tidak bocor';
  r := public.assistant_mcp_call(tok, 'pratinjau_transaksi', '{"jenis":"prive","jumlah":20000,"tanggal":"2026-01-01","akun":"kas"}');
  assert r->>'code' = 'mode_baca_saja', 'Pratinjau ditolak di mode baca saja';
  reset role;
  set local role authenticated;
  perform set_config('request.jwt.claim.sub', '0bd00000-0000-0000-0000-000000000001', true);
  perform set_config('request.jwt.claims', '{"sub":"0bd00000-0000-0000-0000-000000000001","role":"authenticated"}', true);
  perform public.assistant_mode_set('0bd00000-0000-0000-0000-000000000010', true);
  reset role;
  assert (select count(*) from public.expenses where kos_id = '0bd00000-0000-0000-0000-000000000010') = n_exp, 'Tidak ada biaya tercatat';
end $$;

-- 4. Pratinjau tiga transaksi uji: listrik 200rb, prive 20rb, pendapatan lain 150rb. Tidak ada yang tercatat.
do $$
declare
  tok text := (select val from t_state where key = 'tok_claude');
  today text := ((now() at time zone 'Asia/Jakarta')::date)::text;
  r jsonb; r2 jsonb;
  n_exp int := (select count(*) from public.expenses where kos_id = '0bd00000-0000-0000-0000-000000000010');
  n_cash int := (select count(*) from public.cash_entries where kos_id = '0bd00000-0000-0000-0000-000000000010');
  n_lines int := (select count(*) from public.acct_lines where kos_id = '0bd00000-0000-0000-0000-000000000010');
begin
  set local role anon;
  r := public.assistant_mcp_call(tok, 'pratinjau_transaksi', jsonb_build_object('jenis', 'biaya', 'jumlah', 200000, 'tanggal', today, 'akun', 'kas', 'keterangan', 'Listrik'));
  assert r->>'code' = 'perlu_dilengkapi' and r->'problems' @> '[{"field":"kategori"}]', 'Biaya tanpa kategori ditolak, tidak ditebak';
  r := public.assistant_mcp_call(tok, 'pratinjau_transaksi', jsonb_build_object('jenis', 'biaya', 'jumlah', 200000, 'tanggal', today, 'akun', 'kas',
         'kategori_id', '0bd00000-0000-0000-0000-0000000000c2'));
  assert r->>'code' = 'perlu_dilengkapi', 'Kategori bisnis lain ditolak';
  r := public.assistant_mcp_call(tok, 'pratinjau_transaksi', jsonb_build_object('jenis', 'biaya', 'jumlah', 200000, 'tanggal', today, 'akun', 'kas',
         'kategori_id', '0bd00000-0000-0000-0000-0000000000c1', 'keterangan', 'Listrik'));
  assert (r->>'ok')::boolean and r->>'mode' = 'preview' and not (r->>'tersimpan_di_pembukuan')::boolean, 'Pratinjau listrik';
  assert jsonb_array_length(r->'jurnal') = 2 and (r->'jurnal'->0->>'debit')::numeric = 200000, 'Jurnal pratinjau 2 baris';
  assert r->'draf'->>'path' like '/integrasi?tab=asisten&draf=%', 'Tautan draf';
  insert into t_state values ('draft_listrik', r->'draf'->>'id');
  r2 := public.assistant_mcp_call(tok, 'pratinjau_transaksi', jsonb_build_object('jenis', 'biaya', 'jumlah', 200000, 'tanggal', today, 'akun', 'kas',
         'kategori_id', '0bd00000-0000-0000-0000-0000000000c1', 'keterangan', 'Listrik'));
  assert r2->'draf'->>'id' = r->'draf'->>'id' and (r2->'draf'->>'sudah_ada')::boolean, 'Kirim ulang = draf yang sama (idempoten)';

  r := public.assistant_mcp_call(tok, 'pratinjau_transaksi', jsonb_build_object('jenis', 'prive', 'jumlah', 20000, 'tanggal', today, 'akun', 'kas'));
  assert (r->>'ok')::boolean and r->'jurnal'->0->>'akun' like 'Prive%', 'Pratinjau prive';
  insert into t_state values ('draft_prive', r->'draf'->>'id');
  r := public.assistant_mcp_call(tok, 'pratinjau_transaksi', jsonb_build_object('jenis', 'pendapatan_lain', 'jumlah', 150000, 'tanggal', today, 'akun', 'kas'));
  assert (r->>'ok')::boolean and r->'jurnal'->1->>'akun' like 'Pendapatan lain%', 'Pratinjau pendapatan lain';
  insert into t_state values ('draft_lain', r->'draf'->>'id');

  r := public.assistant_mcp_call(tok, 'pratinjau_transaksi', jsonb_build_object('jenis', 'prive', 'jumlah', 20000,
         'tanggal', ((now() at time zone 'Asia/Jakarta')::date + 1)::text, 'akun', 'kas'));
  assert r->'problems' @> '[{"field":"tanggal"}]', 'Tanggal masa depan ditolak';
  r := public.assistant_mcp_call(tok, 'pratinjau_transaksi', jsonb_build_object('jenis', 'prive', 'jumlah', 20000.5, 'tanggal', today));
  assert r->'problems' @> '[{"field":"jumlah"}]' and r->'problems' @> '[{"field":"akun"}]', 'Akun tidak ditebak, jumlah bulat';
  r := public.assistant_mcp_call(tok, 'pratinjau_transaksi', jsonb_build_object('jenis', 'prive', 'jumlah', 'dua puluh', 'tanggal', today, 'akun', 'kas'));
  assert r->>'code' = 'invalid_input', 'Jumlah bukan angka ditolak';
  r := public.assistant_mcp_call(tok, 'cari_transaksi', jsonb_build_object('from', '2026-01-01', 'to', '2026-12-31'));
  assert r->>'code' = 'invalid_period', 'Pencarian > 92 hari ditolak';

  reset role;
  assert (select count(*) from public.expenses where kos_id = '0bd00000-0000-0000-0000-000000000010') = n_exp, 'Pratinjau tidak mencatat biaya';
  assert (select count(*) from public.cash_entries where kos_id = '0bd00000-0000-0000-0000-000000000010') = n_cash, 'Pratinjau tidak mencatat kas';
  assert (select count(*) from public.acct_lines where kos_id = '0bd00000-0000-0000-0000-000000000010') = n_lines, 'Pratinjau tidak membuat jurnal';
  assert (select count(*) from public.assistant_read_activity where kos_id = '0bd00000-0000-0000-0000-000000000010' and source = 'claude') >= 8,
    'Aktivitas Claude tercatat';
end $$;

-- 5. Orang lain tidak bisa membuka/menyimpan draf; anon tidak bisa memanggil fungsi draf.
do $$
begin
  set local role authenticated;
  perform set_config('request.jwt.claim.sub', '0bd00000-0000-0000-0000-000000000002', true);
  perform set_config('request.jwt.claims', '{"sub":"0bd00000-0000-0000-0000-000000000002","role":"authenticated"}', true);
  begin
    perform public.assistant_draft_get((select val from t_state where key = 'draft_listrik')::uuid);
    raise exception 'Draf terbuka untuk pengguna lain';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.assistant_draft_decide((select val from t_state where key = 'draft_listrik')::uuid, 'simpan');
    raise exception 'Draf tersimpan oleh pengguna lain';
  exception when insufficient_privilege then null;
  end;
  reset role;
  set local role anon;
  begin
    perform public.assistant_draft_decide((select val from t_state where key = 'draft_listrik')::uuid, 'simpan');
    raise exception 'Anon bisa menyimpan draf';
  exception when insufficient_privilege then null;
  end;
  reset role;
end $$;

-- 6. Pemilik menyimpan dari PRASARA: jalur resmi, jurnal seimbang, idempoten; tolak; peringatan dobel.
do $$
declare
  k constant uuid := '0bd00000-0000-0000-0000-000000000010';
  r jsonb; r2 jsonb; d jsonb;
  n_exp int := (select count(*) from public.expenses where kos_id = '0bd00000-0000-0000-0000-000000000010');
  n_cash int := (select count(*) from public.cash_entries where kos_id = '0bd00000-0000-0000-0000-000000000010');
begin
  set local role authenticated;
  perform set_config('request.jwt.claim.sub', '0bd00000-0000-0000-0000-000000000001', true);
  perform set_config('request.jwt.claims', '{"sub":"0bd00000-0000-0000-0000-000000000001","role":"authenticated"}', true);
  d := public.assistant_draft_get((select val from t_state where key = 'draft_listrik')::uuid);
  assert d->>'status' = 'menunggu' and (d->'check'->>'ok')::boolean, 'Draf terbaca pemilik';
  r := public.assistant_draft_decide((select val from t_state where key = 'draft_listrik')::uuid, 'simpan');
  assert r->>'ref_table' = 'expenses' and (r->>'jurnal_baris')::int = 2 and (r->>'jurnal_seimbang')::boolean, 'Listrik tersimpan + jurnal seimbang';
  r2 := public.assistant_draft_decide((select val from t_state where key = 'draft_listrik')::uuid, 'simpan');
  assert (r2->>'sudah_disimpan')::boolean and r2->>'ref_id' = r->>'ref_id', 'Simpan ulang tidak mencatat dua kali';
  r := public.assistant_draft_decide((select val from t_state where key = 'draft_prive')::uuid, 'simpan');
  assert r->>'ref_table' = 'cash_entries' and (r->>'jurnal_seimbang')::boolean, 'Prive tersimpan';
  assert (select created_by from public.cash_entries where id = (r->>'ref_id')::uuid) = '0bd00000-0000-0000-0000-000000000001', 'Pencatat = pemilik';
  r := public.assistant_draft_decide((select val from t_state where key = 'draft_lain')::uuid, 'tolak');
  assert r->>'status' = 'ditolak', 'Draf ditolak';
  begin
    perform public.assistant_draft_decide((select val from t_state where key = 'draft_lain')::uuid, 'simpan');
    raise exception 'Draf ditolak bisa disimpan';
  exception when invalid_parameter_value then null;
  end;
  assert (select count(*) from public.expenses where kos_id = k) = n_exp + 1, 'Tepat satu biaya baru';
  assert (select count(*) from public.cash_entries where kos_id = k) = n_cash + 1, 'Tepat satu kas baru';
  d := public.assistant_read_status(k);
  assert jsonb_array_length(d->'drafts') = 3 and d->'connections' ? 'claude' and d->'connections' ? 'chatgpt', 'Status menampilkan draf & koneksi';
  reset role;

  set local role anon;
  r := public.assistant_mcp_call((select val from t_state where key = 'tok_chatgpt'), 'pratinjau_transaksi',
         jsonb_build_object('jenis', 'biaya', 'jumlah', 200000, 'tanggal', ((now() at time zone 'Asia/Jakarta')::date)::text, 'akun', 'kas',
                            'kategori_id', '0bd00000-0000-0000-0000-0000000000c1', 'kunci', 'listrik-kedua'));
  assert r->'peringatan' @> '[{"code":"mungkin_dobel"}]' and jsonb_array_length(r->'kemungkinan_dobel') >= 1, 'Peringatan dobel';
  r := public.assistant_mcp_call((select val from t_state where key = 'tok_chatgpt'), 'cari_transaksi',
         jsonb_build_object('from', ((now() at time zone 'Asia/Jakarta')::date - 7)::text, 'to', ((now() at time zone 'Asia/Jakarta')::date)::text));
  assert jsonb_array_length(r->'transaksi') = 2, 'Cari transaksi menemukan biaya & prive yang tersimpan';
  reset role;
end $$;

-- 7. Cabut akses: semua token mati; aktif lagi kembali baca saja.
do $$
declare k constant uuid := '0bd00000-0000-0000-0000-000000000010';
begin
  set local role authenticated;
  perform set_config('request.jwt.claim.sub', '0bd00000-0000-0000-0000-000000000001', true);
  perform set_config('request.jwt.claims', '{"sub":"0bd00000-0000-0000-0000-000000000001","role":"authenticated"}', true);
  perform public.assistant_read_set(k, false);
  reset role;
  set local role anon;
  assert public.assistant_mcp_call((select val from t_state where key = 'tok_chatgpt'), null, null) is null, 'Token ChatGPT dicabut';
  assert public.assistant_mcp_call((select val from t_state where key = 'tok_claude'), null, null) is null, 'Token Claude dicabut';
  assert public.assistant_oauth_refresh((select val from t_state where key = 'ref_claude'), 'claude') is null, 'Refresh dicabut';
  reset role;
  set local role authenticated;
  perform public.assistant_read_set(k, true);
  assert not (public.assistant_read_status(k)->>'allow_drafts')::boolean, 'Aktif lagi = baca saja';
  reset role;
end $$;

select 'LULUS business_assistant_tahap1' as hasil;
rollback;
