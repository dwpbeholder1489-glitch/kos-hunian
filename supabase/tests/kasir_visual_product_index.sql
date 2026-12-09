-- Run on an isolated migrated test database as migration owner (psql -X -v ON_ERROR_STOP=1).
-- No production data or model download is needed; fixture rows always roll back.
begin;
insert into auth.users(id,email) values
  ('e1080000-0000-4000-a000-000000000001','index-owner-a@test.invalid'),
  ('e1080000-0000-4000-a000-000000000002','index-owner-b@test.invalid'),
  ('e1080000-0000-4000-a000-000000000003','index-cashier-a@test.invalid');
insert into public.kos(id,name,owner_id,business_type) values
  ('e1081000-0000-4000-a000-000000000001','Visual Test A','e1080000-0000-4000-a000-000000000001','retail'),
  ('e1081000-0000-4000-a000-000000000002','Visual Test B','e1080000-0000-4000-a000-000000000002','retail');
insert into public.kos_members(kos_id,user_id,role) values
  ('e1081000-0000-4000-a000-000000000001','e1080000-0000-4000-a000-000000000001','pemilik'),
  ('e1081000-0000-4000-a000-000000000002','e1080000-0000-4000-a000-000000000002','pemilik'),
  ('e1081000-0000-4000-a000-000000000001','e1080000-0000-4000-a000-000000000003','kasir')
on conflict (kos_id,user_id) do nothing;
insert into public.products(id,kos_id,name) values
  ('e1082000-0000-4000-a000-000000000001','e1081000-0000-4000-a000-000000000001','Aqua 330 ml'),
  ('e1082000-0000-4000-a000-000000000002','e1081000-0000-4000-a000-000000000002','Aqua 600 ml'),
  ('e1082000-0000-4000-a000-000000000003','e1081000-0000-4000-a000-000000000001','Belum punya foto');
insert into public.media(id,kos_id,category,path,thumb_path,size,uploaded_at) values
  ('e1083000-0000-4000-a000-000000000001','e1081000-0000-4000-a000-000000000001','produk','a/one.jpg','a/one_t.jpg',100,statement_timestamp()),
  ('e1083000-0000-4000-a000-000000000002','e1081000-0000-4000-a000-000000000002','produk','b/two.jpg','b/two_t.jpg',100,statement_timestamp()),
  ('e1083000-0000-4000-a000-000000000003','e1081000-0000-4000-a000-000000000001','produk','a/three.jpg','a/three_t.jpg',100,statement_timestamp()),
  ('e1083000-0000-4000-a000-000000000004','e1081000-0000-4000-a000-000000000001','produk','a/not-uploaded.jpg','a/not-uploaded_t.jpg',100,null);
insert into public.media_links(id,kos_id,media_id,entity,entity_id) values
  ('e1084000-0000-4000-a000-000000000001','e1081000-0000-4000-a000-000000000001','e1083000-0000-4000-a000-000000000001','product','e1082000-0000-4000-a000-000000000001'),
  ('e1084000-0000-4000-a000-000000000002','e1081000-0000-4000-a000-000000000002','e1083000-0000-4000-a000-000000000002','product','e1082000-0000-4000-a000-000000000002'),
  ('e1084000-0000-4000-a000-000000000003','e1081000-0000-4000-a000-000000000001','e1083000-0000-4000-a000-000000000003','product','e1082000-0000-4000-a000-000000000001'),
  ('e1084000-0000-4000-a000-000000000004','e1081000-0000-4000-a000-000000000001','e1083000-0000-4000-a000-000000000004','product','e1082000-0000-4000-a000-000000000001');

do $$
declare
  a constant uuid := 'e1081000-0000-4000-a000-000000000001';
  b constant uuid := 'e1081000-0000-4000-a000-000000000002';
  pa constant uuid := 'e1082000-0000-4000-a000-000000000001';
  pb constant uuid := 'e1082000-0000-4000-a000-000000000002';
  ma constant uuid := 'e1083000-0000-4000-a000-000000000001';
  model constant text := 'siglip2-base-p16-224-q8-v1';
  owner_a constant text := 'e1080000-0000-4000-a000-000000000001';
  owner_b constant text := 'e1080000-0000-4000-a000-000000000002';
  cashier_a constant text := 'e1080000-0000-4000-a000-000000000003';
  va real[] := array_fill(0::real, array[768]);
  vb real[] := array_fill(0::real, array[768]);
  vc real[];
  v_secondary real[] := array_fill(0::real, array[768]);
  old_token text; other_token text; new_token text; cursor_at text; secondary_token text;
  res jsonb;
