-- Operating sales dimensions over posted journal lines; no duplicated operational totals and no fabricated net allocations.
create function prasara_private.finance_sales_dimensions(
  p_kos uuid,p_from date,p_to date,p_branch uuid,p_dimension text
) returns table (
  key text,label text,dimension_id uuid,attribution text,journal_id uuid,entry_date date,number text,
  description text,kind text,source_type text,source_id uuid,revenue numeric,cogs numeric,unknown_cost boolean,scoped boolean
)
language sql stable set search_path=pg_catalog,public as $$
  with by_journal as materialized (
    select j.journal_id,j.entry_date,j.number,j.description,j.kind,j.source_type,j.source_id,j.branch_id,
      -coalesce(sum(j.delta) filter(where j.cls in ('pendapatan_usaha','retur')),0) as revenue,
      coalesce(sum(j.delta) filter(where j.cls='hpp'),0) as cogs,
      count(*) filter(where j.cls='hpp')>0 as has_cogs
    from prasara_private.finance_journal_rows(p_kos,p_from,p_to,true) j
    where j.cls in ('pendapatan_usaha','retur','hpp')
      and (p_branch is null or j.branch_id=p_branch or j.branch_id is null)
    group by j.journal_id,j.entry_date,j.number,j.description,j.kind,j.source_type,j.source_id,j.branch_id
    having sum(j.delta) filter(where j.cls in ('pendapatan_usaha','retur'))<>0
      or sum(j.delta) filter(where j.cls='hpp')<>0
  ), attribution as (
    select j.*, sale.id sale_id, ret.id ret_id,sale.tier,
      case when sale.id is not null and (ret.contact_id is null or ret.contact_id=sale.contact_id)
        then c.id end customer_id,
      case when sale.id is not null and (ret.contact_id is null or ret.contact_id=sale.contact_id)
        then c.name end customer_name,
      case when sale.id is not null and (ret.contact_id is null or ret.contact_id=sale.contact_id)
        then c.tipe end segment,
      branch.id confirmed_branch_id, branch.name branch_name,
      case
        when j.source_type='sale' then j.revenue<>0 and (
          sale.id is null
          or (j.kind='posting' and (sale.cost_total<=0 or not j.has_cogs or sale.cost_total is distinct from j.cogs))
          or exists(select 1 from public.sale_lines sl
            where sl.kos_id=p_kos and sl.sale_id=sale.id and sl.line_total>0 and sl.cost<=0)
        )
        when j.source_type='return' then j.revenue<>0 and (
          ret.id is null or (j.kind='posting' and -ret.cost_total is distinct from j.cogs)
          or exists(select 1 from public.sale_return_lines rl
            join public.sale_lines sl on sl.kos_id=p_kos and sl.id=rl.sale_line_id and sl.sale_id=sale.id
            where rl.kos_id=p_kos and rl.return_id=ret.id and rl.amount>0 and sl.cost<=0)
        )
        else false
      end cost_gap
    from by_journal j
    left join public.sale_returns ret on j.source_type='return' and ret.kos_id=p_kos and ret.id=j.source_id
    left join public.sales sale on sale.kos_id=p_kos
      and sale.id=case j.source_type when 'sale' then j.source_id when 'return' then ret.sale_id end
    left join public.contacts c on p_dimension in ('customer','segment') and c.kos_id=p_kos
      and c.id=sale.contact_id and c.kind='pelanggan'
    left join public.branches branch on branch.kos_id=p_kos and branch.id=j.branch_id
  ), dim as (
    select a.*,
    case p_dimension
      when 'customer' then 'customer:'||a.customer_id::text
      when 'branch' then 'branch:'||a.confirmed_branch_id::text
      when 'tier' then case when a.tier in ('ecer','grosir') then 'tier:'||a.tier end
      when 'segment' then case when a.segment in ('umum','reseller','distributor','institusi') then 'segment:'||a.segment end
    end dkey,
    case p_dimension
      when 'customer' then a.customer_name
      when 'branch' then a.branch_name
      when 'tier' then case a.tier when 'ecer' then 'Eceran' when 'grosir' then 'Grosir' end
      when 'segment' then case a.segment when 'umum' then 'Umum' when 'reseller' then 'Reseller'
        when 'distributor' then 'Distributor' when 'institusi' then 'Institusi' end
    end dlabel,
    case p_dimension when 'customer' then a.customer_id when 'branch' then a.confirmed_branch_id end dim_id
    from attribution a
  )
  select coalesce(d.dkey,'unassigned'),coalesce(d.dlabel,case p_dimension
      when 'customer' then 'Tanpa pelanggan terhubung'
      when 'branch' then 'Jurnal bersama / tanpa cabang'
      when 'tier' then 'Tanpa jenis harga terhubung'
      else 'Tanpa segmen pelanggan terhubung' end),
    d.dim_id,case when d.dkey is not null then 'attributed' else 'unassigned' end,
    d.journal_id,d.entry_date,d.number,d.description,d.kind,d.source_type,d.source_id,d.revenue,d.cogs,d.cost_gap,
    p_branch is null or coalesce(d.confirmed_branch_id=p_branch,false)
  from dim d;
