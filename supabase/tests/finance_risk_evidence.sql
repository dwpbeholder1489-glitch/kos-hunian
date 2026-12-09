-- Disposable local SQL test, no operational journal sync.
begin;
insert into auth.users(id,email) values
 ('a7170000-0000-0000-0000-000000000001','risk-data-owner@example.test'),
 ('a7170000-0000-0000-0000-000000000002','risk-data-outside@example.test'),
 ('a7170000-0000-0000-0000-000000000003','risk-data-local@example.test');
insert into public.kos(id,name,owner_id,plan,paid_until,setup_status,business_type) values
 ('a7170000-0000-0000-0000-000000000010','Risk data business','a7170000-0000-0000-0000-000000000001','bisnis',current_date+30,'active','retail'),
 ('a7170000-0000-0000-0000-000000000011','Risk data outside','a7170000-0000-0000-0000-000000000002','bisnis',current_date+30,'active','retail'),
 ('a7170000-0000-0000-0000-000000000012','Risk data basic','a7170000-0000-0000-0000-000000000001','dasar',current_date+30,'active','retail');
insert into public.kos_members(kos_id,user_id,role) values
 ('a7170000-0000-0000-0000-000000000010','a7170000-0000-0000-0000-000000000001','pemilik'),
 ('a7170000-0000-0000-0000-000000000011','a7170000-0000-0000-0000-000000000002','pemilik'),
 ('a7170000-0000-0000-0000-000000000012','a7170000-0000-0000-0000-000000000001','pemilik'),
 ('a7170000-0000-0000-0000-000000000010','a7170000-0000-0000-0000-000000000003','pengelola')
 on conflict(kos_id,user_id) do nothing;
insert into public.branches(id,kos_id,name,kind) values
 ('a7170000-0000-0000-0000-000000000021','a7170000-0000-0000-0000-000000000010','Evidence branch one','cabang'),
 ('a7170000-0000-0000-0000-000000000022','a7170000-0000-0000-0000-000000000010','Evidence branch two','cabang');
insert into public.member_locations(kos_id,user_id,branch_id,locked) values
 ('a7170000-0000-0000-0000-000000000010','a7170000-0000-0000-0000-000000000003','a7170000-0000-0000-0000-000000000022',true)
 on conflict(kos_id,user_id) do update set branch_id=excluded.branch_id,locked=true;
insert into public.contacts(id,kos_id,name,kind) values
 ('a7170000-0000-0000-0000-000000000031','a7170000-0000-0000-0000-000000000010','Alpha buyer','pelanggan'),
 ('a7170000-0000-0000-0000-000000000032','a7170000-0000-0000-0000-000000000010','Beta buyer','pelanggan'),
 ('a7170000-0000-0000-0000-000000000033','a7170000-0000-0000-0000-000000000010','Alpha supplier','supplier'),
 ('a7170000-0000-0000-0000-000000000034','a7170000-0000-0000-0000-000000000010','Beta supplier','supplier');
insert into public.sales(id,kos_id,number,sale_date,tier,subtotal,total,cost_total,pay_method,contact_id,branch_id) values
 ('a7170000-0000-0000-0000-000000000041','a7170000-0000-0000-0000-000000000010','RS01','2026-06-03','grosir',80,80,20,'tunai','a7170000-0000-0000-0000-000000000031','a7170000-0000-0000-0000-000000000021'),
 ('a7170000-0000-0000-0000-000000000042','a7170000-0000-0000-0000-000000000010','RS02','2026-06-05','ecer',20,20,10,'tunai','a7170000-0000-0000-0000-000000000032','a7170000-0000-0000-0000-000000000022'),
 ('a7170000-0000-0000-0000-000000000043','a7170000-0000-0000-0000-000000000010','RS03','2026-07-05','ecer',45,45,10,'tunai',null,'a7170000-0000-0000-0000-000000000022');
insert into public.sale_returns(id,kos_id,sale_id,contact_id,number,return_date,total,cost_total,refund_method,reason) values
 ('a7170000-0000-0000-0000-000000000044','a7170000-0000-0000-0000-000000000010','a7170000-0000-0000-0000-000000000041',
  'a7170000-0000-0000-0000-000000000031','RT01','2026-06-07',10,5,'tunai','Fixture return');
insert into public.purchases(id,kos_id,number,purchase_date,total,pay_method,contact_id,branch_id) values
 ('a7170000-0000-0000-0000-000000000051','a7170000-0000-0000-0000-000000000010','RP01','2026-06-05',100,'utang','a7170000-0000-0000-0000-000000000033','a7170000-0000-0000-0000-000000000021'),
 ('a7170000-0000-0000-0000-000000000052','a7170000-0000-0000-0000-000000000010','RP02','2026-06-06',50,'tunai','a7170000-0000-0000-0000-000000000034','a7170000-0000-0000-0000-000000000022'),
 ('a7170000-0000-0000-0000-000000000053','a7170000-0000-0000-0000-000000000010','RP03','2026-06-07',500,'tunai','a7170000-0000-0000-0000-000000000034','a7170000-0000-0000-0000-000000000022');
