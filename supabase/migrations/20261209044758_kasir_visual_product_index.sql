-- PRASARA Visual: private business-scoped SigLIP2 embeddings (no image bytes).
-- Known model: Google SigLIP2 B/16 224px ONNX q8,
-- normalized 768-D image vector, matching the browser model/preprocessor contract.
create schema if not exists extensions;
create extension if not exists vector with schema extensions;
create schema if not exists prasara_private;

create table prasara_private.kasir_visual_catalog (
  kos_id uuid not null references public.kos(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  model text not null check (model = 'siglip2-base-p16-224-q8-v1'),
  source_token text not null check (source_token ~ '^[a-f0-9]{32}$'),
  embedding extensions.vector(768) not null,
  indexed_at timestamptz not null default statement_timestamp(),
  primary key (kos_id, product_id, model, source_token)
);
create table prasara_private.kasir_visual_corrections (
  id uuid primary key default gen_random_uuid(),
  kos_id uuid not null,
  product_id uuid not null,
  model text not null,
  source_token text not null,
  embedding extensions.vector(768) not null,
  confirmed_at timestamptz not null default statement_timestamp(),
  foreign key (kos_id, product_id, model, source_token)
    references prasara_private.kasir_visual_catalog(kos_id, product_id, model, source_token) on delete cascade
);
create index kasir_visual_catalog_product on prasara_private.kasir_visual_catalog(product_id);
create index kasir_visual_corrections_product on prasara_private.kasir_visual_corrections(kos_id, product_id, model, confirmed_at desc);
create index kasir_visual_catalog_hnsw on prasara_private.kasir_visual_catalog
  using hnsw (embedding extensions.vector_cosine_ops);
create index kasir_visual_corrections_hnsw on prasara_private.kasir_visual_corrections
  using hnsw (embedding extensions.vector_cosine_ops);
alter table prasara_private.kasir_visual_catalog enable row level security;
alter table prasara_private.kasir_visual_corrections enable row level security;
revoke all on table prasara_private.kasir_visual_catalog, prasara_private.kasir_visual_corrections from public, anon, authenticated, service_role;

-- Every valid product media link contributes one reference. Include the
-- current photo+catalog identity in every read, so a stale descriptor
-- is never searched even if a media update and an index upsert interleave.
create function prasara_private.kasir_visual_sources(p_kos uuid, p_product uuid default null)
returns table(product_id uuid, source_token text, thumb_path text, media_id uuid, page_cursor text)
language sql stable
set search_path = ''
as $$
  select p.id,
    md5(jsonb_build_array(
      p.id, p.name, p.brand_id, p.variant_group_id, p.variant_label, p.base_unit,
      m.id, m.path, m.thumb_path, extract(epoch from m.uploaded_at)
    )::text),
    m.thumb_path, m.id, p.id::text || '.' || m.id::text
  from public.products p
  join public.media_links l on l.kos_id = p.kos_id and l.entity = 'product' and l.entity_id = p.id
  join public.media m on m.id = l.media_id and m.kos_id = l.kos_id
  where p.kos_id = p_kos and p.active and (p_product is null or p.id = p_product)
    and m.uploaded_at is not null and m.deleted_at is null and m.purged_at is null
    and char_length(m.thumb_path) > 0;
$$;

create function prasara_private.kasir_visual_access(p_kos uuid, p_model text, p_area text)
returns void
language plpgsql stable set search_path = ''
as $$
begin
  if auth.uid() is null or p_kos is null or not coalesce(public.member_in(p_area, p_kos), false)
    or not exists (select 1 from public.kos k where k.id = p_kos and k.closed_at is null) then
    raise exception using errcode = '42501', message = 'Tidak punya akses pemindai visual di bisnis ini';
  end if;
  if p_model is distinct from 'siglip2-base-p16-224-q8-v1' then
    raise exception using errcode = '22023', message = 'Model pemindai visual tidak didukung';
  end if;
end;
$$;

create function prasara_private.kasir_visual_vector(p_vector real[])
returns extensions.vector(768)
language plpgsql immutable set search_path = ''
as $$
declare v_norm2 double precision;
begin
  if coalesce(array_ndims(p_vector), 0) <> 1 or cardinality(p_vector) <> 768
     or exists(select 1 from unnest(p_vector) x where x is null or abs(x) > 1.01 or x = 'NaN'::real) then
    raise exception using errcode = '22023', message = 'Vektor pemindai visual tidak valid';
  end if;
  select sum(x::double precision * x::double precision) into v_norm2 from unnest(p_vector) x;
  if v_norm2 < .80 or v_norm2 > 1.20 then
    raise exception using errcode = '22023', message = 'Vektor pemindai harus dinormalisasi';
  end if;
  return p_vector::extensions.vector(768);
end;
$$;

create function public.kasir_visual_status(p_kos uuid, p_model text)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform prasara_private.kasir_visual_access(p_kos, p_model, 'sell,stock');
  return (
    with active_products as (
      select count(*) as total from public.products p where p.kos_id = p_kos and p.active
    ), coverage as (
      select count(*) as total, count(r.product_id) as indexed,
        count(distinct s.product_id) as with_photos, count(distinct r.product_id) as indexed_products
      from prasara_private.kasir_visual_sources(p_kos) s
      left join prasara_private.kasir_visual_catalog r on r.kos_id = p_kos
        and r.product_id = s.product_id and r.model = p_model and r.source_token = s.source_token
    )
    select jsonb_build_object('total', c.total, 'indexed', c.indexed, 'pending', c.total - c.indexed,
      'missingPhotos', a.total - c.with_photos, 'activeProducts', a.total,
      'indexedProducts', c.indexed_products,
      'canIndex', coalesce(public.member_in('stock', p_kos), false))
    from active_products a cross join coverage c
  );
end;
$$;

create function public.kasir_visual_pending(p_kos uuid, p_model text, p_after text default null, p_limit integer default 20)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare v_limit integer := greatest(1, least(40, coalesce(p_limit, 20)));
begin
  perform prasara_private.kasir_visual_access(p_kos, p_model, 'stock');
  if p_after is not null and (char_length(p_after) <> 73 or p_after !~ '^[a-f0-9-]{36}\.[a-f0-9-]{36}$') then
    raise exception using errcode = '22023', message = 'Posisi antrean foto tidak valid';
  end if;
  return (
    with rows as materialized (
      select s.*
      from prasara_private.kasir_visual_sources(p_kos) s
      where (p_after is null or s.page_cursor collate "C" > p_after collate "C")
        and not exists (
          select 1 from prasara_private.kasir_visual_catalog i where i.kos_id = p_kos
            and i.product_id = s.product_id and i.model = p_model and i.source_token = s.source_token
        )
      order by s.page_cursor collate "C"
      limit v_limit + 1
    ), page as (
      select * from rows order by page_cursor collate "C" limit v_limit
    )
    select jsonb_build_object(
      'items', coalesce((select jsonb_agg(jsonb_build_object(
        'productId', p.product_id, 'sourceToken', p.source_token, 'thumbPath', p.thumb_path, 'mediaId', p.media_id
      ) order by p.page_cursor collate "C") from page p), '[]'::jsonb),
      'nextCursor', case when (select count(*) from rows) > v_limit
        then (select page_cursor from page order by page_cursor collate "C" desc limit 1) else null end
    )
  );
end;
$$;

create function public.kasir_visual_upsert(p_kos uuid, p_model text, p_product uuid, p_source text, p_vector real[])
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare v_source text; v_written integer; v_vector extensions.vector(768);
begin
  perform prasara_private.kasir_visual_access(p_kos, p_model, 'stock');
  if p_product is null or p_source is null or p_source !~ '^[a-f0-9]{32}$' then
    raise exception using errcode = '22023', message = 'Sumber foto produk tidak valid';
  end if;
  v_vector := prasara_private.kasir_visual_vector(p_vector);
  perform pg_advisory_xact_lock(hashtextextended('kasir-visual:' || p_kos::text, 0));
  select s.source_token into v_source from prasara_private.kasir_visual_sources(p_kos, p_product) s where s.source_token = p_source;
  if v_source is distinct from p_source then
    return jsonb_build_object('productId', p_product, 'stored', false, 'reason', 'stale_source');
  end if;
  delete from prasara_private.kasir_visual_catalog r where r.kos_id = p_kos and r.product_id = p_product
    and r.model = p_model and not exists (
      select 1 from prasara_private.kasir_visual_sources(p_kos, p_product) s where s.source_token = r.source_token
    );
  insert into prasara_private.kasir_visual_catalog(kos_id, product_id, model, source_token, embedding)
    values(p_kos, p_product, p_model, v_source, v_vector)
    on conflict (kos_id, product_id, model, source_token) do nothing;
  get diagnostics v_written = row_count;
  return jsonb_build_object('productId', p_product, 'stored', v_written = 1,
    'reason', case when v_written = 1 then null else 'already_indexed' end);
end;
$$;

create function public.kasir_visual_search(p_kos uuid, p_model text, p_vector real[], p_limit integer default 6)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare v_vector extensions.vector(768); v_limit integer := greatest(1, least(12, coalesce(p_limit, 6)));
begin
  perform prasara_private.kasir_visual_access(p_kos, p_model, 'sell,stock');
  v_vector := prasara_private.kasir_visual_vector(p_vector);
  return (
    -- Exact ranking after tenant+revision filtering is deliberate: a global
    -- ANN candidate cap could starve a small business or hide a close rival.
    -- HNSW remains available for an optimized, benchmarked path at larger scale.
    with ready as materialized (
      select r.product_id, r.source_token, r.embedding operator(extensions.<=>) v_vector as distance
      from prasara_private.kasir_visual_sources(p_kos) s
      join prasara_private.kasir_visual_catalog r on r.kos_id = p_kos and r.product_id = s.product_id
        and r.model = p_model and r.source_token = s.source_token
    ), photos as (
      select r.product_id, min(r.distance) as distance from ready r group by r.product_id
    ), learned as (
      select c.product_id, min(c.embedding operator(extensions.<=>) v_vector) as distance
      from prasara_private.kasir_visual_corrections c
      join ready r on r.product_id = c.product_id and r.source_token = c.source_token
      where c.kos_id = p_kos and c.model = p_model
      group by c.product_id
    ), ranked as (
      select r.product_id, greatest(0.0, least(2.0, r.distance)) as photo_dist,
        case when l.distance is null then null else greatest(0.0, least(2.0, l.distance)) end as learned_dist,
        -- Helpful hints can improve rank by at most .035, not replace photo evidence.
        r.distance - least(.035, greatest(0.0, r.distance - coalesce(l.distance, r.distance))) as rank_dist
      from photos r left join learned l on l.product_id = r.product_id
      order by rank_dist, r.distance, r.product_id
      limit v_limit
    )
    select jsonb_build_object('matches', coalesce(jsonb_agg(jsonb_build_object(
      'productId', r.product_id, 'distance', r.photo_dist, 'learnedDistance', r.learned_dist, 'photoReady', true
    ) order by r.rank_dist, r.photo_dist, r.product_id), '[]'::jsonb)) from ranked r
  );
end;
$$;

create function public.kasir_visual_confirm(p_kos uuid, p_model text, p_product uuid, p_vector real[])
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare v_vector extensions.vector(768); v_source text; v_photo_distance double precision; v_now timestamptz := clock_timestamp();
begin
  perform prasara_private.kasir_visual_access(p_kos, p_model, 'sell');
  if p_product is null then
    raise exception using errcode = '22023', message = 'Produk konfirmasi tidak valid';
  end if;
  v_vector := prasara_private.kasir_visual_vector(p_vector);
  perform pg_advisory_xact_lock(hashtextextended('kasir-visual:' || p_kos::text, 0));
  select s.source_token, r.embedding operator(extensions.<=>) v_vector
    into v_source, v_photo_distance
    from prasara_private.kasir_visual_sources(p_kos, p_product) s
    join prasara_private.kasir_visual_catalog r on r.kos_id = p_kos and r.product_id = s.product_id
      and r.model = p_model and r.source_token = s.source_token
    order by r.embedding operator(extensions.<=>) v_vector, s.source_token
    limit 1 for key share of r;
  if v_source is null or v_photo_distance > .40 then
    return jsonb_build_object('productId', p_product, 'stored', false, 'reason', 'reference_not_confirmed');
  end if;
  if exists (
    select 1 from prasara_private.kasir_visual_corrections c
    where c.kos_id = p_kos and c.product_id = p_product and c.model = p_model and c.source_token = v_source
      and (c.confirmed_at > v_now - interval '8 seconds' or (c.embedding operator(extensions.<=>) v_vector) < .018)
  ) then
    return jsonb_build_object('productId', p_product, 'stored', false, 'reason', 'duplicate');
  end if;
  insert into prasara_private.kasir_visual_corrections(kos_id, product_id, model, source_token, embedding, confirmed_at)
    values(p_kos, p_product, p_model, v_source, v_vector, v_now);
  delete from prasara_private.kasir_visual_corrections c
  where c.id in (
    select b.id from prasara_private.kasir_visual_corrections b
    where b.kos_id = p_kos and b.product_id = p_product and b.model = p_model
    order by b.confirmed_at desc,b.id offset 4
  ) or c.id in (
    select b.id from prasara_private.kasir_visual_corrections b
    where b.kos_id = p_kos
    order by b.confirmed_at desc,b.id offset 400
  );
  return jsonb_build_object('productId', p_product, 'stored', true);
end;
$$;

create function prasara_private.kasir_visual_product_changed()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if row(old.kos_id,old.name,old.active,old.base_unit,old.brand_id,old.variant_group_id,old.variant_label)
      is distinct from row(new.kos_id,new.name,new.active,new.base_unit,new.brand_id,new.variant_group_id,new.variant_label) then
    delete from prasara_private.kasir_visual_catalog r where r.kos_id = old.kos_id and r.product_id = old.id;
  end if;
  return new;
end;
$$;

create function prasara_private.kasir_visual_link_changed()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op <> 'INSERT' and old.entity = 'product' then
    delete from prasara_private.kasir_visual_catalog r where r.kos_id = old.kos_id and r.product_id = old.entity_id
      and not exists (select 1 from prasara_private.kasir_visual_sources(old.kos_id, old.entity_id) s where s.source_token = r.source_token);
  end if;
  if tg_op <> 'DELETE' and new.entity = 'product' then
    delete from prasara_private.kasir_visual_catalog r where r.kos_id = new.kos_id and r.product_id = new.entity_id
      and not exists (select 1 from prasara_private.kasir_visual_sources(new.kos_id, new.entity_id) s where s.source_token = r.source_token);
  end if;
  return null;
end;
$$;

create function prasara_private.kasir_visual_media_changed()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if row(old.kos_id,old.path,old.thumb_path,old.uploaded_at,old.deleted_at,old.purged_at)
      is distinct from row(new.kos_id,new.path,new.thumb_path,new.uploaded_at,new.deleted_at,new.purged_at) then
    delete from prasara_private.kasir_visual_catalog r using public.media_links l
    where l.media_id = old.id and l.entity = 'product' and l.kos_id = r.kos_id and l.entity_id = r.product_id
      and not exists (select 1 from prasara_private.kasir_visual_sources(r.kos_id, r.product_id) s where s.source_token = r.source_token);
  end if;
  return new;
end;
$$;

create trigger kasir_visual_product_changed after update of kos_id,name,active,base_unit,brand_id,variant_group_id,variant_label
  on public.products for each row execute function prasara_private.kasir_visual_product_changed();
create trigger kasir_visual_link_changed after insert or delete or update of kos_id,media_id,entity,entity_id,sort,created_at
  on public.media_links for each row execute function prasara_private.kasir_visual_link_changed();
create trigger kasir_visual_media_changed after update of kos_id,path,thumb_path,uploaded_at,deleted_at,purged_at
  on public.media for each row execute function prasara_private.kasir_visual_media_changed();

revoke all on function
  prasara_private.kasir_visual_sources(uuid,uuid), prasara_private.kasir_visual_access(uuid,text,text),
  prasara_private.kasir_visual_vector(real[]), prasara_private.kasir_visual_product_changed(),
  prasara_private.kasir_visual_link_changed(), prasara_private.kasir_visual_media_changed()
  from public, anon, authenticated, service_role;
revoke all on function
  public.kasir_visual_status(uuid,text), public.kasir_visual_pending(uuid,text,text,integer),
  public.kasir_visual_upsert(uuid,text,uuid,text,real[]), public.kasir_visual_search(uuid,text,real[],integer),
  public.kasir_visual_confirm(uuid,text,uuid,real[])
  from public, anon, authenticated, service_role;
grant execute on function
  public.kasir_visual_status(uuid,text), public.kasir_visual_pending(uuid,text,text,integer),
  public.kasir_visual_upsert(uuid,text,uuid,text,real[]), public.kasir_visual_search(uuid,text,real[],integer),
  public.kasir_visual_confirm(uuid,text,uuid,real[])
  to authenticated;
