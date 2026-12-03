-- Class metadata extends existing Business Builder class records. Enrolment stays on the participant record.
create table public.edu_class_profiles (
  class_id uuid primary key references public.bb_records(id) on delete cascade,
  kos_id uuid not null references public.kos(id) on delete cascade,
  kind text not null check (kind in ('Kelompok','Privat 1:1','Rombongan belajar','Batch','Angkatan','Tim olahraga','Kelas online')),
  method text not null check (method in ('Tatap muka','Online','Hibrida')),
  capacity integer not null check (capacity between 1 and 10000),
  status text not null check (status in ('Aktif','Akan Mulai','Selesai')),
  location text not null default '',
  period text not null default '',
  description text not null default '',
  days smallint[] not null default '{}' check (days <@ array[1,2,3,4,5,6,7]::smallint[]),
  start_time time,
  end_time time,
  check (kind <> 'Privat 1:1' or capacity = 1),
  check ((start_time is null and end_time is null) or (start_time is not null and end_time is not null and end_time > start_time))
);
create table public.edu_class_waitlist (
  class_id uuid not null references public.bb_records(id) on delete cascade,
  participant_id uuid not null references public.bb_records(id) on delete cascade,
  kos_id uuid not null references public.kos(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key(class_id,participant_id)
);
alter table public.edu_class_profiles enable row level security;
alter table public.edu_class_waitlist enable row level security;
revoke all on public.edu_class_profiles,public.edu_class_waitlist from public,anon,authenticated;
create trigger zz_kos_open_guard before insert or update or delete on public.edu_class_profiles for each row execute function public.kos_open_guard();
create trigger zz_kos_open_guard before insert or update or delete on public.edu_class_waitlist for each row execute function public.kos_open_guard();
create index edu_records_class_lookup on public.bb_records(kos_id,(data->>'kelas_id')) where archived_at is null and data ? 'kelas_id';

create function public.edu_class_limit(p_kos uuid,p_class uuid) returns integer
language sql stable security definer set search_path = public as $$
  select coalesce(c.capacity,p.capacity,10)
  from edu_objects(p_kos,'kelas',p_class) r
  left join edu_class_profiles c on c.class_id=r.id
  left join edu_program_profiles p on p.program_id::text=r.data->>'program'
$$;

create function public.edu_class_occupied(p_kos uuid,p_class uuid,p_except uuid default null) returns integer
language sql stable security definer set search_path = public as $$
  select count(*)::integer from bb_records r join bb_objects o on o.id=r.object_id
  where r.kos_id=p_kos and r.archived_at is null and r.data ? 'kelas_id' and r.data->>'kelas_id'=p_class::text
    and o.active and o.key in ('siswa','peserta') and coalesce(r.data->>'status_peserta','Aktif')<>'Selesai'
    and r.id is distinct from p_except
$$;

-- Every placement path, including the existing participant wizard and registration approval,
-- shares the class lock and server-side capacity check.
create function public.edu_class_placement_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare c uuid; kind text; class_status text; class_program text; lim integer; old_placement boolean := false;
begin
  if new.archived_at is not null or not (new.data ? 'kelas_id') or coalesce(new.data->>'kelas_id','') = ''
     or coalesce(new.data->>'status_peserta','Aktif')='Selesai' then return new; end if;
  if tg_op='UPDATE' then
    old_placement := old.archived_at is null and old.data->>'kelas_id' is not distinct from new.data->>'kelas_id'
      and coalesce(old.data->>'status_peserta','Aktif')<>'Selesai';
    if old_placement and old.data->>'program' is not distinct from new.data->>'program' then return new;end if;
  end if;
  select key into kind from bb_objects where id=new.object_id and kos_id=new.kos_id;
  if kind not in ('siswa','peserta') or not edu_ready(new.kos_id) then return new; end if;
  c:=(new.data->>'kelas_id')::uuid;
  perform pg_advisory_xact_lock(hashtextextended(c::text,2));
  lim:=edu_class_limit(new.kos_id,c);
  select r.data->>'program',p.status into class_program,class_status from edu_objects(new.kos_id,'kelas',c) r
    left join edu_class_profiles p on p.class_id=r.id;
  if class_program is not null and new.data->>'program' is not null and class_program<>new.data->>'program' then
    raise exception 'Program peserta harus sesuai dengan program kelas';
  end if;
  if old_placement then return new;end if;
  if lim is null or class_status='Selesai' then raise exception 'Kelas tidak tersedia untuk penempatan'; end if;
  if edu_class_occupied(new.kos_id,c,new.id)>=lim then raise exception 'Kelas penuh. Gunakan daftar tunggu.';end if;
  delete from edu_class_waitlist where kos_id=new.kos_id and class_id=c and participant_id=new.id;
  return new;
end $$;
-- AFTER runs only for the actual write and can clean a stored queue for an existing participant.
create trigger edu_class_placement_guard after insert or update on public.bb_records
  for each row execute function public.edu_class_placement_guard();

do $$ declare source text := pg_get_functiondef('public.edu_admission_decide(uuid,uuid,text,text)'::regprocedure);
  old text := 'select coalesce((select capacity from edu_program_profiles where program_id=a.program_id),10) into class_limit;';
begin
  if position(old in source)=0 then raise exception 'Admission capacity check changed';end if;
  execute replace(source,old,'class_limit := edu_class_limit(p_kos,a.class_id);');
end $$;

-- bb_record_save allocates numbers under a workspace lock. Take the class lock first on inserts,
-- matching admission approval and preventing lock inversion with direct participant creation.
do $$ declare source text := pg_get_functiondef('public.bb_record_save(uuid,uuid,uuid,jsonb,text)'::regprocedure);
  old text := '    perform pg_advisory_xact_lock(hashtext(''bbno'' || p_kos::text));';
begin
  if position(old in source)=0 then raise exception 'Builder record numbering changed';end if;
  execute replace(source,old,$body$    if o.key in ('siswa','peserta') and nullif(v_data->>'kelas_id','') is not null and edu_ready(p_kos) then
      perform pg_advisory_xact_lock(hashtextextended(v_data->>'kelas_id',2));
    end if;
    perform pg_advisory_xact_lock(hashtext('bbno' || p_kos::text));$body$);
end $$;

do $$ declare source text := pg_get_functiondef('public.edu_catalog_data(uuid,boolean)'::regprocedure);
  old text := $body$    select r.id,r.title name,r.data->>'program' program_id,r.data->>'pelatih' trainer
    from edu_objects(p_kos,'kelas') r join programmes p on p.id::text=r.data->>'program'$body$;
begin
  if position(old in source)=0 then raise exception 'Education class catalogue changed';end if;
  source:=replace(source,old,$body$    select r.id,r.title name,r.data->>'program' program_id,r.data->>'pelatih' trainer,
      coalesce(c.capacity,p.capacity) capacity,coalesce(c.status,'Aktif') status
    from edu_objects(p_kos,'kelas') r join programmes p on p.id::text=r.data->>'program'
    left join edu_class_profiles c on c.class_id=r.id
    where not p_public or coalesce(c.status,'Aktif')<>'Selesai'$body$);
  execute replace(source,'from classes where program_id=p.id::text)),0),','from classes where program_id=p.id::text and status<>''Selesai'')),0),');
end $$;

create function public.edu_class_catalog(p_kos uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  perform bb_kustom(p_kos,'ops');
  if not edu_ready(p_kos) then raise exception 'Ruang kerja pendidikan belum aktif';end if;
  return jsonb_build_object(
    'programs',coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'name',r.title,'capacity',coalesce(p.capacity,10),'sessions',p.sessions,'minutes',p.minutes,'outcome',p.outcome,'active',coalesce(p.active,true)) order by r.title)
      from edu_objects(p_kos,'program') r left join edu_program_profiles p on p.program_id=r.id),'[]'),
    'classes',coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'name',r.title,'program_id',r.data->>'program','trainer',r.data->>'pelatih',
      'capacity',edu_class_limit(p_kos,r.id),'occupied',edu_class_occupied(p_kos,r.id),'status',coalesce(c.status,'Aktif'),
      'kind',coalesce(c.kind,'Kelompok'),'method',coalesce(c.method,'Tatap muka'),'location',c.location,'period',c.period,'description',c.description,
      'days',coalesce(c.days,'{}'),'start_time',c.start_time,'end_time',c.end_time) order by r.title)
      from edu_objects(p_kos,'kelas') r left join edu_class_profiles c on c.class_id=r.id),'[]'),
    'participants',coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'key',o.key,'name',r.title,
      'number',coalesce(r.data->>'nomor_peserta',r.number),'class_id',r.data->>'kelas_id','status',coalesce(r.data->>'status_peserta','Aktif')) order by r.title)
      from (select * from edu_objects(p_kos,'siswa') union all select * from edu_objects(p_kos,'peserta')) r join bb_objects o on o.id=r.object_id),'[]'));
