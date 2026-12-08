begin;
insert into auth.users(id,email) values
 ('df751120-0000-4000-8000-000000000001','landed-cost-owner@example.test');
insert into kos(id,name,owner_id,plan,paid_until,setup_status,business_type) values
 ('df751120-0000-4000-8000-000000000010','Toko Modal Bersih','df751120-0000-4000-8000-000000000001','bisnis',current_date+30,'active','retail');
insert into kos_members(kos_id,user_id,role) values
 ('df751120-0000-4000-8000-000000000010','df751120-0000-4000-8000-000000000001','pemilik');
insert into business_modules(kos_id,module_code,active) values
 ('df751120-0000-4000-8000-000000000010','r_belanja',true)
 on conflict (kos_id,module_code) do update set active=true;

do $$
declare k constant uuid := 'df751120-0000-4000-8000-000000000010';
  tx uuid := gen_random_uuid(); product uuid; payload jsonb;
begin
  perform set_config('request.jwt.claim.sub','df751120-0000-4000-8000-000000000001',true);
  product := product_save(k,null,'Barang Alokasi','pcs',0,0,'[{"name":"pcs","qty":1,"price_retail":10000}]',0,null);
  perform purchase_draft_save(k,tx,0,'{"resume":{"lines":[]}}');
  payload := jsonb_build_object('date',current_date,'mode','terima','method','tunai','lines',jsonb_build_array(
    jsonb_build_object('product_id',product,'unit','pcs','qty',43,'price','8999.9767441860465116')));
  begin
    perform purchase_draft_finish_allocated(k,tx,1,payload,387000);
    raise exception 'Total salah tidak ditolak';
  exception when raise_exception then
    if sqlerrm not like 'Total setelah alokasi tidak cocok.%' then raise; end if;
  end;
  assert not exists(select 1 from purchases where id=tx);
  assert (select stock=0 from products where id=product);
  perform purchase_draft_finish_allocated(k,tx,1,payload,386999);
  assert (select total=386999 and status='selesai' from purchases where id=tx);
  assert (select qty_received=43 and line_total=386999 from purchase_lines where purchase_id=tx);
  assert (select stock=43 and cost=8999.98 from products where id=product);
  assert purchase_draft_finish_allocated(k,tx,1,payload,386999)->>'duplicate'='true';
  assert not has_function_privilege('anon','purchase_draft_finish_allocated(uuid,uuid,integer,jsonb,numeric)','execute');
end $$;
rollback;
