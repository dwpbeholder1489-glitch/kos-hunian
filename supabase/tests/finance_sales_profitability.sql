-- Disposable local test, all fixture state rolled back.
begin;
insert into auth.users(id,email) values
 ('b5550000-0000-0000-0000-000000000001','profit-owner@example.test'),
 ('b5550000-0000-0000-0000-000000000002','profit-other@example.test'),
 ('b5550000-0000-0000-0000-000000000003','profit-locked@example.test');
insert into public.kos(id,name,owner_id,plan,paid_until,setup_status,business_type) values
 ('b5550000-0000-0000-0000-000000000010','Profit fixture','b5550000-0000-0000-0000-000000000001','bisnis',current_date+30,'active','retail'),
 ('b5550000-0000-0000-0000-000000000011','Other fixture','b5550000-0000-0000-0000-000000000002','bisnis',current_date+30,'active','retail');
insert into public.kos_members(kos_id,user_id,role) values
 ('b5550000-0000-0000-0000-000000000010','b5550000-0000-0000-0000-000000000001','pemilik'),
 ('b5550000-0000-0000-0000-000000000011','b5550000-0000-0000-0000-000000000002','pemilik'),
 ('b5550000-0000-0000-0000-000000000010','b5550000-0000-0000-0000-000000000003','pengelola')
 on conflict(kos_id,user_id) do nothing;
insert into public.branches(id,kos_id,name,kind) values
 ('b5550000-0000-0000-0000-000000000021','b5550000-0000-0000-0000-000000000010','Profit branch','cabang'),
 ('b5550000-0000-0000-0000-000000000022','b5550000-0000-0000-0000-000000000010','Other branch','cabang');
insert into public.member_locations(kos_id,user_id,branch_id,locked) values
 ('b5550000-0000-0000-0000-000000000010','b5550000-0000-0000-0000-000000000003','b5550000-0000-0000-0000-000000000021',true);
insert into public.contacts(id,kos_id,name,kind,tipe) values
 ('b5550000-0000-0000-0000-000000000031','b5550000-0000-0000-0000-000000000010','Same display','pelanggan','reseller'),
 ('b5550000-0000-0000-0000-000000000032','b5550000-0000-0000-0000-000000000010','Same display','pelanggan','umum');
insert into public.product_categories(id,kos_id,name) values
 ('b5550000-0000-0000-0000-000000000040','b5550000-0000-0000-0000-000000000010','Profit category');
insert into public.products(id,kos_id,name,category_id) values
 ('b5550000-0000-0000-0000-000000000041','b5550000-0000-0000-0000-000000000010','SKU one','b5550000-0000-0000-0000-000000000040'),
 ('b5550000-0000-0000-0000-000000000042','b5550000-0000-0000-0000-000000000010','SKU two','b5550000-0000-0000-0000-000000000040');
insert into public.sales(id,kos_id,number,sale_date,tier,subtotal,total,cost_total,pay_method,contact_id,branch_id) values
 ('b5550000-0000-0000-0000-000000000051','b5550000-0000-0000-0000-000000000010','PS01','2026-06-03','grosir',100,100,45,'tunai','b5550000-0000-0000-0000-000000000031','b5550000-0000-0000-0000-000000000021'),
 ('b5550000-0000-0000-0000-000000000052','b5550000-0000-0000-0000-000000000010','PS02','2026-06-05','ecer',30,30,0,'tunai','b5550000-0000-0000-0000-000000000032','b5550000-0000-0000-0000-000000000022'),
 ('b5550000-0000-0000-0000-000000000053','b5550000-0000-0000-0000-000000000010','PS03','2026-06-05','ecer',99,99,15,'tunai','b5550000-0000-0000-0000-000000000032','b5550000-0000-0000-0000-000000000022');
insert into public.sale_lines(id,kos_id,sale_id,product_id,name,unit,unit_qty,qty,price,cost,line_total) values
 ('b5550000-0000-0000-0000-000000000061','b5550000-0000-0000-0000-000000000010','b5550000-0000-0000-0000-000000000051','b5550000-0000-0000-0000-000000000041','A','pack',2,1,60,15,60),
 ('b5550000-0000-0000-0000-000000000062','b5550000-0000-0000-0000-000000000010','b5550000-0000-0000-0000-000000000051','b5550000-0000-0000-0000-000000000042','B','pcs',1,1,40,15,40),
 ('b5550000-0000-0000-0000-000000000063','b5550000-0000-0000-0000-000000000010','b5550000-0000-0000-0000-000000000052','b5550000-0000-0000-0000-000000000041','A','pcs',1,1,30,0,30);
