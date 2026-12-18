begin;
create or replace function public.role_perms(p_role text) returns text[] language sql immutable as $$
  select case p_role when 'super_admin' then array['system.view','staff.manage']
      when 'developer' then array['system.view'] else array[]::text[] end
$$;
insert into public.biz_templates(code,name,engine,spec) values
 ('toko','Toko','retail','{"modules":["r_old"],"items":[{"key":"x"}]}'),
 ('kos','Kos','properti','{}');
insert into public.biz_categories values ('ecer','Ecer',true,'toko'),('kuno','Kuno',false,'toko');
insert into public.modules values
 ('r_new','Modul Ritel','{retail}','available','production_ready',false),
 ('p_new','Modul Properti','{properti}','available','production_ready',false),
 ('r_test','Modul Uji','{retail}','available','testing',false);
update public.kos set template_code='toko';
update public.kos set closed_at=now() where id='08000000-0000-0000-0000-000000000011';
insert into auth.users values ('08000000-0000-0000-0000-000000000007','dev@example.invalid');
insert into public.admin_staff(email,role) values ('dev@example.invalid','developer');

do $$begin
  if has_table_privilege('authenticated','public.admin_builder_versions','SELECT,INSERT,UPDATE,DELETE')
     or has_function_privilege('anon','public.admin_builder_catalog()','EXECUTE')
     or has_function_privilege('anon','public.admin_builder_detail(text,integer)','EXECUTE')
     or has_function_privilege('anon','public.admin_builder_create_version(text,text,text[],integer)','EXECUTE')
  then raise exception 'Direct grants must not expose drafts'; end if;
end$$;

set local role authenticated;
select set_config('request.jwt.claim.sub','08000000-0000-0000-0000-000000000004',true);
do $$begin
  begin perform public.admin_builder_catalog(); raise exception 'Customer cannot view catalog'; exception when insufficient_privilege then null; end;
  begin perform public.admin_builder_detail('toko'); raise exception 'Customer cannot view detail'; exception when insufficient_privilege then null; end;
end$$;

select set_config('request.jwt.claim.sub','08000000-0000-0000-0000-000000000007',true);
do $$declare d jsonb:=public.admin_builder_catalog(); begin
  if d#>>'{1,active_businesses}' is distinct from '1' or d#>>'{1,categories,1,active}' is distinct from 'false'
  then raise exception 'Catalog usage/category metadata wrong'; end if;
  begin perform public.admin_builder_create_version('toko','Draf staf'); raise exception 'Developer cannot write'; exception when insufficient_privilege then null; end;
end$$;
select set_config('request.jwt.claim.sub','08000000-0000-0000-0000-000000000002',true);
do $$begin
  begin perform public.admin_builder_create_version('toko','Draf superadmin'); raise exception 'Super admin cannot write'; exception when insufficient_privilege then null; end;
end$$;

select set_config('request.jwt.claim.sub','08000000-0000-0000-0000-000000000001',true);
select set_config('request.jwt.claims','{"aal":"aal1"}',true);
do $$begin
  begin perform public.admin_builder_create_version('toko','Draf tanpa MFA'); raise exception 'MFA gate must apply'; exception when insufficient_privilege then null; end;
end$$;
select set_config('request.jwt.claims','{"aal":"aal2"}',true);
do $$declare d jsonb; begin
  begin perform public.admin_builder_create_version('toko','Modul salah jenis',array['p_new']); raise exception 'Wrong engine'; exception when invalid_parameter_value then null; end;
  begin perform public.admin_builder_create_version('toko','Modul belum siap',array['r_test']); raise exception 'Unready module'; exception when invalid_parameter_value then null; end;
  begin perform public.admin_builder_create_version('toko','Modul digandakan',array['r_new','r_new']); raise exception 'Duplicates invalid'; exception when invalid_parameter_value then null; end;
  if public.admin_builder_create_version('toko','Salin konfigurasi aktif')<>1 then raise exception 'Expected version 1'; end if;
  if public.admin_builder_create_version('toko','Ubah rekomendasi',array['r_new'])<>2 then raise exception 'Expected version 2'; end if;
  if public.admin_builder_create_version('toko','Pulihkan hanya ke draf',null,1)<>3 then raise exception 'Expected version 3'; end if;
  begin perform public.admin_builder_create_version('kos','Template tidak cocok',null,1); raise exception 'Cannot restore another template'; exception when no_data_found then null; end;
  d:=public.admin_builder_detail('toko');
  if d#>>'{modules,0}' is distinct from 'r_old' or d#>>'{history,0,restored_from}' is distinct from '1'
     or d#>>'{history,0,modules,0}' is distinct from 'r_old' or d#>>'{history,1,modules,0}' is distinct from 'r_new'
  then raise exception 'Draft or live modules incorrect'; end if;
  if jsonb_array_length(public.admin_builder_detail('toko',2)->'history')<>1 then raise exception 'History cursor wrong'; end if;
end$$;
reset role;
do $$begin
  if (select count(*) from public.admin_log where action='buat_versi_builder')<>3
     or (select spec#>>'{items,0,key}' from public.admin_builder_versions where template_code='toko' and version=2) is distinct from 'x'
     or (select spec#>>'{modules,0}' from public.biz_templates where code='toko') is distinct from 'r_old'
  then raise exception 'Audit, independent snapshot, or live isolation failed'; end if;
end$$;
rollback;
