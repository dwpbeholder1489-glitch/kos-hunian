-- Disposable database with all migrations applied; all fixtures roll back.
begin;
insert into auth.users(id,email) values('f5face00-0000-0000-0000-000000000001','performance-owner@example.test');
insert into public.kos(id,name,owner_id,plan,paid_until,setup_status,business_type) values
 ('f5face00-0000-0000-0000-000000000010','Performance Test','f5face00-0000-0000-0000-000000000001','pro',current_date+30,'active','retail');
insert into public.kos_members(kos_id,user_id,role) values
 ('f5face00-0000-0000-0000-000000000010','f5face00-0000-0000-0000-000000000001','pemilik') on conflict do nothing;
insert into public.branches(id,kos_id,name,kind) values
 ('f5face00-0000-0000-0000-000000000011','f5face00-0000-0000-0000-000000000010','Cabang Test','cabang');
insert into public.expense_categories(id,kos_id,name,fixed_monthly) values
 ('f5face00-0000-0000-0000-000000000020','f5face00-0000-0000-0000-000000000010','Sewa tetap fixture',true);
insert into public.expenses(id,kos_id,date,kind,amount,description,account,category_id,branch_id) values
 ('f5face00-0000-0000-0000-000000000021','f5face00-0000-0000-0000-000000000010','2026-06-06','operasional',70,'Sewa','kas','f5face00-0000-0000-0000-000000000020','f5face00-0000-0000-0000-000000000011');
insert into public.fixed_assets(id,kos_id,name,source,start_date,cost,branch_id) values
 ('f5face00-0000-0000-0000-000000000031','f5face00-0000-0000-0000-000000000010','Mesin','awal','2026-05-02',200,'f5face00-0000-0000-0000-000000000011');
select public.acct_ensure('f5face00-0000-0000-0000-000000000010');
insert into public.acct_accounts(kos_id,code,name,type) values
 ('f5face00-0000-0000-0000-000000000010','2-8888','Kewajiban belum diklasifikasi','kewajiban');
with fixtures(n,d,st,sid,alloc) as (values
 ('PERF1',date '2026-05-02','manual',null::uuid,'{"kas":1000,"persediaan":300,"saldo_awal":-1300}'::jsonb),
 ('PERF2',date '2026-05-02','asset_open','f5face00-0000-0000-0000-000000000031','{"aset_tetap":200,"saldo_awal":-200}'),
 ('PERF3',date '2026-06-02','sale',null,'{"kas":200,"penjualan":-200,"hpp":60,"persediaan":-60}'),
 ('PERF4',date '2026-06-06','expense','f5face00-0000-0000-0000-000000000021','{"kas":-70,"beban_operasional":70}'),
 ('PERF5',date '2026-06-10','cash_entry',null,'{"kas":100,"pinjaman":-100}'),
 ('PERF6',date '2026-07-01','manual',null,'{"kas":-80,"aset_tetap":80}'),
 ('PERF7',date '2026-07-01','manual',null,'{"kas":50,"2-8888":-50}')
), posted as (
 insert into public.acct_entries(kos_id,number,entry_date,description,kind,source_type,source_id)
 select 'f5face00-0000-0000-0000-000000000010',n,d,n,'manual',st,sid from fixtures returning *
)
insert into public.acct_lines(entry_id,kos_id,account_id,debit,credit,source_type,source_id)
select p.id,p.kos_id,a.id,greatest(x.value::numeric,0),greatest(-(x.value::numeric),0),p.source_type,p.source_id
from posted p join fixtures f on f.n=p.number cross join lateral jsonb_each_text(f.alloc) x
join public.acct_accounts a on a.kos_id='f5face00-0000-0000-0000-000000000010' and (a.sys_key=x.key or a.code=x.key);

set local role authenticated;
select set_config('request.jwt.claim.sub','f5face00-0000-0000-0000-000000000001',true),
  set_config('request.jwt.claims','{"sub":"f5face00-0000-0000-0000-000000000001","email":"performance-owner@example.test"}',true);
do $$
declare k uuid:='f5face00-0000-0000-0000-000000000010'; j jsonb;
begin
  j:=public.finance_performance_balances(k,'2026-06-01','2026-06-30');
  if not coalesce(j @> '{"opening":{"date":"2026-05-31","assets":1500,"equity":1500,"inventory":300,"fixed_assets":200,"debt":0,"invested_capital":1500},"closing":{"assets":1670,"equity":1570,"inventory":240,"fixed_assets":200,"debt":100,"invested_capital":1670},"costs":{"fixed_operating_tagged":70,"fixed_tagged_rows":1,"variable":null,"acquisition":null}}'::jsonb,false)
  then raise exception 'Performance snapshot mismatch: %',j; end if;
  j:=public.finance_performance_balances(k,'2026-05-02','2026-07-01');
  if j#>>'{opening,assets}' is not null or j#>>'{closing,fixed_assets}' is not null
    or j#>>'{closing,debt}' is not null or j#>>'{closing,invested_capital}' is not null
    or (j#>>'{coverage,closing,unverified_fixed_rows}')::integer<=0
    or (j#>>'{coverage,closing,unverified_debt_rows}')::integer<=0
  then raise exception 'Unverified balances must be null: %',j; end if;
  j:=public.finance_performance_balances(k,'2026-06-01','2026-06-30','f5face00-0000-0000-0000-000000000011');
  if j#>>'{opening,assets}' is not null or j#>>'{closing,invested_capital}' is not null then
    raise exception 'Unattributed journal escaped branch coverage: %',j; end if;
  begin perform public.finance_performance_balances('f5face00-0000-0000-0000-000000000099','2026-06-01','2026-06-30');
    raise exception 'Unknown or foreign business was not denied';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
rollback;