end $$;

create function public.edu_class_detail(p_kos uuid,p_class uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  perform bb_kustom(p_kos,'ops');
  if not edu_ready(p_kos) or p_class is null or not exists(select from edu_objects(p_kos,'kelas',p_class)) then raise exception 'Kelas tidak ditemukan';end if;
  return (
    with sessions as (select r.* from edu_objects(p_kos,'sesi') r where r.data->>'kelas_id'=p_class::text),
    members as (select r.* from (select * from edu_objects(p_kos,'siswa') union all select * from edu_objects(p_kos,'peserta')) r where r.data->>'kelas_id'=p_class::text),
    attendance as (select distinct on (r.data->>'peserta',r.data->>'sesi') r.data from edu_objects(p_kos,'absensi') r
      join sessions s on s.id::text=r.data->>'sesi' order by r.data->>'peserta',r.data->>'sesi',r.updated_at desc,r.id),
    evaluations as (select distinct on (r.data->>'peserta') r.data from edu_objects(p_kos,'evaluasi') r
      join members m on m.id::text=r.data->>'peserta' where jsonb_typeof(r.data->'progres')='number' and (r.data->>'progres')::numeric between 0 and 100
      order by r.data->>'peserta',r.data->>'tanggal' desc nulls last,r.updated_at desc,r.id)
    select jsonb_build_object(
      'sessions',coalesce((select jsonb_agg(jsonb_build_object('id',id,'name',title,'start',data->>'mulai','location',data->>'lokasi') order by data->>'mulai') from sessions),'[]'),
      'members',coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'key',o.key,'name',r.title,'number',coalesce(r.data->>'nomor_peserta',r.number),
        'status',coalesce(r.data->>'status_peserta','Aktif'),'progress',coalesce((select e.data->'progres' from evaluations e where e.data->>'peserta'=r.id::text),r.data->'progres'),
        'attendance',(select jsonb_build_object('present',count(*) filter (where a.data->>'kehadiran'='Hadir'),'total',count(*)) from attendance a where a.data->>'peserta'=r.id::text)) order by r.title)
        from members r join bb_objects o on o.id=r.object_id),'[]'),
      'waiting',coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'name',r.title,'created_at',q.created_at) order by q.created_at)
        from edu_class_waitlist q join bb_records r on r.id=q.participant_id where q.kos_id=p_kos and q.class_id=p_class and r.archived_at is null),'[]'),
      'admissions',coalesce((select jsonb_agg(jsonb_build_object('id',a.id,'number',a.number,'name',a.identity_data->>'name') order by a.created_at)
        from edu_admissions a where a.kos_id=p_kos and a.class_id=p_class and a.status='Daftar tunggu'),'[]'))
  );
