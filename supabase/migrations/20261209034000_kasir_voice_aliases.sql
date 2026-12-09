-- Corrections explicitly confirmed by cashiers. Keep only an aggregate, not the
-- recording, full command, sale/history, or actor information.
create schema if not exists prasara_private;
create table prasara_private.kasir_voice_aliases (
  kos_id uuid not null references public.kos(id) on delete cascade,
  alias text not null check (char_length(alias) between 2 and 80 and octet_length(alias) <= 200),
  product_id uuid not null references public.products(id) on delete cascade,
  unit text not null check (char_length(unit) between 1 and 20),
  hits integer not null default 1 check (hits between 1 and 50),
  confirmed_at timestamptz not null default now(),
  primary key (kos_id, alias, product_id, unit)
);
create index kasir_voice_aliases_product on prasara_private.kasir_voice_aliases (product_id);
alter table prasara_private.kasir_voice_aliases enable row level security;
revoke all on table prasara_private.kasir_voice_aliases from public, anon, authenticated, service_role;

create function public.kasir_voice_alias_list(p_kos uuid)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  if auth.uid() is null or p_kos is null or not coalesce(public.member_in('sell', p_kos), false) then
    raise exception using errcode = '42501', message = 'Tidak punya akses kasir di bisnis ini';
  end if;
  return (
    select coalesce(jsonb_agg(jsonb_build_object(
      'alias', a.alias, 'productId', a.product_id, 'unit', a.unit, 'count', a.hits
    ) order by a.hits desc, a.confirmed_at desc, a.alias, a.product_id, a.unit), '[]'::jsonb)
    from prasara_private.kasir_voice_aliases a
    join public.products p on p.id = a.product_id and p.kos_id = a.kos_id and p.active
    join public.product_units u on u.product_id = a.product_id and u.kos_id = a.kos_id and u.name = a.unit
    where a.kos_id = p_kos
  );
end;
$$;

create function public.kasir_voice_alias_confirm(p_kos uuid, p_alias text, p_product uuid, p_unit text)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_alias text;
  v_hits integer;
begin
  if auth.uid() is null or p_kos is null or not coalesce(public.member_in('sell', p_kos), false) then
    raise exception using errcode = '42501', message = 'Tidak punya akses kasir di bisnis ini';
  end if;
  if p_alias is null or octet_length(p_alias) > 200 or p_unit is null or char_length(p_unit) not between 1 and 20 then
    raise exception using errcode = '22023', message = 'Frasa atau satuan tidak valid';
  end if;
  v_alias := trim(regexp_replace(lower(p_alias), '[^[:alnum:]]+', ' ', 'g'));
  if char_length(v_alias) not between 2 and 80 or v_alias !~ '[[:alpha:]]' then
    raise exception using errcode = '22023', message = 'Frasa koreksi tidak valid';
  end if;

  -- Serialize corrections per business so concurrent inserts cannot exceed the cap.
  perform pg_advisory_xact_lock(hashtextextended('kasir-voice-alias:' || p_kos::text, 0));

  -- FOR KEY SHARE keeps both catalog records available through the write. Unit
  -- names are not foreign keys because product_save replaces unit rows on edit.
  -- Do not test base prices: valid selling prices may come from outlets or lists.
  perform 1 from public.products p
    join public.product_units u on u.product_id = p.id and u.kos_id = p.kos_id
    where p.id = p_product and p.kos_id = p_kos and p.active and u.name = p_unit
    for key share of p, u;
  if not found then
    raise exception using errcode = '22023', message = 'Barang atau satuan aktif tidak ditemukan';
  end if;

  -- Allow competing choices for the same phrase. A confirmation only increases
  -- that SKU/unit's rank, and repeated submissions in the same second count once.
  insert into prasara_private.kasir_voice_aliases as a (kos_id, alias, product_id, unit)
    values (p_kos, v_alias, p_product, p_unit)
  on conflict (kos_id, alias, product_id, unit) do update set
    hits = case when a.confirmed_at <= statement_timestamp() - interval '1 second'
           then least(50, a.hits + 1) else a.hits end,
    confirmed_at = greatest(a.confirmed_at, statement_timestamp())
  returning hits into v_hits;

  -- Keep the current correction and the best 599 other choices. Prune removed
  -- or deactivated units/products first so dormant choices cannot crowd out the list.
  delete from prasara_private.kasir_voice_aliases a
    where a.kos_id = p_kos and (a.alias, a.product_id, a.unit) in (
      select b.alias, b.product_id, b.unit from prasara_private.kasir_voice_aliases b
      left join public.products p on p.id = b.product_id and p.kos_id = b.kos_id and p.active
      left join public.product_units u on u.product_id = b.product_id and u.kos_id = b.kos_id and u.name = b.unit
      where b.kos_id = p_kos and (b.alias, b.product_id, b.unit) <> (v_alias, p_product, p_unit)
      order by (p.id is not null and u.id is not null) desc,
               b.hits desc, b.confirmed_at desc, b.alias, b.product_id, b.unit
      offset 599
    );

  return jsonb_build_object('alias', v_alias, 'productId', p_product, 'unit', p_unit, 'count', v_hits);
end;
$$;

revoke all on function public.kasir_voice_alias_list(uuid), public.kasir_voice_alias_confirm(uuid,text,uuid,text) from public, anon, authenticated, service_role;
grant execute on function public.kasir_voice_alias_list(uuid), public.kasir_voice_alias_confirm(uuid,text,uuid,text) to authenticated;
