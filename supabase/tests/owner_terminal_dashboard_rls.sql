-- Synthetic ledger/events; PostgreSQL isolated test only.
begin;
insert into auth.users(id) values ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'),('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb');
insert into public.kos(id,name,owner_id) values
 ('11111111-1111-1111-1111-111111111111','A','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'),
 ('22222222-2222-2222-2222-222222222222','B','bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb');
insert into public.kos_members values
 ('11111111-1111-1111-1111-111111111111','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',true),
 ('22222222-2222-2222-2222-222222222222','bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',true);
insert into public.owner_terminal_access(user_id) values ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa');
insert into public.products values ('11111111-1111-1111-1111-111111111111',true,2,1),('11111111-1111-1111-1111-111111111111',true,2,5),('22222222-2222-2222-2222-222222222222',true,2,0);
insert into public.domain_events values (1,'11111111-1111-1111-1111-111111111111','SaleCreated','sale',
'33333333-3333-3333-3333-333333333333',now(),50,'sell');
insert into prasara_private.fixture_book values
 ('11111111-1111-1111-1111-111111111111','33333333-3333-3333-3333-333333333333','2026-12-10','auto','sale',
 '33333333-3333-3333-3333-333333333333',null,'pendapatan','pendapatan_usaha',-100),
 ('11111111-1111-1111-1111-111111111111','33333333-3333-3333-3333-333333333333','2026-12-10','auto','sale',
 '33333333-3333-3333-3333-333333333333',null,'aset','kas',100),
 ('11111111-1111-1111-1111-111111111111','44444444-4444-4444-4444-444444444444','2026-12-12','auto','sale',
 '44444444-4444-4444-4444-444444444444',null,'pendapatan','pendapatan_usaha',-150),
 ('11111111-1111-1111-1111-111111111111','44444444-4444-4444-4444-444444444444','2026-12-12','auto','sale',
 '44444444-4444-4444-4444-444444444444',null,'aset','kas',150);
insert into public.sale_lines values ('11111111-1111-1111-1111-111111111111','44444444-4444-4444-4444-444444444444',0,150);
insert into prasara_private.fixture_cash values ('11111111-1111-1111-1111-111111111111','2026-12-12',150,'operating');
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa"}',true);
do $test$declare s jsonb; k uuid:='11111111-1111-1111-1111-111111111111'; other uuid:='22222222-2222-2222-2222-222222222222';
begin
 s:=public.owner_terminal_series(k,'2026-12-10','2026-12-12','1W','revenue');
 if s->0->>'value' is distinct from '100' or s->1->>'value' is not null or s->2->>'value' is distinct from '150'
    or s->2->>'previous' is not null then raise exception 'Revenue gap or unknown prior filled: %',s; end if;
 s:=public.owner_terminal_series(k,'2026-12-12','2026-12-12','1D','profit');
 if s->0->>'value' is not null then raise exception 'Invalid profit displayed';end if;
 s:=public.owner_terminal_series(k,'2026-12-12','2026-12-12','1D','equity');
 if (s->0->>'value')::numeric is distinct from 250 then raise exception 'Equity not aligned with journal';end if;
 s:=public.owner_terminal_series(k,'2026-12-12','2026-12-12','1D','cashflow');
 if (s->0->>'value')::numeric is distinct from 150 then raise exception 'Cash flow invalid';end if;
 s:=public.owner_terminal_series(k,null,'2026-12-12','ALL','volume');
 if s->0->>'value' is distinct from '2' or s->0->>'previous' is not null then raise exception 'Whole-history behavior invalid';end if;
 if public.owner_terminal_low_stock(k)<>1 then raise exception 'Stock scoped count invalid';end if;
 s:=public.owner_terminal_ops_feed(k);
 if jsonb_array_length(s->'rows')<>1 or (s->'rows'->0) ?| array['actor','summary'] then raise exception 'Unexpected feed disclosure';end if;
 begin perform public.owner_terminal_series(other,'2026-12-12','2026-12-12','1D','revenue'); raise exception 'cross tenant finance'; exception when insufficient_privilege then null;end;
 begin perform public.owner_terminal_ops_feed(other); raise exception 'cross tenant activity'; exception when insufficient_privilege then null;end;
 begin perform public.owner_terminal_low_stock(other); raise exception 'cross tenant inventory'; exception when insufficient_privilege then null;end;
 begin perform public.owner_terminal_series(k,'2026-12-10','2026-12-12','1D','revenue'); raise exception 'oversized span'; exception when invalid_parameter_value then null;end;
 perform public.owner_terminal_save_dashboard('{"widgets":["chart"],"metrics":["cash"],"metric":"profit","period":"1W"}');
 update public.owner_terminal_preferences set settings=jsonb_set(settings,'{theme}','"dark"') where user_id=auth.uid();
 perform public.owner_terminal_save_dashboard('{"widgets":["overview"],"metrics":["cash"],"metric":"revenue","period":"1M"}');
 if (select settings->>'theme' from public.owner_terminal_preferences where user_id=auth.uid()) is distinct from 'dark'
    then raise exception 'Base preferences were overwritten';end if;
 begin perform public.owner_terminal_save_dashboard('{"widgets":["chart","chart"],"metrics":["cash"],"metric":"revenue","period":"1M"}'); raise exception 'invalid dashboard preferences'; exception when invalid_parameter_value then null;end;
end $test$;
select set_config('request.jwt.claims','{"sub":"bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb","app_metadata":{"role":"superadmin"}}',true);
do $$begin
 begin perform public.owner_terminal_series('22222222-2222-2222-2222-222222222222','2026-12-12','2026-12-12','1D','revenue');
 raise exception 'missing grant check';exception when insufficient_privilege then null;end;
 if exists(select 1 from public.owner_terminal_preferences) then raise exception 'foreign owner preferences leak';end if;
end$$;
reset role;
update public.owner_terminal_access set revoked_at=now() where user_id='aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa"}',true);
do $$begin
 begin perform public.owner_terminal_low_stock('11111111-1111-1111-1111-111111111111'); raise exception 'revoked grant accepted';exception when insufficient_privilege then null;end;
end$$;
rollback;
