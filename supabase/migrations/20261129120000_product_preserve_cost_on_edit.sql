-- NULL pada pembaruan berarti pakai HPP yang berlaku saat barang dikunci.
-- Penerimaan yang terjadi selama formulir dibuka tetap menentukan HPP terkini.
do $$
declare
  definition text := pg_get_functiondef('public.product_save(uuid,uuid,text,text,numeric,numeric,jsonb,numeric,text,numeric)'::regprocedure);
  read_product text := 'select * into v_old from products where id = p_id and kos_id = p_kos;';
  update_cost text := 'cost = coalesce(p_cost, 0), min_stock';
begin
  if strpos(definition,read_product)=0 or strpos(definition,update_cost)=0 then
    raise exception 'Titik simpan perubahan produk tidak ditemukan';
  end if;
  definition := replace(definition,read_product,
    'select * into v_old from products where id = p_id and kos_id = p_kos for update;');
  execute replace(definition,update_cost,'cost = coalesce(p_cost, v_old.cost), min_stock');
end $$;