insert into public.sale_returns(id,kos_id,sale_id,contact_id,number,return_date,total,cost_total,refund_method,reason) values
 ('b5550000-0000-0000-0000-000000000071','b5550000-0000-0000-0000-000000000010','b5550000-0000-0000-0000-000000000051',
  'b5550000-0000-0000-0000-000000000031','PR01','2026-06-07',40,15,'tunai','Test return');
insert into public.sale_return_lines(kos_id,return_id,sale_line_id,product_id,name,unit,unit_qty,qty,amount,cost) values
 ('b5550000-0000-0000-0000-000000000010','b5550000-0000-0000-0000-000000000071','b5550000-0000-0000-0000-000000000062',
  'b5550000-0000-0000-0000-000000000042','B','pcs',1,1,40,15);

select public.acct_ensure('b5550000-0000-0000-0000-000000000010');
with j(n,d,st,sid,alloc) as (
  values ('PJ01',date '2026-06-03','sale','b5550000-0000-0000-0000-000000000051'::uuid,'{"penjualan":-100,"kas":100,"hpp":45,"persediaan":-45}'::jsonb),
         ('PJ02',date '2026-06-05','sale','b5550000-0000-0000-0000-000000000052'::uuid,'{"penjualan":-30,"kas":30}'::jsonb),
         ('PJ03',date '2026-06-07','return','b5550000-0000-0000-0000-000000000071'::uuid,'{"retur_penjualan":40,"kas":-40,"hpp":-15,"persediaan":15}'::jsonb),
         ('PJ04',date '2026-06-08',null,null,'{"penjualan":-15,"kas":15}'::jsonb)
), h as (
  insert into public.acct_entries(kos_id,number,entry_date,description,kind,source_type,source_id)
  select 'b5550000-0000-0000-0000-000000000010',n,d,n,case when st is null then 'manual' else 'posting' end,st,sid from j
  returning id,kos_id,number
)
insert into public.acct_lines(entry_id,kos_id,account_id,debit,credit)
select h.id,h.kos_id,a.id,greatest(v.value::numeric,0),greatest(-v.value::numeric,0)
from h join j on j.n=h.number cross join lateral jsonb_each_text(j.alloc) v
join public.acct_accounts a on a.kos_id='b5550000-0000-0000-0000-000000000010' and a.sys_key=v.key;

set local role authenticated;
select set_config('request.jwt.claim.sub','b5550000-0000-0000-0000-000000000001',true);
do $$
declare k uuid:='b5550000-0000-0000-0000-000000000010'; b uuid:='b5550000-0000-0000-0000-000000000021';
  a text:='customer:b5550000-0000-0000-0000-000000000031'; p1 text:='product:b5550000-0000-0000-0000-000000000041'; r jsonb;
  lo date:='2026-06-01'; hi date:='2026-06-30';
