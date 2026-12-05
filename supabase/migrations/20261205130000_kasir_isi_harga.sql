-- Isi harga jual yang masih kosong langsung dari layar pindai Kasir (permintaan pemilik 5 Des 2026).
-- Hanya MENGISI harga eceran satuan yang masih 0; harga yang sudah ada tetap diubah lewat Barang & stok.
-- Riwayat harga tercatat otomatis oleh trigger product_units_price_history.
create or replace function public.unit_price_fill(p_product uuid, p_unit text, p_price numeric)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_kos uuid; v_type text; v_unit product_units; v_price numeric := round(p_price, 0);
begin
  select p.kos_id, k.business_type into v_kos, v_type from products p join kos k on k.id = p.kos_id where p.id = p_product;
  if v_kos is null or not member_in('stock', v_kos) then raise exception 'Tidak punya akses untuk mengisi harga barang ini'; end if;
  if v_type <> 'retail' then raise exception 'Isi harga dari Kasir hanya untuk bisnis Retail & Grosir'; end if;
  if v_price is null or v_price <= 0 then raise exception 'Isi harga jual lebih dari 0'; end if;
  if v_price > 999999999999 then raise exception 'Harga jual terlalu besar'; end if;
  select * into v_unit from product_units where product_id = p_product and name = p_unit for update;
  if v_unit.id is null then raise exception 'Satuan "%" tidak ditemukan pada barang ini', p_unit; end if;
  if v_unit.price_retail > 0 then
    raise exception 'Harga % sudah terisi (Rp %). Ubah harga lewat Barang & stok.', p_unit, to_char(v_unit.price_retail, 'FM999G999G999G999');
  end if;
  update product_units set price_retail = v_price where id = v_unit.id;
  return jsonb_build_object('product_id', p_product, 'unit', p_unit, 'price_retail', v_price);
end $$;
revoke execute on function public.unit_price_fill(uuid, text, numeric) from public, anon;
grant execute on function public.unit_price_fill(uuid, text, numeric) to authenticated;
