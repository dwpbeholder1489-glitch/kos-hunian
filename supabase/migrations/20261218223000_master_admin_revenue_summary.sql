-- Platform subscriptions only. No tenant POS, account balances or transaction data.
create or replace function public.admin_revenue_summary(p_days integer default 30)
returns jsonb language plpgsql stable security definer set search_path = pg_catalog as $$
declare
  v_days int := coalesce(p_days, 30);
  v_today date := (now() at time zone 'Asia/Jakarta')::date;
  v_from timestamptz;
  v_until timestamptz;
  v_result jsonb;
begin
  if auth.uid() is null or not coalesce(public.admin_can('finance.view'), false)
     or not coalesce(public.admin_can('payments.view'), false) then
    raise exception 'Tidak punya izin melihat pendapatan platform' using errcode = '42501';
  end if;
  if v_days not in (7, 30, 90) then
    raise exception 'Periode pendapatan tidak valid' using errcode = '22023';
  end if;
  v_from := (v_today - (v_days - 1))::timestamp at time zone 'Asia/Jakarta';
  v_until := (v_today + 1)::timestamp at time zone 'Asia/Jakarta';
  with candidates as (
    select distinct t.invoice_id from public.pay_transactions t
    where t.status = 'paid' and t.paid_at >= v_from and t.paid_at < v_until and t.paid_at <= now()
  ), paid as (
    select r.id, r.plan, r.amount as expected_amount, r.status as invoice_status,
      count(*) as paid_count, sum(t.amount) as received_amount,
      bool_and(t.currency = 'IDR' and t.kos_id = r.kos_id and t.paid_at >= v_from and t.paid_at < v_until and t.paid_at <= now()) as eligible
    from candidates c
    join public.plan_requests r on r.id=c.invoice_id
    join public.pay_transactions t on t.invoice_id=r.id and t.status='paid'
    group by r.id, r.plan, r.amount, r.status
  ), checked as (
    select *, coalesce(paid_count=1 and eligible and invoice_status='disetujui'
      and expected_amount>0 and received_amount=expected_amount,false) as accepted
    from paid
  ), breakdown as (
    select c.plan, coalesce(p.name, c.plan) as name, count(*) as invoices, sum(c.received_amount) as amount
    from checked c left join public.plans p on p.key=c.plan where c.accepted group by c.plan,p.name
  ), open_invoices as (
    select count(*) as count, coalesce(sum(amount),0) as amount,
      count(*) filter (where due_at <= now()) as overdue_count,
      coalesce(sum(amount) filter (where due_at <= now()),0) as overdue_amount
    from public.plan_requests where status='menunggu'
  )
  select jsonb_build_object(
    'period_days',v_days, 'date_from',v_today-(v_days-1), 'date_through',v_today, 'as_of',now(),
    'paid_amount',coalesce((select sum(received_amount) from checked where accepted),0),
    'paid_count',(select count(*) from checked where accepted),
    'review_count',(select count(*) from checked where not accepted),
    'pending',(select to_jsonb(o) from open_invoices o),
    'by_plan',coalesce((select jsonb_agg(to_jsonb(b) order by b.amount desc,b.plan) from breakdown b),'[]'::jsonb)
  ) into v_result;
  return v_result;
end $$;
revoke all on function public.admin_revenue_summary(integer) from public, anon;
grant execute on function public.admin_revenue_summary(integer) to authenticated;
