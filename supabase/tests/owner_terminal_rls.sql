-- Run after the fixture and actual production migration in a standalone test DB.
begin;
insert into auth.users values
 ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'),('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'),
 ('cccccccc-cccc-cccc-cccc-cccccccccccc');
insert into public.kos(id,name,suspended_at) values
 ('11111111-1111-1111-1111-111111111111','A',null),('22222222-2222-2222-2222-222222222222','B',null),
 ('33333333-3333-3333-3333-333333333333','Suspended',now());
insert into public.kos_members values
 ('11111111-1111-1111-1111-111111111111','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',true),
 ('22222222-2222-2222-2222-222222222222','bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',true),
 ('22222222-2222-2222-2222-222222222222','cccccccc-cccc-cccc-cccc-cccccccccccc',true),
 ('33333333-3333-3333-3333-333333333333','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',true);
insert into public.owner_terminal_access(user_id) values ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'), ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb');
create function pg_temp.prefs(workspace text) returns jsonb language sql as $$
  select '{"theme":"light","density":"compact","landing":"","hideValues":true,"collapsed":false,"locale":"id-ID","currency":"IDR"}'::jsonb || jsonb_build_object('workspace',workspace)
$$;
create function pg_temp.require(ok boolean,label text) returns void language plpgsql as $$
begin if ok is distinct from true then raise exception '%',label; end if; end $$;

set local role anon;
do $$ begin
  begin perform * from public.owner_terminal_access;
    raise exception 'anon read should fail';
  exception when insufficient_privilege then null; end;
end $$;
reset role;

set local role authenticated;
select set_config('request.jwt.claims','{"sub":"cccccccc-cccc-cccc-cccc-cccccccccccc","app_metadata":{"role":"superadmin"},"user_metadata":{"role":"owner"}}',true);
select pg_temp.require((select count(*)=0 from public.owner_terminal_access),'role claims are not grants');
do $$ begin
  begin insert into public.owner_terminal_access(user_id) values(auth.uid());
    raise exception 'self grant allowed';
  exception when insufficient_privilege then null; end;
  begin insert into public.owner_terminal_preferences(user_id,settings) values(auth.uid(),pg_temp.prefs('all'));
    raise exception 'ungranted preference write allowed';
  exception when insufficient_privilege then null; end;
end $$;

select set_config('request.jwt.claims','{"sub":"aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa"}',true);
select pg_temp.require((select count(*)=1 from public.owner_terminal_access),'explicit grant is own row only');
select pg_temp.require((select array_agg(name) = array['A'] from public.kos where suspended_at is null),'tenant scope or suspension failure');
insert into public.owner_terminal_preferences(user_id,settings) values(auth.uid(),pg_temp.prefs('11111111-1111-1111-1111-111111111111'));
update public.owner_terminal_preferences set settings=pg_temp.prefs('personal') where user_id=auth.uid();
select pg_temp.require((select settings->>'workspace'='personal' from public.owner_terminal_preferences),'authorized save failed');
insert into public.owner_terminal_access_audit(user_id,event) values(auth.uid(),'open');
do $$ begin
  begin update public.owner_terminal_preferences set settings=pg_temp.prefs('22222222-2222-2222-2222-222222222222');
    raise exception 'cross-tenant preference allowed';
  exception when insufficient_privilege then null; end;
  begin update public.owner_terminal_preferences set settings=pg_temp.prefs('33333333-3333-3333-3333-333333333333');
    raise exception 'suspended workspace allowed';
  exception when insufficient_privilege then null; end;
  begin update public.owner_terminal_preferences set user_id='bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
    raise exception 'cross-account preferences write allowed';
  exception when insufficient_privilege then null; end;
  begin perform * from public.owner_terminal_access_audit;
    raise exception 'audit disclosure allowed';
  exception when insufficient_privilege then null; end;
  begin insert into public.owner_terminal_access_audit(user_id,event) values('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb','open');
    raise exception 'spoofed audit identity allowed';
  exception when insufficient_privilege then null; end;
  begin update public.owner_terminal_preferences set settings=pg_temp.prefs('all') || '{"currency":null}'::jsonb;
    raise exception 'malformed preferences were stored';
  exception when check_violation then null; end;
end $$;
select set_config('request.jwt.claims','{"sub":"bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb"}',true);
select pg_temp.require((select count(*)=0 from public.owner_terminal_preferences),'other authorized account read preferences');
select set_config('request.jwt.claims','{"sub":"aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa","is_anonymous":true}',true);
select pg_temp.require((select count(*)=0 from public.owner_terminal_access),'anonymous account saw grant');
reset role;
update public.owner_terminal_access set revoked_at=now() where user_id='aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa"}',true);
select pg_temp.require((select count(*)=0 from public.owner_terminal_access),'revoked account saw grant');
select pg_temp.require((select count(*)=0 from public.owner_terminal_preferences),'revoked account saw preferences');
rollback;
