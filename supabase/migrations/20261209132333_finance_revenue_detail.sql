-- Rincian pendapatan operasional bersumber dari jurnal posted/immutable,
-- bukan penjualan draf atau penjumlahan transaksi operasional kedua kali.
create function prasara_private.finance_revenue_rows(
  p_kos uuid,p_from date,p_to date,p_branch uuid,p_group text
) returns table (
  group_key text,label text,journal_id uuid,entry_date date,number text,kind text,source_type text,
  source_id uuid,description text,amount numeric,journal_amount numeric,attribution text
)
language sql stable set search_path=pg_catalog,public as $$
with journal as materialized (
  select j.journal_id,j.entry_date,j.number,j.kind,j.source_type,j.source_id,j.description,j.branch_id,
    -sum(j.delta) as amount
  from prasara_private.finance_journal_rows(p_kos,p_from,p_to,true) j
  where j.cls in ('pendapatan_usaha','retur') and (p_branch is null or j.branch_id=p_branch)
  group by j.journal_id,j.entry_date,j.number,j.kind,j.source_type,j.source_id,j.description,j.branch_id
  having sum(j.delta)<>0
), docs as materialized (
  select j.*,
    s.total as sale_total,s.subtotal as sale_subtotal,s.tax_amount as sale_tax,r.total as return_total,r.tax_amount as return_tax,
    case when j.source_type='sale' then s.total-s.tax_amount when j.source_type='return' then -(r.total-r.tax_amount) end as expected
  from journal j
  left join public.sales s on p_group in ('product','category') and j.kind='posting' and j.source_type='sale'
    and j.source_id=s.id and s.kos_id=p_kos and s.status='selesai'
  left join public.sale_returns r on p_group in ('product','category') and j.kind='posting' and j.source_type='return'
    and j.source_id=r.id and r.kos_id=p_kos and r.status='selesai'
), eligible as materialized (
  select d.* from docs d
  where d.expected=d.amount and not exists (
    select 1 from public.acct_entries other
    where other.kos_id=p_kos and other.source_type=d.source_type and other.source_id=d.source_id
      and other.kind='posting' and other.id<>d.journal_id
  )
), source_items as (
  select e.journal_id,s.product_id,s.line_total as gross,s.tax_amount as tax
  from eligible e join public.sale_lines s on e.source_type='sale' and s.sale_id=e.source_id and s.kos_id=p_kos
  union all
  select e.journal_id,r.product_id,r.amount,null::numeric
  from eligible e join public.sale_return_lines r on e.source_type='return' and r.return_id=e.source_id and r.kos_id=p_kos
), items as materialized (
  select i.journal_id,i.product_id,p.name as product_name,p.category_id,c.name as category_name,
    sum(i.gross) gross,sum(i.tax) tax,
    bool_and(i.gross is not null and i.gross>=0 and (i.tax is null or (i.tax>=0 and i.tax<=i.gross))) as valid
  from source_items i
  left join public.products p on p.id=i.product_id and p.kos_id=p_kos
  left join public.product_categories c on c.id=p.category_id and c.kos_id=p_kos
  group by i.journal_id,i.product_id,p.name,p.category_id,c.name
), doc_check as (
  select i.journal_id,count(*) as sku_count,sum(i.gross) as total_gross,sum(i.tax) as total_tax,
    bool_and(i.valid and i.product_name is not null) as valid
  from items i group by i.journal_id
), split as (
  select i.*,e.amount as posted,e.source_type,
    case
      when c.sku_count=1 and c.valid and e.source_type='sale' and c.total_gross=e.sale_subtotal and c.total_tax=e.sale_tax then e.amount
      when c.sku_count=1 and c.valid and e.source_type='return' and c.total_gross=e.return_total then e.amount
      when c.sku_count>1 and c.valid and e.source_type='sale' and e.sale_subtotal=e.sale_total
       and c.total_gross=e.sale_subtotal and c.total_tax=e.sale_tax then i.gross-i.tax
      when c.sku_count>1 and c.valid and e.source_type='return' and e.return_tax=0 and c.total_gross=e.return_total then -i.gross
    end as portion
  from items i join doc_check c on c.journal_id=i.journal_id
  join eligible e on e.journal_id=i.journal_id
), values_by_group as (
  select
    case when p_group='product' then 'product:'||s.product_id::text
      when s.category_name is null then 'unknown_category' else 'category:'||s.category_id::text end as gkey,
    case when p_group='product' then s.product_name else coalesce(s.category_name,'Tanpa kategori di master produk') end as gname,
    s.journal_id,s.portion,
    case when p_group='category' and s.category_name is null then 'unknown_category' else 'attributed' end as why
  from split s where s.portion is not null
  union all
  select
    case when d.kind='koreksi' then 'correction' when d.kind='manual' then 'manual'
      when d.source_type in ('sale','return') then 'unassigned_receipt' else 'unassigned_other' end,
    case when d.kind='koreksi' then 'Koreksi jurnal (tanpa rincian produk)' when d.kind='manual' then 'Jurnal manual (tanpa rincian produk)'
      when d.source_type in ('sale','return') then 'Penjualan / retur tanpa pembagian yang pasti' else 'Pendapatan usaha tanpa sumber produk' end,
    d.journal_id,d.amount,
    case when d.kind='koreksi' then 'correction' when d.kind='manual' then 'manual'
      when d.source_type in ('sale','return') then 'unassigned_receipt' else 'unassigned_other' end
  from docs d
  where p_group in ('product','category') and not exists(select 1 from split s where s.journal_id=d.journal_id and s.portion is not null)
  union all
  select case when b.id is null then 'unknown_branch' else 'branch:'||b.id::text end,
    coalesce(b.name,'Jurnal bersama / tanpa cabang'),j.journal_id,j.amount,
    case when b.id is null then 'unknown_branch' else 'attributed' end
  from journal j left join public.branches b on b.kos_id=p_kos and b.id=j.branch_id
  where p_group='branch'
), contributions as (
  select v.gkey,v.gname,v.journal_id,v.why,sum(v.portion) as amount
  from values_by_group v group by v.gkey,v.gname,v.journal_id,v.why having sum(v.portion)<>0
)
select v.gkey,v.gname,j.journal_id,j.entry_date,j.number,j.kind,j.source_type,j.source_id,j.description,
  v.amount,j.amount,v.why
