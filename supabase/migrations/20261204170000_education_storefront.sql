-- Public program images deliberately use the existing business media library.
alter table public.media_links drop constraint media_links_entity_check;
alter table public.media_links add constraint media_links_entity_check
  check(entity in ('kos_cover','kos_gallery','room','product','service','project','edu_program'));

do $$
declare src text:=pg_get_functiondef('public.media_entity_check(uuid,text,uuid)'::regprocedure);
  marker text:='  elsif p_entity = ''room'' then';
begin
  if position(marker in src)=0 then raise exception 'Media entity permission checks changed';end if;
  execute replace(src,marker,$patch$  elsif p_entity = 'edu_program' then
    if edu_ready(p_kos) then
      select title into v_label from edu_objects(p_kos,'program',p_entity_id) where id=p_entity_id;
    end if;
    v_area := 'settings';
$patch$||marker);
end $$;

create function public.edu_storefront_catalog(p_kos uuid) returns jsonb
language sql stable security definer set search_path=public as $$
  with catalog as materialized (select edu_catalog_data(p_kos,true) as data),
  programmes as materialized (
    select p.value as info, (p.value->>'id')::uuid id from catalog cross join lateral jsonb_array_elements(data->'programs') p
  ), active_classes as materialized (
    select (c.value->>'id')::uuid id, c.value as info
    from catalog cross join lateral jsonb_array_elements(data->'classes') c
    left join edu_class_profiles cfg on cfg.class_id=(c.value->>'id')::uuid
    where coalesce(cfg.status,'Aktif')<>'Selesai'
  ), live_sessions as (
    select s.id,s.name,s.class_id,s.class_name,s.program_id,s.program_name,s.start_at,s.minutes,s.trainer,
      greatest(0,edu_class_limit(p_kos,s.class_id)-edu_class_occupied(p_kos,s.class_id)) as available
    from edu_schedule_rows(p_kos) s join active_classes c on c.id=s.class_id join programmes p on p.id=s.program_id
    where s.start_at>now() and s.status in ('Terjadwal','Dijadwalkan Ulang') and s.kind<>'Pengganti'
      and s.participants is null
    order by s.start_at,s.id limit 160
  )
  select data||jsonb_build_object(
    'programs',coalesce((select jsonb_agg(p.info||jsonb_build_object('photo',(
      select coalesce(m.thumb_path,m.path) from media_links l join media m on m.id=l.media_id and m.kos_id=l.kos_id
      where l.kos_id=p_kos and l.entity='edu_program' and l.entity_id=p.id and m.deleted_at is null
      order by l.sort,l.created_at limit 1)) order by p.info->>'name') from programmes p),'[]'::jsonb),
    'classes',coalesce((select jsonb_agg(c.info order by c.info->>'name') from active_classes c),'[]'::jsonb),
    'sessions',coalesce((select jsonb_agg(to_jsonb(s) order by s.start_at,s.id) from live_sessions s),'[]'::jsonb))
  from catalog
$$;

create or replace function public.edu_portal(p_slug text) returns jsonb
language sql stable security definer set search_path=public as $$
  select edu_storefront_catalog(k.id)||jsonb_build_object('business',k.name) from kos k where k.id=edu_public_workspace(p_slug)
$$;

create function public.edu_storefront_preview(p_kos uuid) returns jsonb
language plpgsql stable security definer set search_path=public as $$
begin
  if not coalesce(member_in('settings',p_kos),false) or not edu_ready(p_kos) then raise exception 'Pratinjau tidak tersedia';end if;
  return edu_storefront_catalog(p_kos);
end $$;

do $$
declare src text:=pg_get_functiondef('public.edu_admission_create(uuid,jsonb,text)'::regprocedure);
  marker text:='  insert into edu_admissions(kos_id,package_id,';
begin
  if position(marker in src)=0 then raise exception 'Admission booking changed';end if;
  execute replace(src,marker,$patch$  if p_hash is not null and selected_session is not null then
    if not exists(select from edu_schedule_rows(p_kos) booked
      left join edu_class_profiles cfg on cfg.class_id=booked.class_id
      where booked.id=selected_session and booked.class_id=selected_class and booked.program_id=pkg.program_id
        and booked.start_at>now() and booked.status in ('Terjadwal','Dijadwalkan Ulang')
        and booked.kind<>'Pengganti' and booked.participants is null and coalesce(cfg.status,'Aktif')<>'Selesai') then
      raise exception 'Sesi tidak tersedia. Pilih jadwal lain.';
    end if;
    if edu_class_occupied(p_kos,selected_class)>=edu_class_limit(p_kos,selected_class) then
      raise exception 'Kuota kelas penuh. Pilih jadwal lain.';
    end if;
  end if;
$patch$||marker);
end $$;

revoke all on function public.edu_storefront_catalog(uuid),public.edu_storefront_preview(uuid) from public,anon,authenticated;
grant execute on function public.edu_storefront_preview(uuid) to authenticated;
