-- Additive extension of the existing Education calendar. Facility names are
-- canonical locations in the existing session records; no second calendar.
create table public.edu_facilities (
  id uuid primary key default gen_random_uuid(),
  kos_id uuid not null references public.kos(id) on delete cascade,
  name text not null check(length(trim(name)) between 2 and 120),
  address text not null default '' check(length(address)<=300),
  capacity integer not null check(capacity between 1 and 1000),
  rental_per_session numeric(14,2) not null default 0 check(rental_per_session>=0),
  active boolean not null default true,
  updated_at timestamptz not null default now()
);
create unique index edu_facilities_name on public.edu_facilities(kos_id,public.edu_schedule_key(name));
alter table public.edu_facilities enable row level security;
revoke all on public.edu_facilities from public,anon,authenticated;
create trigger zz_kos_open_guard before insert or update or delete on public.edu_facilities
  for each row execute function public.kos_open_guard();

create function public.edu_facility_list(p_kos uuid) returns jsonb
language plpgsql stable security definer set search_path=public as $$
begin
  perform bb_kustom(p_kos,'ops');
  if not edu_ready(p_kos) then raise exception 'Ruang kerja pendidikan belum aktif';end if;
  return coalesce((select jsonb_agg(to_jsonb(f)-'kos_id' order by f.active desc,f.name)
    from edu_facilities f where f.kos_id=p_kos),'[]');
end $$;

create function public.edu_facility_save(p_kos uuid,p_id uuid,p jsonb) returns uuid
language plpgsql security definer set search_path=public as $$
declare prior edu_facilities; saved edu_facilities; nm text:=trim(p->>'name');
begin
  perform bb_kustom(p_kos,'settings');
  if not edu_ready(p_kos) or not private.edu_setting_enabled(p_kos,'modules','schedule') then raise exception 'Modul jadwal tidak aktif';end if;
  perform pg_advisory_xact_lock(hashtext('bbno'||p_kos::text));
  if p_id is not null then
    select * into prior from edu_facilities where id=p_id and kos_id=p_kos for update;
    if not found then raise exception 'Fasilitas tidak ditemukan';end if;
    -- Preserve the location identity of historical schedules.
    if nm is distinct from prior.name then raise exception 'Nama fasilitas tetap agar riwayat jadwal tidak terputus';end if;
    update edu_facilities set address=coalesce(trim(p->>'address'),''),
      capacity=(p->>'capacity')::integer,rental_per_session=coalesce(nullif(p->>'rental_per_session','')::numeric,0),
      active=coalesce((p->>'active')::boolean,true),updated_at=now()
      where id=p_id and kos_id=p_kos returning * into saved;
  else
    insert into edu_facilities(kos_id,name,address,capacity,rental_per_session,active)
    values(p_kos,nm,coalesce(trim(p->>'address'),''),(p->>'capacity')::integer,
      coalesce(nullif(p->>'rental_per_session','')::numeric,0),coalesce((p->>'active')::boolean,true)) returning * into saved;
  end if;
  perform config_log(p_kos,'edu_facility','Fasilitas latihan',to_jsonb(prior),to_jsonb(saved),null,'rendah',actor_email());
  return saved.id;
end $$;

