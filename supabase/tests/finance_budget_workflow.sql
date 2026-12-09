-- Disposable database with migrations installed. All fixtures roll back.
begin;
insert into auth.users(id,email) values
 ('f6face00-0000-0000-0000-000000000001','budget-owner@example.test'),
 ('f6face00-0000-0000-0000-000000000002','budget-staff@example.test');
insert into public.kos(id,name,owner_id,plan,paid_until,setup_status,business_type) values
 ('f6face00-0000-0000-0000-000000000010','Budget Workflow Fixture','f6face00-0000-0000-0000-000000000001','pro',current_date+30,'active','retail');
insert into public.kos_members(kos_id,user_id,role) values
 ('f6face00-0000-0000-0000-000000000010','f6face00-0000-0000-0000-000000000001','pemilik'),
 ('f6face00-0000-0000-0000-000000000010','f6face00-0000-0000-0000-000000000002','pengelola') on conflict do nothing;
insert into public.branches(id,kos_id,name,kind) values
 ('f6face00-0000-0000-0000-000000000011','f6face00-0000-0000-0000-000000000010','Cabang Fixture','cabang');
insert into public.member_locations(kos_id,user_id,branch_id,locked) values
 ('f6face00-0000-0000-0000-000000000010','f6face00-0000-0000-0000-000000000002','f6face00-0000-0000-0000-000000000011',true)
 on conflict(kos_id,user_id) do update set locked=true,branch_id=excluded.branch_id;
insert into public.expense_categories(id,kos_id,name) values
 ('f6face00-0000-0000-0000-000000000020','f6face00-0000-0000-0000-000000000010','Biaya Fixture');
set local role authenticated;
select set_config('request.jwt.claim.sub','f6face00-0000-0000-0000-000000000001',true),
 set_config('request.jwt.claims','{"sub":"f6face00-0000-0000-0000-000000000001","email":"budget-owner@example.test"}',true);
do $$
declare k uuid:='f6face00-0000-0000-0000-000000000010'; c uuid:='f6face00-0000-0000-0000-000000000020'; m date:='2026-06-01'; j jsonb;
begin
  perform public.budget_save(k,m,c,100);
  perform public.budget_target_save(k,m,500,'Rencana awal');
  j:=public.finance_budget_workflow(k,m);
  if j->>'status'<>'draf' or jsonb_array_length(j->'versions')<>0 then raise exception 'Draf should create no approval snapshot'; end if;
  begin perform public.finance_budget_review_action(k,m,'setujui','Versi usang','2000-01-01');
    raise exception 'Stale approval was accepted';
  exception when serialization_failure then null; end;
  perform public.finance_budget_review_action(k,m,'setujui','Disetujui',(j->>'updated_at')::timestamptz);
  perform public.budget_save(k,m,c,200);
  j:=public.finance_budget_workflow(k,m);
  if not coalesce(j @> '{"status":"draf","revision":1,"versions":[{"status":"disetujui","revision":0,"expense_total":100,"revenue_target":500,"categories":[{"name":"Biaya Fixture","amount":100}]}]}'::jsonb,false)
  then raise exception 'Approved historical numbers were altered: %',j; end if;
  perform public.finance_budget_review_action(k,m,'ajukan','Minta tinjau',(j->>'updated_at')::timestamptz);
  j:=public.finance_budget_workflow(k,m);
  perform public.finance_budget_review_action(k,m,'tolak','Perbaiki nominal',(j->>'updated_at')::timestamptz);
  j:=public.finance_budget_workflow(k,m);
  if j->>'status'<>'ditolak' or jsonb_array_length(j->'versions')<>3 or
     j#>>'{versions,0,review_note}'<>'Perbaiki nominal' or (j#>>'{versions,0,expense_total}')::numeric<>200
     or (j#>>'{versions,2,expense_total}')::numeric<>100
   then raise exception 'Review timeline invalid: %',j; end if;
  begin perform public.finance_budget_workflow('f6face00-0000-0000-0000-000000000099',m);
    raise exception 'Foreign budget read was accepted';
  exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claim.sub','f6face00-0000-0000-0000-000000000002',true),
 set_config('request.jwt.claims','{"sub":"f6face00-0000-0000-0000-000000000002","email":"budget-staff@example.test"}',true);
do $$
declare k uuid:='f6face00-0000-0000-0000-000000000010'; m date:='2026-06-01'; c uuid:='f6face00-0000-0000-0000-000000000020';
begin
  begin perform public.finance_budget_workflow(k,m);raise exception 'Locked branch read business workflow';
  exception when insufficient_privilege then null; end;
  begin perform public.budget_save(k,m,c,300);raise exception 'Locked branch edited business budget';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
rollback;
