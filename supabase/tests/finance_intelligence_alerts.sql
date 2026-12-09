begin;
create or replace function prasara_private.finance_period(k uuid,f date,t date,b uuid,advanced boolean,c boolean)
returns jsonb language sql stable as $$
 select case when f=date_trunc('week',(now() at time zone 'Asia/Jakarta'))::date-7
   then '{"revenue":800,"gross_profit":240,"operating_expense":190,"coverage":{"no_cost_sales":0}}'
   else '{"revenue":1000,"gross_profit":400,"operating_expense":200,"coverage":{"no_cost_sales":0}}' end::jsonb
$$;
do $$
declare k uuid:='f8face00-0000-0000-0000-000000000010'; who uuid:='f8face00-0000-0000-0000-000000000001';
 a jsonb; j integer; res text[];
begin
 select prasara_private.finance_intelligence_signal_codes(
  '{"revenue":800,"gross_profit":210,"operating_expense":190,"coverage":{"no_cost_sales":1}}',
  '{"revenue":1000,"gross_profit":400,"operating_expense":200,"coverage":{"no_cost_sales":0}}',2,2,10) into res;
 if res is distinct from array['hpp','opex','pendapatan'] then raise exception 'Wrong HPP/scope signal logic: %',res; end if;
 if prasara_private.finance_intelligence_signal_codes('{}','{}',2,2,10) is distinct from '{}'::text[]
 then raise exception 'Missing data generated a signal'; end if;
 perform set_config('request.jwt.claim.sub',who::text,true);
 a:=public.finance_intelligence_alert_state(k);
 if not (a->>'scheduler_available')::boolean or (a->>'enabled')::boolean then raise exception 'Required opt-in incorrect: %',a; end if;
 a:=public.finance_intelligence_alert_state(k,null,'{"enabled":true,"marginDeclinePp":2,"opexShareIncreasePp":2,"revenueDeclinePct":10}');
 if not (a->>'enabled')::boolean then raise exception 'Opt-in not saved'; end if;
 insert into public.notif_prefs values(who,k,'{"keuangan":{"app":false}}');
 j:=prasara_private.finance_intelligence_alert_run(); if j<>0 then raise exception 'Ignored inbox opt-out'; end if;
 delete from public.notif_prefs where user_id=who and kos_id=k;
 j:=prasara_private.finance_intelligence_alert_run(); if j<>3 then raise exception 'Expected three valid notices, got %',j; end if;
 j:=prasara_private.finance_intelligence_alert_run(); if j<>0 then raise exception 'Replayed notifications'; end if;
 begin
  perform public.finance_intelligence_alert_state('f8face00-0000-0000-0000-000000000099');
  raise exception 'Foreign tenant read unexpectedly succeeded';
 exception when insufficient_privilege then null; end;
 if has_function_privilege('authenticated','prasara_private.finance_intelligence_alert_run()','EXECUTE')
 or has_function_privilege('anon','public.finance_intelligence_alert_state(uuid,uuid,jsonb)','EXECUTE')
 then raise exception 'Cron or anonymous grants not safe'; end if;
end $$;
rollback;
