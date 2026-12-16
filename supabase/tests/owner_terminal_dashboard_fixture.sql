-- Only for an isolated test database after owner_terminal_fixture.sql.
alter table public.kos add column owner_id uuid,add column closed_at timestamptz;
create schema prasara_private;
create table public.sale_lines(kos_id uuid,sale_id uuid,cost numeric,line_total numeric);
create table public.products(kos_id uuid, active boolean,min_stock numeric,stock numeric);
create table public.domain_events(id bigint,kos_id uuid,event_type text,aggregate_type text,aggregate_id uuid,occurred_at timestamptz,amount numeric,area text);
create table prasara_private.fixture_book(kos_id uuid,journal_id uuid,entry_date date,kind text,source_type text,source_id uuid,branch_id uuid,type text,cls text,delta numeric);
create table prasara_private.fixture_cash(kos_id uuid,entry_date date,amount numeric,cash_class text);
create function public.is_member(p_kos uuid) returns boolean stable language sql as $$select public.is_member_any(p_kos)$$;
create function public.member_in(p_area text,p_kos uuid) returns boolean stable language sql as $$select public.is_member_any(p_kos)$$;
create function public.plan_has(p_kos uuid,p_key text) returns boolean stable language sql as $$select public.is_member_any(p_kos)$$;
create function prasara_private.finance_scope(p_kos uuid,p_from date,p_to date,p_branch uuid) returns uuid stable language plpgsql as $$
begin
 if not public.member_in('finance',p_kos) then raise exception 'no finance' using errcode='42501'; end if;
 return p_branch;
end$$;
create function prasara_private.finance_journal_rows(p_kos uuid,p_from date,p_to date,p_loc boolean)
returns setof prasara_private.fixture_book stable language sql as $$
 select * from prasara_private.fixture_book j where j.kos_id=p_kos and (p_from is null or j.entry_date>=p_from) and j.entry_date<=p_to
$$;
create function prasara_private.finance_cash_rows(p_kos uuid,p_from date,p_to date,p_branch uuid)
returns setof prasara_private.fixture_cash stable language sql as $$
 select * from prasara_private.fixture_cash j where j.kos_id=p_kos and j.entry_date between p_from and p_to
$$;
