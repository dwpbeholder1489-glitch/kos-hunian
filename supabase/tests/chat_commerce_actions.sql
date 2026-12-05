\set ON_ERROR_STOP on
begin;
insert into auth.users(id,email) values ('bc130000-0000-4000-8000-000000000001','chat-commerce@example.test'),('bc130000-0000-4000-8000-000000000009','chat-commerce-lain@example.test');
insert into kos(id,name,owner_id,plan,paid_until,setup_status,business_type)
values ('bc130000-0000-4000-8000-000000000002','Toko Commerce Uji','bc130000-0000-4000-8000-000000000001','pro',current_date+30,'active','retail');
insert into kos_members(kos_id,user_id,role)
values ('bc130000-0000-4000-8000-000000000002','bc130000-0000-4000-8000-000000000001','pemilik');
insert into business_modules(kos_id,module_code,active)
select 'bc130000-0000-4000-8000-000000000002', code,true from unnest(array['u_halaman','u_crm','u_penawaran']) code
on conflict (kos_id,module_code) do update set active=true;
insert into public_pages(kos_id,slug,enabled,catalog_mode,show_prices)
values ('bc130000-0000-4000-8000-000000000002','chat-commerce-uji',true,'semua',true);

do $$
<<uji>>
declare
  k constant uuid := 'bc130000-0000-4000-8000-000000000002';
  owner constant text := 'bc130000-0000-4000-8000-000000000001';
  contact_id uuid; conversation_id uuid; product_id uuid;
  recipient text := repeat('a',64);
  quote_id uuid := gen_random_uuid(); message_id uuid := gen_random_uuid();
  order_id uuid := gen_random_uuid();
  l jsonb; res jsonb; scan jsonb; line_id uuid;
begin
  perform set_config('request.jwt.claim.sub',owner,true);
  product_id := product_save(k,null,'Produk Uji','pcs',10,0,
    '[{"name":"pcs","price_retail":1000},{"name":"box","content_qty":12,"content_unit":"pcs","price_retail":11000,"price_wholesale":9000}]',50,null);
  insert into contacts(kos_id,kind,name) values(k,'pelanggan','Pelanggan Uji') returning id into contact_id;
  insert into customer_conversations(kos_id,kind,channel,contact_id,customer_name,guest_hash,last_at,last_sender)
    values(k,'umum','toko',contact_id,'Pelanggan Uji',recipient,now(),'customer') returning id into conversation_id;

  res := cx_commerce_product(conversation_id,product_id);
  assert (res->>'stock')::numeric=50 and jsonb_array_length(res->'units')=2;
  assert (res->'units'->1->>'qty')::numeric=12 and (res->'units'->1->>'price')::numeric=9000;
  assert res->>'can_order'='true' and res->>'can_stock'='true';
  perform followup_list(k);
  assert exists(select from followup_states where kos_id=k and code='chat_belum_dibalas' and status='baru');

  l := jsonb_build_array(jsonb_build_object('product_id',product_id,'unit','box','qty',1,'price',1));
  res := cx_quote_from_room(conversation_id,quote_id,message_id,l);
  assert res->>'ok'='true';
  assert (cx_quote_from_room(conversation_id,quote_id,message_id,l)->>'duplicate')::boolean;
  assert (select status='penawaran' and portal_kind='penawaran' and portal_guest_hash=recipient and quote_revision is not null and total=9000 from so_orders where id=quote_id);
  assert (select count(*) from customer_messages where id=message_id and kind='penawaran')=1;
  assert exists(select from jsonb_array_elements(portal_shop_orders('chat-commerce-uji',recipient)) o
    where o->>'id'=quote_id::text and o->>'quote_revision' is not null);
  assert not exists(select from jsonb_array_elements(portal_shop_orders('chat-commerce-uji',repeat('b',64))) o
    where o->>'id'=quote_id::text);
  perform followup_list(k);
  assert exists(select from followup_states where kos_id=k and code='chat_belum_dibalas' and status='selesai');
  assert exists(select from followup_states where kos_id=k and code='chat_penawaran' and status='baru');

  res := cx_order_from_room(conversation_id,order_id,gen_random_uuid(),l);
  assert res->>'ok'='true';
  scan := followup_scan(k);
  assert exists(select from jsonb_array_elements(scan) f where f->>'code'='chat_pesanan'
    and f->'items' @> jsonb_build_array(jsonb_build_object('id',order_id)));
  update so_orders set prepared_at=now() where id=order_id;
  perform followup_list(k);
  assert not exists(select from jsonb_array_elements(followup_scan(k)) f where f->>'code'='chat_pesanan');

  update stock_levels set qty=1 where stock_levels.product_id=uji.product_id and kos_id=k;
  perform followup_list(k);
  assert exists(select from followup_states where kos_id=k and code='chat_stok_kurang' and status='baru');
  update stock_levels set qty=50 where stock_levels.product_id=uji.product_id and kos_id=k;
  perform followup_list(k);
  assert exists(select from followup_states where kos_id=k and code='chat_stok_kurang' and status='selesai');

  select id into line_id from so_lines where so_lines.order_id = uji.order_id;
  perform so_deliver(gen_random_uuid(),order_id,jsonb_build_object('method','kasbon','lines',jsonb_build_array(jsonb_build_object('line_id',line_id,'qty',1))));
  perform followup_list(k);
  assert exists(select from followup_states where kos_id=k and code='chat_pembayaran' and status='baru');
  perform debt_pay(gen_random_uuid(),k,contact_id,9000,'kas',current_date,'Pelunasan uji');
  perform followup_list(k);
  assert exists(select from followup_states where kos_id=k and code='chat_pembayaran' and status='selesai');

  perform set_config('request.jwt.claim.sub','bc130000-0000-4000-8000-000000000009',true);
  begin
    perform cx_commerce_product(conversation_id,product_id);
    raise exception 'Akses lintas toko diterima';
  exception when raise_exception then
    assert sqlerrm='Percakapan tidak ditemukan';
  end;
  assert not has_function_privilege('anon','cx_quote_from_room(uuid,uuid,uuid,jsonb)','execute');
end $$;
rollback;
\echo CHAT_COMMERCE_LULUS
