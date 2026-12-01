-- Restrict only new customer checkouts. Existing invoices and their payment links remain payable.
do $$
declare
  definition text := pg_get_functiondef('public.request_plan(uuid,text,integer,text,text)'::regprocedure);
  previous_check text := $rule$if p_months not in (1, 3, 6, 12) then raise exception 'Durasi tidak valid'; end if;$rule$;
begin
  if strpos(definition, previous_check) = 0 then
    raise exception 'request_plan duration check missing';
  end if;
  execute replace(definition, previous_check, $rule$if p_months is distinct from 1 and (
    p_months is distinct from 12 or p_plan <> 'pro' or
    not exists (select 1 from plan_terms where plan_key = p_plan and months = 12 and active)
  ) then raise exception 'Durasi tidak tersedia untuk paket ini'; end if;$rule$);
end $$;
