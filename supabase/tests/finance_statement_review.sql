-- Run after all migrations on a disposable DB. Existing closing data is represented by fixtures.
begin;
insert into auth.users(id,email) values
 ('55770000-0000-0000-0000-000000000001','stmt-review-owner@example.test'),
 ('55770000-0000-0000-0000-000000000002','stmt-review-outsider@example.test'),
 ('55770000-0000-0000-0000-000000000003','stmt-review-staff@example.test');
insert into public.kos(id,name,owner_id,plan,paid_until,setup_status,business_type) values
 ('55770000-0000-0000-0000-000000000010','Statement review','55770000-0000-0000-0000-000000000001','pro',current_date+30,'active','retail'),
 ('55770000-0000-0000-0000-000000000011','Other review','55770000-0000-0000-0000-000000000002','pro',current_date+30,'active','retail');
insert into public.kos_members(kos_id,user_id,role) values
 ('55770000-0000-0000-0000-000000000010','55770000-0000-0000-0000-000000000001','pemilik'),
 ('55770000-0000-0000-0000-000000000011','55770000-0000-0000-0000-000000000002','pemilik'),
 ('55770000-0000-0000-0000-000000000010','55770000-0000-0000-0000-000000000003','pengelola')
 on conflict(kos_id,user_id) do nothing;
insert into public.branches(id,kos_id,name,kind) values
 ('55770000-0000-0000-0000-000000000020','55770000-0000-0000-0000-000000000010','Fixture','cabang'),
 ('55770000-0000-0000-0000-000000000021','55770000-0000-0000-0000-000000000010','Another fixture branch','cabang');
insert into public.member_locations(kos_id,user_id,branch_id,locked) values
 ('55770000-0000-0000-0000-000000000010','55770000-0000-0000-0000-000000000003','55770000-0000-0000-0000-000000000020',true)
 on conflict(kos_id,user_id) do update set branch_id=excluded.branch_id,locked=true;
select public.acct_ensure('55770000-0000-0000-0000-000000000010');

create function pg_temp.fixture_post(n text, d date, source text, credit_key text, amount numeric) returns void
language sql as $$
  with inserted as (
    insert into public.acct_entries(kos_id,number,entry_date,description,kind,source_type)
    values('55770000-0000-0000-0000-000000000010',n,d,n,'manual',source)
    returning id,kos_id
  )
  insert into public.acct_lines(entry_id,kos_id,account_id,debit,credit)
  select j.id,j.kos_id,a.id,case a.sys_key when 'kas' then amount else 0 end,
    case a.sys_key when 'kas' then 0 else amount end
  from inserted j join public.acct_accounts a on a.kos_id=j.kos_id where a.sys_key in ('kas',credit_key);
$$;
select pg_temp.fixture_post('REVIEW01','2026-05-01','manual','saldo_awal',500);
select pg_temp.fixture_post('REVIEW02','2026-05-04','sale','penjualan',250);

