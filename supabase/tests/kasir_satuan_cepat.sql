\set ON_ERROR_STOP on
begin;
insert into auth.users(id,email) values ('bc110000-0000-0000-0000-000000000001','kasir-satuan-uji@example.test');
insert into kos(id,name,owner_id,plan,paid_until,setup_status,business_type)
values ('bc110000-0000-0000-0000-000000000002','Toko satuan uji','bc110000-0000-0000-0000-000000000001','bisnis',current_date+20,'active','retail');
insert into kos_members(kos_id,user_id,role)
values ('bc110000-0000-0000-0000-000000000002','bc110000-0000-0000-0000-000000000001','pemilik');
set local role authenticated;
select set_config('request.jwt.claim.sub','bc110000-0000-0000-0000-000000000001',true);
select product_save('bc110000-0000-0000-0000-000000000002',null,'Beng-Beng Uji','Pcs',1000,0,
  '[{"name":"Pcs","price_retail":2000},{"name":"Box","content_qty":24,"content_unit":"Pcs","price_retail":40000,"price_wholesale":37000},{"name":"Dus","content_qty":48,"content_unit":"Pcs","price_retail":78000,"price_wholesale":70000}]',
  500,null) as product_id \gset
set local app.test_product to :'product_id';

do $$
declare
  business_id constant uuid := 'bc110000-0000-0000-0000-000000000002';
  product_id constant uuid := current_setting('app.test_product')::uuid;
  a jsonb := jsonb_build_object('product_id',product_id,'unit','Pcs','auto_wholesale',true);
  b jsonb;
  result jsonb;
begin
  if (kasir_catalog(business_id)->>'auto_wholesale')::boolean is not true then raise exception 'catalog flag absent'; end if;

  b := jsonb_build_array(a || '{"qty":23.999}');
  if (promo_preview(business_id,'ecer',b)->>'subtotal')::numeric is distinct from 47998 then raise exception 'early threshold'; end if;

  b := jsonb_build_array(a || '{"qty":24}');
  if (promo_preview(business_id,'ecer',b)->>'subtotal')::numeric is distinct from 37000 then raise exception 'package subtotal'; end if;
  if (promo_preview(business_id,'ecer',jsonb_build_array((a - 'auto_wholesale') || '{"qty":24}'))->>'subtotal')::numeric is distinct from 48000 then raise exception 'legacy client'; end if;
  if (promo_preview(business_id,'ecer',jsonb_build_array(a || '{"qty":24,"price":1600}'))->>'subtotal')::numeric is distinct from 38400 then raise exception 'manual price'; end if;
  if (promo_preview(business_id,'ecer',jsonb_build_array(a || '{"unit":"Box","qty":2}'))->>'subtotal')::numeric is distinct from 70000 then raise exception 'larger package'; end if;

  result := sale_create('bc110000-0000-0000-0000-000000000003',business_id,'ecer',b,0,'tunai',37000,null,null,null);
  if (result->>'total')::numeric is distinct from 37000 then raise exception 'checkout disagrees with preview: %', result; end if;
  if (select stock from products where id = product_id) is distinct from 476 then raise exception 'wrong stock conversion'; end if;

  b := jsonb_build_array(a || '{"qty":24,"price":1541.6666666666667}');
  result := pos_offline_submit(business_id, jsonb_build_object(
    'id','bc110000-0000-0000-0000-000000000004','client_at',now(),'device','satuan-uji','tier','ecer',
    'lines',b,'total',37000,'discount',0,'method','tunai','paid',37000
  ));
  if (select total from sales where id='bc110000-0000-0000-0000-000000000004') is distinct from 37000 then raise exception 'offline checkout: %', result; end if;
  if exists (select 1 from jsonb_array_elements(coalesce(result->'issues','[]')) issue where issue->>'code' = 'harga') then raise exception 'offline price mismatch: %', result; end if;
end $$;
rollback;
\echo PASS: catalog, fractional threshold, manual and legacy pricing, preview, sale and offline.