$$;

-- Revenue amounts reuse the exact existing SKU attribution. HPP splits independently reconcile against the posted journal.
create function prasara_private.finance_sales_products(
  p_kos uuid,p_from date,p_to date,p_branch uuid,p_dimension text
) returns table (
  key text,label text,dimension_id uuid,attribution text,journal_id uuid,entry_date date,number text,
  description text,kind text,source_type text,source_id uuid,revenue numeric,cogs numeric,unknown_cost boolean,scoped boolean
)
language sql stable set search_path=pg_catalog,public as $$
  with base as materialized (
    select d.* from prasara_private.finance_sales_dimensions(p_kos,p_from,p_to,p_branch,'branch') d
  ), rev as materialized (
    select a.journal_id,p.id product_id,sum(a.amount) revenue
    from prasara_private.finance_revenue_rows(p_kos,p_from,p_to,p_branch,'product') a
    join public.products p on a.attribution='attributed' and p.kos_id=p_kos
      and p.id=nullif(split_part(a.group_key,':',2),'')::uuid
    group by a.journal_id,p.id
  ), items as (
    select a.journal_id,l.product_id,round(l.qty*l.unit_qty*l.cost,2) cogs,l.line_total>0 and l.cost<=0 missing
    from base a join public.sales s on s.kos_id=p_kos and s.id=a.source_id
    join public.sale_lines l on l.kos_id=p_kos and l.sale_id=s.id
    where a.scoped and a.kind='posting' and a.source_type='sale'
    union all
    select a.journal_id,l.product_id,-round(l.qty*l.unit_qty*l.cost,2) cogs,
      l.amount>0 and sl.cost<=0 missing
    from base a join public.sale_returns r on r.kos_id=p_kos and r.id=a.source_id
    join public.sales s on s.kos_id=p_kos and s.id=r.sale_id
    join public.sale_return_lines l on l.kos_id=p_kos and l.return_id=r.id
    left join public.sale_lines sl on sl.kos_id=p_kos and sl.id=l.sale_line_id and sl.sale_id=s.id
    where a.scoped and a.kind='posting' and a.source_type='return'
  ), line_costs as materialized (
    select i.journal_id,i.product_id,sum(i.cogs) cogs,coalesce(bool_or(i.missing),true) missing,
      bool_and(p.id is not null and i.cogs is not null) valid
    from items i left join public.products p on p.kos_id=p_kos and p.id=i.product_id
    group by i.journal_id,i.product_id
  ), source_rev as (
    select journal_id,sum(revenue) revenue from rev group by journal_id
  ), source_cost as (
    select journal_id,sum(cogs) cogs,bool_and(valid) valid from line_costs group by journal_id
  ), check_split as materialized (
    select b.journal_id,coalesce(sr.revenue=b.revenue,false) revenue_ok,
      coalesce(sr.revenue=b.revenue and sc.cogs=b.cogs and sc.valid,false) cogs_ok
    from base b left join source_rev sr on sr.journal_id=b.journal_id
    left join source_cost sc on sc.journal_id=b.journal_id where b.scoped
  ), sku as materialized (
    select coalesce(r.journal_id,c.journal_id) journal_id,coalesce(r.product_id,c.product_id) product_id,
      coalesce(r.revenue,0) revenue,case when gate.cogs_ok then coalesce(c.cogs,0) else 0 end cogs,
      not gate.cogs_ok or c.product_id is null or c.missing unknown_cost
    from rev r full join line_costs c on c.journal_id=r.journal_id and c.product_id=r.product_id
    join check_split gate on gate.journal_id=coalesce(r.journal_id,c.journal_id)
    where r.product_id is not null or (gate.cogs_ok and c.cogs<>0)
  ), mapped as (
    select s.journal_id,
      case when p_dimension='product' then 'product:'||p.id::text
        when cat.id is not null then 'category:'||cat.id::text else 'unknown_category' end key,
      case when p_dimension='product' then p.name else coalesce(cat.name,'Tanpa kategori di master produk') end label,
      case when p_dimension='product' then p.id else cat.id end dimension_id,
      case when p_dimension='product' or cat.id is not null then 'attributed' else 'unassigned' end attribution,
      s.revenue,s.cogs,s.unknown_cost
    from sku s join public.products p on p.kos_id=p_kos and p.id=s.product_id
    left join public.product_categories cat on cat.kos_id=p_kos and cat.id=p.category_id
  ), assigned as (
    select journal_id,sum(revenue) revenue,sum(cogs) cogs from mapped group by journal_id
  ), parts as (
    select * from mapped
    union all
    select b.journal_id,'unassigned','Jurnal tanpa atribusi produk yang pasti',null::uuid,'unassigned',
      b.revenue-coalesce(a.revenue,0),b.cogs-coalesce(a.cogs,0),b.unknown_cost or b.source_type in ('sale','return') and b.revenue<>0
    from base b left join assigned a on a.journal_id=b.journal_id
    where not b.scoped or b.revenue<>coalesce(a.revenue,0) or b.cogs<>coalesce(a.cogs,0)
  )
  select p.key,p.label,p.dimension_id,p.attribution,b.journal_id,b.entry_date,b.number,b.description,b.kind,b.source_type,b.source_id,
    sum(p.revenue),sum(p.cogs),coalesce(bool_or(p.unknown_cost),false),b.scoped
  from parts p join base b on b.journal_id=p.journal_id
  group by p.key,p.label,p.dimension_id,p.attribution,b.journal_id,b.entry_date,b.number,b.description,b.kind,b.source_type,b.source_id,b.scoped;
