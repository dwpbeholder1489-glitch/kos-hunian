-- Run on a disposable database with all migrations applied. Rollback preserves the fixture database.
begin;
insert into auth.users(id,email) values
 ('f1face00-0000-0000-0000-000000000001','finance-owner@example.test'),
 ('f1face00-0000-0000-0000-000000000002','finance-other@example.test'),
 ('f1face00-0000-0000-0000-000000000003','finance-local@example.test');
insert into public.kos(id,name,owner_id,plan,paid_until,setup_status,business_type) values
 ('f1face00-0000-0000-0000-000000000010','F-Audit','f1face00-0000-0000-0000-000000000001','pro',current_date+30,'active','retail'),
 ('f1face00-0000-0000-0000-000000000011','F-Outside','f1face00-0000-0000-0000-000000000002','pro',current_date+30,'active','retail'),
 ('f1face00-0000-0000-0000-000000000012','F-Basic','f1face00-0000-0000-0000-000000000001','dasar',current_date+30,'active','retail');
insert into public.kos_members(kos_id,user_id,role) values
 ('f1face00-0000-0000-0000-000000000010','f1face00-0000-0000-0000-000000000001','pemilik'),
 ('f1face00-0000-0000-0000-000000000011','f1face00-0000-0000-0000-000000000002','pemilik'),
 ('f1face00-0000-0000-0000-000000000012','f1face00-0000-0000-0000-000000000001','pemilik'),
 ('f1face00-0000-0000-0000-000000000010','f1face00-0000-0000-0000-000000000003','pengelola')
 on conflict(kos_id,user_id) do nothing;
insert into public.branches(id,kos_id,name,kind) values
 ('f1face00-0000-0000-0000-000000000021','f1face00-0000-0000-0000-000000000010','Satu','cabang'),
 ('f1face00-0000-0000-0000-000000000022','f1face00-0000-0000-0000-000000000010','Dua','cabang'),
 ('f1face00-0000-0000-0000-000000000023','f1face00-0000-0000-0000-000000000011','Luar','cabang');
insert into public.member_locations(kos_id,user_id,branch_id,locked) values
 ('f1face00-0000-0000-0000-000000000010','f1face00-0000-0000-0000-000000000003','f1face00-0000-0000-0000-000000000021',true)
 on conflict(kos_id,user_id) do update set branch_id=excluded.branch_id,locked=true;

insert into public.expenses(id,kos_id,date,kind,amount,description,account,branch_id) values
 ('f1face00-0000-0000-0000-000000000031','f1face00-0000-0000-0000-000000000010','2026-06-09','modal',100,'Pembayaran aset','kas','f1face00-0000-0000-0000-000000000021');
insert into public.fixed_assets(id,kos_id,name,source,expense_id,start_date,cost,branch_id) values
 ('f1face00-0000-0000-0000-000000000041','f1face00-0000-0000-0000-000000000010','Peralatan','beli','f1face00-0000-0000-0000-000000000031','2026-06-09',100,'f1face00-0000-0000-0000-000000000021');

-- Populate immutable posted journal directly. Operational tables are not a source for journal sums.
select public.acct_ensure('f1face00-0000-0000-0000-000000000010');
with fixtures(n,d,st,sid,description,alloc) as (values
 ('TEST1',date '2026-05-01','manual',null::uuid,'Saldo awal','{"kas":1000,"persediaan":400,"aset_tetap":50,"saldo_awal":-1450}'::jsonb),
 ('TEST2',date '2026-06-01','sale',null,'Penjualan tunai','{"kas":900,"penjualan":-900,"hpp":300,"persediaan":-300}'),
 ('TEST3',date '2026-06-02','sale',null,'Penjualan kredit','{"piutang":100,"penjualan":-100}'),
 ('TEST4',date '2026-06-04','expense',null,'Operasional','{"kas":-200,"beban_operasional":200}'),
 ('TEST5',date '2026-06-09','expense','f1face00-0000-0000-0000-000000000031','Pembayaran aset','{"kas":-100,"aset_tetap":100}'),
 ('TEST6',date '2026-06-10','asset_dep',null,'Penyusutan','{"beban_penyusutan":10,"akum_penyusutan":-10}'),
 ('TEST7',date '2026-06-12','asset_disposal',null,'Penjualan aset','{"kas":75,"aset_tetap":-50,"pendapatan_lain":-25}'),
 ('TEST8',date '2026-06-17','cash_entry',null,'Pinjaman diterima','{"kas":300,"pinjaman":-300}'),
 ('TEST9',date '2026-06-18','cash_entry',null,'Bayar pinjaman dan bunga','{"kas":-50,"pinjaman":40,"beban_bunga":10}'),
 ('TEST10',date '2026-06-30','pph_final',null,'Beban pajak penghasilan','{"beban_pph":20,"utang_pph":-20}'),
 ('TEST11',date '2026-07-01','manual',null,'Investasi tidak teridentifikasi','{"kas":-75,"aset_tetap":75}')
), entries as (
 insert into public.acct_entries(kos_id,number,entry_date,description,kind,source_type,source_id)
 select 'f1face00-0000-0000-0000-000000000010',n,d,description,'manual',st,sid from fixtures
 returning id,kos_id,number,source_type,source_id
)
insert into public.acct_lines(entry_id,kos_id,account_id,debit,credit,source_type,source_id)
select e.id,e.kos_id,a.id,greatest(x.value::numeric,0),greatest(-x.value::numeric,0),e.source_type,e.source_id
from entries e join fixtures f on f.n=e.number cross join lateral jsonb_each_text(f.alloc) x
join public.acct_accounts a on a.kos_id='f1face00-0000-0000-0000-000000000010' and a.sys_key=x.key;

