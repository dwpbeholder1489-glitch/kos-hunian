-- Fixture only: run on a disposable database; all rows roll back.
begin;
insert into auth.users(id,email) values
 ('cab40000-0000-0000-0000-000000000001','capital-owner@example.test'),
 ('cab40000-0000-0000-0000-000000000002','capital-outsider@example.test'),
 ('cab40000-0000-0000-0000-000000000003','capital-staff@example.test');
insert into public.kos(id,name,owner_id,plan,paid_until,setup_status,business_type) values
 ('cab40000-0000-0000-0000-000000000010','Capital retail','cab40000-0000-0000-0000-000000000001','bisnis',current_date+30,'active','retail'),
 ('cab40000-0000-0000-0000-000000000011','Capital non-retail','cab40000-0000-0000-0000-000000000001','bisnis',current_date+30,'active','properti'),
 ('cab40000-0000-0000-0000-000000000012','Capital basic','cab40000-0000-0000-0000-000000000001','dasar',current_date+30,'active','retail'),
 ('cab40000-0000-0000-0000-000000000013','Capital unrelated','cab40000-0000-0000-0000-000000000002','bisnis',current_date+30,'active','retail');
insert into public.kos_members(kos_id,user_id,role)
select id,owner_id,'pemilik' from public.kos where id::text like 'cab40000-%'
on conflict(kos_id,user_id) do nothing;
insert into public.kos_members(kos_id,user_id,role) values
 ('cab40000-0000-0000-0000-000000000010','cab40000-0000-0000-0000-000000000003','pengelola');
insert into public.branches(id,kos_id,name,kind) values
 ('cab40000-0000-0000-0000-000000000020','cab40000-0000-0000-0000-000000000010','Capital fixture one','cabang'),
 ('cab40000-0000-0000-0000-000000000021','cab40000-0000-0000-0000-000000000010','Capital fixture two','cabang');
insert into public.member_locations(kos_id,user_id,branch_id,locked) values
 ('cab40000-0000-0000-0000-000000000010','cab40000-0000-0000-0000-000000000003','cab40000-0000-0000-0000-000000000020',true)
 on conflict(kos_id,user_id) do update set branch_id=excluded.branch_id,locked=true;
select public.acct_ensure('cab40000-0000-0000-0000-000000000010');

create function pg_temp.capital_journal(n text,d date,st text,amounts jsonb) returns void language sql as $$
  with h as (
    insert into public.acct_entries(kos_id,number,entry_date,description,kind,source_type)
    values ('cab40000-0000-0000-0000-000000000010',n,d,n,case when st is null then 'manual' else 'posting' end,st)
    returning id,kos_id
  )
  insert into public.acct_lines(entry_id,kos_id,account_id,debit,credit)
  select h.id,h.kos_id,a.id,greatest(x.value::numeric,0),greatest(-x.value::numeric,0)
  from h cross join jsonb_each_text(amounts) x join public.acct_accounts a on a.kos_id=h.kos_id and a.sys_key=x.key;
$$;

select pg_temp.capital_journal('CAP-001','2026-05-01',null,'{"kas":100,"persediaan":18,"piutang":12,"utang":-9,"saldo_awal":-121}');
select pg_temp.capital_journal('CAP-002','2026-06-03','sale','{"piutang":30,"penjualan":-30,"hpp":30,"persediaan":-30}');
select pg_temp.capital_journal('CAP-003','2026-06-04','return','{"piutang":-3,"retur_penjualan":3}');
select pg_temp.capital_journal('CAP-004','2026-06-08','sale','{"piutang":3,"penjualan":-3}');
select pg_temp.capital_journal('CAP-005','2026-06-09','sale','{"kas":20,"penjualan":-20}');
select pg_temp.capital_journal('CAP-006','2026-06-11','purchase','{"persediaan":32,"utang":-32}');
select pg_temp.capital_journal('CAP-007','2026-06-13','purchase_return','{"persediaan":-2,"utang":2}');
select pg_temp.capital_journal('CAP-008','2026-06-15','debt_payment','{"piutang":-30,"kas":30}');
select pg_temp.capital_journal('CAP-009','2026-06-16','debt_payment','{"utang":30,"kas":-30}');

