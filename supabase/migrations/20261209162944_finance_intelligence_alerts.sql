-- Only opt-in inbox indicators; no external delivery or financial side effects.
create table prasara_private.finance_intelligence_alert_profiles(
  kos_id uuid not null references public.kos(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  branch_id uuid references public.branches(id) on delete cascade,
  enabled boolean not null default false,
  margin_pp numeric not null check (margin_pp between .01 and 100),
  opex_pp numeric not null check (opex_pp between .01 and 100),
  revenue_pct numeric not null check (revenue_pct between .01 and 100),
  last_checked_week date,
  unique nulls not distinct (kos_id,user_id,branch_id)
);
alter table prasara_private.finance_intelligence_alert_profiles enable row level security;
revoke all on prasara_private.finance_intelligence_alert_profiles from public,anon,authenticated;
create index finance_intelligence_alert_profiles_pending on
 prasara_private.finance_intelligence_alert_profiles(last_checked_week,kos_id,branch_id) where enabled;

create function public.finance_intelligence_alert_state(p_kos uuid,p_branch uuid default null,p_settings jsonb default null)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare b uuid; d date:=(now() at time zone 'Asia/Jakarta')::date;
 a prasara_private.finance_intelligence_alert_profiles; scheduled boolean:=false;
begin
 b:=prasara_private.finance_scope(p_kos,d,d,p_branch);
 if to_regclass('cron.job') is not null then
   execute 'select exists(select 1 from cron.job where jobname=$1 and active)'
     into scheduled using 'prasara-finance-intelligence-alerts';
 end if;
 if p_settings is not null then
   if not public.plan_has(p_kos,'laporan_lanjutan') or not prasara_private.finance_insight_pic_ok(p_kos,auth.uid(),b) then
      raise exception 'Notifikasi indikator belum tersedia pada akses ini' using errcode='42501'; end if;
   if jsonb_typeof(p_settings->'enabled') is distinct from 'boolean'
      or jsonb_typeof(p_settings->'marginDeclinePp') is distinct from 'number'
      or jsonb_typeof(p_settings->'opexShareIncreasePp') is distinct from 'number'
      or jsonb_typeof(p_settings->'revenueDeclinePct') is distinct from 'number' then
      raise exception 'Pengaturan angka notifikasi tidak lengkap' using errcode='22023'; end if;
   if (p_settings->>'enabled')::boolean and not scheduled then
      raise exception 'Jadwal notifikasi belum tersedia' using errcode='22023'; end if;
   insert into prasara_private.finance_intelligence_alert_profiles as s
     (kos_id,user_id,branch_id,enabled,margin_pp,opex_pp,revenue_pct)
   values (p_kos,auth.uid(),b,(p_settings->>'enabled')::boolean,
     (p_settings->>'marginDeclinePp')::numeric,(p_settings->>'opexShareIncreasePp')::numeric,(p_settings->>'revenueDeclinePct')::numeric)
   on conflict(kos_id,user_id,branch_id) do update set
      enabled=excluded.enabled,margin_pp=excluded.margin_pp,opex_pp=excluded.opex_pp,revenue_pct=excluded.revenue_pct,
      last_checked_week=case when (s.enabled,s.margin_pp,s.opex_pp,s.revenue_pct)
        is distinct from (excluded.enabled,excluded.margin_pp,excluded.opex_pp,excluded.revenue_pct) then null else s.last_checked_week end;
 end if;
 select * into a from prasara_private.finance_intelligence_alert_profiles x
 where x.kos_id=p_kos and x.user_id=auth.uid() and x.branch_id is not distinct from b;
 return jsonb_build_object('enabled',coalesce(a.enabled,false),'scheduler_available',scheduled,
   'available',coalesce(public.plan_has(p_kos,'laporan_lanjutan'),false) and prasara_private.finance_insight_pic_ok(p_kos,auth.uid(),b),
   'last_checked_week',a.last_checked_week,'marginDeclinePp',a.margin_pp,'opexShareIncreasePp',a.opex_pp,'revenueDeclinePct',a.revenue_pct);
end $$;
revoke all on function public.finance_intelligence_alert_state(uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.finance_intelligence_alert_state(uuid,uuid,jsonb) to authenticated;

-- In a fixed 7-day window only; balances with missing scope are null in finance_period.
-- This helper only applies thresholds to the single accounting source, never infers savings or causes.
create function prasara_private.finance_intelligence_signal_codes(a jsonb,b jsonb,pm numeric,po numeric,pr numeric)
returns text[] language sql immutable set search_path=pg_catalog as $$
 select array_remove(array[
   case when (a#>>'{coverage,no_cost_sales}')::numeric>0 then 'hpp' end,
   case when (a->>'revenue')::numeric>0 and (b->>'revenue')::numeric>0
     and (a#>>'{coverage,no_cost_sales}')::numeric=0 and (b#>>'{coverage,no_cost_sales}')::numeric=0
     and 100*((a->>'gross_profit')::numeric/nullif((a->>'revenue')::numeric,0)
         -(b->>'gross_profit')::numeric/nullif((b->>'revenue')::numeric,0))<=-pm then 'margin' end,
   case when (a->>'revenue')::numeric>0 and (b->>'revenue')::numeric>0
     and 100*((a->>'operating_expense')::numeric/nullif((a->>'revenue')::numeric,0)
         -(b->>'operating_expense')::numeric/nullif((b->>'revenue')::numeric,0))>=po then 'opex' end,
   case when (a->>'revenue')::numeric is not null and (b->>'revenue')::numeric>0
     and 100*((b->>'revenue')::numeric-(a->>'revenue')::numeric)/nullif((b->>'revenue')::numeric,0)>=pr then 'pendapatan' end
 ],null);
$$;
revoke all on function prasara_private.finance_intelligence_signal_codes(jsonb,jsonb,numeric,numeric,numeric) from public,anon,authenticated;

create function prasara_private.finance_intelligence_alert_run()
returns integer language plpgsql security definer set search_path=pg_catalog,public as $$
declare
 week_start date:=date_trunc('week',(now() at time zone 'Asia/Jakarta'))::date-7;
 x record; current_book jsonb; prior_book jsonb; hit text; total int:=0; added int;
begin
 for x in
   select a.* from prasara_private.finance_intelligence_alert_profiles a
   join public.kos k on k.id=a.kos_id
   left join public.notif_prefs p on p.user_id=a.user_id and p.kos_id=a.kos_id
   where a.enabled and (a.last_checked_week is null or a.last_checked_week<week_start)
     and k.closed_at is null and k.suspended_at is null and coalesce(k.setup_status,'active')='active'
     and public.plan_has(a.kos_id,'laporan_lanjutan')
     and prasara_private.finance_insight_pic_ok(a.kos_id,a.user_id,a.branch_id)
     and coalesce((p.cats->'keuangan'->>'app')::boolean,true)
   order by a.last_checked_week nulls first,a.kos_id,a.user_id limit 40 for update of a skip locked
 loop
   current_book:=prasara_private.finance_period(x.kos_id,week_start,week_start+6,x.branch_id,false,false);
   prior_book:=prasara_private.finance_period(x.kos_id,week_start-7,week_start-1,x.branch_id,false,false);
   foreach hit in array prasara_private.finance_intelligence_signal_codes(current_book,prior_book,x.margin_pp,x.opex_pp,x.revenue_pct) loop
     insert into public.notif_items(user_id,kos_id,event_type,event_key,category,priority,title,body,module,source_type,link)
     values (x.user_id,x.kos_id,'FinanceIntelligenceWeekly',
       'FinanceIntelligenceWeekly:'||x.kos_id||':'||coalesce(x.branch_id::text,'business')||':'||week_start||':'||hit,'keuangan','normal',
       case hit when 'hpp' then 'Ada penjualan tanpa HPP' when 'margin' then 'Margin kotor mingguan turun'
         when 'opex' then 'Porsi biaya operasional mingguan naik' else 'Pendapatan mingguan turun' end,
       'Periksa bukti jurnal untuk '||to_char(week_start,'DD/MM/YYYY')||'–'||to_char(week_start+6,'DD/MM/YYYY')||'. Tidak ada transaksi yang diubah.',
       'PRASARA Finance','finance_intelligence','/finance?m=intelligence&intelligence=alerts')
     on conflict(user_id,event_key) do nothing;
     get diagnostics added=row_count; total:=total+added;
   end loop;
   update prasara_private.finance_intelligence_alert_profiles a set last_checked_week=week_start
   where a.kos_id=x.kos_id and a.user_id=x.user_id and a.branch_id is not distinct from x.branch_id;
 end loop;
 return total;
end $$;
revoke all on function prasara_private.finance_intelligence_alert_run() from public,anon,authenticated;
do $$ begin
 if to_regprocedure('cron.schedule(text,text,text)') is not null then
   perform cron.schedule('prasara-finance-intelligence-alerts','25 * * * *','select prasara_private.finance_intelligence_alert_run()');
 end if;
end $$;