set local role authenticated;
select set_config('request.jwt.claim.sub','55770000-0000-0000-0000-000000000001',true);
do $$
declare k uuid:='55770000-0000-0000-0000-000000000010'; p date:='2026-05-01'; q date:='2026-05-31'; r jsonb;
begin
  r:=public.finance_statement_review(k,p,q);
  if not r @> '{"status":"draft","can_edit":true,"can_verify":true,"finance_closed":false}' then
    raise exception 'Unexpected initial review %',r; end if;
  begin
    perform public.finance_statement_review_save(k,p,q,null,'verify',p_expected_fingerprint=>'old-fingerprint');
    raise exception 'Changed data was implicitly verified';
  exception when serialization_failure then null; end;
  begin
    perform public.finance_statement_review_save(k,p,q,null,'closed');
    raise exception 'Review was allowed to claim native close';
  exception when invalid_parameter_value then null; end;
  begin
    perform public.finance_statement_review_save(k,p,date '2026-05-28',null,'verify',
      p_expected_fingerprint=>public.finance_statement_review(k,p,'2026-05-28')->>'fingerprint');
    raise exception 'Partial scope was verified';
  exception when object_not_in_prerequisite_state then null; end;
  r:=public.finance_statement_review_save(k,p,q,null,'needs_adjustment','Cek kembali jurnal');
  if not r @> '{"status":"needs_adjustment","history":[{"action":"needs_adjustment","note":"Cek kembali jurnal"}]}' then
    raise exception 'Missing correction history: %',r; end if;
  r:=public.finance_statement_review_save(k,p,q,null,'verify',p_expected_fingerprint=>r->>'fingerprint');
  if not r @> '{"status":"verified","stale":false,"history":[{"action":"verify"}]}' then
    raise exception 'Verification not saved: %',r; end if;
  r:=public.finance_statement_review_save(k,p,q,null,'save_notes',p_profile=>'sak_emkm',
    p_notes=>'{"general":"Draf usaha","accounting_policy":"Dasar akrual","disclosures":"Belum ditelaah"}');
  if not r @> '{"status":"needs_adjustment","stale":true,"profile":"sak_emkm","notes":{"general":"Draf usaha"}}' then
    raise exception 'CaLK changes must stale verified state: %',r; end if;
  perform public.finance_statement_review_save(k,p,q,null,'verify',p_expected_fingerprint=>r->>'fingerprint');
  if exists(select 1 from pg_class c join pg_namespace n on n.oid=c.relnamespace
    where n.nspname='prasara_private' and c.relname='statement_reviews'
      and has_table_privilege(current_user,c.oid,'INSERT'))
      or has_function_privilege('anon','public.finance_statement_review(uuid,date,date,uuid)','EXECUTE') then
    raise exception 'Review privilege bypass'; end if;
end $$;

reset role;
-- An in-period correction changes the fingerprint; a subsequent native close is sourced independently.
select pg_temp.fixture_post('REVIEW03','2026-05-14','sale','penjualan',25);
set local role authenticated;
do $$
declare k uuid:='55770000-0000-0000-0000-000000000010';
begin
  if not public.finance_statement_review(k,'2026-05-01','2026-05-31') @> '{"status":"needs_adjustment","stale":true}' then
    raise exception 'New posted data did not stale review'; end if;
end $$;
reset role;
insert into public.acct_periods(kos_id,month,closed_at) values ('55770000-0000-0000-0000-000000000010','2026-05-01',now());
insert into public.config_history(kos_id,action,target,reason) values
 ('55770000-0000-0000-0000-000000000010','tutup_periode','2026-05','Native reason for owner only');
set local role authenticated;
do $$
declare k uuid:='55770000-0000-0000-0000-000000000010'; p date:='2026-05-01'; q date:='2026-05-31'; r jsonb;
begin
  r:=public.finance_statement_review(k,p,q);
  if not r @> '{"status":"closed","finance_closed":true,"can_edit":false,"history":[{"action":"native_close","period_month":"2026-05"}]}' then
    raise exception 'Did not use native period/status history: %',r; end if;
  begin
    perform public.finance_statement_review_save(k,p,q,null,'draft');
    raise exception 'Closed review could still be changed';
  exception when object_not_in_prerequisite_state then null; end;
  perform set_config('request.jwt.claim.sub','55770000-0000-0000-0000-000000000003',true);
  r:=public.finance_statement_review(k,p,q);
  if not r @> '{"can_edit":false,"profile":null,"history":[{"action":"native_close","note":null}]}' then
    raise exception 'Unlocked/global note or native reason leaked to branch staff: %',r; end if;
  begin
    perform public.finance_statement_review(k,p,q,'55770000-0000-0000-0000-000000000021');
    raise exception 'Locked staff accessed other branch';
  exception when insufficient_privilege then null; end;
  begin
    perform public.finance_statement_review_save(k,p,q,null,'draft');
    raise exception 'Staff reviewed as owner';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claim.sub','55770000-0000-0000-0000-000000000002',true);
  begin
    perform public.finance_statement_review(k,p,q);
    raise exception 'Cross-tenant review read succeeded';
  exception when insufficient_privilege then null; end;
end $$;
rollback;