insert into public.purchase_returns(id,kos_id,purchase_id,contact_id,number,return_date,total,refund_method,reason) values
 ('a7170000-0000-0000-0000-000000000054','a7170000-0000-0000-0000-000000000010','a7170000-0000-0000-0000-000000000051',
  'a7170000-0000-0000-0000-000000000033','RR01','2026-06-08',20,'potong_utang','Fixture supplier return');

insert into public.loans(id,kos_id,lender,principal,start_date,due_date,installment) values
 ('a7170000-0000-0000-0000-000000000061','a7170000-0000-0000-0000-000000000010','Lender fixture',1000,'2026-05-01','2027-03-01',220);
insert into public.cash_entries(id,kos_id,loan_id,kind,date,amount,interest,account,branch_id) values
 ('a7170000-0000-0000-0000-000000000062','a7170000-0000-0000-0000-000000000010','a7170000-0000-0000-0000-000000000061','pinjaman_masuk','2026-05-01',1000,0,'kas','a7170000-0000-0000-0000-000000000021'),
 ('a7170000-0000-0000-0000-000000000063','a7170000-0000-0000-0000-000000000010','a7170000-0000-0000-0000-000000000061','bayar_pinjaman','2026-06-15',220,20,'kas','a7170000-0000-0000-0000-000000000021');
insert into public.products(id,kos_id,name,base_unit,cost,stock) values
 ('a7170000-0000-0000-0000-000000000071','a7170000-0000-0000-0000-000000000010','Inactive traced','pcs',8,10),
 ('a7170000-0000-0000-0000-000000000072','a7170000-0000-0000-0000-000000000010','Recent traced','pcs',4,5);
insert into public.stock_moves(kos_id,product_id,branch_id,kind,delta,stock_after,value,created_at) values
 ('a7170000-0000-0000-0000-000000000010','a7170000-0000-0000-0000-000000000071','a7170000-0000-0000-0000-000000000021','awal',10,10,80,now()-interval '120 day'),
 ('a7170000-0000-0000-0000-000000000010','a7170000-0000-0000-0000-000000000072','a7170000-0000-0000-0000-000000000021','awal',5,5,20,now()-interval '5 day');

select public.acct_ensure('a7170000-0000-0000-0000-000000000010');
insert into public.acct_accounts(kos_id,code,name,type,sys_key)
 values ('a7170000-0000-0000-0000-000000000010','6-3000','Beban bunga pinjaman','beban','beban_bunga') on conflict do nothing;
with fixture(n,d,st,sid,alloc) as (
  values ('RJ01',date '2026-06-03','sale','a7170000-0000-0000-0000-000000000041'::uuid,'{"kas":80,"penjualan":-80,"hpp":20,"persediaan":-20}'::jsonb),
         ('RJ02',date '2026-06-05','sale','a7170000-0000-0000-0000-000000000042'::uuid,'{"kas":20,"penjualan":-20,"hpp":10,"persediaan":-10}'::jsonb),
         ('RJ03',date '2026-06-07','return','a7170000-0000-0000-0000-000000000044'::uuid,'{"kas":-10,"retur_penjualan":10,"hpp":-5,"persediaan":5}'::jsonb),
         ('RJ04',date '2026-06-05','purchase','a7170000-0000-0000-0000-000000000051'::uuid,'{"persediaan":100,"utang":-100}'::jsonb),
         ('RJ05',date '2026-06-06','purchase','a7170000-0000-0000-0000-000000000052'::uuid,'{"persediaan":50,"kas":-50}'::jsonb),
         ('RJ06',date '2026-06-08','purchase_return','a7170000-0000-0000-0000-000000000054'::uuid,'{"persediaan":-20,"utang":20}'::jsonb),
         ('RJ07',date '2026-05-01','cash_entry','a7170000-0000-0000-0000-000000000062'::uuid,'{"kas":1000,"pinjaman":-1000}'::jsonb),
         ('RJ08',date '2026-06-15','cash_entry','a7170000-0000-0000-0000-000000000063'::uuid,'{"pinjaman":200,"beban_bunga":20,"kas":-220}'::jsonb),
         ('RJ09',date '2026-07-05','sale','a7170000-0000-0000-0000-000000000043'::uuid,'{"kas":45,"penjualan":-45,"hpp":10,"persediaan":-10}'::jsonb)
), h as (
  insert into public.acct_entries(kos_id,number,entry_date,description,kind,source_type,source_id)
  select 'a7170000-0000-0000-0000-000000000010',n,d,n,'posting',st,sid from fixture
  returning id,kos_id,number
)
insert into public.acct_lines(entry_id,kos_id,account_id,debit,credit)
select h.id,h.kos_id,a.id,greatest(v.value::numeric,0),greatest(-v.value::numeric,0)
from h join fixture f on f.n=h.number cross join lateral jsonb_each_text(f.alloc) v
join public.acct_accounts a on a.kos_id='a7170000-0000-0000-0000-000000000010' and a.sys_key=v.key;