from contributions v join journal j on j.journal_id=v.journal_id;
$$;

create function public.finance_revenue_detail(
  p_kos uuid,p_from date,p_to date,p_branch uuid default null,p_group text default 'product',
  p_limit integer default 30,p_offset integer default 0
) returns jsonb language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare v_branch uuid; lim integer:=coalesce(p_limit,30); off integer:=coalesce(p_offset,0);
begin
  v_branch:=prasara_private.finance_scope(p_kos,p_from,p_to,p_branch);
  if p_group is null or p_group not in ('product','category','branch') or lim not between 1 and 100 or off not between 0 and 10000 then
    raise exception 'Filter rincian pendapatan tidak valid' using errcode='22023';
  end if;
  return (
    with detail as materialized (
      select * from prasara_private.finance_revenue_rows(p_kos,p_from,p_to,v_branch,p_group)
    ), amounts as (
      select group_key as key,label,sum(amount) amount,count(distinct journal_id) journal_count,attribution
      from detail group by group_key,label,attribution
    ), page as materialized (
      select * from amounts order by abs(amount) desc,key limit (lim+1) offset off
    ), timeline as (
      select case when p_to-p_from<=41 then d.entry_date else date_trunc('month',d.entry_date::timestamp)::date end as date,
        sum(d.amount) amount from detail d group by 1
    ), totals as (
      select sum(amount) as total,count(distinct journal_id) as total_journals,
        sum(amount) filter(where attribution<>'attributed') as unattributed,
        count(distinct journal_id) filter(where attribution<>'attributed') as unattributed_journals,
        sum(amount) filter(where kind in ('manual','koreksi')) as manual_adjustments,
        count(distinct journal_id) filter(where kind in ('manual','koreksi')) as adjustment_journals
      from detail
    )
    select jsonb_build_object(
      'source','posted_journal','group',p_group,'branch_id',v_branch,'from',p_from,'to',p_to,
      'grain',case when p_to-p_from<=41 then 'day' else 'month' end,
      'sharesVerified',coalesce((select bool_and(a.amount>=0) from amounts a),false)
        and coalesce(t.total,0)>0 and t.unattributed_journals=0,
      'total',t.total,'journalCount',t.total_journals,'unattributed',coalesce(t.unattributed,0),
      'unattributedJournals',t.unattributed_journals,'adjustments',coalesce(t.manual_adjustments,0),
      'adjustmentJournals',t.adjustment_journals,
      'rows',coalesce((select jsonb_agg(to_jsonb(w) order by abs(w.amount) desc,w.key) from (select * from page order by abs(amount) desc,key limit lim) w),'[]'::jsonb),
      'series',coalesce((select jsonb_agg(to_jsonb(w) order by w.date) from timeline w),'[]'::jsonb),
      'next_offset',case when (select count(*) from page)>lim and off+lim<=10000 then off+lim end
    ) from totals t
  );
end $$;

create function public.finance_revenue_source_rows(
  p_kos uuid,p_from date,p_to date,p_branch uuid default null,p_group text default 'product',
  p_key text default null,p_limit integer default 25,p_offset integer default 0
) returns jsonb language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare v_branch uuid; lim integer:=coalesce(p_limit,25); off integer:=coalesce(p_offset,0);
begin
  v_branch:=prasara_private.finance_scope(p_kos,p_from,p_to,p_branch);
  if p_group is null or p_group not in ('product','category','branch') or p_key is null
    or p_key !~ '^(?:product:[0-9a-f-]{36}|category:[0-9a-f-]{36}|branch:[0-9a-f-]{36}|unknown_category|unknown_branch|correction|manual|unassigned_receipt|unassigned_other)$'
    or lim not between 1 and 100 or off not between 0 and 10000 then
    raise exception 'Permintaan sumber pendapatan tidak valid' using errcode='22023';
  end if;
  return (
    with page as materialized (
      select * from prasara_private.finance_revenue_rows(p_kos,p_from,p_to,v_branch,p_group) r
      where r.group_key=p_key order by r.entry_date desc,r.journal_id limit (lim+1) offset off
    )
    select jsonb_build_object('source','posted_journal','key',p_key,'branch_id',v_branch,
      'rows',coalesce((select jsonb_agg(to_jsonb(w) order by w.entry_date desc,w.journal_id) from (select * from page order by entry_date desc,journal_id limit lim) w),'[]'::jsonb),
      'next_offset',case when (select count(*) from page)>lim and off+lim<=10000 then off+lim end
    )
  );
end $$;

revoke all on function prasara_private.finance_revenue_rows(uuid,date,date,uuid,text) from public,anon,authenticated,service_role;
revoke all on function public.finance_revenue_detail(uuid,date,date,uuid,text,integer,integer),
  public.finance_revenue_source_rows(uuid,date,date,uuid,text,text,integer,integer)
  from public,anon,authenticated,service_role;
grant execute on function public.finance_revenue_detail(uuid,date,date,uuid,text,integer,integer),
  public.finance_revenue_source_rows(uuid,date,date,uuid,text,text,integer,integer) to authenticated;