set local role authenticated;
select set_config('request.jwt.claim.sub','cab40000-0000-0000-0000-000000000001',true);
do $$
declare k uuid:='cab40000-0000-0000-0000-000000000010'; r jsonb; previous_count bigint; since date:='2026-06-01'; until date:='2026-06-30';
begin
  select count(*) into previous_count from public.acct_entries where kos_id=k;
  r:=public.finance_working_capital(k,since,until);
  if not r @> '{"days":30,"metrics":{"dio":18,"dso":12,"dpo":9,"ccc":21,"working_capital":141},
    "flows":{"net_revenue":50,"net_credit_sales":30,"net_credit_inventory_purchases":30,"cogs":30},
    "balances":{"opening":{"cash":100,"current_assets":130,"current_liabilities":9,"quick_assets":112},
      "closing":{"cash":120,"current_assets":150,"current_liabilities":9,"quick_assets":132},
      "average":{"working_capital":131,"inventory":18,"trade_ar":12,"trade_ap":9}}}'::jsonb then
    raise exception 'Working capital, credit denominators, or CCC mismatch: %',r; end if;
  if jsonb_array_length(r->'series')<>6 or (r#>>'{series,5,trade_ar}')::numeric<>12
      or (r#>>'{series,5,trade_ap}')::numeric<>9 then raise exception 'Trade series not reconciled'; end if;
  if abs((r#>>'{metrics,quick_ratio}')::numeric-132::numeric/9) > .000001
      or abs((r#>>'{metrics,cash_ratio}')::numeric-120::numeric/9) > .000001
      or abs((r#>>'{metrics,working_capital_turnover}')::numeric-50::numeric/131)>.000001 then
    raise exception 'Ratio coverage/denominator mismatch: %',r; end if;
  r:=public.finance_capital_sources(k,since,until,null,'capital_credit_sales',25,0);
  if (select sum((z->>'amount')::numeric) from jsonb_array_elements(r->'rows') z) is distinct from 30::numeric
     or jsonb_array_length(r->'rows')<>3 then raise exception 'Credit sales evidence failed: %',r; end if;
  r:=public.finance_capital_sources(k,since,until,null,'capital_credit_purchases',25,0);
  if (select sum((z->>'amount')::numeric) from jsonb_array_elements(r->'rows') z) is distinct from 30::numeric
     or jsonb_array_length(r->'rows')<>2 then raise exception 'Credit purchase evidence failed: %',r; end if;
  begin
    perform public.finance_capital_sources('cab40000-0000-0000-0000-000000000013',since,until,null,'capital_inventory');
    raise exception 'Outside tenant source read succeeded';
  exception when insufficient_privilege then null; end;
    if previous_count<>(select count(*) from public.acct_entries where kos_id=k) then raise exception 'Read mutated ledger'; end if;
  r:=public.finance_working_capital(k,'2026-07-01','2026-07-15');
  if (r#>>'{metrics,ccc}') is not null or r#>>'{reasons,ccc}' is null then
    raise exception 'Insufficient flow reported fabricated CCC: %',r; end if;
  r:=public.finance_working_capital('cab40000-0000-0000-0000-000000000011',since,until);
  if not r @> '{"retail":false,"metrics":{"dio":null,"dso":null,"dpo":null,"ccc":null}}'::jsonb then
    raise exception 'Trade CCC reported for non-retail: %',r; end if;
  begin
    perform public.finance_working_capital('cab40000-0000-0000-0000-000000000012',since,until);
    raise exception 'Lower plan could access advanced RPC';
  exception when insufficient_privilege then null; end;
  begin
    perform public.finance_working_capital('cab40000-0000-0000-0000-000000000013',since,until);
    raise exception 'Outside tenant read succeeded';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claim.sub','cab40000-0000-0000-0000-000000000003',true);
  r:=public.finance_working_capital(k,since,until);
  if not r @> '{"branch_id":"cab40000-0000-0000-0000-000000000020","coverage":{"branch_gaps":true},
    "metrics":{"ccc":null,"working_capital":null}}'::jsonb then
    raise exception 'Branch-locked report fell back to global amounts: %',r; end if;
  begin
    perform public.finance_working_capital(k,since,until,'cab40000-0000-0000-0000-000000000021');
    raise exception 'Staff could explicitly select another branch';
  exception when insufficient_privilege then null; end;
  if has_function_privilege('anon','public.finance_working_capital(uuid,date,date,uuid)','execute') then
    raise exception 'Anonymous access unexpectedly granted'; end if;
end $$;

reset role;
insert into public.acct_accounts(kos_id,code,name,type,sys_key) values
 ('cab40000-0000-0000-0000-000000000010','1-1500','PPN masukan','aset','ppn_masukan') on conflict do nothing;
select pg_temp.capital_journal('CAP-010','2026-06-18',null,'{"ppn_masukan":50,"modal":-50}');
set local role authenticated;
select set_config('request.jwt.claim.sub','cab40000-0000-0000-0000-000000000001',true);
do $$
declare r jsonb;
begin
  r:=public.finance_working_capital('cab40000-0000-0000-0000-000000000010','2026-06-01','2026-06-30');
  if not r @> '{"balances":{"closing":{"current_assets":200,"quick_assets":132}}}'::jsonb then
    raise exception 'Input VAT incorrectly treated as quick asset: %',r; end if;
end $$;
reset role;
select pg_temp.capital_journal('CAP-011','2026-06-18','cash_entry','{"kas":75,"pinjaman":-75}');
set local role authenticated;
select set_config('request.jwt.claim.sub','cab40000-0000-0000-0000-000000000001',true);
do $$
declare r jsonb;
begin
  r:=public.finance_working_capital('cab40000-0000-0000-0000-000000000010','2026-06-01','2026-06-30');
  if not r @> '{"metrics":{"ccc":21,"working_capital":null,"current_ratio":null,"quick_ratio":null,"cash_ratio":null},
     "coverage":{"unclassified_current_liabilities":true}}'::jsonb then
    raise exception 'Unknown loan maturity silently classified: %',r; end if;
end $$;
rollback;
