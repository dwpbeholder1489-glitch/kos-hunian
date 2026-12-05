-- Per-baris: harga grosir satu kemasan berlaku bila jumlah mencapai isi kemasan itu.
-- Hanya Kasir baru mengirim auto_wholesale. Klien lama tetap memakai aturan sebelumnya.
create function public.cashier_quantity_price(
  p_kos uuid, p_contact uuid, p_unit public.product_units, p_tier text, p_qty numeric, p_auto_wholesale boolean
) returns numeric language plpgsql stable set search_path = public as $$
declare
  v_price numeric := price_resolve(p_kos, p_contact, p_unit.product_id, p_unit.name, p_tier, p_unit.price_retail, p_unit.price_wholesale);
  v_wholesale numeric;
begin
  v_price := least(v_price, price_break(p_unit.product_id, p_unit.name, p_tier, p_qty));
  if p_auto_wholesale is not true or p_tier <> 'ecer' or coalesce(p_qty, 0) <= 0 or v_price <= 0 then return v_price; end if;

  if p_contact is not null and exists (
    select 1 from contacts c join price_list_items i on i.list_id = c.price_list_id
    where c.id = p_contact and c.kos_id = p_kos and i.product_id = p_unit.product_id and i.unit = p_unit.name
      and price_list_live(c.price_list_id, p_kos)
  ) then return v_price; end if;

  select min(coalesce(o.price_wholesale, u.price_wholesale) * p_unit.qty / u.qty)
    into v_wholesale
  from product_units u
  left join outlet_prices o on o.branch_id = stock_loc(p_kos) and o.product_id = u.product_id and o.unit = u.name
  where u.kos_id = p_kos and u.product_id = p_unit.product_id
    and u.qty > 1 and u.qty <= round(p_qty * p_unit.qty, 3)
    and coalesce(o.price_wholesale, u.price_wholesale) > 0;

  -- Round the line to whole Rupiah before dividing back to a unit price for the sale engine.
  -- This preserves the package total even when one package price is indivisible by its contents.
  if v_wholesale < v_price and round(v_wholesale * p_qty) > 0 then
    return least(v_price, round(v_wholesale * p_qty) / p_qty);
  end if;
  return v_price;
end $$;
revoke execute on function public.cashier_quantity_price(uuid, uuid, public.product_units, text, numeric, boolean) from public, anon, authenticated;

do $$
declare sig regprocedure; old_fragment text; new_fragment text; body text;
begin
  for sig, old_fragment, new_fragment in values
    ('public.kasir_catalog(uuid)'::regprocedure,
      $fragment$    'breaks', $fragment$,
      $fragment$    'auto_wholesale', true,
    'breaks', $fragment$),
    ('public.sale_create(uuid,uuid,text,jsonb,numeric,text,numeric,uuid,date,text,jsonb)'::regprocedure,
      $fragment$    v_price := coalesce((l->>'price')::numeric, price_resolve(p_kos, p_contact, p.id, u.name, p_tier, u.price_retail, u.price_wholesale));
    if (l->>'price') is null then v_price := least(v_price, coalesce(price_break(p.id, u.name, p_tier, v_qty), v_price)); end if;$fragment$,
      $fragment$    v_price := coalesce((l->>'price')::numeric, cashier_quantity_price(p_kos, p_contact, u, p_tier, v_qty, l->'auto_wholesale' = 'true'::jsonb));$fragment$),
    ('public.promo_preview(uuid,text,jsonb,uuid)'::regprocedure,
      $fragment$    v_price := coalesce((l->>'price')::numeric, price_resolve(p_kos, p_contact, u.product_id, u.name, p_tier, u.price_retail, u.price_wholesale));
    if (l->>'price') is null then v_price := least(v_price, coalesce(price_break(u.product_id, u.name, p_tier, (l->>'qty')::numeric), v_price)); end if;$fragment$,
      $fragment$    v_price := coalesce((l->>'price')::numeric, cashier_quantity_price(p_kos, p_contact, u, p_tier, (l->>'qty')::numeric, l->'auto_wholesale' = 'true'::jsonb));$fragment$),
    ('public.pos_offline_submit(uuid,jsonb)'::regprocedure,
      $fragment$        v_official := price_resolve(p_kos, v_contact, p.id, u.name, v_tier, u.price_retail, u.price_wholesale);
        v_official := least(v_official, coalesce(price_break(p.id, u.name, v_tier, (l->>'qty')::numeric), v_official));$fragment$,
      $fragment$        v_official := cashier_quantity_price(p_kos, v_contact, u, v_tier, (l->>'qty')::numeric, l->'auto_wholesale' = 'true'::jsonb);$fragment$)
  loop
    body := pg_get_functiondef(sig);
    if strpos(body, old_fragment) = 0 then raise exception 'Cashier price patch anchor missing: %', sig; end if;
    execute replace(body, old_fragment, new_fragment);
  end loop;
end $$;
