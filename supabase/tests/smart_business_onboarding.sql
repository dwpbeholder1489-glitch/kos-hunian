-- Run against a local database after all migrations. All fixtures are rolled back.
begin;
insert into auth.users(id, email) values
  ('987a0000-0000-4000-8000-000000000001', 'smart-owner@example.test'),
  ('987a0000-0000-4000-8000-000000000002', 'smart-admin@example.test'),
  ('987a0000-0000-4000-8000-000000000003', 'smart-outsider@example.test');
insert into app_admins(email) values ('smart-admin@example.test');
insert into kos(id, name, owner_id, business_type, setup_status, legacy_features)
values ('987a0000-0000-4000-8000-000000000010', 'Legacy business', '987a0000-0000-4000-8000-000000000001',
  'properti', 'active', '{portal_bisnis}');

do $$
declare
  owner_id constant uuid := '987a0000-0000-4000-8000-000000000001';
  admin_id constant uuid := '987a0000-0000-4000-8000-000000000002';
  outsider constant uuid := '987a0000-0000-4000-8000-000000000003';
  legacy_id constant uuid := '987a0000-0000-4000-8000-000000000010';
  b uuid;
  event_id uuid;
  retail_id uuid;
  portal_slug text;
  receipt uuid;
  project_id uuid;
  request_id uuid;
  category record;
  snapshot jsonb;
  catalog jsonb;
  old_catalog jsonb := plans_public();
begin
  perform set_config('request.jwt.claim.sub', owner_id::text, true);
  perform set_config('request.jwt.claims', jsonb_build_object('sub', owner_id, 'email', 'smart-owner@example.test')::text, true);
  for category in select code, name from biz_categories where active loop
    request_id := gen_random_uuid();
    b := smart_setup_create(request_id, jsonb_build_object('category', category.code, 'name', category.name, 'plan', 'pro'));
    assert b = smart_setup_create(request_id, '{}'::jsonb), 'retry returns the same business';
    assert (select setup_status = 'active' and paid_until is null and trial_until =
      (now() at time zone 'Asia/Jakarta')::date + setting_int('trial_days', 14) from kos where id = b);
    assert exists (select 1 from acct_accounts where kos_id = b);
    assert not exists (select 1 from acct_entries where kos_id = b);
    assert not exists (select 1 from plan_requests where kos_id = b);
    if category.code = 'event' then event_id := b; end if;
    if category.code = 'retail' then retail_id := b; end if;
    if category.code = 'kuliner' then
      assert exists (select 1 from svc_stages where kos_id = b);
      assert not exists (select 1 from svc_services where kos_id = b), 'no fictitious service or price';
    end if;
  end loop;
  assert not has_function_privilege('anon','public.smart_setup_create(uuid,jsonb)','execute');
  assert not has_function_privilege('anon','public.my_module_access(uuid)','execute');
  assert not has_table_privilege('authenticated','public.prj_projects','select');
  assert not has_function_privilege('authenticated','public.invoice_settle(uuid,text,uuid,text)','execute');

  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claims', '', true);
  update kos set trial_until = current_date - 3, legacy_features = '{}' where id = event_id;
  perform set_config('request.jwt.claim.sub', owner_id::text, true);
  perform set_config('request.jwt.claims', jsonb_build_object('sub', owner_id, 'email', 'smart-owner@example.test')::text, true);
  catalog := my_module_access(event_id);
  assert (catalog->>'smart')::boolean;
  assert exists (select 1 from jsonb_array_elements(catalog->'modules') item
    where item @> '{"code":"u_proyek","locked":true}');
  assert exists (select 1 from business_modules where kos_id = event_id and module_code = 'u_proyek' and active);
  assert not module_on(event_id, 'u_proyek');
  begin
    perform prj_list(event_id);
    raise exception 'Read was granted while locked';
  exception when raise_exception then
    if sqlerrm not like '%Modul Proyek belum aktif%' then raise; end if;
  end;
  snapshot := (select jsonb_agg(to_jsonb(m) order by module_code) from business_modules m where kos_id = event_id);
  receipt := request_plan(event_id, 'pro', 1, 'qris');
  assert not module_on(event_id, 'u_proyek'), 'an invoice is not a payment';

  perform set_config('request.jwt.claim.sub', outsider::text, true);
  perform set_config('request.jwt.claims', jsonb_build_object('sub', outsider, 'email', 'smart-outsider@example.test')::text, true);
  assert my_module_access(event_id) is null;
  perform set_config('request.jwt.claim.sub', admin_id::text, true);
  perform set_config('request.jwt.claims', jsonb_build_object('sub', admin_id, 'email', 'smart-admin@example.test')::text, true);
  perform admin_decide_request(receipt, true);
  perform admin_set_plan(retail_id, 'pro', 1);
  update public_pages set enabled = true where kos_id = retail_id returning slug into strict portal_slug;
  assert public_page_view(portal_slug) is not null;

  perform set_config('request.jwt.claim.sub', owner_id::text, true);
  perform set_config('request.jwt.claims', jsonb_build_object('sub', owner_id, 'email', 'smart-owner@example.test')::text, true);
  assert module_on(event_id, 'u_proyek');
  assert exists (select 1 from jsonb_array_elements(my_module_access(event_id)->'modules') item
    where item @> '{"code":"u_proyek","locked":false}');
  perform prj_list(event_id);
  project_id := prj_save(event_id, null, '{"name":"Event pelanggan","kind":"event"}');
  assert snapshot = (select jsonb_agg(to_jsonb(m) order by module_code) from business_modules m where kos_id = event_id);
  assert not (select setup_meta ? 'smart_setup_request' from kos where id = legacy_id);
  assert plan_has(legacy_id, 'portal_bisnis');
  assert plans_public() = old_catalog;
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claims', '', true);
  update kos set paid_until = current_date - 90, trial_until = current_date - 90 where id in (event_id, retail_id);
  assert (select enabled from public_pages where kos_id = retail_id), 'test before the scheduled portal job';
  assert public_page_view(portal_slug) is null;
  assert not (public_submit(portal_slug, 'Pelanggan', '08123456789', 'Contoh', '[]', true, 'test', 10)->>'ok')::boolean;
  perform set_config('request.jwt.claim.sub', owner_id::text, true);
  perform set_config('request.jwt.claims', jsonb_build_object('sub', owner_id, 'email', 'smart-owner@example.test')::text, true);
  assert exists (select 1 from jsonb_array_elements(my_module_access(event_id)->'modules') item
    where item @> '{"code":"u_proyek","locked":true,"existingAccess":true}');
  perform prj_list(event_id);
  assert exists (select 1 from prj_projects where id = project_id and kos_id = event_id);
  begin
    perform prj_save(event_id, null, '{"name":"Event baru","kind":"event"}');
    raise exception 'New projects require entitlement';
  exception when raise_exception then
    if sqlerrm not like 'BATAS_PAKET:%' then raise; end if;
  end;
end $$;
rollback;
