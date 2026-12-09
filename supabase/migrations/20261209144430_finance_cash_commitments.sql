-- As-recorded, business-scope aging using current native allocators only.
-- This RPC never posts, synchronizes, guesses a due date for the forecast, or
-- attempts to reconstruct historical FIFO from today's payment/return state.
create function public.finance_cash_commitments(p_kos uuid,p_as_of date,p_branch uuid default null)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  d date:=(now() at time zone 'Asia/Jakarta')::date;
  scope_id uuid;
  business_type text;
  retail boolean:=false;
  property_ar boolean:=false;
  ar_available boolean:=false;
  ap_available boolean:=false;
  scope_reason text;
  ar_reason text;
  ap_reason text;
  ar_source text;
  ap_source text;
  ar_href text;
  ap_href text;
  result jsonb;
begin
  if auth.uid() is null then raise exception 'Tidak punya akses keuangan' using errcode='42501'; end if;
  scope_id:=prasara_private.finance_scope(p_kos,p_as_of,p_as_of,p_branch);
  select k.business_type into business_type from public.kos k where k.id=p_kos;
  if scope_id is not null then
    scope_reason:='branch_allocation_unavailable';
  elsif p_as_of<>d then
    scope_reason:='current_snapshot_only';
  end if;
  if scope_reason is null then
    retail:=business_type='retail' and coalesce(public.module_on(p_kos,'r_kas'),false);
    property_ar:=business_type='properti' and coalesce(public.member_in('rent',p_kos),false)
      and coalesce(public.module_on(p_kos,'p_tagihan'),false);
    ar_available:=retail or property_ar;
    ap_available:=retail;
  end if;
  ar_reason:=case when not ar_available then coalesce(scope_reason,'source_unavailable') end;
  ap_reason:=case when not ap_available then coalesce(scope_reason,'source_unavailable') end;
  ar_source:=case when retail then 'kasbon_fifo' when property_ar then 'property_invoice' end;
  ap_source:=case when retail then 'supplier_fifo' end;
  ar_href:=case when retail then '/kas?tab=kasbon' when property_ar then '/tagihan' end;
  ap_href:=case when retail then '/kas?tab=utang' end;

  with docs as materialized (
    -- Native age treats a missing due date as document date in these two
    -- allocators. Keep that exact age, but do not use the fallback in projections.
    select 'ar'::text as direction,r.due_date as age_date,
      s.due_date as scheduled_date,r.open_amount as amount
    from (select p_kos as tenant where retail) x
    cross join lateral public.receivable_open_core(x.tenant) r
    join public.sales s on s.id=r.sale_id and s.kos_id=x.tenant
    join public.contacts c on c.id=r.contact_id and c.kos_id=x.tenant and c.kind='pelanggan'
    where r.sale_date<=d and r.open_amount>0
    union all
    select 'ar',i.due_date,i.due_date,i.outstanding
    from public.invoice_summary i
    where property_ar and i.kos_id=p_kos and i.status='terbit'
      and (i.created_at at time zone 'Asia/Jakarta')::date<=d and i.outstanding>0
    union all
    select 'ap',u.due_date,
      case when u.doc_type='beli' then p.due_date when u.doc_type='faktur' then f.due_date end,
      u.open_amount
    from (select p_kos as tenant where retail) x
    cross join lateral public.payable_open(x.tenant) u
    left join public.purchases p on u.doc_type='beli' and p.id=u.doc_id and p.kos_id=x.tenant
    left join public.supplier_invoices f on u.doc_type='faktur' and f.id=u.doc_id and f.kos_id=x.tenant
    where u.doc_date<=d and u.open_amount>0
  ), grouped as (
    select direction,
      case when age_date is null then 'undated'
        when direction='ar' then case when age_date>=d then 'not_due'
          when d-age_date<=7 then 'overdue_1_7'
          when d-age_date<=30 then 'overdue_8_30' else 'overdue_over_30' end
        else case when age_date<d then 'overdue' when age_date<=d+7 then 'next_7'
          when age_date<=d+30 then 'next_8_30' else 'over_30' end
      end as key,
      round(sum(amount),2) as amount,count(*) as documents
    from docs group by 1,2
  ), bucket_defs as (
    select * from (values
      ('ar',1,'overdue_1_7','Terlambat 1–7 hari'),
      ('ar',2,'overdue_8_30','Terlambat 8–30 hari'),
      ('ar',3,'overdue_over_30','Terlambat lebih dari 30 hari'),
      ('ar',4,'not_due','Belum lewat jatuh tempo'),
      ('ar',5,'undated','Tanpa umur tercatat'),
      ('ap',1,'overdue','Lewat jatuh tempo'),
      ('ap',2,'next_7','Jatuh tempo hari ini hingga +7 hari'),
      ('ap',3,'next_8_30','Jatuh tempo 8–30 hari'),
      ('ap',4,'over_30','Jatuh tempo lebih dari 30 hari'),
      ('ap',5,'undated','Tanpa umur tercatat')
    ) b(direction,seq,key,label)
  ), summary as (
    select b.direction,jsonb_agg(jsonb_build_object('key',b.key,'label',b.label,
      'amount',coalesce(g.amount,0),'documents',coalesce(g.documents,0)) order by b.seq) as buckets,
      sum(coalesce(g.amount,0)) as total,sum(coalesce(g.documents,0)) as documents
    from bucket_defs b left join grouped g using(direction,key)
    group by b.direction
  ), calendar as (
    select scheduled_date as date,
      round(coalesce(sum(amount) filter(where direction='ar'),0),2) as receivable,
      round(coalesce(sum(amount) filter(where direction='ap'),0),2) as payable
    from docs where scheduled_date between d and d+30
    group by scheduled_date
  ), excluded as (
    select direction,
      round(coalesce(sum(amount) filter(where scheduled_date is null),0),2) as no_due_date,
      round(coalesce(sum(amount) filter(where scheduled_date<d),0),2) as overdue_not_scheduled
    from docs group by direction
  )
  select jsonb_build_object('as_of',p_as_of,'source_date',case when ar_available or ap_available then d end,
    'branch_id',scope_id,
    'receivables',jsonb_build_object('status',case when ar_available then 'available' else 'unavailable' end,
      'reason',ar_reason,'source',ar_source,'href',ar_href,
      'buckets',case when ar_available then a.buckets end,'total',case when ar_available then a.total end,
      'documents',case when ar_available then a.documents end),
    'payables',jsonb_build_object('status',case when ap_available then 'available' else 'unavailable' end,
      'reason',ap_reason,'source',ap_source,'href',ap_href,
      'buckets',case when ap_available then u.buckets end,'total',case when ap_available then u.total end,
      'documents',case when ap_available then u.documents end),
    'schedule',jsonb_build_object(
      'status',case when ar_available and ap_available then 'available'
        when ar_available or ap_available then 'partial' else 'unavailable' end,
      'basis','document_due_date','from',case when ar_available or ap_available then d end,
      'to',case when ar_available or ap_available then d+30 end,
      'ar_without_due_date',case when ar_available then coalesce(ea.no_due_date,0) end,
      'ap_without_due_date',case when ap_available then coalesce(eu.no_due_date,0) end,
      'ar_overdue_excluded',case when ar_available then coalesce(ea.overdue_not_scheduled,0) end,
      'ap_overdue_excluded',case when ap_available then coalesce(eu.overdue_not_scheduled,0) end,
      'days',case when ar_available or ap_available then coalesce((
        select jsonb_agg(jsonb_build_object('date',c.date,
          'receivable',case when ar_available then c.receivable end,
          'payable',case when ap_available then c.payable end,
          'net',case when ar_available and ap_available then c.receivable-c.payable end) order by c.date)
        from calendar c
      ),'[]'::jsonb) end))
  into result
  from summary a join summary u on u.direction='ap'
  left join excluded ea on ea.direction='ar'
  left join excluded eu on eu.direction='ap'
  where a.direction='ar';
  return result;
end $$;

revoke all on function public.finance_cash_commitments(uuid,date,uuid) from public,anon,authenticated;
grant execute on function public.finance_cash_commitments(uuid,date,uuid) to authenticated;
