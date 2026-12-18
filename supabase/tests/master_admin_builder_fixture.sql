create table public.biz_templates(code text primary key,name text,engine text,spec jsonb,updated_at timestamptz default now());
create table public.biz_categories(code text primary key,name text,active boolean,template text);
create table public.modules(code text primary key,name text,applies_to text[],status text,impl_status text,core boolean);
alter table public.kos add column closed_at timestamptz;
alter table public.kos add column setup_status text default 'active';
alter table public.kos add column template_code text;
