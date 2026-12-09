-- Disposable Postgres, using native budget and expense records; all fixtures roll back.
begin;
insert into auth.users(id,email) values
 ('b0660000-0000-0000-0000-000000000001','budget-read-owner@example.test'),
 ('b0660000-0000-0000-0000-000000000002','budget-read-outside@example.test'),
 ('b0660000-0000-0000-0000-000000000003','budget-read-locked@example.test');
insert into public.kos(id,name,owner_id,plan,paid_until,setup_status,business_type) values
 ('b0660000-0000-0000-0000-000000000010','Budget fixture','b0660000-0000-0000-0000-000000000001','bisnis',current_date+30,'active','retail'),
 ('b0660000-0000-0000-0000-000000000011','Outside fixture','b0660000-0000-0000-0000-000000000002','bisnis',current_date+30,'active','retail'),
 ('b0660000-0000-0000-0000-000000000012','Basic fixture','b0660000-0000-0000-0000-000000000001','dasar',current_date+30,'active','retail');
insert into public.kos_members(kos_id,user_id,role) values
 ('b0660000-0000-0000-0000-000000000010','b0660000-0000-0000-0000-000000000001','pemilik'),
 ('b0660000-0000-0000-0000-000000000011','b0660000-0000-0000-0000-000000000002','pemilik'),
 ('b0660000-0000-0000-0000-000000000012','b0660000-0000-0000-0000-000000000001','pemilik'),
 ('b0660000-0000-0000-0000-000000000010','b0660000-0000-0000-0000-000000000003','pengelola')
 on conflict(kos_id,user_id) do nothing;
insert into public.branches(id,kos_id,name,kind) values
 ('b0660000-0000-0000-0000-000000000021','b0660000-0000-0000-0000-000000000010','Budget branch','cabang'),
 ('b0660000-0000-0000-0000-000000000022','b0660000-0000-0000-0000-000000000010','Another branch','cabang');
insert into public.member_locations(kos_id,user_id,branch_id,locked) values
 ('b0660000-0000-0000-0000-000000000010','b0660000-0000-0000-0000-000000000003','b0660000-0000-0000-0000-000000000021',true)
 on conflict(kos_id,user_id) do update set branch_id=excluded.branch_id,locked=true;

insert into public.expense_categories(id,kos_id,name,kind) values
 ('b0660000-0000-0000-0000-000000000031','b0660000-0000-0000-0000-000000000010','Listrik fixture','operasional'),
 ('b0660000-0000-0000-0000-000000000032','b0660000-0000-0000-0000-000000000010','Peralatan fixture','modal'),
 ('b0660000-0000-0000-0000-000000000033','b0660000-0000-0000-0000-000000000010','Biaya lain fixture','non_operasional');
insert into public.budget_plans(kos_id,month,revenue_target,status,revision) values
 ('b0660000-0000-0000-0000-000000000010','2026-06-01',1000,'disetujui',2),
 ('b0660000-0000-0000-0000-000000000010','2026-07-01',2000,'disetujui',0),
 ('b0660000-0000-0000-0000-000000000010','2026-08-01',3000,'draf',0);
insert into public.budgets(kos_id,month,category_id,amount) values
 ('b0660000-0000-0000-0000-000000000010','2026-06-01','b0660000-0000-0000-0000-000000000031',100),
 ('b0660000-0000-0000-0000-000000000010','2026-06-01','b0660000-0000-0000-0000-000000000032',300),
 ('b0660000-0000-0000-0000-000000000010','2026-06-01','b0660000-0000-0000-0000-000000000033',50),
 ('b0660000-0000-0000-0000-000000000010','2026-07-01','b0660000-0000-0000-0000-000000000031',200);
insert into public.acct_periods(kos_id,month,closed_at) values
 ('b0660000-0000-0000-0000-000000000010','2026-06-01',now());