end $$;

create function public.edu_class_action(p_kos uuid,p_class uuid,p_participant uuid,p_action text) returns void
language plpgsql security definer set search_path = public as $$
declare student bb_records; c bb_records; program text;
begin
  perform bb_kustom(p_kos,'settings');
  if not edu_ready(p_kos) or p_participant is null or p_action not in ('move','wait','remove_wait') then raise exception 'Tindakan tidak tersedia';end if;
  select r.* into student from bb_records r join bb_objects o on o.id=r.object_id
  where r.id=p_participant and r.kos_id=p_kos and r.archived_at is null and o.active and o.key in ('siswa','peserta') for update of r;
  if not found then raise exception 'Peserta tidak ditemukan';end if;
  if p_class is not null then
    select * into c from edu_objects(p_kos,'kelas',p_class);
    if not found then raise exception 'Kelas tidak ditemukan';end if;
    program:=c.data->>'program';
  elsif p_action<>'move' then raise exception 'Pilih kelas'; end if;
  if p_action='remove_wait' then
    delete from edu_class_waitlist where kos_id=p_kos and class_id=p_class and participant_id=p_participant;
    return;
  end if;
  if p_action='wait' then
    if student.data->>'kelas_id'=p_class::text then raise exception 'Peserta sudah berada di kelas ini';end if;
    insert into edu_class_waitlist(kos_id,class_id,participant_id) values(p_kos,p_class,p_participant) on conflict do nothing;
    return;
  end if;
  if student.data->>'kelas_id' is not distinct from p_class::text then return;end if;
  -- Existing participant objects can be customized. Refuse a move if the workspace cannot store the class link.
  if not exists(select from bb_fields f where f.object_id=student.object_id and f.key='kelas_id' and f.active and f.ref_object=c.object_id) and p_class is not null then
    raise exception 'Kolom rujukan kelas tidak aktif pada formulir peserta';
  end if;
  perform bb_record_save(student.id,p_kos,student.object_id,
    case when p_class is null then student.data-'kelas_id'-'kelas'
    else student.data||jsonb_build_object('kelas_id',c.id,'kelas',c.title,'program',program) end,null);
  if (select data->>'kelas_id' from bb_records where id=student.id) is distinct from p_class::text then raise exception 'Penempatan kelas tidak dapat disimpan';end if;
  perform bb_event(student.id,'ubah',case when p_class is null then 'Dilepas dari kelas. Pembelajaran individual.'
    else 'Ditempatkan ke kelas '||c.title end);
