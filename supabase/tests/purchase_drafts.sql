begin;
insert into auth.users(id,email) values
 ('df751100-0000-4000-8000-000000000001','draft-owner@example.test'),
 ('df751100-0000-4000-8000-000000000002','draft-other@example.test');
insert into kos(id,name,owner_id,plan,paid_until,setup_status,business_type) values
 ('df751100-0000-4000-8000-000000000010','Toko Draf','df751100-0000-4000-8000-000000000001','bisnis',current_date+30,'active','retail');
insert into kos_members(kos_id,user_id,role) values
 ('df751100-0000-4000-8000-000000000010','df751100-0000-4000-8000-000000000001','pemilik');
insert into business_modules(kos_id,module_code,active) values
 ('df751100-0000-4000-8000-000000000010','r_belanja',true)
 on conflict (kos_id,module_code) do update set active=true;

do $$
declare
 k constant uuid := 'df751100-0000-4000-8000-000000000010';
 owner_id constant text := 'df751100-0000-4000-8000-000000000001';
 a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); c uuid:=gen_random_uuid();
 pr uuid; pl uuid; payload jsonb; result jsonb;
 initial_cash bigint; initial_journal bigint;
begin
 perform set_config('request.jwt.claim.sub',owner_id,true);
 pr:=product_save(k,null,'Barang Draf','pcs',0,0,'[{"name":"pcs","qty":1,"price_retail":2000}]',0,null);
 select count(*) into initial_cash from cash_entries where kos_id=k;
 select count(*) into initial_journal from acct_entries where kos_id=k;
 payload:=jsonb_build_object('date',current_date,'mode','pesan','method','tunai','lines',jsonb_build_array(
   jsonb_build_object('product_id',pr,'unit','pcs','qty',4,'price',1000)));
 assert purchase_draft_save(k,a,0,'{"resume":{"lines":[]}}')->>'revision'='1';
 assert purchase_draft_save(k,a,0,'{"resume":{"lines":[]}}')->>'revision'='1';
 assert purchase_draft_save(k,a,1,'{"resume":{"title":"Rencana toko","lines":[]}}')->>'revision'='2';
 perform purchase_draft_save(k,b,0,'{"resume":{"title":"Salinan","lines":[]}}');
 assert (select count(*)=2 from purchase_drafts where kos_id=k and closed_at is null);
 begin
   perform purchase_draft_save(k,a,1,'{"resume":{"title":"Versi lama","lines":[]}}');
   raise exception 'Revisi lama lolos';
 exception when raise_exception then if sqlerrm not like 'Draf diubah%' then raise; end if;
 end;
 perform purchase_draft_delete(k,b,1);
 begin
   perform purchase_draft_save(k,b,0,'{"resume":{"title":"Draf lama","lines":[]}}');
   raise exception 'Draf terhapus kembali';
 exception when raise_exception then if sqlerrm not like 'Draf sudah dihapus%' then raise; end if;
 end;
 perform set_config('request.jwt.claim.sub','df751100-0000-4000-8000-000000000002',true);
 begin
   perform purchase_draft_delete(k,a,2);
   raise exception 'Akses lintas tenant lolos';
 exception when raise_exception then if sqlerrm <> 'Akses pembelian ditolak' then raise; end if;
 end;
 perform set_config('request.jwt.claim.sub',owner_id,true);
 assert not exists(select 1 from purchases where kos_id=k);
 perform purchase_draft_finish(k,a,2,payload);
 assert purchase_draft_finish(k,a,2,payload)->>'duplicate'='true';
 assert (select status='dipesan' and total=0 and order_total=4000 from purchases where id=a);
 assert (select stock=0 from products where id=pr);
 assert not exists(select 1 from stock_moves where ref_id in (a,b));
 assert (select count(*)=initial_cash from cash_entries where kos_id=k);
 assert (select count(*)=initial_journal from acct_entries where kos_id=k);
 select id into pl from purchase_lines where purchase_id=a;
 perform purchase_receive_matched(a,gen_random_uuid(),jsonb_build_array(jsonb_build_object('line_id',pl,'unit','pcs','good',1)));
 assert (select stock=1 from products where id=pr);
 assert (select status='sebagian' and total=1000 from purchases where id=a);
 perform purchase_draft_save(k,c,0,'{"resume":{"lines":[]}}');
 perform purchase_draft_finish(k,c,1,payload || '{"mode":"terima"}');
 assert (select stock=5 from products where id=pr);
 assert (select status='selesai' and total=4000 from purchases where id=c);
 assert not has_function_privilege('anon','purchase_draft_finish(uuid,uuid,integer,jsonb)','execute');
end $$;
rollback;
