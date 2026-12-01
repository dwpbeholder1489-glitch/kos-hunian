-- Jalankan di database uji dengan semua migrasi PRASARA.
\set ON_ERROR_STOP on
begin;
insert into auth.users(id, email) values
  ('0bc00000-0000-0000-0000-000000000001', 'chatgpt-owner@example.test'),
  ('0bc00000-0000-0000-0000-000000000002', 'chatgpt-other@example.test');
insert into public.kos(id, name, owner_id, plan, paid_until, setup_status, business_type) values
  ('0bc00000-0000-0000-0000-000000000010', 'Simulasi ChatGPT', '0bc00000-0000-0000-0000-000000000001', 'pro', current_date + 30, 'active', 'retail'),
  ('0bc00000-0000-0000-0000-000000000020', 'Simulasi bisnis lain', '0bc00000-0000-0000-0000-000000000002', 'pro', current_date + 30, 'active', 'retail');
insert into public.kos_members(kos_id, user_id, role) values
  ('0bc00000-0000-0000-0000-000000000010', '0bc00000-0000-0000-0000-000000000001', 'pemilik'),
  ('0bc00000-0000-0000-0000-000000000020', '0bc00000-0000-0000-0000-000000000002', 'pemilik')
on conflict do nothing;
insert into public.business_modules(kos_id, module_code, active)
values ('0bc00000-0000-0000-0000-000000000010', 'u_akuntansi', true)
on conflict (kos_id, module_code) do update set active = true;
insert into public.cash_entries(kos_id, date, amount, kind, account) values
  ('0bc00000-0000-0000-0000-000000000010', current_date, 150000, 'pendapatan_lain', 'kas'),
  ('0bc00000-0000-0000-0000-000000000020', current_date, 900000, 'pendapatan_lain', 'kas');

do $$
declare
  k constant uuid := '0bc00000-0000-0000-0000-000000000010';
  other_k constant uuid := '0bc00000-0000-0000-0000-000000000020';
  owner constant uuid := '0bc00000-0000-0000-0000-000000000001';
  verifier constant text := repeat('a', 43);
  challenge constant text := rtrim(translate(encode(extensions.digest(verifier, 'sha256'), 'base64'), '+/', '-_'), '=');
  code text;
  token text;
  report jsonb;
begin
  set local role authenticated;
  perform set_config('request.jwt.claim.sub', owner::text, true);
  begin
    perform public.assistant_chatgpt_issue(k, challenge);
    raise exception 'Consent tanpa aktivasi pilot berhasil';
  exception when insufficient_privilege then null;
  end;

  perform public.assistant_read_set(k, true);
  begin
    perform public.assistant_chatgpt_issue(other_k, challenge);
    raise exception 'Consent lintas bisnis berhasil';
  exception when insufficient_privilege then null;
  end;

  code := public.assistant_chatgpt_issue(k, challenge);
  assert not public.assistant_chatgpt_connection(k), 'Sambungan belum menukar kode';
  set local role anon;
  perform set_config('request.jwt.claim.sub', '', true);
  assert public.assistant_chatgpt_exchange(code, repeat('b', 43)) is null;
  token := public.assistant_chatgpt_exchange(code, verifier)->>'access_token';
  assert length(token) = 64;
  assert public.assistant_chatgpt_exchange(code, verifier) is null, 'Kode terpakai dapat ditukar lagi';
  report := public.assistant_chatgpt_call(token, 'cashflow', current_date, current_date);
  assert report->>'business_id' = k::text and report->>'business_name' = 'Simulasi ChatGPT';
  assert (report#>>'{data,saldo_akhir}')::numeric = 150000, 'Saldo mengambil data lintas bisnis';
  assert nullif(current_setting('request.jwt.claim.sub', true), '') is null, 'Identitas OAuth tertinggal';

  set local role authenticated;
  perform set_config('request.jwt.claim.sub', owner::text, true);
  assert public.assistant_chatgpt_connection(k);
  assert public.assistant_read_status(k)#>>'{activity,0,source}' = 'chatgpt';
  begin
    perform public.assistant_chatgpt_call(token, 'cashflow', current_date, current_date);
    raise exception 'RPC pembawa token dapat dipanggil dari peran authenticated';
  exception when insufficient_privilege then null;
  end;

  perform public.assistant_read_set(k, false);
  perform public.assistant_read_set(k, true);
  set local role anon;
  perform set_config('request.jwt.claim.sub', '', true);
  assert public.assistant_chatgpt_call(token, null, null, null) is null, 'Aktivasi ulang menghidupkan token lama';

  set local role authenticated;
  perform set_config('request.jwt.claim.sub', owner::text, true);
  code := public.assistant_chatgpt_issue(k, challenge);
  perform public.assistant_chatgpt_connection(k, true);
  set local role anon;
  perform set_config('request.jwt.claim.sub', '', true);
  assert public.assistant_chatgpt_exchange(code, verifier) is null, 'Kode aktif setelah putus koneksi';
end $$;

rollback;