$$;

create function prasara_private.finance_sales_profitability_rows(
  p_kos uuid,p_from date,p_to date,p_branch uuid,p_dimension text
) returns table (
  key text,label text,dimension_id uuid,attribution text,journal_id uuid,entry_date date,number text,
  description text,kind text,source_type text,source_id uuid,revenue numeric,cogs numeric,unknown_cost boolean,scoped boolean
)
language plpgsql stable set search_path=pg_catalog,public as $$
begin
  if p_dimension in ('product','category') then
    return query select * from prasara_private.finance_sales_products(p_kos,p_from,p_to,p_branch,p_dimension);
  else
    return query select * from prasara_private.finance_sales_dimensions(p_kos,p_from,p_to,p_branch,p_dimension);
  end if;
end $$;

create function prasara_private.finance_sales_profitability_guard(
  p_kos uuid,p_from date,p_to date,p_branch uuid,p_dimension text,p_limit integer,p_offset integer
) returns uuid
language plpgsql stable set search_path=pg_catalog,public as $$
declare b uuid;
begin
  if auth.uid() is null then raise exception 'Akses keuangan diperlukan' using errcode='42501'; end if;
  b:=prasara_private.finance_scope(p_kos,p_from,p_to,p_branch);
  if not coalesce(public.plan_has(p_kos,'laporan_lanjutan'),false) then
    raise exception 'Profitabilitas penjualan memerlukan akses laporan lanjutan' using errcode='42501';
  end if;
  if p_dimension is null or p_dimension not in ('customer','branch','tier','segment','product','category')
      or p_limit is null or p_limit not between 1 and 100 or p_offset is null or p_offset not between 0 and 10000 then
    raise exception 'Filter profitabilitas tidak valid' using errcode='22023';
  end if;
  return b;
end $$;

