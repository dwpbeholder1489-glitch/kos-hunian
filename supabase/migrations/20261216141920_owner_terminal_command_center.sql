-- Add private dashboard preferences to the same owner-only row and RLS.
create function public.owner_terminal_valid_dashboard(p jsonb)
returns boolean language sql immutable set search_path=pg_catalog
as $$
  select case when jsonb_typeof(p)='object' and jsonb_typeof(p->'widgets')='array'
    and jsonb_typeof(p->'metrics')='array' then
      p ?& array['widgets','metrics','period','metric']
      and p - array['widgets','metrics','period','metric'] = '{}'::jsonb
      and jsonb_typeof(p->'period')='string' and p->>'period' in ('1D','1W','1M','3M','1Y','ALL')
      and jsonb_typeof(p->'metric')='string' and p->>'metric' in ('revenue','profit','cashflow','equity','volume')
      and jsonb_array_length(p->'widgets') between 1 and 8
      and jsonb_array_length(p->'metrics') between 1 and 9
      and p->'widgets' <@ '["overview","chart","kpi","quick","pulse","movers","activity","brief"]'::jsonb
      and p->'metrics' <@ '["assets","liabilities","equity","revenue","gross_profit","net_income","cash","receivables","payables"]'::jsonb
      and (select count(distinct x) from jsonb_array_elements(p->'widgets') as a(x))=jsonb_array_length(p->'widgets')
      and (select count(distinct x) from jsonb_array_elements(p->'metrics') as a(x))=jsonb_array_length(p->'metrics')
    else false end;
$$;
revoke all on function public.owner_terminal_valid_dashboard(jsonb) from public,anon;
grant execute on function public.owner_terminal_valid_dashboard(jsonb) to authenticated;
alter table public.owner_terminal_preferences
  add column dashboard_settings jsonb,
  add constraint owner_terminal_dashboard_shape check (dashboard_settings is null or public.owner_terminal_valid_dashboard(dashboard_settings) is true);
create function public.owner_terminal_save_dashboard(p_dashboard jsonb)
returns jsonb language plpgsql security invoker set search_path=pg_catalog,public as $$
declare own_id uuid := auth.uid(); result jsonb;
begin
  if own_id is null or not exists(select 1 from public.owner_terminal_access a where a.user_id=own_id and a.revoked_at is null)
    then raise exception 'Akses tidak tersedia' using errcode='42501'; end if;
  if not coalesce(public.owner_terminal_valid_dashboard(p_dashboard),false)
    then raise exception 'Preferensi tidak valid' using errcode='22023'; end if;
  insert into public.owner_terminal_preferences(user_id,settings,dashboard_settings)
  values(own_id,'{"theme":"light","density":"compact","workspace":"all","landing":"","hideValues":true,"collapsed":false,"locale":"id-ID","currency":"IDR"}',p_dashboard)
  on conflict(user_id) do update set dashboard_settings=excluded.dashboard_settings, updated_at=now()
  returning dashboard_settings into result;
  return result;
end $$;
revoke all on function public.owner_terminal_save_dashboard(jsonb) from public,anon;
grant execute on function public.owner_terminal_save_dashboard(jsonb) to authenticated;

create function public.owner_terminal_series(p_kos uuid,p_from date,p_to date,p_span text,p_metric text)
returns jsonb language plpgsql stable security definer set search_path=pg_catalog,public
as $owner_series$
declare
  uid uuid:=auth.uid(); b uuid; adv boolean; bucket text; date0 date; prior0 date;
  days integer; scan_from date; result jsonb;
  today date:=(now() at time zone 'Asia/Jakarta')::date;