set local role authenticated;
select set_config('request.jwt.claim.sub','a7170000-0000-0000-0000-000000000001',true);
do $$
declare k uuid:='a7170000-0000-0000-0000-000000000010'; d1 date:='2026-06-01'; d2 date:='2026-06-30';
  today date:=(now() at time zone 'Asia/Jakarta')::date; r jsonb;
begin
  r:=public.finance_risk_evidence(k,d1,d2);
  if not r @> '{"debt":{"financing_balance":800,"actual_principal_paid":200,"actual_interest_paid":20,
    "actual_debt_service":220,"scheduled_principal":null,"scheduled_interest":null,"debt_service":null,"dscr":null,
    "final_maturities":[{"due_date":"2027-03-01","posted_principal":800}]},
    "concentration":{"customer":{"total":90,"top":{"label":"Alpha buyer","amount":70}},
      "supplier":{"total":130,"top":{"label":"Alpha supplier","amount":80}}},
    "inventory":{"inactive_count":null,"inactive_value":null}}'::jsonb then
    raise exception 'Posted balance/concentration/historical inventory mismatch: %',r; end if;
  if abs((r#>>'{concentration,supplier,share}')::numeric-80::numeric/130*100)>.00001
      or abs((r#>>'{concentration,customer,share}')::numeric-70::numeric/90*100)>.00001 then
    raise exception 'Shares used wrong positive denominators: %',r; end if;
  r:=public.finance_risk_evidence(k,d1,'2026-07-31');
  if not r @> '{"concentration":{"customer":{"total":135,"share":null,"unknown":45,"unknown_identities":true}}}'::jsonb then
    raise exception 'Unknown buyer did not disable confident concentration: %',r; end if;
  r:=public.finance_risk_evidence(k,today-30,today);
  if not r @> '{"inventory":{"inactive_count":1,"inactive_value":80,"untraced_count":0,"rows":[{"name":"Inactive traced","value":80}]}}'::jsonb then
    raise exception 'Current reconciled stock evidence or age mismatch: %',r; end if;
  begin
    perform public.finance_risk_evidence('a7170000-0000-0000-0000-000000000011',d1,d2);
    raise exception 'Outside legal entity data leaked';
  exception when insufficient_privilege then null; end;
  begin
    perform public.finance_risk_evidence('a7170000-0000-0000-0000-000000000012',d1,d2);
    raise exception 'Lower plan has advanced access';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claim.sub','a7170000-0000-0000-0000-000000000003',true);
  r:=public.finance_risk_evidence(k,d1,d2);
  if not r @> '{"branch_id":"a7170000-0000-0000-0000-000000000022","debt":{"financing_balance":0,"final_maturities":[]},
      "concentration":{"customer":{"total":20},"supplier":{"total":50}}}'::jsonb then
    raise exception 'Branch-locked data showed other branch: %',r; end if;
  begin
    perform public.finance_risk_evidence(k,d1,d2,'a7170000-0000-0000-0000-000000000021');
    raise exception 'Locked branch chose another location';
  exception when insufficient_privilege then null; end;
  if has_function_privilege('anon','public.finance_risk_evidence(uuid,date,date,uuid)','execute') then
    raise exception 'Anonymous access enabled'; end if;
end $$;
reset role;
insert into public.products(id,kos_id,name,base_unit,cost,stock) values
 ('a7170000-0000-0000-0000-000000000073','a7170000-0000-0000-0000-000000000010','Stock not traceable','pcs',10,4);
set local role authenticated;
select set_config('request.jwt.claim.sub','a7170000-0000-0000-0000-000000000001',true);
do $$
declare today date:=(now() at time zone 'Asia/Jakarta')::date; r jsonb;
begin
  r:=public.finance_risk_evidence('a7170000-0000-0000-0000-000000000010',today-30,today);
  if not r @> '{"inventory":{"inactive_count":null,"inactive_value":null,"known_count":1,
      "known_value":80,"untraced_count":1}}'::jsonb or r#>>'{inventory,reason}' is null then
    raise exception 'Incomplete inventory gave a false complete valuation: %',r; end if;
end $$;
rollback;
