-- Run on an isolated migrated database as migration owner. All fixture writes roll back.
begin;
insert into auth.users(id,email) values
 ('e1901000-0000-4000-a000-000000000001','finance-revenue-owner@test.invalid'),
 ('e1901000-0000-4000-a000-000000000002','finance-revenue-branch@test.invalid'),
 ('e1901000-0000-4000-a000-000000000003','finance-revenue-foreign@test.invalid');
insert into public.kos(id,name,owner_id,business_type) values
 ('e1902000-0000-4000-a000-000000000001','Test rincian pendapatan','e1901000-0000-4000-a000-000000000001','retail'),
 ('e1902000-0000-4000-a000-000000000002','Test bisnis lain','e1901000-0000-4000-a000-000000000003','retail');
insert into public.kos_members(kos_id,user_id,role) values
 ('e1902000-0000-4000-a000-000000000001','e1901000-0000-4000-a000-000000000001','pemilik'),
 ('e1902000-0000-4000-a000-000000000001','e1901000-0000-4000-a000-000000000002','pengelola'),
 ('e1902000-0000-4000-a000-000000000002','e1901000-0000-4000-a000-000000000003','pemilik')
on conflict(kos_id,user_id) do nothing;
insert into public.branches(id,kos_id,name) values
 ('e1903000-0000-4000-a000-000000000001','e1902000-0000-4000-a000-000000000001','Cabang A'),
 ('e1903000-0000-4000-a000-000000000002','e1902000-0000-4000-a000-000000000001','Cabang B'),
 ('e1903000-0000-4000-a000-000000000003','e1902000-0000-4000-a000-000000000002','Cabang luar');
insert into public.member_locations(kos_id,user_id,branch_id,locked)
 values ('e1902000-0000-4000-a000-000000000001','e1901000-0000-4000-a000-000000000002','e1903000-0000-4000-a000-000000000001',true)
 on conflict(kos_id,user_id) do update set branch_id=excluded.branch_id,locked=excluded.locked;
insert into public.product_categories(id,kos_id,name) values
 ('e1904000-0000-4000-a000-000000000001','e1902000-0000-4000-a000-000000000001','Kategori produk');
insert into public.products(id,kos_id,name,category_id) values
 ('e1905000-0000-4000-a000-000000000001','e1902000-0000-4000-a000-000000000001','Produk A','e1904000-0000-4000-a000-000000000001'),
 ('e1905000-0000-4000-a000-000000000002','e1902000-0000-4000-a000-000000000001','Produk B',null);
insert into public.sales(id,kos_id,branch_id,number,sale_date,subtotal,discount,total,tax_amount,pay_method) values
 ('e1906000-0000-4000-a000-000000000001','e1902000-0000-4000-a000-000000000001','e1903000-0000-4000-a000-000000000001','T REV 1','2026-01-12',170,0,170,20,'tunai'),
 ('e1906000-0000-4000-a000-000000000002','e1902000-0000-4000-a000-000000000001','e1903000-0000-4000-a000-000000000002','T REV 2','2026-01-12',50,10,40,0,'tunai'),
 ('e1906000-0000-4000-a000-000000000003','e1902000-0000-4000-a000-000000000001','e1903000-0000-4000-a000-000000000001','T REV 3','2026-01-12',100,20,80,0,'tunai'),
 ('e1906000-0000-4000-a000-000000000004','e1902000-0000-4000-a000-000000000001','e1903000-0000-4000-a000-000000000001','T TANPA JURNAL','2026-01-12',1000,0,1000,0,'tunai');
insert into public.sale_lines(id,sale_id,kos_id,product_id,name,unit,unit_qty,qty,price,line_total,tax_amount) values
 ('e1907000-0000-4000-a000-000000000001','e1906000-0000-4000-a000-000000000001','e1902000-0000-4000-a000-000000000001','e1905000-0000-4000-a000-000000000001','A','pcs',1,1,100,100,10),
 ('e1907000-0000-4000-a000-000000000002','e1906000-0000-4000-a000-000000000001','e1902000-0000-4000-a000-000000000001','e1905000-0000-4000-a000-000000000002','B','pcs',1,1,70,70,10),
 ('e1907000-0000-4000-a000-000000000003','e1906000-0000-4000-a000-000000000002','e1902000-0000-4000-a000-000000000001','e1905000-0000-4000-a000-000000000001','A','pcs',1,1,50,50,0),
 ('e1907000-0000-4000-a000-000000000004','e1906000-0000-4000-a000-000000000003','e1902000-0000-4000-a000-000000000001','e1905000-0000-4000-a000-000000000001','A','pcs',1,1,50,50,0),
 ('e1907000-0000-4000-a000-000000000005','e1906000-0000-4000-a000-000000000003','e1902000-0000-4000-a000-000000000001','e1905000-0000-4000-a000-000000000002','B','pcs',1,1,50,50,0);
