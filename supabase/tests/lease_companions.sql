-- Isolated regression test; runs transactionally with no production customer data.
begin;
insert into auth.users(id,email) values ('acac0000-0000-0000-0000-000000000001','shared@test.invalid'),('acac0000-0000-0000-0000-000000000002','other@test.invalid') on conflict do nothing;
insert into kos(id,name,owner_id,plan,paid_until,setup_status,business_type) values
 ('acac0000-0000-0000-0000-000000000010','Test Shared Lease','acac0000-0000-0000-0000-000000000001','pro',current_date+30,'active','properti'),
 ('acac0000-0000-0000-0000-000000000020','Other Test','acac0000-0000-0000-0000-000000000002','pro',current_date+30,'active','properti');
insert into kos_members(kos_id,user_id,role) values
 ('acac0000-0000-0000-0000-000000000010','acac0000-0000-0000-0000-000000000001','pemilik'),
 ('acac0000-0000-0000-0000-000000000020','acac0000-0000-0000-0000-000000000002','pemilik');
insert into rooms(id,kos_id,code,rent,status,capacity) values
 ('acac0000-0000-0000-0000-000000000101','acac0000-0000-0000-0000-000000000010','A1',500000,'tersedia',2),
 ('acac0000-0000-0000-0000-000000000102','acac0000-0000-0000-0000-000000000010','A2',500000,'tersedia',1),
 ('acac0000-0000-0000-0000-000000000103','acac0000-0000-0000-0000-000000000010','A3',500000,'tersedia',2);
insert into occupants(id,kos_id,name) values
 ('acac0000-0000-0000-0000-000000000201','acac0000-0000-0000-0000-000000000010','Utama'),
 ('acac0000-0000-0000-0000-000000000202','acac0000-0000-0000-0000-000000000010','Pendamping'),
 ('acac0000-0000-0000-0000-000000000203','acac0000-0000-0000-0000-000000000010','Ketiga'),
 ('acac0000-0000-0000-0000-000000000204','acac0000-0000-0000-0000-000000000020','Luar');
set local role authenticated;
select set_config('request.jwt.claim.sub','acac0000-0000-0000-0000-000000000001',true);
select set_config('request.jwt.claims','{"sub":"acac0000-0000-0000-0000-000000000001","email":"shared@test.invalid"}',true);
do $$
declare k uuid:='acac0000-0000-0000-0000-000000000010'; a uuid:='acac0000-0000-0000-0000-000000000201'; b uuid:='acac0000-0000-0000-0000-000000000202';
 c uuid:='acac0000-0000-0000-0000-000000000203'; foreign_id uuid:='acac0000-0000-0000-0000-000000000204';
 r1 uuid:='acac0000-0000-0000-0000-000000000101'; r2 uuid:='acac0000-0000-0000-0000-000000000102'; r3 uuid:='acac0000-0000-0000-0000-000000000103';
 nowdate date:=(now() at time zone 'Asia/Jakarta')::date; l uuid; l2 uuid; rel uuid; inv uuid; result jsonb; n int; bad boolean;