begin
  va[1] := 1; vb[2] := 1; v_secondary[10] := 1;
  if has_function_privilege('anon', 'public.kasir_visual_search(uuid,text,real[],integer)', 'EXECUTE')
      or has_function_privilege('anon', 'public.kasir_visual_status(uuid,text)', 'EXECUTE')
      or has_function_privilege('anon', 'public.kasir_visual_pending(uuid,text,text,integer)', 'EXECUTE')
      or has_function_privilege('anon', 'public.kasir_visual_upsert(uuid,text,uuid,text,real[])', 'EXECUTE')
      or has_function_privilege('anon', 'public.kasir_visual_confirm(uuid,text,uuid,real[])', 'EXECUTE')
      or has_table_privilege('authenticated', 'prasara_private.kasir_visual_catalog', 'SELECT')
      or has_table_privilege('authenticated', 'prasara_private.kasir_visual_corrections', 'INSERT') then
    raise exception 'Unexpected direct or anonymous access';
  end if;
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub', owner_a, true);
  perform set_config('request.jwt.claims', jsonb_build_object('sub', owner_a)::text, true);
  res := public.kasir_visual_status(a,model);
  if res->>'pending' is distinct from '2' or res->>'missingPhotos' is distinct from '1' or res->>'canIndex' is distinct from 'true' then
    raise exception 'Unexpected status %',res;
  end if;
  res := public.kasir_visual_pending(a,model,null,1);
  old_token := res->'items'->0->>'sourceToken';
  cursor_at := res->>'nextCursor';
  if old_token is null or res->'items'->0->>'productId' is distinct from pa::text
      or res->'items'->0->>'thumbPath' is distinct from 'a/one_t.jpg' then raise exception 'Unexpected pending page %',res; end if;
  res := public.kasir_visual_upsert(a,model,pa,old_token,va);
  if res->>'stored' is distinct from 'true' then raise exception 'Owner could not index: %',res; end if;
  res := public.kasir_visual_upsert(a,model,pa,old_token,vb);
  if res->>'reason' is distinct from 'already_indexed' then raise exception 'Existing revision overwritten %',res; end if;
  res := public.kasir_visual_pending(a,model,cursor_at,1);
  secondary_token := res->'items'->0->>'sourceToken';
  if cursor_at is null or secondary_token is null or res->'items'->0->>'thumbPath' is distinct from 'a/three_t.jpg' then
    raise exception 'Second photo missing from cursor page %',res;
  end if;
  res := public.kasir_visual_upsert(a,model,pa,secondary_token,v_secondary);
  if res->>'stored' is distinct from 'true' then raise exception 'Second photo could not index %',res; end if;
  res := public.kasir_visual_status(a,model);
  if res->>'indexed' is distinct from '2' or res->>'indexedProducts' is distinct from '1' then raise exception 'Coverage does not distinguish photos and products %',res; end if;
  res := public.kasir_visual_search(a,model,v_secondary,6);
  if jsonb_array_length(res->'matches') is distinct from 1 or (res->'matches'->0->>'distance')::real > .001 then
    raise exception 'Product results not deduped or alternate photo ignored %',res;
  end if;
  begin
    perform public.kasir_visual_search(a,model,array_fill(0::real, array[768]),6);
    raise exception 'Zero vector should be rejected';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform public.kasir_visual_search(a,model,ARRAY[1::real],6);
    raise exception 'Wrong vector dimension should be rejected';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform public.kasir_visual_search(a,'mobileclip-s0-q8-v1',va,6);
    raise exception 'Discontinued model key should be rejected';
  exception when invalid_parameter_value then null;
  end;

  perform set_config('request.jwt.claim.sub',owner_b,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',owner_b)::text,true);
  other_token := public.kasir_visual_pending(b,model)->'items'->0->>'sourceToken';
  res := public.kasir_visual_upsert(b,model,pb,other_token,vb);
  if res->>'stored' is distinct from 'true' then raise exception 'Second owner could not index %',res; end if;
  perform set_config('request.jwt.claim.sub',owner_a,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',owner_a)::text,true);
  res := public.kasir_visual_search(a,model,vb,6);
  if jsonb_array_length(res->'matches') is distinct from 1 or res->'matches'->0->>'productId' is distinct from pa::text then
    raise exception 'Search returned a foreign candidate %',res;
  end if;
  res := public.kasir_visual_upsert(a,model,pb,other_token,vb);
  if res->>'stored' is distinct from 'false' then raise exception 'Foreign product indexed %',res; end if;
  begin
    perform public.kasir_visual_status(b,model);
    raise exception 'Cross-tenant status should be denied';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.kasir_visual_search(b,model,va,6);
    raise exception 'Cross-tenant search should be denied';
  exception when insufficient_privilege then null;
  end;

  perform set_config('request.jwt.claim.sub',cashier_a,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',cashier_a)::text,true);
  res := public.kasir_visual_status(a,model);
  if res->>'canIndex' is distinct from 'false' or res->>'indexed' is distinct from '2' then raise exception 'Unexpected cashier status %',res; end if;
  begin
    perform public.kasir_visual_pending(a,model);
    raise exception 'Cashier can read maintenance queue';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.kasir_visual_upsert(a,model,pa,old_token,va);
    raise exception 'Cashier can overwrite maintenance index';
  exception when insufficient_privilege then null;
  end;
  res := public.kasir_visual_confirm(a,model,pb,vb);
  if res->>'stored' is distinct from 'false' then raise exception 'Cashier learns foreign product %',res; end if;
  res := public.kasir_visual_confirm(a,model,pa,vb);
  if res->>'stored' is distinct from 'false' then raise exception 'Cashier learns incompatible frame %',res; end if;
  res := public.kasir_visual_confirm(a,model,pa,va);
  if res->>'stored' is distinct from 'true' then raise exception 'Explicit correction not recorded %',res; end if;
  res := public.kasir_visual_confirm(a,model,pa,va);
  if res->>'reason' is distinct from 'duplicate' then raise exception 'Duplicate correction accepted %',res; end if;
  for i in 3..9 loop
    execute 'reset role';
    update prasara_private.kasir_visual_corrections set confirmed_at = confirmed_at - interval '9 seconds' where kos_id=a;
    execute 'set local role authenticated';
    vc := array_fill(0::real,array[768]);
    vc[1] := .8; vc[i] := .6;
    if public.kasir_visual_confirm(a,model,pa,vc)->>'stored' is distinct from 'true' then
      raise exception 'Independent confirmation should persist';
    end if;
  end loop;
  execute 'reset role';
  if (select count(*) from prasara_private.kasir_visual_corrections where kos_id=a) is distinct from 4::bigint then
    raise exception 'Correction sample cap was exceeded';
  end if;
  -- Photo bytes replaced at the same logical path with a new upload revision.
  update public.media set uploaded_at=uploaded_at+interval '1 second' where id=ma;
  if exists(select 1 from prasara_private.kasir_visual_corrections where kos_id=a) then raise exception 'Stale learned samples survived'; end if;

  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub',owner_a,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',owner_a)::text,true);
  new_token := public.kasir_visual_pending(a,model)->'items'->0->>'sourceToken';
  if new_token is null or new_token=old_token then raise exception 'Image revision did not change'; end if;
  res := public.kasir_visual_search(a,model,va,6);
  if jsonb_array_length(res->'matches') is distinct from 1 or (res->'matches'->0->>'distance')::real < .9 then
    raise exception 'Stale photo still searchable or valid alternate lost %',res;
  end if;
  res := public.kasir_visual_upsert(a,model,pa,old_token,va);
  if res->>'reason' is distinct from 'stale_source' then raise exception 'Stale photo accepted %',res; end if;
  res := public.kasir_visual_upsert(a,model,pa,new_token,va);
  if res->>'stored' is distinct from 'true' then raise exception 'New photo not indexed %',res; end if;
  execute 'reset role';
  update public.products set name='Aqua 330 ml edisi baru' where id=pa;
  if exists(select 1 from prasara_private.kasir_visual_catalog where kos_id=a) then raise exception 'Product edit did not invalidate'; end if;
end;
$$;
rollback;
