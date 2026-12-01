-- Jalankan hanya pada basis data uji yang sudah memuat semua migrasi.
\set ON_ERROR_STOP on
begin;

insert into auth.users(id, email) values
  ('0ba00000-0000-0000-0000-000000000001', 'assistant-owner@example.test'),
  ('0ba00000-0000-0000-0000-000000000002', 'assistant-other@example.test');
insert into public.kos(id, name, owner_id, plan, paid_until, setup_status, business_type) values
  ('0ba00000-0000-0000-0000-000000000010', 'Toko simulasi Asisten', '0ba00000-0000-0000-0000-000000000001', 'pro', current_date + 30, 'active', 'retail'),
  ('0ba00000-0000-0000-0000-000000000020', 'Bisnis lain simulasi', '0ba00000-0000-0000-0000-000000000002', 'pro', current_date + 30, 'active', 'kustom');
insert into public.kos_members(kos_id, user_id, role) values
  ('0ba00000-0000-0000-0000-000000000010', '0ba00000-0000-0000-0000-000000000001', 'pemilik'),
  ('0ba00000-0000-0000-0000-000000000020', '0ba00000-0000-0000-0000-000000000002', 'pemilik')
on conflict do nothing;
insert into public.business_modules(kos_id, module_code, active)
values ('0ba00000-0000-0000-0000-000000000010', 'u_akuntansi', true)
on conflict (kos_id, module_code) do update set active = true;

-- Fixture dari jalur pencatatan lama untuk membandingkan jurnal dan laporan.
insert into public.expenses(kos_id, date, amount, description)
values ('0ba00000-0000-0000-0000-000000000010', current_date, 200000, 'Listrik simulasi');
insert into public.cash_entries(kos_id, date, amount, kind, account, description)
values
  ('0ba00000-0000-0000-0000-000000000010', current_date, 20000, 'prive', 'kas', 'Prive simulasi'),
  ('0ba00000-0000-0000-0000-000000000010', current_date, 150000, 'pendapatan_lain', 'kas', 'Pendapatan simulasi');

-- Paksakan gagal setelah penulisan baris jurnal pertama.
create function pg_temp.assistant_test_fail_sync() returns trigger
language plpgsql as $$
begin
  if current_setting('prasara.assistant_test_fail_sync', true) = 'on' then
    raise exception 'Simulasi kegagalan jurnal';
  end if;
  return new;
end $$;
create trigger assistant_test_fail_sync after insert on public.acct_lines
for each row execute function pg_temp.assistant_test_fail_sync();

set local role authenticated;
set local request.jwt.claim.sub = '0ba00000-0000-0000-0000-000000000001';
set local request.jwt.claims = '{"sub":"0ba00000-0000-0000-0000-000000000001","role":"authenticated"}';

do $$
declare
  k constant uuid := '0ba00000-0000-0000-0000-000000000010';
  other_k constant uuid := '0ba00000-0000-0000-0000-000000000020';
  report jsonb;
  journal_count integer;
begin
  assert (public.assistant_read_status(k)->>'available')::boolean, 'Pro dan Pembukuan harus tersedia';
  begin
    perform public.assistant_read_report(k, 'financials', current_date, current_date);
    raise exception 'Laporan terbuka sebelum akses diaktifkan';
  exception when insufficient_privilege then null;
  end;

  perform public.assistant_read_set(k, true);
  select count(*) into journal_count from public.acct_entries where kos_id = k;
  perform set_config('prasara.assistant_test_fail_sync', 'on', true);
  assert public.assistant_read_report(k, 'financials', current_date, current_date)->>'code' = 'report_failed';
  assert (select count(*) from public.acct_entries where kos_id = k) = journal_count, 'Jurnal parsial tidak dibatalkan';
  assert public.assistant_read_status(k)#>>'{activity,0,outcome}' = 'report_failed', 'Kegagalan harus tercatat';
  perform set_config('prasara.assistant_test_fail_sync', 'off', true);

  report := public.assistant_read_report(k, 'financials', current_date, current_date);
  assert report->'data' = public.biz_financials(k, current_date, current_date), 'Laporan harus sama dengan aplikasi';
  assert (report#>>'{data,laba_rugi,cur,beban_operasional}')::numeric = 200000, 'Beban listrik keliru';
  assert (report#>>'{data,laba_rugi,cur,pendapatan_lain}')::numeric = 150000, 'Pendapatan lain keliru';

  report := public.assistant_read_report(k, 'cashflow', current_date, current_date);
  assert report->'data' = public.acct_cashflow(k, current_date, current_date), 'Arus kas harus sama dengan aplikasi';
  assert (report#>>'{data,saldo_akhir}')::numeric = -70000, 'Saldo kas setelah prive keliru';

  assert public.assistant_read_report(k, 'cashflow', current_date, current_date - 1)->>'code' = 'invalid_period';
  assert jsonb_array_length(public.assistant_read_status(k)->'activity') = 4;
  for i in 1..6 loop
    assert public.assistant_read_report(k, 'cashflow', current_date, current_date - 1)->>'code' = 'invalid_period';
  end loop;
  assert public.assistant_read_report(k, 'cashflow', current_date, current_date)->>'code' = 'rate_limited';

  begin
    perform public.assistant_read_set(other_k, true);
    raise exception 'Akun bisa mengaktifkan bisnis lain';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.assistant_read_status(other_k);
    raise exception 'Akun bisa membaca aktivitas bisnis lain';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.assistant_read_report(other_k, 'cashflow', current_date, current_date);
    raise exception 'Akun bisa membaca laporan bisnis lain';
  exception when insufficient_privilege then null;
  end;
  begin
    perform 1 from public.assistant_read_activity;
    raise exception 'Tabel audit tersedia langsung';
  exception when insufficient_privilege then null;
  end;

  perform set_config('request.jwt.claims', '{"client_id":"external-oauth","sub":"0ba00000-0000-0000-0000-000000000001"}', true);
  begin
    perform public.assistant_read_status(k);
    raise exception 'Token OAuth belum boleh memakai jalur pilot';
  exception when insufficient_privilege then null;
  end;
  perform set_config('request.jwt.claims', '{"sub":"0ba00000-0000-0000-0000-000000000001"}', true);

  perform public.assistant_read_set(k, false);
  assert not (public.assistant_read_status(k)->>'enabled')::boolean, 'Akses harus dicabut';
  begin
    perform public.assistant_read_report(k, 'cashflow', current_date, current_date);
    raise exception 'Laporan tetap terbuka setelah pencabutan akses';
  exception when insufficient_privilege then null;
  end;
end $$;

reset role;
do $$
declare k constant uuid := '0ba00000-0000-0000-0000-000000000010';
begin
  assert (select count(*) from public.expenses where kos_id = k) = 1;
  assert (select count(*) from public.cash_entries where kos_id = k) = 2;
  assert (select count(*) from public.acct_entries where kos_id = k) = 3;
  assert (select sum(debit) = sum(credit) from public.acct_lines where kos_id = k);
end $$;

set local role anon;
do $$
begin
  perform public.assistant_read_status('0ba00000-0000-0000-0000-000000000010');
  raise exception 'Pengguna anonim dapat memanggil RPC';
exception when insufficient_privilege then null;
end $$;

rollback;
