-- Disposable Postgres after all migrations. All fixtures roll back.
begin;
insert into auth.users(id,email) values
 ('a7700000-0000-0000-0000-000000000001','journal-owner-a@example.test'),
 ('a7700000-0000-0000-0000-000000000002','journal-owner-b@example.test'),
 ('a7700000-0000-0000-0000-000000000003','journal-staff@example.test'),
 ('a7700000-0000-0000-0000-000000000004','journal-locked@example.test');
insert into public.kos(id,name,owner_id,plan,paid_until,setup_status,business_type) values
 ('a7700000-0000-0000-0000-000000000010','Journal workflow A','a7700000-0000-0000-0000-000000000001','bisnis',current_date+30,'active','retail'),
 ('a7700000-0000-0000-0000-000000000011','Journal workflow B','a7700000-0000-0000-0000-000000000002','bisnis',current_date+30,'active','retail');
insert into public.kos_members(kos_id,user_id,role) values
 ('a7700000-0000-0000-0000-000000000010','a7700000-0000-0000-0000-000000000001','pemilik'),
 ('a7700000-0000-0000-0000-000000000010','a7700000-0000-0000-0000-000000000002','pemilik'),
 ('a7700000-0000-0000-0000-000000000011','a7700000-0000-0000-0000-000000000002','pemilik'),
 ('a7700000-0000-0000-0000-000000000010','a7700000-0000-0000-0000-000000000003','pengelola'),
 ('a7700000-0000-0000-0000-000000000010','a7700000-0000-0000-0000-000000000004','pengelola')
 on conflict(kos_id,user_id) do nothing;
insert into public.branches(id,kos_id,name,kind) values
 ('a7700000-0000-0000-0000-000000000020','a7700000-0000-0000-0000-000000000010','Fixture','cabang');
insert into public.member_locations(kos_id,user_id,branch_id,locked) values
 ('a7700000-0000-0000-0000-000000000010','a7700000-0000-0000-0000-000000000004','a7700000-0000-0000-0000-000000000020',true)
 on conflict(kos_id,user_id) do update set branch_id=excluded.branch_id,locked=true;
select public.acct_ensure('a7700000-0000-0000-0000-000000000010');
select public.acct_ensure('a7700000-0000-0000-0000-000000000011');
insert into public.acct_entries(id,kos_id,number,entry_date,description,kind,source_type) values
 ('a7700000-0000-0000-0000-000000000090','a7700000-0000-0000-0000-000000000010','TEST-AUTO','2026-04-01','Automatic fixture','posting','sale');
insert into public.acct_periods(kos_id,month,closed_at) values ('a7700000-0000-0000-0000-000000000010','2026-04-01',now());

set local role authenticated;
select set_config('request.jwt.claim.sub','a7700000-0000-0000-0000-000000000001',true);
do $$
declare k uuid:='a7700000-0000-0000-0000-000000000010'; other uuid:='a7700000-0000-0000-0000-000000000011';
  actor_a text:='a7700000-0000-0000-0000-000000000001'; actor_b text:='a7700000-0000-0000-0000-000000000002';
  staff text:='a7700000-0000-0000-0000-000000000003'; locked text:='a7700000-0000-0000-0000-000000000004';
  draft_key uuid:=gen_random_uuid(); r jsonb; lines jsonb; original uuid; reverse_id uuid; draft_id uuid; accts uuid[];
  other_account uuid; date_open date:='2026-05-10';
