-- Run via the isolated PostgreSQL runner, which loads actual migration and finance_scope.
-- Fixture contract: 1000 revenue, operating profit 100 in June and 200 in July.
begin;
select set_config('request.jwt.claim.sub','f8face00-0000-0000-0000-000000000001',true);
do $$
declare k uuid:='f8face00-0000-0000-0000-000000000010'; pic uuid:='f8face00-0000-0000-0000-000000000002'; j jsonb; tid uuid;
 d date:=(now() at time zone 'Asia/Jakarta')::date;
begin
 j:=public.finance_insight_followup_create(k,null,'2026-06-01','2026-06-30','operating_margin','Pulihkan margin','Tinjau biaya','f8face00-0000-0000-0000-000000000002',d);
 tid:=(j->>'id')::uuid;
 if (j->>'baseline_value')::numeric<>10 or j->>'unit'<>'percent' then raise exception 'Wrong baseline: %',j; end if;
 begin perform public.finance_insight_followup_create(k,null,'2026-06-01','2026-06-30','operating_margin','Pulihkan margin','Sasaran lain',pic,d);
  raise exception 'Duplicate accepted'; exception when unique_violation then null; end;
 begin perform public.finance_insight_followup_create(k,null,'2026-05-01','2026-05-31','operating_margin','Margin nol','Tidak bisa dihitung',pic,d);
  raise exception 'Missing canonical baseline accepted'; exception when invalid_parameter_value then null; end;
 begin perform public.finance_insight_followup_create(k,null,'2026-08-01','2026-08-31','operating_margin','Modal belum ada','Tidak bisa dihitung',pic,d);
  raise exception 'Unverified cost coverage accepted'; exception when invalid_parameter_value then null; end;
 begin perform public.finance_insight_followup_update(k,tid,'selesai','Keliru','2026-06-02','2026-07-01');
  raise exception 'Overlapping comparison accepted'; exception when invalid_parameter_value then null; end;
 if prasara_private.finance_insight_due_notices()<>1 or prasara_private.finance_insight_due_notices()<>0 then
   raise exception 'Due alert missing or duplicated'; end if;
 delete from public.notif_items where source_id=tid;
 if prasara_private.finance_insight_due_notices()<>0 then raise exception 'Deleted alert reappeared'; end if;
 perform set_config('request.jwt.claim.sub',pic::text,true);
 j:=public.finance_insight_followup_update(k,tid,'selesai','Periksa proses','2026-07-01','2026-07-30');
 if (j->>'delta')::numeric<>10 or jsonb_array_length(j->'history')<>2 then raise exception 'Wrong comparison or history: %',j; end if;
 begin perform public.finance_insight_followup_get('f8face00-0000-0000-0000-000000000099',tid);
  raise exception 'Unauthorized tenant read'; exception when insufficient_privilege then null; end;
end $$;
rollback;