insert into public.expenses(id,kos_id,date,kind,category_id,amount,description,account,branch_id) values
 ('b0660000-0000-0000-0000-000000000041','b0660000-0000-0000-0000-000000000010','2026-06-10','operasional','b0660000-0000-0000-0000-000000000031',80,'Opex posted','kas','b0660000-0000-0000-0000-000000000021'),
 ('b0660000-0000-0000-0000-000000000042','b0660000-0000-0000-0000-000000000010','2026-06-11','modal','b0660000-0000-0000-0000-000000000032',220,'Verified asset','kas','b0660000-0000-0000-0000-000000000021'),
 ('b0660000-0000-0000-0000-000000000043','b0660000-0000-0000-0000-000000000010','2026-06-12','non_operasional','b0660000-0000-0000-0000-000000000033',60,'Other cost posted','kas','b0660000-0000-0000-0000-000000000021'),
 ('b0660000-0000-0000-0000-000000000044','b0660000-0000-0000-0000-000000000010','2026-07-10','operasional','b0660000-0000-0000-0000-000000000031',110,'Opex second month','kas','b0660000-0000-0000-0000-000000000022'),
 ('b0660000-0000-0000-0000-000000000045','b0660000-0000-0000-0000-000000000010','2026-07-11','modal','b0660000-0000-0000-0000-000000000032',100,'Asset not yet registered','kas','b0660000-0000-0000-0000-000000000022'),
 ('b0660000-0000-0000-0000-000000000046','b0660000-0000-0000-0000-000000000010','2026-06-13','operasional','b0660000-0000-0000-0000-000000000031',700,'Raw expense not posted','kas','b0660000-0000-0000-0000-000000000021');
insert into public.fixed_assets(id,kos_id,name,source,expense_id,start_date,cost,branch_id) values
 ('b0660000-0000-0000-0000-000000000050','b0660000-0000-0000-0000-000000000010','Fixture asset','beli','b0660000-0000-0000-0000-000000000042','2026-06-11',220,'b0660000-0000-0000-0000-000000000021');
select public.acct_ensure('b0660000-0000-0000-0000-000000000010');
with fixture(n,d,st,sid,alloc) as (
  values ('BJ01',date '2026-06-02',null,null::uuid,'{"kas":800,"penjualan":-800}'::jsonb),
         ('BJ02',date '2026-06-10','expense','b0660000-0000-0000-0000-000000000041'::uuid,'{"kas":-80,"beban_operasional":80}'::jsonb),
         ('BJ03',date '2026-06-11','expense','b0660000-0000-0000-0000-000000000042'::uuid,'{"kas":-220,"aset_tetap":220}'::jsonb),
         ('BJ04',date '2026-06-12','expense','b0660000-0000-0000-0000-000000000043'::uuid,'{"kas":-60,"beban_lain":60}'::jsonb),
         ('BJ05',date '2026-07-02',null,null::uuid,'{"kas":1800,"penjualan":-1800}'::jsonb),
         ('BJ06',date '2026-07-10','expense','b0660000-0000-0000-0000-000000000044'::uuid,'{"kas":-110,"beban_operasional":110}'::jsonb),
         ('BJ07',date '2026-07-11','expense','b0660000-0000-0000-0000-000000000045'::uuid,'{"kas":-100,"aset_tetap":100}'::jsonb)
), h as (
  insert into public.acct_entries(kos_id,number,entry_date,description,kind,source_type,source_id)
  select 'b0660000-0000-0000-0000-000000000010',n,d,n,case when st is null then 'manual' else 'posting' end,st,sid from fixture
  returning id,kos_id,number
)
insert into public.acct_lines(entry_id,kos_id,account_id,debit,credit)
select h.id,h.kos_id,a.id,greatest(v.value::numeric,0),greatest(-v.value::numeric,0)
from h join fixture f on f.n=h.number cross join lateral jsonb_each_text(f.alloc) v
join public.acct_accounts a on a.kos_id='b0660000-0000-0000-0000-000000000010' and a.sys_key=v.key;

