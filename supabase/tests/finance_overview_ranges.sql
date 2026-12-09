-- Run on a disposable database. The PGlite test harness provides equivalent scoped prerequisites.
begin;
-- Fixture administration
insert into auth.users(id,email) values('e9000000-0000-0000-0000-000000000001','overview@example.test');
insert into public.kos(id,owner_id,name,business_type,plan,paid_until,setup_status)
values('e9000000-0000-0000-0000-000000000002','e9000000-0000-0000-0000-000000000001','Overview RNG','retail','pro',current_date+30,'active');
select public.acct_ensure('e9000000-0000-0000-0000-000000000002');
-- Fixture admin end
select set_config('request.jwt.claim.sub','e9000000-0000-0000-0000-000000000001',true);
select set_config('request.jwt.claims','{"sub":"e9000000-0000-0000-0000-000000000001","role":"authenticated"}',true);
with seed(n,d,kind) as (values ('OVW-1',date '2026-04-30','opening'),('OVW-2',date '2026-06-02','sale')),
ins as (insert into public.acct_entries(kos_id,number,entry_date,kind,source_type,description)
select 'e9000000-0000-0000-0000-000000000002',n,d,'manual','manual',kind from seed returning id,kos_id,number)
insert into public.acct_lines(entry_id,kos_id,account_id,debit,credit)
select i.id,i.kos_id,a.id,case when k.name='kas' then j.amount else 0 end,case when k.name='kas' then 0 else j.amount end
from ins i join (values ('OVW-1',1000,'saldo_awal'),('OVW-2',750,'penjualan')) j(n,amount,credit) on j.n=i.number
cross join lateral (values ('kas'),(j.credit)) k(name)
join public.acct_accounts a on a.kos_id=i.kos_id and a.sys_key=k.name;
set local role authenticated;
do $$
declare x jsonb; k uuid:='e9000000-0000-0000-0000-000000000002';
begin
  x:=public.finance_workspace_overview(k,'2026-06-01','2026-06-03',null,'week');
  if not coalesce(x @> '{"prior_from":"2026-05-25","prior_to":"2026-05-27","current":{"revenue":750,"net_income":750,"operating_cash":750,"opening_assets":1000,"assets":1750}}',false) then raise exception 'Unexpected current/prior values: %',x; end if;
  x:=public.finance_workspace_overview(k,'2026-06-01','2026-06-03',null,'elapsed');
  if not coalesce(x @> '{"prior_from":"2026-05-29","prior_to":"2026-05-31"}',false) then raise exception 'Custom range compares incorrectly'; end if;
  x:=public.finance_workspace_overview(k,'2026-06-01','2026-06-03',null,'calendar');
  if not coalesce(x @> '{"prior_from":"2026-05-01","prior_to":"2026-05-03"}',false) then raise exception 'Calendar alignment changed'; end if;
  x:=public.finance_workspace_overview(k,'2026-04-01','2026-04-08',null,'quarter');
  if not coalesce(x @> '{"prior_from":"2026-01-01","prior_to":"2026-01-08"}',false) then raise exception 'Partial quarter drifted to March'; end if;
  x:=public.finance_workspace_overview(k,'2026-01-01','2026-02-12',null,'year');
  if not coalesce(x @> '{"prior_from":"2025-01-01","prior_to":"2025-02-12"}',false) then raise exception 'Partial year did not compare year over year'; end if;
  x:=public.finance_source_rows(k,'2026-06-01','2026-06-03',null,'opening_assets',25,0);
  if x#>>'{rows,0,amount}' is distinct from '1000' or jsonb_array_length(x->'rows')<>1 then raise exception 'Opening assets trace failed: %',x; end if;
  if has_function_privilege('anon','public.finance_workspace_overview(uuid,date,date,uuid,text)','EXECUTE') then raise exception 'Anonymous access'; end if;
  begin
    perform public.finance_workspace_overview('e9000000-0000-0000-0000-000000000099','2026-06-01','2026-06-03',null,'week'); raise exception 'Cross-tenant read succeeded';
  exception when insufficient_privilege then null; end;
  begin
    perform public.finance_workspace_overview(k,'2026-06-02','2026-06-03',null,'week'); raise exception 'Invalid week accepted';
  exception when invalid_parameter_value then null; end;
end $$;
rollback;
