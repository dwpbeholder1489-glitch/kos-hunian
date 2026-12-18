begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','08000000-0000-0000-0000-000000000001',true);
do $$begin
  if public.admin_can('staff.manage') or not (public.admin_me()->>'needs_code')::boolean then raise exception 'Owner MFA must still apply'; end if;
end$$;
select set_config('request.jwt.claims','{"aal":"aal2"}',true);
do $$begin
  if not (public.admin_can('staff.manage') and (public.admin_me()->>'platform_owner')::boolean) then raise exception 'Owner with MFA must manage staff'; end if;
end$$;
select set_config('request.jwt.claim.sub','08000000-0000-0000-0000-000000000002',true);
do $$begin
  if public.admin_can('staff.manage') or (public.admin_me()->'perms' ? 'staff.manage') or not public.admin_can('dashboard.view') then
    raise exception 'Non-owner Super Admin must retain operational rights only'; end if;
  if has_table_privilege(current_user,'public.admin_log','INSERT,UPDATE,DELETE,TRUNCATE') then raise exception 'Audit table must not allow direct writes'; end if;
end$$;
select set_config('request.jwt.claim.sub','08000000-0000-0000-0000-000000000004',true);
do $$begin
  if public.admin_me() is not null or public.admin_can('dashboard.view') then raise exception 'Customer must not inherit platform privileges'; end if;
end$$;
select set_config('request.jwt.claim.sub','08000000-0000-0000-0000-000000000003',true);
do $$declare r jsonb;
begin
  begin
    perform public.admin_assist('08000000-0000-0000-0000-000000000011');
    raise exception 'Expired tenant consent must deny support';
  exception when raise_exception then
    if sqlerrm not like 'Pemilik belum memberi izin%' then raise; end if;
  end;
  r := public.admin_assist('08000000-0000-0000-0000-000000000010');
  if (r->'data' ? 'Saldo kas tercatat') or (r->'data'->>'Barang aktif')::int is distinct from 1 then
    raise exception 'Permitted support returns only scoped diagnostics'; end if;
end$$;
reset role;
do $$begin
  if (select count(*) from public.admin_log where action='akses_bantuan') <> 1 then raise exception 'Exactly one allowed support read must be recorded'; end if;
  if has_function_privilege('anon','public.admin_assist(uuid)','EXECUTE') then raise exception 'Anonymous must not execute admin assist'; end if;
end$$;
rollback;