set local role authenticated;
select set_config('request.jwt.claim.sub','b0660000-0000-0000-0000-000000000001',true);
do $$
declare k uuid:='b0660000-0000-0000-0000-000000000010'; p date:='2026-06-01'; q date:='2026-06-30'; r jsonb; before_count bigint;
begin
  select count(*) into before_count from public.acct_entries where kos_id=k;
  r:=public.finance_budget_planning(k,p,q);
  if not r @> '{"totals":{"budget":{"revenue":1000,"opex":100,"capex":300,"other_cost":50},
    "actual":{"revenue":800,"opex":80,"capex":220,"other_cost":60},
    "variance":{"revenue":-200,"opex":20,"capex":80,"other_cost":-10}},
    "months":[{"month":"2026-06-01","workflow":{"locked":true,"status":"disetujui","revision":2,"can_decide":false}}],
    "groups":[{"kind":"opex","label":"Listrik fixture","budget":100,"actual":80,"variance":20}]}'::jsonb then
    raise exception 'Approved plan/posted basis mismatch: %',r; end if;
  r:=public.finance_budget_planning(k,'2026-06-09','2026-06-15');
  if not r @> '{"months":[{"full_month":false,"budget":{"opex":null},"approved_monthly":{"opex":100},
    "actual":{"opex":80},"variance":{"opex":null}}],"coverage":{"partial_selection":true}}'::jsonb then
    raise exception 'Partial period treated as full/pro-rated: %',r; end if;
  r:=public.finance_budget_planning(k,p,'2026-07-31');
  if not r @> '{"totals":{"budget":{"revenue":3000,"opex":300,"capex":null},"actual":{"revenue":2600,"opex":190,"capex":220,"unverified_capex":100},
    "variance":{"revenue":-400,"opex":110,"capex":null}},"coverage":{"capex_incomplete":true}}'::jsonb then
    raise exception 'Multiple months incorrectly treated as complete per budget slot: %',r; end if;
  r:=public.finance_budget_planning(k,'2026-08-01','2026-08-31');
  if not r @> '{"months":[{"workflow":{"status":"draf"},"configured_monthly":{"revenue":3000},
    "approved_monthly":{"revenue":null},"actual":{"revenue":null},"variance":{"revenue":null}}]}'::jsonb then
    raise exception 'Draft/empty ledger falsely passed as approved/zero: %',r; end if;
  r:=public.finance_budget_planning_sources(k,p,q,null,'category:b0660000-0000-0000-0000-000000000031');
  if jsonb_array_length(r->'rows')<>1 or not r @> '{"rows":[{"number":"BJ02","amount":80}]}'::jsonb then
    raise exception 'Source included nonledger expense or other category: %',r; end if;
  if before_count<>(select count(*) from public.acct_entries where kos_id=k) then raise exception 'Read synced or wrote ledger'; end if;
  begin
    perform public.finance_budget_planning('b0660000-0000-0000-0000-000000000011',p,q);
    raise exception 'Cross-business plan visible';
  exception when insufficient_privilege then null; end;
  begin
    perform public.finance_budget_planning('b0660000-0000-0000-0000-000000000012',p,q);
    raise exception 'Basic plan enabled budget';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claim.sub','b0660000-0000-0000-0000-000000000003',true);
  r:=public.finance_budget_planning(k,p,q);
  if not r @> '{"branch_id":"b0660000-0000-0000-0000-000000000021","coverage":{"budget_scope_available":false,"branch_gaps":true},
      "totals":{"budget":{"revenue":null,"opex":null},"actual":{"revenue":null,"opex":80,"capex":220}},
      "months":[{"workflow":{"status":null,"can_edit":false},"configured_monthly":{"revenue":null}}]}'::jsonb then
    raise exception 'Locked branch leaked company budget or unassigned income: %',r; end if;
  begin
    perform public.finance_budget_planning_sources(k,p,q,'b0660000-0000-0000-0000-000000000022','opex');
    raise exception 'Locked staff read alternate branch';
  exception when insufficient_privilege then null; end;
  if has_function_privilege('anon','public.finance_budget_planning(uuid,date,date,uuid)','execute') then raise exception 'Anon grant'; end if;
end $$;
rollback;
