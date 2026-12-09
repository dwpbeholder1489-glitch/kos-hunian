-- Forecasting is not part of this read. Approved budgets use the native Anggaran tables; actuals are posted journal lines.
create function prasara_private.finance_budget_journal(
  p_kos uuid,p_from date,p_to date,p_branch uuid
) returns table (
  journal_id uuid,entry_date date,number text,description text,source_type text,source_id uuid,kind text,
  metric text,category_id uuid,category_name text,group_key text,amount numeric,scoped boolean
)
language sql stable set search_path=pg_catalog,public as $$
  with book as materialized (
    select j.*,bool_or(j.sys_key in ('kas','bank')) over(partition by j.journal_id) as has_cash
    from prasara_private.finance_journal_rows(p_kos,p_from,p_to,p_branch is not null) j
    where p_to>=p_from and (p_branch is null or j.branch_id=p_branch or j.branch_id is null)
  ), classified as (
    select j.*,case
      when j.cls in ('pendapatan_usaha','retur') then 'revenue'
      when j.cls='beban_operasional' then 'opex'
      when j.cls='beban_lain' then 'other_cost'
      when j.sys_key='aset_tetap' and j.source_type='expense' and j.registered_capex then 'capex'
      when j.sys_key='aset_tetap' and (j.source_type='expense' or (j.has_cash
        and coalesce(j.source_type,'') not in ('asset_open','asset_disposal'))) then 'unverified_capex'
    end as measure
    from book j
  ), evidence as (
    select j.*,c.id cat_id,c.name cat_name
    from classified j
    left join public.expenses e on j.source_type='expense' and j.source_id=e.id and e.kos_id=p_kos
    left join public.expense_categories c on c.id=e.category_id and c.kos_id=p_kos
      and c.kind=e.kind and c.kind=case j.measure when 'opex' then 'operasional'
        when 'capex' then 'modal' when 'other_cost' then 'non_operasional' end
  )
  select j.journal_id,j.entry_date,j.number,j.description,j.source_type,j.source_id,j.kind,j.measure,j.cat_id,j.cat_name,
    case when j.measure='revenue' then 'revenue' when j.cat_id is not null then 'category:'||j.cat_id::text
      when j.measure is not null then 'unassigned:'||j.measure end,
    case when j.measure='revenue' then -j.delta when j.measure is not null then j.delta end,
    p_branch is null or coalesce(j.branch_id=p_branch,false)
  from evidence j;
$$;

create function prasara_private.finance_budget_scope(p_kos uuid,p_from date,p_to date,p_branch uuid)
returns uuid language plpgsql stable set search_path=pg_catalog,public as $$
declare b uuid;
begin
  if auth.uid() is null then raise exception 'Akses keuangan diperlukan' using errcode='42501'; end if;
  b:=prasara_private.finance_scope(p_kos,p_from,p_to,p_branch);
  if not coalesce(public.plan_has(p_kos,'anggaran'),false) then
    raise exception 'BATAS_PAKET: Anggaran & realisasi tersedia mulai Paket Bisnis.' using errcode='42501';
  end if;
  return b;
end $$;

create function public.finance_budget_planning(p_kos uuid,p_from date,p_to date,p_branch uuid default null)
returns jsonb language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare
  b uuid; today date := (now() at time zone 'Asia/Jakarta')::date; cutoff date:=least(p_to,today);
  owner_right boolean; result jsonb;
