-- Kasir › layar pindai: barcode yang belum terdaftar bisa langsung DITAMBAHKAN ke barang yang sudah ada
-- (permintaan pemilik 5 Des 2026). Menambah SATU barcode tambahan (product_barcodes) pada satuan tertentu tanpa
-- menghapus/menimpa barcode lain (unit_barcodes_set mengganti seluruh daftar — tidak cocok untuk Kasir).
-- Hak akses sama dengan Barang & stok (area stock). Kode yang sudah dipakai barang/satuan lain ditolak.
create or replace function public.barcode_link(p_product uuid, p_unit text, p_code text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare p products; v_code text := trim(coalesce(p_code, '')); v_main text; v_other text; v_n int;
begin
  select * into p from products where id = p_product;
  if p.id is null or not member_in('stock', p.kos_id) then
    raise exception 'Hanya pemilik atau karyawan dengan akses Barang & stok yang bisa menambah barcode';
  end if;
  if not coalesce(p.active, true) then raise exception 'Barang % sudah tidak aktif', p.name; end if;
  select barcode into v_main from product_units where product_id = p.id and name = p_unit;
  if not found then raise exception 'Satuan "%" tidak ada pada %', p_unit, p.name; end if;
  if length(v_code) < 3 or length(v_code) > 40 then raise exception 'Barcode harus 3–40 karakter'; end if;
  -- sudah terdaftar di barang & satuan ini → tidak ada yang diubah
  if lower(coalesce(v_main, '')) = lower(v_code)
     or exists (select 1 from product_barcodes where product_id = p.id and unit = p_unit and lower(code) = lower(v_code)) then
    return jsonb_build_object('product_id', p.id, 'unit', p_unit, 'code', v_code, 'added', false);
  end if;
  -- barcode_owner mengecualikan (barang, satuan) yang diberikan; jangan kirim NULL (not (x = null) = NULL → semua baris terlewat)
  v_other := barcode_owner(p.kos_id, v_code, '00000000-0000-0000-0000-000000000000'::uuid, '');
  if v_other is not null then raise exception 'Barcode % sudah dipakai %', v_code, v_other; end if;
  select count(*) into v_n from product_barcodes where product_id = p.id and unit = p_unit;
  if v_n >= 20 then raise exception 'Maksimal 20 barcode tambahan per satuan'; end if;
  insert into product_barcodes(kos_id, product_id, unit, code) values (p.kos_id, p.id, p_unit, v_code);
  return jsonb_build_object('product_id', p.id, 'unit', p_unit, 'code', v_code, 'added', true);
exception when unique_violation then
  raise exception 'Barcode % baru saja didaftarkan ke barang lain. Pindai ulang untuk melihatnya.', v_code;
end $$;
revoke execute on function public.barcode_link(uuid, text, text) from public, anon;
grant execute on function public.barcode_link(uuid, text, text) to authenticated;