begin
  if uid is null or coalesce(auth.jwt()->>'is_anonymous','false')<>'false' or not exists (
    select 1 from public.owner_terminal_access a where a.user_id=uid and a.revoked_at is null
  ) then raise exception 'Akses Owner Terminal tidak tersedia' using errcode='42501'; end if;
  if p_to is null or not isfinite(p_to) or p_to<date '1900-01-01' or p_to>today then
    raise exception 'Tanggal akhir tidak valid' using errcode='22023'; end if;
  b:=prasara_private.finance_scope(p_kos,p_to,p_to,null);
  if exists(select 1 from public.kos k where k.id=p_kos and k.closed_at is not null)
    then raise exception 'Bisnis tidak aktif' using errcode='42501'; end if;
  adv:=coalesce(public.plan_has(p_kos,'laporan_lanjutan'),false);
  if p_span is null or p_span not in ('1D','1W','1M','3M','1Y','ALL') or p_metric is null
      or p_metric not in ('revenue','profit','cashflow','equity','volume') then
    raise exception 'Periode atau indikator grafik tidak valid' using errcode='22023'; end if;
  if p_span<>'ALL' and (p_from is null or not isfinite(p_from) or p_from<date '1900-01-01' or p_from>p_to) then
    raise exception 'Tanggal awal tidak valid' using errcode='22023'; end if;
  if p_span='ALL' then
    date0:=date '1900-01-01'; prior0:=null; days:=0; bucket:='year';
  else
    date0:=p_from; days:=p_to-date0+1;
    if days>(case p_span when '1D' then 1 when '1W' then 7 when '1M' then 30 when '3M' then 90 else 365 end) then
      raise exception 'Jendela grafik terlalu panjang' using errcode='22023'; end if;
    prior0:=date0-days;
    bucket:=case p_span when '3M' then 'week' when '1Y' then 'month' else 'day' end;
  end if;
  if p_metric in ('equity','cashflow') and not adv then return '[]'::jsonb; end if;
  scan_from:=case when p_metric='equity' or p_span='ALL' then null else prior0 end;
  with book as materialized (
    select j.journal_id,j.entry_date,j.kind,j.source_type,j.source_id,j.branch_id,j.type,j.cls,j.delta
    from prasara_private.finance_journal_rows(p_kos,scan_from,p_to,b is not null) j
  ), scoped as materialized (
    select * from book where b is null or branch_id=b
  ), dated as materialized (
    select s.*, (s.entry_date<date0)::int as side,
           date_trunc(bucket,(case when s.entry_date<date0 then s.entry_date+days else s.entry_date end)::timestamp)::date as d
    from scoped s where s.entry_date>=coalesce(prior0,date0)
  ), gaps as (
    select ((entry_date<date0)::int) as side,
           date_trunc(bucket,(case when entry_date<date0 then entry_date+days else entry_date end)::timestamp)::date as d
    from book where b is not null and branch_id is null and entry_date>=coalesce(prior0,date0)
      and (case p_metric when 'revenue' then cls in ('pendapatan_usaha','retur')
              when 'profit' then type in ('pendapatan','beban') when 'cashflow' then cls='kas' else true end)
    group by 1,2
  ), opening as (
    select coalesce(sum(delta) filter(where entry_date<date0 and type in ('aset','kewajiban')),0) as a0,
           -coalesce(sum(delta) filter(where entry_date<date0 and type in ('ekuitas','pendapatan','beban')),0) as e0,
           coalesce(sum(delta) filter(where entry_date<prior0 and type in ('aset','kewajiban')),0) as a1,
           -coalesce(sum(delta) filter(where entry_date<prior0 and type in ('ekuitas','pendapatan','beban')),0) as e1
    from scoped where p_metric='equity'
  ), roll as (
    select side,d,
           -coalesce(sum(delta) filter(where cls in ('pendapatan_usaha','retur')),0) as revenue,
           -coalesce(sum(delta) filter(where type in ('pendapatan','beban')),0) as profit,
           coalesce(sum(delta) filter(where type in ('aset','kewajiban')),0) as assets_minus_liab,
           -coalesce(sum(delta) filter(where type in ('ekuitas','pendapatan','beban')),0) as book_equity,
           count(distinct (source_type,source_id)) filter(where source_id is not null and kind<>'koreksi'
             and source_type not in ('saldo_awal','asset_open','asset_dep','asset_disposal','opening','manual')) as volume
    from dated group by side,d
  ), cost_gap as (
    select distinct x.side,x.d from (select distinct side,d,source_id from dated
        where p_metric='profit' and source_type='sale' and kind<>'koreksi') x
    where exists (select 1 from public.sale_lines sl where sl.kos_id=p_kos and sl.sale_id=x.source_id
        and sl.cost=0 and sl.line_total>0)
  ), cash_roll as (
    select ((c.entry_date<date0)::int) as side,
           date_trunc(bucket,(case when c.entry_date<date0 then c.entry_date+days else c.entry_date end)::timestamp)::date as d,
           sum(c.amount) amount, bool_or(c.cash_class='unclassified') unclassified
    from prasara_private.finance_cash_rows(p_kos,coalesce(prior0,date0),p_to,b) c
    where p_metric='cashflow' group by 1,2
  ), running as (
    select r.*,
           (case when r.side=0 then o.a0 else o.a1 end)+sum(r.assets_minus_liab) over(partition by r.side order by r.d) as eq,
           (case when r.side=0 then o.e0 else o.e1 end)+sum(r.book_equity) over(partition by r.side order by r.d) as eq_book
    from roll r cross join opening o
  ), points as (
    select r.side,r.d,case when g.d is not null then null
      when p_metric='equity' then case when abs(r.eq-r.eq_book)<0.005
          and (b is null or not exists(select 1 from book x where x.branch_id is null and x.entry_date<=least(p_to,case bucket
              when 'year' then (r.d+interval '1 year - 1 day')::date when 'month' then (r.d+interval '1 month - 1 day')::date
              when 'week' then r.d+6 else r.d end)-(r.side*days))) then r.eq end
      when p_metric='revenue' then r.revenue when p_metric='profit' then case when cg.d is null then r.profit end
      when p_metric='cashflow' then case when not coalesce(c.unclassified,false) then coalesce(c.amount,0) end
      when p_metric='volume' then r.volume end as value
    from running r left join gaps g using(side,d) left join cost_gap cg using(side,d) left join cash_roll c using(side,d)
  ), bounds as (
    select min(d) as lo,max(d) as hi from points
  ), bucket_dates as (
    select s::date d from bounds cross join lateral generate_series(lo::timestamp,hi::timestamp,
      case bucket when 'year' then interval '1 year' when 'month' then interval '1 month' when 'week' then interval '1 week' else interval '1 day' end) s
  ), paired as (
    select bd.d,greatest(bd.d,date0) as bucket_date,max(p.value) filter(where p.side=0) as value,
      max(p.value) filter(where p.side=1) as comparison
    from bucket_dates bd left join points p on p.d=bd.d group by bd.d
  )
  select coalesce(jsonb_agg(jsonb_build_object('date',bucket_date,'value',value,'previous',comparison,
     'previousDate',case when p_span<>'ALL' then bucket_date-days end) order by d),'[]'::jsonb)
  into result from paired;
  return result;