begin
  b:=prasara_private.finance_budget_scope(p_kos,p_from,p_to,p_branch);
  owner_right:= b is null and coalesce(public.member_can(p_kos,'team'),false);
  with calendar as materialized (
    select m::date as month,(m+interval '1 month -1 day')::date month_end,
      greatest(p_from,m::date) date_from,least(p_to,(m+interval '1 month -1 day')::date) date_to,
      p_from<=m::date and p_to>=(m+interval '1 month -1 day')::date full_month,
      p_from<=m::date and cutoff>=(m+interval '1 month -1 day')::date full_observed
    from generate_series(date_trunc('month',p_from::timestamp),date_trunc('month',p_to::timestamp),interval '1 month') m
  ), kind_map(metric,kind) as (
    values ('opex','operasional'),('capex','modal'),('other_cost','non_operasional'),
      ('revenue',null::text),('unverified_capex',null::text)
  ), workflow as materialized (
    select c.month,case when b is null then coalesce(p.status,'draf') end status,
      case when b is null then coalesce(p.revision,0) end revision,
      case when b is null then p.revenue_target end revenue_target,
      a.closed_at is not null locked,case when b is null then p.kos_id is not null else false end persisted
    from calendar c left join public.budget_plans p on b is null and p.kos_id=p_kos and p.month=c.month
    left join public.acct_periods a on a.kos_id=p_kos and a.month=c.month
  ), plan_lines as materialized (
    select p.month,c.id,c.name,m.metric,p.amount
    from public.budgets p join workflow w on w.month=p.month
    join public.expense_categories c on c.id=p.category_id and c.kos_id=p_kos
    join kind_map m on m.kind=c.kind
    where b is null and p.kos_id=p_kos
  ), planned as (
    select pl.month,pl.metric,sum(pl.amount) amount from plan_lines pl group by pl.month,pl.metric
    union all select w.month,'revenue',w.revenue_target from workflow w where w.revenue_target is not null
  ), book as materialized (
    select date_trunc('month',j.entry_date::timestamp)::date as month,j.*
    from prasara_private.finance_budget_journal(p_kos,p_from,cutoff,b) j
  ), book_month as (
    select j.month,bool_or(j.scoped) has_posted
    from book j group by j.month
  ), realization as (
    select j.month,j.metric,
      sum(j.amount) filter(where j.scoped) amount,
      count(*) filter(where j.scoped) posted_lines,
      coalesce(bool_or(not j.scoped),false) branch_gap
    from book j where j.metric is not null group by j.month,j.metric
  ), month_cells as materialized (
    select c.month,c.full_month,c.full_observed,m.metric,w.status,
      p.amount configured,case when w.status='disetujui' then p.amount end approved,
      case when w.status='disetujui' and c.full_month then p.amount end budget,
      case when coalesce(bm.has_posted,false) and not coalesce(r.branch_gap,false) then coalesce(r.amount,0) end actual,
      coalesce(r.branch_gap,false) branch_gap,
      coalesce(bm.has_posted,false) has_posted,
      case when m.metric='capex' then coalesce(x.branch_gap,false) or coalesce(x.posted_lines>0,false) else false end incomplete_capex
    from calendar c cross join kind_map m join workflow w on w.month=c.month
    left join planned p on p.month=c.month and p.metric=m.metric
    left join realization r on r.month=c.month and r.metric=m.metric
    left join realization x on x.month=c.month and x.metric='unverified_capex'
    left join book_month bm on bm.month=c.month
  ), month_metrics as materialized (
    select q.*,case when q.full_observed and not q.incomplete_capex then
      case when q.metric='revenue' then q.actual-q.budget else q.budget-q.actual end end variance
    from month_cells q
  ), month_output as (
    select m.month,jsonb_object_agg(m.metric,m.budget) budget,jsonb_object_agg(m.metric,m.approved) approved_monthly,
      jsonb_object_agg(m.metric,m.configured) configured_monthly,jsonb_object_agg(m.metric,m.actual) actual,
      jsonb_object_agg(m.metric,m.variance) variance,
      bool_or(m.branch_gap) branch_gaps,bool_or(m.has_posted) has_posted,bool_or(m.incomplete_capex) capex_incomplete
    from month_metrics m group by m.month
  ), totals_long as (
    select m.metric,case when bool_and(m.budget is not null) then sum(m.budget) end budget,
      case when not bool_or(m.branch_gap) then sum(m.actual) end actual,
      case when bool_and(m.variance is not null) then sum(m.variance) end variance,
      count(m.budget) comparable_budget_months,count(m.actual) actual_months,
      bool_or(m.branch_gap) branch_gap,bool_or(m.incomplete_capex) capex_incomplete
    from month_metrics m group by m.metric
  ), totals as (
    select jsonb_object_agg(metric,budget) budget,jsonb_object_agg(metric,actual) actual,jsonb_object_agg(metric,variance) variance,
      jsonb_object_agg(metric,comparable_budget_months) comparable_budget_months,
      jsonb_object_agg(metric,actual_months) actual_months,
      bool_or(branch_gap) branch_gaps,bool_or(capex_incomplete) capex_incomplete
    from totals_long
  ), known_groups as (
    select 'category:'||q.id::text key,q.id category_id,q.name label,q.metric
    from plan_lines q
    union
    select j.group_key,j.category_id,j.category_name,j.metric
    from book j where j.scoped and j.category_id is not null
    union
    select j.group_key,null::uuid,case j.metric when 'unverified_capex' then 'Belanja aset belum terverifikasi'
        else 'Jurnal tanpa kategori yang cocok' end,j.metric
    from book j where j.scoped and j.metric not in ('revenue') and j.category_id is null
  ), group_actual as (
    select j.group_key,j.month,sum(j.amount) amount
    from book j where j.scoped and j.metric not in ('revenue') group by j.group_key,j.month
  ), group_cells as (
    select g.key,g.category_id,g.label,g.metric,m.month,m.branch_gap,m.full_observed,m.incomplete_capex,
      case when m.full_month and m.status='disetujui' then q.amount end budget,
      case when m.has_posted and not m.branch_gap then coalesce(a.amount,0) end actual
    from known_groups g join month_metrics m on m.metric=g.metric
    left join group_actual a on g.key=a.group_key and a.month=m.month
    left join plan_lines q on q.id=g.category_id and q.month=m.month
  ), grouped as (
    select z.key,z.category_id,z.label,z.metric kind,
      case when bool_and(z.budget is not null) then sum(z.budget) end budget,
      case when not bool_or(z.branch_gap) then sum(z.actual) end actual,
      case when bool_and(z.full_observed and not z.incomplete_capex and z.budget is not null and z.actual is not null)
        then sum(z.budget-z.actual) end variance,
      jsonb_build_object('approved_months',count(z.budget),'actual_months',count(z.actual),
        'branch_gaps',bool_or(z.branch_gap),'capex_incomplete',bool_or(z.incomplete_capex),
        'attribution',case when z.category_id is not null then 'category_source' else 'unassigned' end) coverage
    from group_cells z group by z.key,z.category_id,z.label,z.metric
  )
  select jsonb_build_object('from',p_from,'to',p_to,'branch_id',b,
    'effective_to',case when cutoff>=p_from then cutoff end,
    'totals',jsonb_build_object('budget',t.budget,'actual',t.actual,'variance',t.variance),
    'months',(select jsonb_agg(jsonb_build_object('month',c.month,'from',c.date_from,'to',c.date_to,
      'full_month',c.full_month,'full_observed',c.full_observed,
      'budget',u.budget,'approved_monthly',u.approved_monthly,'configured_monthly',u.configured_monthly,
      'actual',u.actual,'variance',u.variance,
      'workflow',jsonb_build_object('status',w.status,'revision',w.revision,'locked',w.locked,'persisted',w.persisted,
        'can_edit',b is null and not w.locked,'can_decide',owner_right and not w.locked),
      'coverage',jsonb_build_object('has_posted',u.has_posted,'branch_gaps',u.branch_gaps,
        'capex_incomplete',u.capex_incomplete)) order by c.month)
      from calendar c join month_output u on u.month=c.month join workflow w on w.month=c.month),
    'groups',(select coalesce(jsonb_agg(to_jsonb(g) order by g.kind,g.label,g.key),'[]'::jsonb) from grouped g),
    'coverage',jsonb_build_object('source','posted_journal','budget_source','native_monthly_budget',
      'budget_scope_available',b is null,'selected_months',(select count(*) from calendar),
      'partial_selection',(select bool_or(not full_month) from calendar),'actual_through_today',cutoff<p_to,
      'comparable_budget_months',t.comparable_budget_months,'actual_months',t.actual_months,
      'branch_gaps',t.branch_gaps,'capex_incomplete',t.capex_incomplete,
      'category_metadata_current',true,'variance_direction','positive_is_favorable'))
  into result from totals t;
  return result;