insert into public.sale_returns(id,kos_id,sale_id,number,return_date,total,refund_method,reason) values
 ('e1908000-0000-4000-a000-000000000001','e1902000-0000-4000-a000-000000000001','e1906000-0000-4000-a000-000000000001','R REV 1','2026-01-13',10,'tunai','Uji jurnal retur');
insert into public.sale_return_lines(id,return_id,kos_id,sale_line_id,product_id,name,unit,unit_qty,qty,amount) values
 ('e1909000-0000-4000-a000-000000000001','e1908000-0000-4000-a000-000000000001','e1902000-0000-4000-a000-000000000001','e1907000-0000-4000-a000-000000000002','e1905000-0000-4000-a000-000000000002','B','pcs',1,1,10);

insert into public.acct_accounts(kos_id,code,name,type,sys_key) values
 ('e1902000-0000-4000-a000-000000000001','4-1000','Penjualan','pendapatan','penjualan'),
 ('e1902000-0000-4000-a000-000000000001','4-1100','Retur','pendapatan','retur_penjualan'),
 ('e1902000-0000-4000-a000-000000000001','1-1000','Kas','aset','kas'),
 ('e1902000-0000-4000-a000-000000000002','4-1000','Penjualan','pendapatan','penjualan'),
 ('e1902000-0000-4000-a000-000000000002','1-1000','Kas','aset','kas')
on conflict do nothing;
insert into public.acct_entries(id,kos_id,number,entry_date,description,kind,source_type,source_id) values
 ('e190a000-0000-4000-a000-000000000001','e1902000-0000-4000-a000-000000000001','J REV 1','2026-01-12','Nota 1','posting','sale','e1906000-0000-4000-a000-000000000001'),
 ('e190a000-0000-4000-a000-000000000002','e1902000-0000-4000-a000-000000000001','J REV 2','2026-01-12','Nota 2','posting','sale','e1906000-0000-4000-a000-000000000002'),
 ('e190a000-0000-4000-a000-000000000003','e1902000-0000-4000-a000-000000000001','J REV 3','2026-01-12','Nota 3','posting','sale','e1906000-0000-4000-a000-000000000003'),
 ('e190a000-0000-4000-a000-000000000004','e1902000-0000-4000-a000-000000000001','J REV 4','2026-01-13','Koreksi nota 1','koreksi','sale','e1906000-0000-4000-a000-000000000001'),
 ('e190a000-0000-4000-a000-000000000005','e1902000-0000-4000-a000-000000000001','J REV 5','2026-01-14','Manual','manual',null,null),
 ('e190a000-0000-4000-a000-000000000006','e1902000-0000-4000-a000-000000000001','J REV 6','2026-01-13','Retur 1','posting','return','e1908000-0000-4000-a000-000000000001'),
 ('e190a000-0000-4000-a000-000000000007','e1902000-0000-4000-a000-000000000002','J LUAR','2026-01-14','Di luar bisnis','manual',null,null);
insert into public.acct_lines(entry_id,kos_id,account_id,debit,credit,source_type,source_id)
select e.id,e.kos_id,a.id,
  case when a.sys_key='kas' then greatest(v.nominal,0) else greatest(-v.nominal,0) end,
  case when a.sys_key='kas' then greatest(-v.nominal,0) else greatest(v.nominal,0) end,
  e.source_type,e.source_id
from (values
 ('e190a000-0000-4000-a000-000000000001'::uuid,150,'penjualan'),
 ('e190a000-0000-4000-a000-000000000002',40,'penjualan'),
 ('e190a000-0000-4000-a000-000000000003',80,'penjualan'),
 ('e190a000-0000-4000-a000-000000000004',-10,'penjualan'),
 ('e190a000-0000-4000-a000-000000000005',15,'penjualan'),
 ('e190a000-0000-4000-a000-000000000006',-10,'retur_penjualan'),
 ('e190a000-0000-4000-a000-000000000007',950,'penjualan')
) v(id,nominal,sys_key)
join public.acct_entries e on e.id=v.id
join public.acct_accounts a on a.kos_id=e.kos_id and a.sys_key in (v.sys_key,'kas');

