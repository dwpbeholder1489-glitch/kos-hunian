-- Finance dashboard needs only current AR totals, not customer names/phones or invoice rows.
-- Branch totals are deliberately unavailable: the existing receivables allocator applies payments
-- FIFO at business/contact level, so assigning those balances to one branch would be misleading.
create function public.finance_receivable_followup(p_kos uuid,p_branch uuid default null)
returns jsonb language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare
  d date := (now() at time zone 'Asia/Jakarta')::date;
  branch uuid;
  source_type text;
  payload jsonb;
begin
  branch:=prasara_private.finance_scope(p_kos,d,d,p_branch);
  if branch is not null then
    return jsonb_build_object('available',false,'reason','branch_allocation_unavailable');
  end if;
  select business_type into source_type from public.kos where id=p_kos and closed_at is null;
  if source_type='retail' then
    if not coalesce(public.module_on(p_kos,'r_kas'),false) then
      return jsonb_build_object('available',false,'reason','source_unavailable');
    end if;
  elsif source_type='properti' then
    if not coalesce(public.member_in('rent',p_kos),false)
        or not coalesce(public.module_on(p_kos,'p_tagihan'),false) then
      return jsonb_build_object('available',false,'reason','source_unavailable');
    end if;
  else
    return jsonb_build_object('available',false,'reason','source_unavailable');
  end if;
  -- Same FIFO accounting as payable/aging dashboards; .50 is the native action centre threshold.
  -- Aggregate at document due date so the total overdue does not include future documents
  -- merely because the same customer has one already late.
  with due as (
    select r.contact_id,r.due_date,r.open_amount
    from public.receivable_open_core(p_kos) r
    join public.contacts c on c.id=r.contact_id and c.kos_id=p_kos and c.kind='pelanggan'
    where source_type='retail' and r.open_amount>0.5 and r.sale_date<=d and r.due_date<=d+3
    union all
    -- Only issued bills with a verified remaining balance. Pending payments do not settle a bill.
    select i.occupant_id,i.due_date,i.outstanding
    from public.invoice_summary i
    where source_type='properti' and i.kos_id=p_kos and i.status='terbit'
      and i.outstanding>0 and i.due_date<=d+3
  )
  select jsonb_build_object(
    'available',true,'scope','business','asof',d,'source',case when source_type='properti' then 'invoice' else 'kasbon' end,
    'overdue',jsonb_build_object(
      'amount',round(coalesce(sum(open_amount) filter(where due_date<d),0),2),
      'contacts',count(distinct contact_id) filter(where due_date<d),
      'documents',count(*) filter(where due_date<d)),
    'due_soon',jsonb_build_object(
      'amount',round(coalesce(sum(open_amount) filter(where due_date>=d),0),2),
      'contacts',count(distinct contact_id) filter(where due_date>=d),
      'documents',count(*) filter(where due_date>=d)))
  into payload from due;
  return payload;
end $$;
revoke all on function public.finance_receivable_followup(uuid,uuid) from public,anon;
grant execute on function public.finance_receivable_followup(uuid,uuid) to authenticated;