set local role authenticated;
select set_config('request.jwt.claim.sub','f1face00-0000-0000-0000-000000000001',true),
  set_config('request.jwt.claims','{"sub":"f1face00-0000-0000-0000-000000000001","email":"finance-owner@example.test"}',true);
do $$
declare k uuid:='f1face00-0000-0000-0000-000000000010'; report jsonb; metrics jsonb; again jsonb; count_before bigint;
begin
  select count(*) into count_before from public.acct_entries where kos_id=k;
  report:=public.finance_workspace(k,'2026-06-01','2026-06-30',null);
  metrics:=report->'current';
  if not coalesce(metrics @> '{"revenue":1000,"cogs":300,"gross_profit":700,"operating_profit":490,
    "net_income":485,"ebit":515,"ebitda":525,"depreciation":10,"interest":10,"tax":20,
    "operating_cash":690,"capex":100,"fcf":590,"cash_in":1275,"cash_out":350,"investing_cash":-25,"financing_cash":260,
    "cash":1925,"assets":2215,"liabilities":280,"equity":1935,"opening_equity":1450,
    "current_assets":2125,"current_liabilities":20,"journal_count":9}'::jsonb,false)
  then raise exception 'Finance fixture totals wrong: %',metrics; end if;
  if jsonb_array_length(report->'series')<>6 or report#>>'{series,5,month}'<>'2026-06-01' then raise exception 'Series month alignment wrong: %',report->'series'; end if;
  if report->>'prior_from'<>'2026-05-01' or report->>'prior_to'<>'2026-05-31'
     or (report#>>'{equityMovements,0,amount}')::numeric<>1450 then
    raise exception 'Natural month/equity opening wrong: %',report;end if;
  again:=public.finance_workspace(k,'2026-06-01','2026-06-12',null);
  if again->>'prior_from'<>'2026-05-01' or again->>'prior_to'<>'2026-05-12'
     or (again#>>'{current,opening_equity}')::numeric<>1450 then
    raise exception 'Partial month comparison wrong: %',again;end if;
  again:=public.finance_workspace(k,'2026-02-01','2026-02-28',null);
  if again->>'prior_from'<>'2026-01-01' or again->>'prior_to'<>'2026-01-31' then
    raise exception 'Short February failed to compare to whole January';end if;
  again:=public.finance_workspace(k,'2026-04-01','2026-04-30',null);
  if again#>>'{current,revenue}' is not null or again#>>'{current,cash}' is not null then raise exception 'Empty period was populated';end if;
  again:=public.finance_workspace(k,'2026-07-01','2026-07-31',null);
  if again#>>'{current,fcf}' is not null or (again#>>'{coverage,capex_unclassified}')::numeric<>75 then raise exception 'Unknown investment treated as known CAPEX';end if;
  again:=public.finance_source_rows(k,'2026-06-01','2026-06-30',null,'capex',1,0);
  if again#>>'{rows,0,source_id}' is distinct from 'f1face00-0000-0000-0000-000000000031' or (again#>>'{rows,0,amount}')::numeric<>100 then
    raise exception 'CAPEX evidence is wrong: %',again;
  end if;
  again:=public.finance_source_rows(k,'2026-06-01','2026-06-30',null,'journal',1,0);
  if jsonb_array_length(again->'rows')<>1 or (again->>'next_offset')::int<>1 then raise exception 'Pagination wrong: %',again; end if;
  if count_before<>(select count(*) from public.acct_entries where kos_id=k) then raise exception 'Read caused journal posting'; end if;
  begin
    perform public.finance_workspace('f1face00-0000-0000-0000-000000000011','2026-06-01','2026-06-30',null);
    raise exception 'Outside tenant read succeeded';
  exception when insufficient_privilege then null; end;
  begin
    perform public.finance_source_rows(k,'2026-06-01','2026-06-30','f1face00-0000-0000-0000-000000000023','journal');
    raise exception 'Outside branch read succeeded';
  exception when insufficient_privilege then null; end;
  again:=public.finance_workspace('f1face00-0000-0000-0000-000000000012','2026-06-01','2026-06-30',null);
  if (again->>'advanced')::boolean or again#>>'{current,assets}' is not null or jsonb_array_length(again->'series')<>0 then
    raise exception 'Advanced plan gate missing: %',again;
  end if;
end $$;
select set_config('request.jwt.claim.sub','f1face00-0000-0000-0000-000000000003',true),
  set_config('request.jwt.claims','{"sub":"f1face00-0000-0000-0000-000000000003","email":"finance-local@example.test"}',true);
do $$
declare k uuid:='f1face00-0000-0000-0000-000000000010'; result jsonb;
begin
  result:=public.finance_workspace(k,'2026-06-01','2026-06-30',null);
  if result->>'branch_id' is distinct from 'f1face00-0000-0000-0000-000000000021'
      or result#>>'{current,fcf}' is not null or (result#>>'{coverage,cashflow_missing}')::int<=0 then
    raise exception 'Locked scope expanded or incomplete FCF reported: %',result;
  end if;
  begin
    perform public.finance_source_rows(k,'2026-06-01','2026-06-30','f1face00-0000-0000-0000-000000000022','journal');
    raise exception 'Locked member read another branch';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
do $$ begin
  if has_function_privilege('anon','public.finance_workspace(uuid,date,date,uuid)','EXECUTE')
     or has_function_privilege('authenticated','prasara_private.finance_period(uuid,date,date,uuid,boolean,boolean)','EXECUTE') then
    raise exception 'Unexpected finance execution grants';
  end if;
  raise notice 'PASS: financial relations, exact FCF, no data, drilldown, plan and tenant/branch security.';
end $$;
rollback;