end $$;

create function public.finance_budget_planning_sources(
  p_kos uuid,p_from date,p_to date,p_branch uuid,p_key text,p_limit integer default 30,p_offset integer default 0
) returns jsonb language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare b uuid; result jsonb; cutoff date:=least(p_to,(now() at time zone 'Asia/Jakarta')::date);
begin
  b:=prasara_private.finance_budget_scope(p_kos,p_from,p_to,p_branch);
  if p_key is null or length(p_key) not between 1 and 64
    or p_limit is null or p_limit not between 1 and 100
    or p_offset is null or p_offset not between 0 and 10000 then
    raise exception 'Filter sumber anggaran tidak valid' using errcode='22023';
  end if;
  with page as materialized (
    select j.journal_id,j.entry_date,j.number,j.description,j.source_type,j.source_id,j.kind,sum(j.amount) amount
    from prasara_private.finance_budget_journal(p_kos,p_from,cutoff,b) j
    where j.scoped and (j.metric=p_key or j.group_key=p_key)
    group by j.journal_id,j.entry_date,j.number,j.description,j.source_type,j.source_id,j.kind
    having sum(j.amount)<>0
    order by j.entry_date desc,j.number desc,j.journal_id desc limit p_limit+1 offset p_offset
  )
  select jsonb_build_object('key',p_key,'branch_id',b,
    'rows',(select coalesce(jsonb_agg(to_jsonb(a) order by a.entry_date desc,a.number desc,a.journal_id desc),'[]'::jsonb)
      from (select * from page order by entry_date desc,number desc,journal_id desc limit p_limit) a),
    'next_offset',case when (select count(*) from page)>p_limit then p_offset+p_limit end)
  into result;
  return result;
end $$;

revoke all on function prasara_private.finance_budget_scope(uuid,date,date,uuid),
  prasara_private.finance_budget_journal(uuid,date,date,uuid),
  public.finance_budget_planning(uuid,date,date,uuid),
  public.finance_budget_planning_sources(uuid,date,date,uuid,text,integer,integer)
  from public,anon,authenticated;
grant execute on function public.finance_budget_planning(uuid,date,date,uuid),
  public.finance_budget_planning_sources(uuid,date,date,uuid,text,integer,integer) to authenticated;