end;
$owner_series$;
revoke all on function public.owner_terminal_series(uuid,date,date,text,text) from public,anon,authenticated;
grant execute on function public.owner_terminal_series(uuid,date,date,text,text) to authenticated;

-- Read only fields the Owner Terminal needs; do not bring over actor emails,
-- event summaries, contact details or unbounded stock alert objects.
create function public.owner_terminal_ops_feed(p_kos uuid)
returns jsonb language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare current_uid uuid:=auth.uid(); result jsonb; now_wib date:=(now() at time zone 'Asia/Jakarta')::date;
begin
  if current_uid is null or coalesce(auth.jwt()->>'is_anonymous','false')<>'false'
     or not exists(select 1 from public.owner_terminal_access a where a.user_id=current_uid and a.revoked_at is null)
     or not exists(select 1 from public.kos k where k.id=p_kos and k.owner_id=current_uid and k.closed_at is null and k.suspended_at is null)
     or not coalesce(public.is_member(p_kos),false) then raise exception 'Akses tidak tersedia' using errcode='42501'; end if;
  select jsonb_build_object('rows',coalesce(jsonb_agg(jsonb_build_object('id',e.id,'type',e.event_type,'agg',e.aggregate_type,
      'agg_id',e.aggregate_id,'at',e.occurred_at,'amount',case when public.member_in('finance',p_kos) then e.amount end)
      order by e.id desc),'[]'::jsonb)) into result
  from (select d.id,d.event_type,d.aggregate_type,d.aggregate_id,d.occurred_at,d.amount
    from public.domain_events d where d.kos_id=p_kos and public.member_in(d.area,p_kos)
      and d.occurred_at>=((now_wib-14)::timestamp at time zone 'Asia/Jakarta')
      and d.occurred_at<((now_wib+1)::timestamp at time zone 'Asia/Jakarta')
      and d.event_type in ('SaleCreated','SaleVoided','SaleReturned','PurchaseOrdered','GoodsReceived','PurchaseVoided',
        'InventoryAdjusted','StockTransferred','ExpenseRecorded','ExpenseDeleted','ReceivableCollected','PayablePaid',
        'DebtPaymentVoided','InvoicePaid','PaymentSubmitted','PaymentRejected','PaymentVoided','PaymentReceived',
        'ProjectPaymentReceived','ProjectPaymentVoided')
    order by d.id desc limit 35) e;
  return result;
end$$;
revoke all on function public.owner_terminal_ops_feed(uuid) from public,anon,authenticated;
grant execute on function public.owner_terminal_ops_feed(uuid) to authenticated;

create function public.owner_terminal_low_stock(p_kos uuid)
returns bigint language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare current_uid uuid:=auth.uid(); result bigint;
begin
  if current_uid is null or coalesce(auth.jwt()->>'is_anonymous','false')<>'false'
     or not exists(select 1 from public.owner_terminal_access a where a.user_id=current_uid and a.revoked_at is null)
     or not exists(select 1 from public.kos k where k.id=p_kos and k.owner_id=current_uid and k.business_type='retail' and k.closed_at is null and k.suspended_at is null)
     or not coalesce(public.member_in('stock,finance',p_kos),false) then raise exception 'Akses tidak tersedia' using errcode='42501'; end if;
  select count(*) into result from public.products p
    where p.kos_id=p_kos and p.active and p.min_stock>0 and p.stock<=p.min_stock;
  return result;
end$$;
revoke all on function public.owner_terminal_low_stock(uuid) from public,anon,authenticated;
grant execute on function public.owner_terminal_low_stock(uuid) to authenticated;
