begin;
create table public.plans(key text primary key,name text);
create table public.plan_requests(id uuid primary key,kos_id uuid,plan text,amount numeric,status text,due_at timestamptz);
create table public.pay_transactions(id uuid primary key default gen_random_uuid(),invoice_id uuid,kos_id uuid,status text,amount numeric,currency text,paid_at timestamptz);
create or replace function public.role_perms(p_role text) returns text[] language sql immutable as $$
  select case when p_role='finance' then array['payments.view','finance.view']
    when p_role='support' then array['payments.view'] else array[]::text[] end
$$;
insert into public.admin_staff(email,role) values ('test-finance@example.invalid','finance');
insert into auth.users values ('08000000-0000-0000-0000-000000000006','test-finance@example.invalid');
insert into public.plans values ('pro','Pro'),('dasar','Dasar');
insert into public.plan_requests values
 ('11000000-0000-0000-0000-000000000001','08000000-0000-0000-0000-000000000010','pro',149000,'disetujui',now()),
 ('11000000-0000-0000-0000-000000000002','08000000-0000-0000-0000-000000000010','dasar',49000,'menunggu',now()-interval '1 day'),
 ('11000000-0000-0000-0000-000000000003','08000000-0000-0000-0000-000000000010','dasar',49000,'disetujui',now()),
 ('11000000-0000-0000-0000-000000000004','08000000-0000-0000-0000-000000000010','dasar',49000,'disetujui',now()),
 ('11000000-0000-0000-0000-000000000005','08000000-0000-0000-0000-000000000010','dasar',49000,'disetujui',now()),
 ('11000000-0000-0000-0000-000000000006','08000000-0000-0000-0000-000000000010','dasar',49000,'menunggu',now()+interval '1 day'),
 ('11000000-0000-0000-0000-000000000007','08000000-0000-0000-0000-000000000010','dasar',49000,'disetujui',now()),
 ('11000000-0000-0000-0000-000000000008','08000000-0000-0000-0000-000000000010','dasar',49000,'disetujui',now());
insert into public.pay_transactions(invoice_id,kos_id,status,amount,currency,paid_at)
select r.id,r.kos_id,v.status,v.amount,v.currency,now() - make_interval(days=>v.age)
from (values (1,'paid',149000,'IDR',1),(1,'cancelled',149000,'IDR',1),
 (2,'paid',49000,'IDR',1),(3,'paid',49000,'IDR',1),(3,'paid',49000,'IDR',100),
 (4,'paid',48000,'IDR',1),(5,'refunded',49000,'IDR',1),(7,'paid',49000,'IDR',50),(8,'paid',49000,'USD',1)
) v(n,status,amount,currency,age) join public.plan_requests r on r.id::text='11000000-0000-0000-0000-'||lpad(v.n::text,12,'0');

do $$begin
  if has_function_privilege('anon','public.admin_revenue_summary(integer)','EXECUTE')
  then raise exception 'Anonymous should not execute platform revenue'; end if;
end$$;
set local role authenticated;
select set_config('request.jwt.claim.sub','08000000-0000-0000-0000-000000000003',true);
do $$begin
  begin perform public.admin_revenue_summary(); raise exception 'Support must not view revenue'; exception when insufficient_privilege then null; end;
end$$;
select set_config('request.jwt.claim.sub','08000000-0000-0000-0000-000000000006',true);
do $$declare r jsonb:=public.admin_revenue_summary(); r90 jsonb:=public.admin_revenue_summary(90);
begin
  if (r->>'paid_amount')::numeric is distinct from 149000
     or (r->>'paid_count')::int is distinct from 1 or (r->>'review_count')::int is distinct from 4
     or (r#>>'{pending,count}')::int is distinct from 2
     or (r#>>'{pending,amount}')::numeric is distinct from 98000
     or (r#>>'{pending,overdue_count}')::int is distinct from 1
     or (r#>>'{pending,overdue_amount}')::numeric is distinct from 49000
     or r#>>'{by_plan,0,plan}' is distinct from 'pro'
     or (r90->>'paid_amount')::numeric is distinct from 198000 then
     raise exception 'Validated receipts, periods, breakdown, or pending balance incorrect: %',r; end if;
  begin perform public.admin_revenue_summary(365); raise exception 'Invalid period'; exception when invalid_parameter_value then null; end;
end$$;
rollback;