begin
  select array_agg(id order by code) into accts from public.acct_accounts where kos_id=k and sys_key in ('kas','modal');
  lines:=jsonb_build_array(jsonb_build_object('account_id',accts[1],'debit',75,'credit',0),
    jsonb_build_object('account_id',accts[2],'credit',75,'debit',0));
  r:=public.finance_journal_request_save(k,null,date_open,'Adjustment fixture',lines,draft_key,p_kind=>'adjustment');
  draft_id:=(r->>'id')::uuid;
  if not r @> '{"kind":"adjustment","status":"draft","can_edit":true}'::jsonb then raise exception 'Bad draft: %',r; end if;
  if draft_id is distinct from (public.finance_journal_request_save(k,null,date_open,'Adjustment fixture',lines,draft_key,p_kind=>'adjustment')->>'id')::uuid
     or (select count(*) from public.acct_entries where kos_id=k)<>1 then raise exception 'Retry duplicated or draft posted'; end if;
  begin
    perform public.finance_journal_requests(other);
    raise exception 'Cross-tenant read allowed';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claim.sub',actor_b,true);
  select id into other_account from public.acct_accounts where kos_id=other and sys_key='kas';
  begin
    perform public.finance_journal_request_save(k,null,date_open,'Invalid line',
      jsonb_set(lines,'{0,account_id}',to_jsonb(other_account)),gen_random_uuid());
    raise exception 'Cross-tenant account allowed';
  exception when invalid_parameter_value then null; end;
  perform set_config('request.jwt.claim.sub',actor_a,true);
  r:=public.finance_journal_request_save(k,null,date_open,'Unbalanced fixture',jsonb_set(lines,'{0,debit}','74'),gen_random_uuid());
  begin
    perform public.finance_journal_request_action(k,(r->>'id')::uuid,'submit');
    raise exception 'Unbalanced submission allowed';
  exception when invalid_parameter_value then null; end;
  r:=public.finance_journal_request_save(k,null,date '2026-04-10','Closed period fixture',lines,gen_random_uuid());
  begin
    perform public.finance_journal_request_action(k,(r->>'id')::uuid,'submit');
    raise exception 'Closed-period submit allowed';
  exception when object_not_in_prerequisite_state then null; end;
  r:=public.finance_journal_request_action(k,draft_id,'submit');
  begin
    perform public.finance_journal_request_action(k,draft_id,'approve',p_expected_updated_at=>(r->>'updated_at')::timestamptz);
    raise exception 'Self-approval allowed with second owner present';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claim.sub',staff,true);
  begin
    perform public.finance_journal_request_action(k,draft_id,'approve',p_expected_updated_at=>(r->>'updated_at')::timestamptz);
    raise exception 'Staff posted to ledger';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claim.sub',actor_b,true);
  r:=public.finance_journal_request_action(k,draft_id,'return','Please check source');
  if not r @> '{"status":"returned","history":[{"action":"return","reason":"Please check source"}]}'::jsonb then
    raise exception 'No reason/history: %',r; end if;
  perform set_config('request.jwt.claim.sub',actor_a,true);
  r:=public.finance_journal_request_action(k,draft_id,'submit');
  perform set_config('request.jwt.claim.sub',actor_b,true);
  begin
    perform public.finance_journal_request_action(k,draft_id,'approve',p_expected_updated_at=>'2000-01-01'::timestamptz);
    raise exception 'Approval of unseen revision allowed';
  exception when serialization_failure then null; end;
  r:=public.finance_journal_request_action(k,draft_id,'approve',p_expected_updated_at=>(r->>'updated_at')::timestamptz);
  original:=(r->>'posted_id')::uuid;
  if not r @> '{"status":"posted","approval_mode":"separate","kind":"adjustment"}'::jsonb or original is null then
    raise exception 'Not approved/posted: %',r; end if;
  if original is distinct from (public.finance_journal_request_action(k,draft_id,'approve',p_expected_updated_at=>(r->>'updated_at')::timestamptz)->>'posted_id')::uuid then
    raise exception 'Approval not idempotent'; end if;
  if not public.finance_journal_requests(k,1,0) @> '{"next_offset":1,"can_create":true}'::jsonb then
    raise exception 'Page contract broken'; end if;
  begin
    perform public.finance_journal_request_reversal(k,'a7700000-0000-0000-0000-000000000090',date_open,'Do not reverse operations',gen_random_uuid());
    raise exception 'Automatic source reversal allowed';
  exception when invalid_parameter_value then null; end;
  r:=public.finance_journal_request_reversal(k,original,date_open,'Counter-entry requested',gen_random_uuid());
  reverse_id:=(r->>'id')::uuid;
  if not r @> '{"kind":"reversal","status":"draft","lines":[{"credit":75},{"debit":75}]}'::jsonb then raise exception 'Not an inverse: %',r; end if;
  begin
    perform public.finance_journal_request_reversal(k,original,date_open,'Attempt duplicate reversal',gen_random_uuid());
    raise exception 'Duplicate reversal allowed';
  exception when unique_violation then null; end;
  r:=public.finance_journal_request_action(k,reverse_id,'reschedule',
    p_expected_updated_at=>(r->>'updated_at')::timestamptz,p_date=>date '2026-05-12');
  if not r @> '{"entry_date":"2026-05-12","history":[{"action":"reschedule"}]}'::jsonb then
    raise exception 'Reversal reschedule not audited'; end if;
  r:=public.finance_journal_request_action(k,reverse_id,'submit');
  perform set_config('request.jwt.claim.sub',actor_a,true);
  r:=public.finance_journal_request_action(k,reverse_id,'approve',p_expected_updated_at=>(r->>'updated_at')::timestamptz);
  if not r @> '{"status":"posted","kind":"reversal"}'::jsonb
    or (select count(*) from public.acct_entries where kos_id=k)<>3
    or (select sum(l.debit-l.credit) from public.acct_lines l where l.account_id=accts[1] and l.kos_id=k)<>0 then
    raise exception 'Native posting/reversal totals wrong: %',r; end if;
  perform set_config('request.jwt.claim.sub',actor_b,true);
  select array_agg(id order by code) into accts from public.acct_accounts where kos_id=other and sys_key in ('kas','modal');
  lines:=jsonb_build_array(jsonb_build_object('account_id',accts[1],'debit',10),
    jsonb_build_object('account_id',accts[2],'credit',10));
  r:=public.finance_journal_request_save(other,null,date_open,'Sole owner draft',lines,gen_random_uuid());
  r:=public.finance_journal_request_action(other,(r->>'id')::uuid,'submit');
  r:=public.finance_journal_request_action(other,(r->>'id')::uuid,'approve',p_expected_updated_at=>(r->>'updated_at')::timestamptz);
  if not r @> '{"status":"posted","approval_mode":"sole_owner","history":[{"mode":"sole_owner"}]}'::jsonb
     or r#>>'{history,0,reason}' is null then raise exception 'Sole owner exception was not audited'; end if;
  perform set_config('request.jwt.claim.sub',locked,true);
  begin
    perform public.finance_journal_requests(k);
    raise exception 'Branch-locked staff accessed business-wide drafts';
  exception when insufficient_privilege then null; end;
  if has_function_privilege('anon','public.finance_journal_requests(uuid,integer,integer)','EXECUTE') then
    raise exception 'Anonymous execution is enabled'; end if;
end $$;
rollback;