-- Query one explicit interval in WIB. A workday without defined shift hours
-- is uncertainty, not proof of availability. Existing sessions remain the
-- authoritative source; cancelled sessions do not block a slot.
create function public.edu_training_availability(p_kos uuid,p_date date,p_start time,p_end time,p_skip uuid default null) returns jsonb
language plpgsql stable security definer set search_path=public as $$
declare starts timestamptz; ends timestamptz;
begin
  perform bb_kustom(p_kos,'ops');
  if not edu_ready(p_kos) then raise exception 'Ruang kerja pendidikan belum aktif';end if;
  if p_date is null or p_start is null or p_end is null or p_end<=p_start
     or extract(epoch from p_end-p_start)>43200 then raise exception 'Pilih rentang waktu satu hari, maksimal 12 jam';end if;
  starts:=(p_date+p_start) at time zone 'Asia/Jakarta'; ends:=(p_date+p_end) at time zone 'Asia/Jakarta';
  return (with busy as materialized (
    select edu_schedule_key(trainer) trainer,edu_schedule_key(location) location
    from edu_schedule_rows(p_kos) where id is distinct from p_skip and status<>'Dibatalkan'
      and start_at<ends and start_at+make_interval(mins=>minutes)>starts
  ), coaches as (
    select i.staff_id,st.name,i.schedule_name,
      case when exists(select 1 from busy b where b.trainer=edu_schedule_key(i.schedule_name)) then 'busy'
      when sh.id is not null and (sh.start_time is null or sh.end_time is null) then 'off'
      when sh.id is not null and (sh.start_time>p_start or sh.end_time<p_end) then 'outside'
      when sh.id is not null then 'free'
      when extract(isodow from p_date)::smallint=any(i.available_days) then 'unknown'
      else 'off' end status
    from edu_instructors i join staff st on st.id=i.staff_id and st.kos_id=p_kos and st.active
    left join staff_shifts sh on sh.staff_id=st.id and sh.kos_id=p_kos and sh.work_date=p_date
    where i.kos_id=p_kos
  ), facilities as (
    select f.id,f.name,f.capacity,case when exists(select 1 from busy b where b.location=edu_schedule_key(f.name)) then 'busy' else 'free' end status
    from edu_facilities f where f.kos_id=p_kos and f.active
  )
  select jsonb_build_object('coaches',coalesce((select jsonb_agg(to_jsonb(c) order by c.status,c.name) from coaches c),'[]'),
    'facilities',coalesce((select jsonb_agg(to_jsonb(f) order by f.status,f.name) from facilities f),'[]')));
end $$;

-- Apply capacity and active status validation to the existing preview and
-- save path only when the location is a registered facility. No change to
-- ordinary classrooms or historical free-text locations.
create function private.edu_facility_validate(p_kos uuid,p_place text,p_class uuid,p_roster uuid[],p_id uuid)
returns void language plpgsql stable security definer set search_path=public as $$
declare f edu_facilities; n integer; prior record;
begin
  select * into f from edu_facilities where kos_id=p_kos and edu_schedule_key(name)=edu_schedule_key(p_place);
  if not found then return;end if;
  if p_id is not null then
    select * into prior from edu_schedule_rows(p_kos) where id=p_id;
    if found and prior.status in ('Selesai','Berlangsung') then return;end if;
  end if;
  if not f.active then raise exception 'Fasilitas nonaktif. Pilih fasilitas lain';end if;
  select count(*) into n from edu_schedule_people(p_kos,p_class,p_roster);
  if n>f.capacity then raise exception 'Kapasitas fasilitas % hanya % peserta (dipilih %)',f.name,f.capacity,n;end if;
end $$;
do $$ declare src text:=pg_get_functiondef('public.edu_schedule_input(uuid,uuid,jsonb)'::regprocedure);
  marker text:='  return jsonb_build_object(''class_id'',cid,';
begin
  if strpos(src,marker)=0 then raise exception 'Periksa validator jadwal pendidikan';end if;
  execute replace(src,marker,'  perform private.edu_facility_validate(p_kos,place,cid,roster,p_id);'||chr(10)||marker);
end $$;
-- The deferred guard already handles class-generated and Builder sessions.
-- Attach the same validator so alternate write paths cannot bypass it.
do $$ declare src text:=pg_get_functiondef('public.edu_schedule_record_guard()'::regprocedure);
  marker text:='  collisions:=edu_schedule_conflicts(new.kos_id,s.id,';
begin
  if strpos(src,marker)=0 then raise exception 'Periksa guard catatan jadwal pendidikan';end if;
  execute replace(src,marker,'  perform private.edu_facility_validate(new.kos_id,s.location,s.class_id,s.participants,s.id);'||chr(10)||marker);
end $$;
revoke all on function private.edu_facility_validate(uuid,text,uuid,uuid[],uuid) from public,anon,authenticated;
revoke all on function public.edu_facility_list(uuid),public.edu_facility_save(uuid,uuid,jsonb),
  public.edu_training_availability(uuid,date,time,time,uuid) from public,anon,authenticated;
grant execute on function public.edu_facility_list(uuid),public.edu_facility_save(uuid,uuid,jsonb),
  public.edu_training_availability(uuid,date,time,time,uuid) to authenticated;
