-- Synthetic fixture: no production data, credentials or customer records.
create role anon;
create role authenticated;
create schema auth;
create table auth.users(id uuid primary key, email text);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb, '{}'::jsonb) $$;
create table auth.mfa_factors(user_id uuid, status text);
create table public.app_admins(email text);
create table public.admin_staff(email text primary key, role text, active boolean default true, added_by text, created_at timestamptz default now());
create table public.admin_log(actor_email text, action text not null, kos_id uuid, kos_name text, detail jsonb);
alter table public.admin_log enable row level security;
grant select, insert, update, delete, truncate on public.admin_log to authenticated;
create table public.kos(id uuid primary key, name text, business_type text);
create table public.support_access(kos_id uuid, expires_at timestamptz, revoked_at timestamptz);
create table public.products(id uuid primary key, kos_id uuid, active boolean, cost numeric, stock numeric);
create table public.product_units(product_id uuid, kos_id uuid, price_retail numeric);
create table public.sales(kos_id uuid, sale_date date, status text, sold_at timestamptz);
create table public.purchases(kos_id uuid, status text);
create table public.contacts(kos_id uuid, kind text);
create table public.stock_moves(kos_id uuid, created_at timestamptz);
create function public.actor_email() returns text language sql stable security definer set search_path=pg_catalog as $$ select email from auth.users where id=auth.uid() $$;
create function public.admin_role() returns text language sql stable security definer set search_path=pg_catalog as $$
  select s.role from public.admin_staff s join auth.users u on lower(u.email)=s.email where u.id=auth.uid() and s.active
  union all select 'super_admin' from public.app_admins a join auth.users u on lower(u.email)=lower(a.email) where u.id=auth.uid() limit 1
$$;
create function public.role_perms(p_role text) returns text[] language sql immutable as $$
  select case p_role when 'super_admin' then array['staff.manage','dashboard.view','customers.assist']
                     when 'support' then array['customers.assist'] else array[]::text[] end
$$;
create function public.admin_mfa_state() returns jsonb language sql stable security definer set search_path=pg_catalog as $$
  select jsonb_build_object('enrolled',exists(select 1 from auth.mfa_factors where user_id=auth.uid() and status='verified'),'aal',coalesce(auth.jwt()->>'aal','aal1'))
$$;
-- Mirror existing RPC execution privileges before CREATE OR REPLACE.
create function public.admin_can(p_perm text) returns boolean language sql as $$ select false $$;
create function public.admin_me() returns jsonb language sql as $$ select null::jsonb $$;
create function public.admin_assist(p_kos uuid) returns jsonb language sql as $$ select null::jsonb $$;
revoke execute on function public.admin_can(text),public.admin_me(),public.admin_assist(uuid) from public,anon;
grant execute on function public.admin_can(text),public.admin_me(),public.admin_assist(uuid) to authenticated;
insert into auth.users values
 ('08000000-0000-0000-0000-000000000001','owner@example.invalid'),
 ('08000000-0000-0000-0000-000000000002','admin@example.invalid'),
 ('08000000-0000-0000-0000-000000000003','support@example.invalid'),
 ('08000000-0000-0000-0000-000000000004','customer@example.invalid');
insert into auth.mfa_factors values ('08000000-0000-0000-0000-000000000001','verified');
insert into public.app_admins values ('owner@example.invalid');
insert into public.admin_staff(email,role) values ('admin@example.invalid','super_admin'),('support@example.invalid','support');
insert into public.kos values ('08000000-0000-0000-0000-000000000010','Retail fixture','retail'),('08000000-0000-0000-0000-000000000011','Other fixture','retail');
insert into public.support_access values
 ('08000000-0000-0000-0000-000000000010',now()+interval '1 hour',null),
 ('08000000-0000-0000-0000-000000000011',now()-interval '1 hour',null);
insert into public.products values ('08000000-0000-0000-0000-000000000012','08000000-0000-0000-0000-000000000010',true,50,5);
