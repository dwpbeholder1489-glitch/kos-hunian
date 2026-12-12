-- Kenali kemasan dari kamera (Kasir › Visual), permintaan pemilik 11 Des 2026.
-- Model gambar berjalan di HP; tiap FOTO PRODUK di katalog diubah sekali menjadi "sidik jari gambar" (vektor) lalu disimpan di sini
-- agar HP lain tidak menghitung ulang. Kamera kasir TIDAK menyimpan/mengunggah foto: hanya vektor foto katalog yang disimpan.
-- * Vektor = vektor ternormalisasi yang dikuantisasi ke int8 (−127..127), disimpan sebagai bytea (dim byte; 384 byte per foto).
-- * Satu baris per (foto, model). Foto diganti (uploaded_at berubah) → versi tidak cocok → dihitung ulang. Foto dihapus → ikut terhapus.
-- * Produk diambil dari media_links saat dibaca (satu foto bisa dipakai beberapa barang); foto dilepas dari barang = tidak dipakai lagi.
-- * Tanpa policy + revoke; hanya lewat RPC. Yang boleh membaca & mengisi: anggota area sell atau stock bisnis itu
--   (kasir menghitung vektor yang belum ada saat memakai Visual). Isian hanya berdampak ke bisnis itu sendiri.

create table if not exists public.product_visual_vectors (
  media_id uuid not null references public.media(id) on delete cascade,
  model text not null check (model ~ '^[a-z0-9._:-]{3,60}$'),
  kos_id uuid not null references public.kos(id) on delete cascade,
  version timestamptz not null,           -- = media.uploaded_at saat vektor dihitung
  vec bytea not null check (length(vec) between 64 and 1024),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  primary key (media_id, model)
);
create index if not exists product_visual_vectors_kos on public.product_visual_vectors(kos_id, model);

alter table public.product_visual_vectors enable row level security;
revoke all on public.product_visual_vectors from anon, authenticated;
drop trigger if exists zz_kos_open_guard on public.product_visual_vectors;
create trigger zz_kos_open_guard before insert or update or delete on public.product_visual_vectors
  for each row execute function public.kos_open_guard();

-- Foto produk aktif bisnis ini + vektornya (bila sudah ada untuk versi foto saat ini).
-- Hasil: {model, refs:[{media_id, version, path, full, products:[id], vec(base64|null)}], products, with_photo}
create or replace function public.visual_catalog(p_kos uuid, p_model text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_refs jsonb; v_products int; v_with int;
begin
  if not member_in('sell,stock', p_kos) then raise exception 'Tidak berwenang'; end if;
  if p_model is null or p_model !~ '^[a-z0-9._:-]{3,60}$' then raise exception 'Model tidak dikenal'; end if;
  select coalesce(jsonb_agg(jsonb_build_object(
           'media_id', r.media_id, 'version', r.uploaded_at, 'path', r.thumb_path, 'full', r.path,
           'products', r.products, 'vec', case when v.version = r.uploaded_at then encode(v.vec, 'base64') end)
         order by r.media_id), '[]'::jsonb)
    into v_refs
  from (
    select m.id as media_id, m.uploaded_at, m.thumb_path, m.path, jsonb_agg(distinct l.entity_id) as products
    from media_links l
    join media m on m.id = l.media_id and m.kos_id = p_kos
    join products p on p.id = l.entity_id and p.kos_id = p_kos and p.active
    where l.kos_id = p_kos and l.entity = 'product' and m.deleted_at is null and m.uploaded_at is not null
    group by m.id
  ) r
  left join product_visual_vectors v on v.media_id = r.media_id and v.model = p_model;
  select count(*), count(*) filter (where exists (
           select 1 from media_links l join media m on m.id = l.media_id
           where l.kos_id = p_kos and l.entity = 'product' and l.entity_id = p.id and m.deleted_at is null and m.uploaded_at is not null))
    into v_products, v_with
  from products p where p.kos_id = p_kos and p.active;
  return jsonb_build_object('model', p_model, 'refs', v_refs, 'products', v_products, 'with_photo', v_with);
end $$;
revoke all on function public.visual_catalog(uuid, text) from public, anon;
grant execute on function public.visual_catalog(uuid, text) to authenticated;

-- Simpan vektor foto katalog yang dihitung HP. p_items = [{media_id, version, vec(base64)}], maks. 40 per panggilan.
-- Ditolak bila foto bukan foto produk bisnis ini, versi foto sudah berubah, atau panjang vektor tidak sama dengan p_dim.
create or replace function public.visual_vector_save(p_kos uuid, p_model text, p_dim int, p_items jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare it jsonb; v_media uuid; v_version timestamptz; v_vec bytea; v_saved int := 0; v_skipped int := 0;
begin
  if not member_in('sell,stock', p_kos) then raise exception 'Tidak berwenang'; end if;
  if p_model is null or p_model !~ '^[a-z0-9._:-]{3,60}$' then raise exception 'Model tidak dikenal'; end if;
  if p_dim is null or p_dim not between 64 and 1024 then raise exception 'Ukuran vektor tidak valid'; end if;
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) > 40 then
    raise exception 'Isian vektor tidak valid (maks. 40 foto per kiriman)';
  end if;
  for it in select * from jsonb_array_elements(p_items) loop
    begin
      v_media := (it->>'media_id')::uuid;
      v_version := (it->>'version')::timestamptz;
      v_vec := decode(it->>'vec', 'base64');
    exception when others then
      v_skipped := v_skipped + 1; continue;
    end;
    if v_media is null or v_version is null or v_vec is null or length(v_vec) <> p_dim then
      v_skipped := v_skipped + 1; continue;
    end if;
    if not exists (
      select 1 from media m join media_links l on l.media_id = m.id and l.kos_id = p_kos and l.entity = 'product'
      where m.id = v_media and m.kos_id = p_kos and m.deleted_at is null and m.uploaded_at = v_version) then
      v_skipped := v_skipped + 1; continue;
    end if;
    insert into product_visual_vectors(media_id, model, kos_id, version, vec)
    values (v_media, p_model, p_kos, v_version, v_vec)
    on conflict (media_id, model) do update set version = excluded.version, vec = excluded.vec,
      created_by = auth.uid(), created_at = now();
    v_saved := v_saved + 1;
  end loop;
  return jsonb_build_object('saved', v_saved, 'skipped', v_skipped);
end $$;
revoke all on function public.visual_vector_save(uuid, text, int, jsonb) from public, anon;
grant execute on function public.visual_vector_save(uuid, text, int, jsonb) to authenticated;
