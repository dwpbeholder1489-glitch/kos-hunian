begin;
alter table auth.users add column if not exists email_confirmed_at timestamptz;
alter table public.kos add column if not exists owner_id uuid, add column if not exists created_at timestamptz;
create table if not exists public.reg_drafts(user_id uuid primary key, data jsonb not null, updated_at timestamptz not null);
create or replace function public.role_perms(p_role text) returns text[] language sql immutable as $$
  select case when p_role in ('super_admin','operations','finance') then array['customers.view'] else array[]::text[] end
$$;
insert into auth.users(id,email,email_confirmed_at) values
 ('09000000-0000-0000-0000-000000000001','new@example.invalid',null),
 ('09000000-0000-0000-0000-000000000002','draft@example.invalid',now()),
 ('09000000-0000-0000-0000-000000000003','business@example.invalid',now()),
 ('09000000-0000-0000-0000-000000000004','old@example.invalid',now()),
 ('09000000-0000-0000-0000-000000000005','ops@example.invalid',now()),
 ('09000000-0000-0000-0000-000000000006','finance@example.invalid',now());
insert into public.admin_staff(email,role) values ('ops@example.invalid','operations'),('finance@example.invalid','finance');
insert into public.reg_drafts values
 ('09000000-0000-0000-0000-000000000001','{"secret_synthetic_value":"not-in-response"}',now()),
 ('09000000-0000-0000-0000-000000000002','{}',now()-interval '1 day'),
 ('09000000-0000-0000-0000-000000000004','{}',now()-interval '91 days');
insert into public.kos(id,name,business_type,owner_id,created_at) values
 ('09000000-0000-0000-0000-000000000011','Workspace contoh','retail','09000000-0000-0000-0000-000000000003',now()-interval '2 days');
do $$begin
  if has_function_privilege('anon','public.admin_registration_queue(text,integer,integer)','EXECUTE') then raise exception 'Anon privilege'; end if;
end$$;
set local role authenticated;
select set_config('request.jwt.claim.sub','09000000-0000-0000-0000-000000000006',true);
do $$begin
  begin perform public.admin_registration_queue(); raise exception 'Finance role must not see registration'; exception when insufficient_privilege then null; end;
end$$;
select set_config('request.jwt.claim.sub','09000000-0000-0000-0000-000000000005',true);
do $$declare all_rows jsonb:=public.admin_registration_queue(); row1 jsonb:=public.admin_registration_queue('all',1,0); row2 jsonb:=public.admin_registration_queue('all',1,1);
begin
  if jsonb_array_length(all_rows->'rows')<>3 or all_rows::text like '%secret_synthetic_value%' then raise exception 'Expected three safe recent projections'; end if;
  if row1#>>'{rows,0,status}' is distinct from 'unverified'
    or row2#>>'{rows,0,status}' is distinct from 'draft_incomplete'
    or (row1->>'has_more')::boolean is distinct from true then raise exception 'Page bounds or ordering incorrect'; end if;
  if public.admin_registration_queue('workspace_exists')#>>'{rows,0,business_name}' is distinct from 'Workspace contoh' then raise exception 'Workspace evidence missing'; end if;
  begin perform public.admin_registration_queue('invalid'); raise exception 'Invalid filter must not pass'; exception when invalid_parameter_value then null; end;
end$$;
rollback;
