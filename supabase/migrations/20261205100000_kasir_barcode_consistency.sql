-- UPC-A and zero-prefixed EAN-13 are interchangeable only with a valid check digit.
create or replace function public.product_barcode_key(p_code text)
returns text language plpgsql immutable strict set search_path = public as $$
declare
  code text := lower(trim(p_code));
  upc text;
  checksum integer;
begin
  if code ~ '^0[0-9]{12}$' then
    upc := right(code, 12);
    select sum(substr(upc, i, 1)::integer * case when i % 2 = 1 then 3 else 1 end)
      into checksum from generate_series(1, 12) as i;
    if checksum % 10 = 0 then return upc; end if;
  end if;
  return code;
end $$;
revoke execute on function public.product_barcode_key(text) from public, anon, authenticated;

create or replace function public.barcode_owner(p_kos uuid, p_code text, p_product uuid default null, p_unit text default null)
returns text language sql stable security definer set search_path = public as $$
  select coalesce(
    (select p.name || ' (' || pu.name || ')' from product_units pu join products p on p.id = pu.product_id
      where pu.kos_id = p_kos and product_barcode_key(pu.barcode) = product_barcode_key(p_code)
        and (pu.product_id, pu.name) is distinct from (p_product, p_unit) limit 1),
    (select p.name || ' (' || pb.unit || ')' from product_barcodes pb join products p on p.id = pb.product_id
      where pb.kos_id = p_kos and product_barcode_key(pb.code) = product_barcode_key(p_code)
        and (pb.product_id, pb.unit) is distinct from (p_product, p_unit) limit 1));
$$;
revoke execute on function public.barcode_owner(uuid, text, uuid, text) from public, anon, authenticated;

-- Serialize barcode assignments per business across Kasir, product editing and bulk barcode edits.
-- Existing ambiguous data is left intact so a deployment can complete and staff can correct the codes.
do $$
declare
  sig regprocedure;
  body text;
  anchor text;
  lock_sql text;
  old_match constant text := 'pu.barcode = v_code';
begin
  for sig, anchor, lock_sql in values
    ('public.product_save(uuid,uuid,text,text,numeric,numeric,jsonb,numeric,text,numeric)'::regprocedure,
      '  if (select business_type from kos where id = p_kos)',
      '  perform pg_advisory_xact_lock(hashtextextended(''product-barcode:'' || p_kos::text, 0));'),
    ('public.unit_barcodes_set(uuid,text,text[])'::regprocedure,
      '  select barcode into v_main from product_units',
      '  perform pg_advisory_xact_lock(hashtextextended(''product-barcode:'' || p.kos_id::text, 0));'),
    ('public.barcode_link(uuid,text,text)'::regprocedure,
      '  if not coalesce(p.active, true)',
      '  perform pg_advisory_xact_lock(hashtextextended(''product-barcode:'' || p.kos_id::text, 0));' || chr(10)
      || '  select * into p from products where id = p_product;'
      || chr(10) || '  if not found then raise exception ''Barang tidak ditemukan''; end if;')
  loop
    body := pg_get_functiondef(sig);
    if strpos(body, anchor) = 0 then raise exception 'Barcode patch anchor missing: %', sig; end if;
    body := replace(body, anchor, lock_sql || chr(10) || anchor);
    if sig = 'public.product_save(uuid,uuid,text,text,numeric,numeric,jsonb,numeric,text,numeric)'::regprocedure then
      if strpos(body, old_match) = 0 then raise exception 'Barcode comparison missing: %', sig; end if;
      body := replace(body, old_match, 'product_barcode_key(pu.barcode) = product_barcode_key(v_code)');
      body := replace(body, 'lower(pb.code) = lower(v_code)', 'product_barcode_key(pb.code) = product_barcode_key(v_code)');
      body := replace(body, 'lower(code) = lower(v_code)', 'product_barcode_key(code) = product_barcode_key(v_code)');
    elsif sig = 'public.barcode_link(uuid,text,text)'::regprocedure then
      body := replace(body, 'lower(coalesce(v_main, '''')) = lower(v_code)', 'product_barcode_key(v_main) = product_barcode_key(v_code)');
      body := replace(body, 'lower(code) = lower(v_code)', 'product_barcode_key(code) = product_barcode_key(v_code)');
    else
      body := replace(body, 'lower(c) = lower(coalesce(v_main, ''''))', 'product_barcode_key(c) = product_barcode_key(v_main)');
      body := replace(body, 'lower(code) = lower(c)', 'product_barcode_key(code) = product_barcode_key(c)');
    end if;
    execute body;
  end loop;
end $$;