do $$
declare
  a constant uuid:='e1902000-0000-4000-a000-000000000001';
  other constant uuid:='e1902000-0000-4000-a000-000000000002';
  branch_a constant uuid:='e1903000-0000-4000-a000-000000000001';
  branch_b constant uuid:='e1903000-0000-4000-a000-000000000002';
  branch_other constant uuid:='e1903000-0000-4000-a000-000000000003';
  pa constant text:='product:e1905000-0000-4000-a000-000000000001';
  pb constant text:='product:e1905000-0000-4000-a000-000000000002';
  owner_actor constant text:='e1901000-0000-4000-a000-000000000001';
  branch_actor constant text:='e1901000-0000-4000-a000-000000000002';
  from_date constant date:='2026-01-01'; to_date constant date:='2026-01-31';
  v jsonb;
begin
  if has_function_privilege('anon','public.finance_revenue_detail(uuid,date,date,uuid,text,integer,integer)','EXECUTE')
    or has_function_privilege('anon','public.finance_revenue_source_rows(uuid,date,date,uuid,text,text,integer,integer)','EXECUTE')
    or has_function_privilege('authenticated','prasara_private.finance_revenue_rows(uuid,date,date,uuid,text)','EXECUTE') then
    raise exception 'Unexpected anonymous/internal access';
  end if;
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub',owner_actor,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',owner_actor)::text,true);
  v:=public.finance_revenue_detail(a,from_date,to_date,null,'product');
  if (v->>'total')::numeric is distinct from 265 or (v->>'journalCount')::numeric is distinct from 6 then
    raise exception 'Revenue total not reconciled %',v;
  end if;
  if (select (x->>'amount')::numeric from jsonb_array_elements(v->'rows') x where x->>'key'=pa) is distinct from 130
     or (select (x->>'amount')::numeric from jsonb_array_elements(v->'rows') x where x->>'key'=pb) is distinct from 50
     or (select (x->>'amount')::numeric from jsonb_array_elements(v->'rows') x where x->>'key'='unassigned_receipt') is distinct from 80
     or (select (x->>'amount')::numeric from jsonb_array_elements(v->'rows') x where x->>'key'='correction') is distinct from -10 then
    raise exception 'Revenue attribution wrongly inferred %',v;
  end if;
  if v->>'grain' is distinct from 'day' or v->>'sharesVerified' is distinct from 'false' then
    raise exception 'True-share/period checks did not withhold incomplete rows %',v;
  end if;
  v:=public.finance_revenue_detail(a,from_date,to_date,branch_b,'product');
  if (v->>'total')::numeric is distinct from 40 or v->>'sharesVerified' is distinct from 'true' then
    raise exception 'Verified complete branch share was not surfaced %',v;
  end if;
  v:=public.finance_revenue_detail(a,from_date,to_date,null,'category');
  if (select (x->>'amount')::numeric from jsonb_array_elements(v->'rows') x where x->>'key'='unknown_category') is distinct from 50
    then raise exception 'Missing category hidden %',v; end if;
  v:=public.finance_revenue_detail(a,from_date,to_date,null,'branch');
  if (select (x->>'amount')::numeric from jsonb_array_elements(v->'rows') x where x->>'key'='branch:'||branch_a::text) is distinct from 210
     or (select (x->>'amount')::numeric from jsonb_array_elements(v->'rows') x where x->>'key'='unknown_branch') is distinct from 15
    then raise exception 'Branch attribution double-counted or missing %',v; end if;
  v:=public.finance_revenue_source_rows(a,from_date,to_date,null,'product',pa,1,0);
  if jsonb_array_length(v->'rows')<>1 or (v->>'next_offset')::numeric is distinct from 1
    then raise exception 'Journal drilldown pagination broken %',v; end if;
  begin
    perform public.finance_revenue_detail(other,from_date,to_date);
    raise exception 'Foreign business visible';
  exception when insufficient_privilege then null; end;
  begin
    perform public.finance_revenue_source_rows(a,from_date,to_date,branch_other,'product',pa);
    raise exception 'Foreign branch source visible';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claim.sub',branch_actor,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',branch_actor)::text,true);
  v:=public.finance_revenue_detail(a,from_date,to_date,null,'branch');
  if v->>'branch_id' is distinct from branch_a::text or (v->>'total')::numeric is distinct from 210
    or jsonb_array_length(v->'rows')<>1 then raise exception 'Locked branch widened to other data %',v; end if;
  v:=public.finance_revenue_source_rows(a,from_date,to_date,null,'branch','branch:'||branch_b::text);
  if jsonb_array_length(v->'rows')<>0 then raise exception 'Locked branch saw foreign journal %',v; end if;
  begin
    perform public.finance_revenue_detail(a,from_date,to_date,branch_b);
    raise exception 'Locked branch could request a different branch';
  exception when insufficient_privilege then null; end;
  execute 'reset role';
end;
$$;
rollback;
