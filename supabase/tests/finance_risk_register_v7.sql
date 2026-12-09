-- Disposable database; roll back test risks and memberships.
begin;
insert into auth.users(id,email) values
 ('f7face00-0000-0000-0000-000000000001','risk-owner@example.test'),
 ('f7face00-0000-0000-0000-000000000002','risk-staff@example.test');
insert into public.kos(id,name,owner_id,plan,paid_until,setup_status,business_type) values
 ('f7face00-0000-0000-0000-000000000010','Risk Fixture','f7face00-0000-0000-0000-000000000001','pro',current_date+30,'active','retail');
insert into public.kos_members(kos_id,user_id,role) values
 ('f7face00-0000-0000-0000-000000000010','f7face00-0000-0000-0000-000000000001','pemilik'),
 ('f7face00-0000-0000-0000-000000000010','f7face00-0000-0000-0000-000000000002','pengelola') on conflict do nothing;
insert into public.branches(id,kos_id,name,kind) values
 ('f7face00-0000-0000-0000-000000000011','f7face00-0000-0000-0000-000000000010','Cabang A','cabang'),
 ('f7face00-0000-0000-0000-000000000012','f7face00-0000-0000-0000-000000000010','Cabang B','cabang');
insert into public.member_locations(kos_id,user_id,branch_id,locked) values
 ('f7face00-0000-0000-0000-000000000010','f7face00-0000-0000-0000-000000000002','f7face00-0000-0000-0000-000000000011',true)
 on conflict(kos_id,user_id) do update set branch_id=excluded.branch_id,locked=true;
set local role authenticated;
select set_config('request.jwt.claim.sub','f7face00-0000-0000-0000-000000000001',true),
 set_config('request.jwt.claims','{"sub":"f7face00-0000-0000-0000-000000000001","email":"risk-owner@example.test"}',true);
do $$
declare k uuid:='f7face00-0000-0000-0000-000000000010'; a uuid:='f7face00-0000-0000-0000-000000000011';
 b uuid:='f7face00-0000-0000-0000-000000000012'; j jsonb; id uuid;
 p jsonb:='{"title":"Risiko piutang","category":"keuangan","likelihood":4,"impact":5,"owner_user":"f7face00-0000-0000-0000-000000000002","effectiveness":"sebagian","followup_code":"piutang_jatuh_tempo"}';
begin
 j:=public.finance_risk_save(k,null,null,p); id:=(j->>'id')::uuid;
 if not coalesce(j @> '{"score":20,"effectiveness":"sebagian","followup_code":"piutang_jatuh_tempo"}',false)
   or jsonb_array_length(j->'log')<>2 then raise exception 'Risk persistence invalid: %',j; end if;
 j:=public.finance_risk_register(k);
 if j#>>'{risks,0,followup_href}'<>'/tindak-lanjut/piutang_jatuh_tempo' then raise exception 'Native link missing: %',j; end if;
 perform public.finance_risk_save(k,a,null,(p-'followup_code')||'{"title":"Risiko A"}');
 perform public.finance_risk_save(k,b,null,(p-'followup_code'-'owner_user')||'{"title":"Risiko B"}');
 j:=public.finance_risk_register(k,a);
 if jsonb_array_length(j->'risks')<>1 or j#>>'{risks,0,title}'<>'Risiko A' then raise exception 'Branch read mismatch: %',j; end if;
 j:=public.risk_review(k,id,2,4,'Periksa ulang');
 if (j->>'score')::int<>8 or jsonb_array_length(j->'log')<>3 then raise exception 'Review history invalid: %',j; end if;
 begin perform public.finance_risk_save(k,null,id,p||'{"followup_code":"https://external.invalid/test"}');
   raise exception 'Unexpected arbitrary link';
 exception when invalid_parameter_value then null; end;
 begin perform public.finance_risk_save(k,b,null,p-'followup_code'); raise exception 'Owner from another locked branch accepted';
 exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claim.sub','f7face00-0000-0000-0000-000000000002',true),
 set_config('request.jwt.claims','{"sub":"f7face00-0000-0000-0000-000000000002","email":"risk-staff@example.test"}',true);
do $$
declare k uuid:='f7face00-0000-0000-0000-000000000010'; j jsonb;
begin
 j:=public.risk_list(k);
 if jsonb_array_length(j->'risks')<>1 or j#>>'{risks,0,title}'<>'Risiko A' then raise exception 'Native route widened scope: %',j; end if;
 begin perform public.finance_risk_register(k,'f7face00-0000-0000-0000-000000000012');
   raise exception 'Unauthorized branch read allowed';
 exception when insufficient_privilege then null; end;
 begin perform public.finance_risk_register('f7face00-0000-0000-0000-000000000099');
   raise exception 'Foreign tenant read allowed';
 exception when insufficient_privilege then null; end;
end $$;
reset role;
rollback;