create function public.finance_sales_profitability(
  p_kos uuid,p_from date,p_to date,p_branch uuid default null,p_dimension text default 'customer',
  p_limit integer default 30,p_offset integer default 0
) returns jsonb
language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare b uuid; result jsonb;
begin
  b:=prasara_private.finance_sales_profitability_guard(p_kos,p_from,p_to,p_branch,p_dimension,p_limit,p_offset);
  with actual as materialized (
    select * from prasara_private.finance_sales_profitability_rows(p_kos,p_from,p_to,b,p_dimension)
  ), grouped as (
    select a.key,a.label,a.dimension_id,a.attribution,count(*) journal_count,
      sum(a.revenue) revenue,sum(a.cogs) cogs,bool_or(a.unknown_cost) unknown_cost
    from actual a where a.scoped group by a.key,a.label,a.dimension_id,a.attribution
  ), stats as (
    select sum(revenue) revenue,sum(cogs) cogs,count(*) as n,(select count(distinct a.journal_id) from actual a where a.scoped) journal_count,
      coalesce(bool_or(unknown_cost),false) unknown_cost,
      count(*) filter(where attribution='unassigned')>0 has_unassigned,
      coalesce(sum(revenue) filter(where attribution='unassigned'),0) unassigned_revenue,
      coalesce(sum(cogs) filter(where attribution='unassigned'),0) unassigned_cogs,
      coalesce(bool_or(revenue<0),false) negative_row,
      coalesce(bool_or(revenue-cogs<0),false) negative_gross
    from grouped
  ), validity as (
    select s.*,exists(select 1 from actual a where not a.scoped) branch_gaps,
      s.revenue>0 and not s.negative_row and not s.has_unassigned
        and not exists(select 1 from actual a where not a.scoped) share_available
    from stats s
  ), page as materialized (
    select * from grouped order by abs(revenue) desc,key limit p_limit offset p_offset
  ), items as (
    select p.*,case when not p.unknown_cost then p.revenue-p.cogs end gross_profit,
      case when not p.unknown_cost and p.revenue>0 then (p.revenue-p.cogs)/p.revenue*100 end gross_margin,
      case when v.share_available then p.revenue/v.revenue*100 end share,
      p.unknown_cost as cost_incomplete
    from page p cross join validity v
  )
  select jsonb_build_object('dimension',p_dimension,'branch_id',b,
    'rows',(select coalesce(jsonb_agg(to_jsonb(i) order by abs(i.revenue) desc,i.key),'[]'::jsonb) from items i),
    'totals',jsonb_build_object('revenue',v.revenue,'cogs',v.cogs,
      'gross_profit',case when not v.unknown_cost then v.revenue-v.cogs end,
      'gross_margin',case when not v.unknown_cost and v.revenue>0 then (v.revenue-v.cogs)/v.revenue*100 end,
      'journal_count',v.journal_count,'unknown_cost',v.unknown_cost),
    'coverage',jsonb_build_object('source','posted_journal','branch_gaps',v.branch_gaps,
      'has_unassigned',v.has_unassigned,'unassigned_revenue',v.unassigned_revenue,'unassigned_cogs',v.unassigned_cogs,
      'share_available',coalesce(v.share_available,false),
      'allocation_eligible',coalesce(v.share_available and not v.unknown_cost and not v.negative_gross,false),
      'customer_metadata_current',p_dimension in ('customer','segment'),
      'catalog_metadata_current',p_dimension in ('product','category'),'net_attribution_supported',false),
    'next_offset',case when v.n>p_offset+p_limit then p_offset+p_limit end)
  into result from validity v;
  return result;
end $$;

create function public.finance_sales_profitability_sources(
  p_kos uuid,p_from date,p_to date,p_branch uuid,p_dimension text,p_key text,
  p_limit integer default 30,p_offset integer default 0
) returns jsonb
language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare b uuid; result jsonb;
begin
  b:=prasara_private.finance_sales_profitability_guard(p_kos,p_from,p_to,p_branch,p_dimension,p_limit,p_offset);
  if p_key is null or length(p_key) not between 1 and 64 then
    raise exception 'Kelompok sumber tidak valid' using errcode='22023';
  end if;
  with limited as materialized (
    select a.journal_id,a.entry_date,a.number,a.description,a.kind,a.source_type,a.source_id,
       a.revenue,a.cogs,a.unknown_cost
    from prasara_private.finance_sales_profitability_rows(p_kos,p_from,p_to,b,p_dimension) a
    where a.scoped and a.key=p_key
    order by a.entry_date desc,a.number desc,a.journal_id desc
    limit p_limit+1 offset p_offset
  ), page as (
    select * from limited order by entry_date desc,number desc,journal_id desc limit p_limit
  )
  select jsonb_build_object('key',p_key,'dimension',p_dimension,'branch_id',b,
    'rows',(select coalesce(jsonb_agg(to_jsonb(a) order by a.entry_date desc,a.number desc,a.journal_id desc),'[]'::jsonb) from page a),
    'next_offset',case when (select count(*) from limited)>p_limit then p_offset+p_limit end)
  into result;
  return result;
end $$;

revoke all on function prasara_private.finance_sales_products(uuid,date,date,uuid,text),
  prasara_private.finance_sales_profitability_rows(uuid,date,date,uuid,text),
  prasara_private.finance_sales_dimensions(uuid,date,date,uuid,text),
  prasara_private.finance_sales_profitability_guard(uuid,date,date,uuid,text,integer,integer),
  public.finance_sales_profitability(uuid,date,date,uuid,text,integer,integer),
  public.finance_sales_profitability_sources(uuid,date,date,uuid,text,text,integer,integer) from public,anon,authenticated;
grant execute on function public.finance_sales_profitability(uuid,date,date,uuid,text,integer,integer),
  public.finance_sales_profitability_sources(uuid,date,date,uuid,text,text,integer,integer) to authenticated;
