alter table public.link_banner_settings add column apply_to_all boolean not null default false;

create table public.link_banner_contexts (
  like public.link_banner_settings including defaults including constraints,
  context text not null check (context in ('beranda','katalog','produk','booking','struk','nota','kuitansi','tagihan','surat-jalan','penawaran','kontrak','nota-kredit','faktur','bayar','lacak','portal')),
  primary key (kos_id, context),
  foreign key (kos_id) references public.kos(id) on delete cascade
);
alter table public.link_banner_contexts enable row level security;
revoke all on public.link_banner_contexts from public, anon, authenticated;
create trigger zz_kos_open_guard before insert or update or delete on public.link_banner_contexts
for each row execute function public.kos_open_guard();

create function public.link_banner_scope(p_kos uuid, p_context text) returns public.link_banner_settings
language sql stable security definer set search_path = public as $$
  select coalesce(
    (select row(s.kos_id,s.enabled,s.mode,s.category,s.color,s.title,s.description,s.custom_png,true)::link_banner_settings
     from link_banner_contexts s where s.kos_id=p_kos and s.context=p_context),
    (select s from link_banner_settings s where s.kos_id=p_kos)
  );
$$;
revoke all on function public.link_banner_scope(uuid,text) from public, anon, authenticated;

do $$
declare b text;
begin
  b := pg_get_functiondef('public.link_banner_snapshot(uuid,text,text,boolean)'::regprocedure);
  b := replace(b, 'select * into s from link_banner_settings where kos_id = k.id;', 's := link_banner_scope(k.id,p_context);');
  b := replace(b, '''enabled'', coalesce(s.enabled', '''customized'', coalesce(s.apply_to_all,false), ''enabled'', coalesce(s.enabled');
  if strpos(b,'link_banner_scope(k.id,p_context)')=0 or strpos(b,'''customized''')=0 then
    raise exception 'Definisi snapshot banner tidak cocok';
  end if;
  execute b;

  b := pg_get_functiondef('public.link_banner_document(text,text)'::regprocedure);
  b := replace(b, $old$when 'service' then 'lacak'$old$, $new$when 'service' then 'nota'$new$);
  b := replace(b, $old$when 'payment' then 'bayar'$old$, $new$when 'payment' then 'kuitansi'$new$);
  b := replace(b, $old$(link_banner_snapshot(k.id,t.context,null,false) - array['tagline','title','description','custom','itemTitle','itemDescription'])$old$,
    $new$(case when coalesce((snapshot.data->>'customized')::boolean,false) then snapshot.data - 'tagline'
      else snapshot.data - array['tagline','title','description','custom','itemTitle','itemDescription'] end)$new$);
  b := replace(b, $old$and k.setup_status='active'$old$,
    $new$and k.setup_status='active'
    cross join lateral (select link_banner_snapshot(k.id,t.context,null,false) as data) snapshot$new$);
  if strpos(b,'snapshot.data')=0 then raise exception 'Definisi banner dokumen tidak cocok'; end if;
  execute b;
end $$;

create function public.link_banner_save_context(p_kos uuid, p_context text, p_settings jsonb, p_png text, p_all boolean, p_remove boolean)
returns void language plpgsql security definer set search_path = public as $$
declare asset bytea; effective link_banner_settings;
begin
  if not member_in('settings',p_kos) then raise exception 'Akses pengaturan bisnis ditolak'; end if;
  if p_context is null or p_context not in ('beranda','katalog','produk','booking','struk','nota','kuitansi','tagihan','surat-jalan','penawaran','kontrak','nota-kredit','faktur','bayar','lacak','portal') then
    raise exception 'Jenis tautan tidak valid';
  end if;
  perform 1 from kos where id=p_kos and closed_at is null and suspended_at is null for update;
  if not found then raise exception 'Bisnis sedang tidak dapat diubah'; end if;
  if length(p_png)>4266668 then raise exception 'Banner terlalu besar'; end if;
  effective := link_banner_scope(p_kos,p_context);
  asset := case when p_remove then null else coalesce(decode(p_png,'base64'),effective.custom_png) end;
  if p_settings->>'mode'='custom' and asset is null then raise exception 'Unggah banner custom terlebih dahulu'; end if;
  perform set_config('prasara.setup_ok','1',true);
  if p_all then
    insert into link_banner_settings(kos_id,enabled,mode,category,color,title,description,custom_png,apply_to_all)
    values(p_kos,(p_settings->>'enabled')::boolean,p_settings->>'mode',p_settings->>'category',p_settings->>'color',
      nullif(trim(p_settings->>'title'),''),nullif(trim(p_settings->>'description'),''),asset,true)
    on conflict(kos_id) do update set enabled=excluded.enabled,mode=excluded.mode,category=excluded.category,
      color=excluded.color,title=excluded.title,description=excluded.description,custom_png=excluded.custom_png,apply_to_all=true;
    delete from link_banner_contexts where kos_id=p_kos;
  else
    insert into link_banner_contexts(kos_id,context,enabled,mode,category,color,title,description,custom_png)
    values(p_kos,p_context,(p_settings->>'enabled')::boolean,p_settings->>'mode',p_settings->>'category',p_settings->>'color',
      nullif(trim(p_settings->>'title'),''),nullif(trim(p_settings->>'description'),''),asset)
    on conflict(kos_id,context) do update set enabled=excluded.enabled,mode=excluded.mode,category=excluded.category,
      color=excluded.color,title=excluded.title,description=excluded.description,custom_png=excluded.custom_png;
  end if;
end $$;
revoke all on function public.link_banner_save_context(uuid,text,jsonb,text,boolean,boolean) from public,anon,authenticated;
grant execute on function public.link_banner_save_context(uuid,text,jsonb,text,boolean,boolean) to authenticated;
