-- Standalone test database only. Never apply this fixture to a Supabase project.
create role anon nologin;
create role authenticated nologin;
create schema auth;
create table auth.users(id uuid primary key);
create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims',true),''),'{}')::jsonb $$;
create function auth.uid() returns uuid language sql stable as $$ select (auth.jwt()->>'sub')::uuid $$;
grant usage on schema auth to anon, authenticated;
create table public.kos(id uuid primary key,name text not null,business_type text not null default 'retail',suspended_at timestamptz);
create table public.kos_members(kos_id uuid,user_id uuid,active boolean,primary key(kos_id,user_id));
create function public.is_member_any(p_kos uuid) returns boolean language sql stable security definer set search_path to public
as $$select exists(select 1 from kos_members where kos_id=p_kos and user_id=auth.uid() and active)$$;
alter table public.kos enable row level security;
grant select on public.kos to authenticated;
create policy kos_select on public.kos for select using (is_member_any(id));