begin
  r:=public.finance_sales_profitability(k,lo,hi);
  if not r @> jsonb_build_object('totals',jsonb_build_object('revenue',105,'cogs',30,'gross_profit',null,'journal_count',4),
    'rows',jsonb_build_array(jsonb_build_object('key',a,'revenue',60,'cogs',30,'gross_profit',30),
      jsonb_build_object('key','unassigned','revenue',15),
      jsonb_build_object('key','customer:b5550000-0000-0000-0000-000000000032','revenue',30,'unknown_cost',true)),
    'coverage',jsonb_build_object('has_unassigned',true,'allocation_eligible',false)) then
    raise exception 'Amounts or exact customer IDs wrong: %',r; end if;
  r:=public.finance_sales_profitability_sources(k,lo,hi,null,'customer',a,1,0);
  if not r @> '{"rows":[{"number":"PJ03","revenue":-40,"cogs":-15}],"next_offset":1}'::jsonb then
    raise exception 'Return/source selection/pagination wrong: %',r; end if;
  r:=public.finance_sales_profitability(k,lo,hi,b,'product');
  if not r @> jsonb_build_object('totals',jsonb_build_object('revenue',60,'journal_count',2),
    'rows',jsonb_build_array(jsonb_build_object('key',p1,'gross_profit',30,'cogs',30)),
    'coverage',jsonb_build_object('branch_gaps',true,'allocation_eligible',false)) then
    raise exception 'SKU cost or branch coverage wrong: %',r; end if;
  r:=public.finance_sales_profitability(k,lo,date '2026-06-07',b,'category');
  if not r @> '{"totals":{"revenue":60,"cogs":30,"gross_profit":30,"journal_count":2},
    "rows":[{"label":"Profit category","journal_count":2,"gross_profit":30,"share":100}],
    "coverage":{"allocation_eligible":true}}'::jsonb then
    raise exception 'Category dedup/gross/eligibility wrong: %',r; end if;
  r:=public.finance_sales_profitability_sources(k,lo,hi,b,'product',p1);
  if not r @> '{"rows":[{"number":"PJ01","revenue":60,"cogs":30}]}'::jsonb or jsonb_array_length(r->'rows')<>1 then
    raise exception 'Wrong SKU source detail: %',r; end if;
  r:=public.finance_sales_profitability(k,lo,hi,null,'tier');
  if not r @> '{"rows":[{"key":"tier:grosir","gross_profit":30}]}'::jsonb then raise exception 'Tier attribution failed: %',r; end if;
  r:=public.finance_sales_profitability(k,lo,hi,null,'segment');
  if not r @> '{"rows":[{"key":"segment:reseller","gross_profit":30}]}'::jsonb then raise exception 'Segment attribution failed: %',r; end if;
  begin
    perform public.finance_sales_profitability('b5550000-0000-0000-0000-000000000011',lo,hi);
    raise exception 'Cross-tenant aggregate succeeded';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claim.sub','b5550000-0000-0000-0000-000000000003',true);
  r:=public.finance_sales_profitability(k,lo,hi);
  if not r @> '{"branch_id":"b5550000-0000-0000-0000-000000000021","totals":{"revenue":60}}'::jsonb then
    raise exception 'Locked branch fallback unsafe: %',r; end if;
  begin
    perform public.finance_sales_profitability_sources(k,lo,hi,'b5550000-0000-0000-0000-000000000022','customer',a);
    raise exception 'Cross-branch sources succeeded';
  exception when insufficient_privilege then null; end;
  if has_function_privilege('anon','public.finance_sales_profitability(uuid,date,date,uuid,text,integer,integer)','execute') then
    raise exception 'Anonymous RPC execute'; end if;
end $$;
reset role;
-- Positive but conflicting posted HPP: preserve linked revenue and assign actual HPP to a residual,
-- never substitute the SKU receipt's alternate amount or present a confident product margin.
insert into public.sale_lines(kos_id,sale_id,product_id,name,unit,unit_qty,qty,price,cost,line_total) values
  ('b5550000-0000-0000-0000-000000000010','b5550000-0000-0000-0000-000000000053',
   'b5550000-0000-0000-0000-000000000041','A','pcs',1,1,99,15,99);
with h as (
  insert into public.acct_entries(kos_id,number,entry_date,description,kind,source_type,source_id)
    values ('b5550000-0000-0000-0000-000000000010','PJ05','2026-07-01','HPP mismatch','posting','sale','b5550000-0000-0000-0000-000000000053')
  returning id,kos_id
)
insert into public.acct_lines(entry_id,kos_id,account_id,debit,credit)
select h.id,h.kos_id,a.id,greatest(v.amount,0),greatest(-v.amount,0)
from h cross join (values ('penjualan',-99),('kas',99),('hpp',17),('persediaan',-17)) v(key,amount)
join public.acct_accounts a on a.kos_id='b5550000-0000-0000-0000-000000000010' and a.sys_key=v.key;
set local role authenticated;
select set_config('request.jwt.claim.sub','b5550000-0000-0000-0000-000000000001',true);
do $$
declare r jsonb;
begin
  r:=public.finance_sales_profitability('b5550000-0000-0000-0000-000000000010','2026-07-01','2026-07-31',null,'product');
  if not r @> '{"totals":{"revenue":99,"cogs":17,"gross_profit":null},"coverage":{"allocation_eligible":false},
      "rows":[{"key":"product:b5550000-0000-0000-0000-000000000041","revenue":99,"cogs":0,"unknown_cost":true},
      {"key":"unassigned","revenue":0,"cogs":17}]}'::jsonb then
    raise exception 'Unreconciled product HPP was allocated or lost: %',r; end if;
end $$;
rollback;
