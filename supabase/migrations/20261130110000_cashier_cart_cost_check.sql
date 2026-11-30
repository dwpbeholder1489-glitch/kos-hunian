-- Pratinjau HPP memakai master pada server. Akses keuangan diperlukan agar harga modal
-- tidak dapat ditebak melalui perbandingan berulang dengan harga manual.
create function public.cashier_cart_cost_check(p_kos uuid,p_lines jsonb)
returns jsonb language plpgsql stable security definer set search_path=public as $$
begin
  if not coalesce(member_in('sell',p_kos),false) then raise exception 'Tidak punya akses kasir'; end if;
  if jsonb_typeof(p_lines) is distinct from 'array' or jsonb_array_length(p_lines)>500 then
    raise exception 'Daftar produk untuk pratinjau tidak valid';
  end if;
  if not coalesce(member_in('finance',p_kos),false) then return '{}'::jsonb; end if;
  return (select coalesce(jsonb_object_agg(x.key,jsonb_strip_nulls(jsonb_build_object(
    'below',x.price<c.amount*u.qty,'cost',round(c.amount*u.qty,2)
  ))),'{}')
    from jsonb_to_recordset(p_lines) x(key text,product_id uuid,unit text,price numeric)
    join products p on p.id=x.product_id and p.kos_id=p_kos and p.active
    join product_units u on u.product_id=p.id and u.kos_id=p_kos and u.name=x.unit
    cross join lateral (select case when p.is_kit then kit_cost(p.id) else p.cost end as amount) c
    where x.key is not null and x.price>=0 and c.amount>0);
end $$;
revoke all on function public.cashier_cart_cost_check(uuid,jsonb) from public,anon;
grant execute on function public.cashier_cart_cost_check(uuid,jsonb) to authenticated;
