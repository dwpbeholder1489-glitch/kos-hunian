-- Bounded read-only history. Uses the same accounting period engine as Financial Overview.
create function public.finance_budget_forecast_history(
  p_kos uuid,p_before_month date,p_branch uuid default null,p_months integer default 24
) returns jsonb
language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare
 b uuid;
 d date:=(now() at time zone 'Asia/Jakarta')::date;
 first_month date;
 result jsonb;
begin
 if auth.uid() is null then raise exception 'Akses keuangan diperlukan' using errcode='42501'; end if;
 if p_before_month is null or not isfinite(p_before_month)
  or p_before_month<date '1900-02-01'
  or p_before_month>date_trunc('month',d::timestamp)::date
  or extract(day from p_before_month)<>1
  or p_months is null or p_months not between 3 and 24
 then raise exception 'Jendela historis tidak valid' using errcode='22023'; end if;
 -- Validate the actual tenant and locked location without widening the public report date limit.
 b:=prasara_private.finance_scope(p_kos,p_before_month-1,p_before_month-1,p_branch);
 if not coalesce(public.plan_has(p_kos,'laporan_lanjutan'),false) then return jsonb_build_object('advanced',false,'branch_id',b,'rows','[]'::jsonb); end if;
 first_month:=greatest(date '1900-01-01',(p_before_month-make_interval(months=>p_months))::date);
 with months as (
   select m::date as month,(m+interval '1 month - 1 day')::date as end_day
   from generate_series(first_month::timestamp,p_before_month::timestamp-interval '1 month',interval '1 month') m
 ), history as materialized (
   select m.month,prasara_private.finance_period(p_kos,m.month,m.end_day,b,true,false) x,
    exists(select 1 from public.acct_periods p where p.kos_id=p_kos and p.month=m.month and p.closed_at is not null) closed
   from months m
 )
 select jsonb_build_object('advanced',true,'source','posted_journal','branch_id',b,
  'before_month',p_before_month,'rows',coalesce(jsonb_agg(
   (h.x-ARRAY['balance_count','cash','assets','opening_assets','liabilities','equity','opening_equity',
    'current_assets','current_liabilities','investing_cash','financing_cash','cash_in','cash_out','working_capital'])
   ||jsonb_build_object('month',h.month,'closed',h.closed) order by h.month),'[]'::jsonb))
 into result from history h;
 return result;
end $$;
revoke all on function public.finance_budget_forecast_history(uuid,date,uuid,integer) from public,anon,authenticated;
grant execute on function public.finance_budget_forecast_history(uuid,date,uuid,integer) to authenticated;