end $$;

create function public.edu_class_save(p_kos uuid,p_id uuid,p jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare obj uuid; saved uuid:=coalesce(p_id,gen_random_uuid()); program uuid:=nullif(p->>'program_id','')::uuid;
  new_capacity int; member_id text; day_values smallint[]; begin_time time; stop_time time;
begin
  perform bb_kustom(p_kos,'settings');
  if not edu_ready(p_kos) or program is null or not exists(select from edu_objects(p_kos,'program',program)) then raise exception 'Pilih program yang tersedia';end if;
  if nullif(trim(p->>'name'),'') is null then raise exception 'Nama kelas wajib diisi';end if;
  select id into obj from bb_objects where kos_id=p_kos and key='kelas' and active;
  if obj is null or (p_id is not null and not exists(select from edu_objects(p_kos,'kelas',p_id))) then raise exception 'Kelas tidak ditemukan';end if;
  perform pg_advisory_xact_lock(hashtextextended(saved::text,2));
  new_capacity:=case when p->>'kind'='Privat 1:1' then 1 else (p->>'capacity')::integer end;
  if edu_class_occupied(p_kos,saved)>new_capacity then raise exception 'Kapasitas di bawah jumlah peserta terdaftar';end if;
  if p_id is not null and (select data->>'program' from edu_objects(p_kos,'kelas',p_id)) is distinct from program::text
    and (edu_class_occupied(p_kos,p_id)>0 or exists(select from edu_admissions where kos_id=p_kos and class_id=p_id and status<>'Ditolak')) then
      raise exception 'Pindahkan peserta dan pendaftaran sebelum mengganti program kelas';
  end if;
  select coalesce(array_agg(distinct d::smallint order by d::smallint),'{}') into day_values from jsonb_array_elements_text(coalesce(p->'days','[]')) d;
  begin_time:=nullif(p->>'start_time','')::time; stop_time:=nullif(p->>'end_time','')::time;
  if cardinality(day_values)>0 and (begin_time is null or stop_time is null or stop_time<=begin_time) then raise exception 'Lengkapi jam mulai dan selesai jadwal rutin';end if;
  perform bb_record_save(saved,p_kos,obj,coalesce((select data from edu_objects(p_kos,'kelas',saved)),'{}')
    || jsonb_build_object('nama',left(trim(p->>'name'),120),'program',program,'pelatih',left(coalesce(p->>'trainer',''),120)),null);
  insert into edu_class_profiles(class_id,kos_id,kind,method,capacity,status,location,period,description,days,start_time,end_time)
  values(saved,p_kos,p->>'kind',p->>'method',new_capacity,p->>'status',left(coalesce(p->>'location',''),300),
    left(coalesce(p->>'period',''),120),left(coalesce(p->>'description',''),2000),day_values,begin_time,stop_time)
  on conflict(class_id) do update set kind=excluded.kind,method=excluded.method,capacity=excluded.capacity,status=excluded.status,
    location=excluded.location,period=excluded.period,description=excluded.description,days=excluded.days,start_time=excluded.start_time,end_time=excluded.end_time;
  -- Initial members may only be assigned during creation. Future transfers use the class members screen.
  if p_id is null then
    for member_id in select jsonb_array_elements_text(coalesce(p->'participants','[]')) loop
      if not exists(select 1 from bb_records r where r.id=member_id::uuid and r.kos_id=p_kos and r.archived_at is null
        and coalesce(r.data->>'kelas_id','')='' and coalesce(r.data->>'status_peserta','Aktif')<>'Selesai' for update) then
        raise exception 'Peserta awal sudah berada di kelas lain atau tidak aktif';
      end if;
      perform edu_class_action(p_kos,saved,member_id::uuid,'move');
    end loop;
  end if;
  return saved;
end $$;

create function public.edu_class_generate(p_kos uuid,p_class uuid,p_from date,p_to date) returns integer
language plpgsql security definer set search_path = public as $$
declare c edu_class_profiles; cls bb_records; obj uuid; d date; slot timestamptz; inserted integer:=0;
begin
  perform bb_kustom(p_kos,'settings');
  if not edu_ready(p_kos) or p_class is null then raise exception 'Kelas tidak tersedia';end if;
  if p_from is null or p_to is null or p_from>p_to or p_to-p_from>90 then raise exception 'Pilih rentang tanggal maksimal 91 hari';end if;
  perform pg_advisory_xact_lock(hashtextextended(p_class::text,2));
  select * into c from edu_class_profiles where class_id=p_class and kos_id=p_kos;
  if not found or c.status='Selesai' or cardinality(c.days)=0 or c.start_time is null then raise exception 'Atur jadwal rutin kelas terlebih dahulu';end if;
  select * into cls from edu_objects(p_kos,'kelas',p_class);
  select id into obj from bb_objects where kos_id=p_kos and key='sesi' and active;
  if obj is null or cls.id is null then raise exception 'Modul jadwal atau kelas tidak tersedia';end if;
  for d in select p_from+i from generate_series(0,p_to-p_from) i loop
    if extract(isodow from d)::smallint <> all(c.days) then continue;end if;
    slot:=(d+c.start_time) at time zone 'Asia/Jakarta';
    if exists(select from edu_objects(p_kos,'sesi') where data->>'kelas_id'=p_class::text and (data->>'mulai')::timestamptz=slot) then continue; end if;
    perform bb_record_save(gen_random_uuid(),p_kos,obj,jsonb_build_object('nama',cls.title||' · '||to_char(d,'DD/MM/YYYY'),
      'kelas_id',p_class,'mulai',slot,'lokasi',c.location),null);
    inserted:=inserted+1;
  end loop;
  return inserted;
end $$;

revoke execute on function public.edu_class_limit(uuid,uuid),public.edu_class_occupied(uuid,uuid,uuid),public.edu_class_placement_guard(),
  public.edu_class_catalog(uuid),public.edu_class_detail(uuid,uuid),public.edu_class_action(uuid,uuid,uuid,text),
  public.edu_class_save(uuid,uuid,jsonb),public.edu_class_generate(uuid,uuid,date,date) from public,anon,authenticated;
grant execute on function public.edu_class_catalog(uuid),public.edu_class_detail(uuid,uuid),public.edu_class_action(uuid,uuid,uuid,text),
  public.edu_class_save(uuid,uuid,jsonb),public.edu_class_generate(uuid,uuid,date,date) to authenticated;