begin
 l:=start_lease(r1,a,nowdate-3,500000,nowdate-3,null);
 select id into inv from invoices where lease_id=l and kind='sewa' and status<>'batal' order by period_start limit 1;
 if inv is null then raise exception 'missing rent invoice'; end if;
 select count(*) into n from invoices where lease_id=l;
 rel:=lease_companion_add(l,b,null,null,nowdate-2);
 if rel<>lease_companion_add(l,b,null,null,nowdate-2) then raise exception 'retry not idempotent'; end if;
 if (select count(*) from invoices where lease_id=l)<>n or (select count(*) from leases where kos_id=k and status='aktif')<>1 then raise exception 'duplicate rent'; end if;
 bad:=false;begin perform lease_companion_add(l,foreign_id,null,null,nowdate); exception when others then bad:=true;end;
 if not bad then raise exception 'cross tenant companion accepted';end if;
 bad:=false;begin perform lease_companion_add(l,c,null,null,nowdate); exception when others then bad:=true;end;
 if not bad then raise exception 'capacity exceeded';end if;
 bad:=false;begin perform start_lease(r2,b,nowdate,500000,nowdate,null); exception when others then bad:=true;end;
 if not bad then raise exception 'companion created separate active lease';end if;
 bad:=false;begin perform invoice_share_set(inv,jsonb_build_array(jsonb_build_object('occupant_id',a,'amount',200000),jsonb_build_object('occupant_id',b,'amount',200000))); exception when others then bad:=true;end;
 if not bad then raise exception 'invalid share total';end if;
 perform invoice_share_set(inv,jsonb_build_array(jsonb_build_object('occupant_id',a,'amount',200000),jsonb_build_object('occupant_id',b,'amount',300000)));
 if (select sum(amount) from invoice_shares where invoice_id=inv)<>500000 then raise exception 'wrong share sum';end if;
 bad:=false;begin insert into payments(kos_id,invoice_id,amount,paid_at,method,status,payer_occupant_id) values(k,inv,200000,nowdate,'tunai','terverifikasi',foreign_id); exception when others then bad:=true;end;
 if not bad then raise exception 'foreign payer accepted';end if;
 insert into payments(kos_id,invoice_id,amount,paid_at,method,status,verified_at,payer_occupant_id) values(k,inv,200000,nowdate,'tunai','terverifikasi',now(),a);
 if (select outstanding from invoice_summary where id=inv)<>300000 then raise exception 'partial calculation failed';end if;
 insert into payments(kos_id,invoice_id,amount,paid_at,method,status,payer_occupant_id) values(k,inv,300000,nowdate,'transfer','menunggu',b);
 if (select outstanding from invoice_summary where id=inv)<>300000 then raise exception 'unverified counted';end if;
 update payments set status='terverifikasi',verified_at=now() where invoice_id=inv and payer_occupant_id=b;
 if (select outstanding from invoice_summary where id=inv)<>0 then raise exception 'split not paid';end if;
 bad:=false;begin perform lease_move_room(l,jsonb_build_object('room_id',r2,'date',nowdate)); exception when others then bad:=true;end;
 if not bad or (select status from leases where id=l)<>'aktif' then raise exception 'move with insufficient capacity not rolled back';end if;
 result:=lease_move_room(l,jsonb_build_object('room_id',r3,'date',nowdate)); l2:=(result->>'lease_id')::uuid;
 if not exists(select 1 from lease_companions where lease_id=l2 and occupant_id=b and left_on is null) then raise exception 'companion did not move';end if;
 if exists(select 1 from lease_companions where lease_id=l and left_on is null) then raise exception 'old relation not closed';end if;
 select id into rel from lease_companions where lease_id=l2 and occupant_id=b and left_on is null;
 perform lease_companion_leave(rel,nowdate);
 if (select status from leases where id=l2)<>'aktif' or (select status from rooms where id=r3)<>'terisi' then raise exception 'companion departure closed room';end if;
 perform lease_companion_add(l2,b,null,null,nowdate);
 perform end_lease(l2,nowdate,'test');
 if exists(select 1 from lease_companions where lease_id=l2 and left_on is null) then raise exception 'companion still active after lease closes';end if;
 if (select sum(amount) from payments where invoice_id=inv and status='terverifikasi')<>500000 then raise exception 'payment history lost';end if;
 perform invoice_share_clear(inv);
 if exists(select 1 from invoice_shares where invoice_id=inv) or (select count(*) from payments where invoice_id=inv and payer_occupant_id is not null)<>2 then raise exception 'clearing shares lost attribution'; end if;
 perform invoice_share_set(inv,jsonb_build_array(jsonb_build_object('occupant_id',a,'amount',200000),jsonb_build_object('occupant_id',b,'amount',300000)));
 raise notice 'SHARED_OCCUPANCY_OK';
end $$;
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub','acac0000-0000-0000-0000-000000000002',true);
select set_config('request.jwt.claims','{"sub":"acac0000-0000-0000-0000-000000000002"}',true);
do $$ declare bad boolean:=false; begin
 if exists(select 1 from lease_companions where kos_id='acac0000-0000-0000-0000-000000000010') or exists(select 1 from invoice_shares where kos_id='acac0000-0000-0000-0000-000000000010') then raise exception 'cross-workspace read'; end if;
 begin insert into lease_companions(kos_id,lease_id,occupant_id,joined_on) values('acac0000-0000-0000-0000-000000000010',gen_random_uuid(),'acac0000-0000-0000-0000-000000000204',current_date); exception when insufficient_privilege then bad:=true; end;
 if not bad then raise exception 'direct write was not denied';end if;
 raise notice 'SHARED_OCCUPANCY_RLS_OK';
end $$;
rollback;
