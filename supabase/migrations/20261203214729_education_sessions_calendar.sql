-- Calendar metadata extends the session records already used by classes, registration and attendance.
create table public.edu_session_profiles (
  session_id uuid primary key references public.bb_records(id) on delete cascade,
  kos_id uuid not null references public.kos(id) on delete cascade,
  program_id uuid references public.bb_records(id) on delete restrict,
  start_at timestamptz not null,
  minutes integer not null check(minutes between 1 and 720),
  kind text not null check(kind in ('Reguler','Pengganti','Khusus')),
  status text not null check(status in ('Terjadwal','Berlangsung','Selesai','Dibatalkan','Dijadwalkan Ulang')),
  trainer text not null default '',
  material text not null default '',
  note text not null default '',
  method text not null check(method in ('Tatap muka','Online','Hibrida')),
  participants uuid[],
  replaces uuid references public.bb_records(id) on delete set null,
  repeat_group uuid,
  request_key uuid,
  request_signature text,
  request_count integer check(request_count between 1 and 14),
  unique(kos_id,request_key),
  reminder_minutes integer check(reminder_minutes in (15,30,60,120,1440)),
  reminder_sent_at timestamptz
);
alter table public.edu_session_profiles enable row level security;
revoke all on public.edu_session_profiles from public,anon,authenticated;
create trigger zz_kos_open_guard before insert or update or delete on public.edu_session_profiles for each row execute function public.kos_open_guard();
create index edu_session_reminders_due on public.edu_session_profiles(start_at)
where reminder_minutes is not null and reminder_sent_at is null and status in ('Terjadwal','Dijadwalkan Ulang');

-- A one-day workshop, private booking, or flexible session can be linked directly to a program.
update public.bb_fields f set required=false
from public.bb_objects o join public.kos k on k.id=o.kos_id join public.bb_workspace w on w.kos_id=k.id
where f.object_id=o.id and o.key='sesi' and f.key='kelas_id' and f.type='reference'
  and k.business_type='kustom' and k.closed_at is null and (k.category_code='pendidikan' or
    ((k.category_code is null or k.category_code='lainnya') and (k.template_code='bb_pendidikan' or w.template='bb_pendidikan')));
update public.biz_templates t set spec=jsonb_set(t.spec,'{builder_spec,objects}',(
  select jsonb_agg(case when item->>'key'='sesi' then jsonb_set(item,'{fields}',(
    select jsonb_agg(case when field->>0='kelas_id' then jsonb_set(field,'{3}','false') else field end order by seq)
    from jsonb_array_elements(item->'fields') with ordinality f(field,seq)
  )) else item end order by pos)
  from jsonb_array_elements(t.spec->'builder_spec'->'objects') with ordinality o(item,pos)
)) where t.code='bb_pendidikan';

create function public.edu_schedule_rows(p_kos uuid) returns table(
  id uuid, name text, class_id uuid, class_name text, program_id uuid, program_name text, start_at timestamptz, minutes integer,
  trainer text, location text, material text, note text, method text, kind text, status text, participants uuid[], replaces uuid,
  reminder_minutes integer, repeat_group uuid)
language sql stable security definer set search_path=public as $$
  select r.id,r.title,c.id,c.title,prog.id,prog.title,(r.data->>'mulai')::timestamptz,
    coalesce(p.minutes,case when cp.start_time is not null and cp.end_time is not null then
      greatest(1,least(720,(extract(epoch from (cp.end_time-cp.start_time))/60)::integer)) end,pp.minutes,60),
    coalesce(p.trainer,c.data->>'pelatih',''),coalesce(nullif(r.data->>'lokasi',''),cp.location,''),
    coalesce(p.material,''),coalesce(p.note,''),coalesce(p.method,cp.method,'Tatap muka'),coalesce(p.kind,'Reguler'),coalesce(p.status,'Terjadwal'),
    p.participants,p.replaces,p.reminder_minutes,p.repeat_group
  from bb_records r join bb_objects o on o.id=r.object_id and o.kos_id=r.kos_id and o.key='sesi' and o.active
  left join bb_records c on c.id::text=r.data->>'kelas_id' and c.kos_id=r.kos_id
  left join edu_class_profiles cp on cp.class_id=c.id
  left join edu_session_profiles p on p.session_id=r.id
  left join bb_records prog on prog.id::text=coalesce(p.program_id::text,c.data->>'program') and prog.kos_id=r.kos_id
  left join edu_program_profiles pp on pp.program_id=prog.id
  where r.kos_id=p_kos and r.archived_at is null and nullif(r.data->>'mulai','') is not null;
$$;

create function public.edu_schedule_people(p_kos uuid,p_class uuid,p_people uuid[])
returns table(id uuid,name text,number text,object_key text)
language sql stable security definer set search_path=public as $$
  select r.id,r.title,coalesce(r.data->>'nomor_peserta',r.number),o.key
  from bb_records r join bb_objects o on o.id=r.object_id and o.kos_id=r.kos_id and o.active
  where r.kos_id=p_kos and r.archived_at is null and o.key in ('siswa','peserta')
    and (case when p_people is not null then r.id=any(p_people)
         else r.data->>'kelas_id'=p_class::text and coalesce(r.data->>'status_peserta','Aktif') in ('Aktif','Baru') end);
$$;

create function public.edu_schedule_key(p_value text) returns text language sql immutable as $$
  select regexp_replace(lower(trim(coalesce(p_value,''))), '[[:space:]]+', ' ', 'g')
$$;

create function public.edu_schedule_conflicts(p_kos uuid,p_skip uuid,p_start timestamptz,p_minutes integer,
  p_class uuid,p_trainer text,p_location text,p_people uuid[]) returns jsonb
language sql stable security definer set search_path=public as $$
  with chosen as materialized (select id from edu_schedule_people(p_kos,p_class,p_people)),
  conflict_slots as materialized (
    select x.* from edu_schedule_rows(p_kos) x where x.id is distinct from p_skip and x.status<>'Dibatalkan'
      and x.start_at < p_start+make_interval(mins=>p_minutes)
      and x.start_at > p_start-interval '12 hours'
      and x.start_at+make_interval(mins=>x.minutes)>p_start
  ), reasons as (
    select x.id,x.name,x.start_at,array_remove(array[
      case when p_class=x.class_id then 'Kelas' end,
      case when edu_schedule_key(p_trainer)<>'' and edu_schedule_key(p_trainer)=edu_schedule_key(x.trainer) then 'Pengajar' end,
      case when edu_schedule_key(p_location)<>'' and edu_schedule_key(p_location)=edu_schedule_key(x.location) then 'Lokasi' end,
      case when exists(select from edu_schedule_people(p_kos,x.class_id,x.participants) other join chosen using(id)) then 'Peserta' end
    ],null) reasons from conflict_slots x
  )
  select coalesce(jsonb_agg(to_jsonb(r) order by r.start_at,r.id),'[]') from (select * from reasons where cardinality(reasons)>0 limit 25) r;
$$;

-- Shared validation for both preview and commit. The user enters local WIB time explicitly.
create function public.edu_schedule_input(p_kos uuid,p_id uuid,p jsonb) returns jsonb
language plpgsql stable security definer set search_path=public as $$
declare
  cid uuid:=nullif(p->>'class_id','')::uuid; pid uuid:=nullif(p->>'program_id','')::uuid;
  klass bb_records; cfg edu_class_profiles; prior record;
  start_date date:=nullif(p->>'date','')::date; stop_date date:=nullif(p->>'repeat_until','')::date;
  begins time:=nullif(p->>'start','')::time; ends time:=nullif(p->>'end','')::time;
  duration integer; trainer text; place text; roster uuid[];
  replacement uuid:=nullif(p->>'replaces','')::uuid;
begin
  if nullif(trim(p->>'name'),'') is null or start_date is null or begins is null or ends is null or ends<=begins then
    raise exception 'Isi nama, tanggal, serta jam mulai dan selesai pada hari yang sama';
  end if;
  duration:=(extract(epoch from ends-begins)/60)::integer;
  if duration not between 1 and 720 then raise exception 'Durasi sesi harus antara 1 dan 720 menit';end if;
  if p_id is not null then
    select * into prior from edu_schedule_rows(p_kos) where id=p_id;
    if not found then raise exception 'Sesi tidak ditemukan';end if;
    if prior.status in ('Selesai','Berlangsung') and (prior.start_at is distinct from ((start_date+begins) at time zone 'Asia/Jakarta') or prior.minutes<>duration or prior.class_id is distinct from cid) then
      raise exception 'Waktu dan kelas sesi yang sudah dimulai tidak dapat diubah';
    end if;
    stop_date:=null;
  end if;
  if stop_date is not null and (stop_date<start_date or stop_date-start_date>90) then raise exception 'Pengulangan mingguan maksimal 91 hari';end if;
  if cid is not null then
    select * into klass from edu_objects(p_kos,'kelas',cid);
    if not found then raise exception 'Kelas tidak ditemukan';end if;
    select * into cfg from edu_class_profiles where class_id=cid;
    pid:=nullif(klass.data->>'program','')::uuid;
  end if;
  if pid is null or not exists(select from edu_objects(p_kos,'program',pid)) then raise exception 'Pilih kelas atau program yang tersedia';end if;
  trainer:=left(coalesce(nullif(trim(p->>'trainer'),''),klass.data->>'pelatih',''),120);
  place:=left(coalesce(nullif(trim(p->>'location'),''),cfg.location,''),300);
  if coalesce(p->>'kind','Reguler') not in ('Reguler','Pengganti','Khusus') or
    coalesce(p->>'method',cfg.method,'Tatap muka') not in ('Tatap muka','Online','Hibrida') then raise exception 'Jenis atau metode sesi tidak valid';end if;
  if replacement is not null and (coalesce(p->>'kind','Reguler')<>'Pengganti' or replacement=p_id or
    not exists(select from edu_schedule_rows(p_kos) where id=replacement and program_id=pid)) then raise exception 'Sesi yang diganti tidak sesuai program';end if;
  if p->>'people_mode'='selected' or cid is null then
    roster:=array(select distinct value::uuid from jsonb_array_elements_text(coalesce(p->'participants','[]')) as x(value));
    if cardinality(roster)>1000 or cardinality(roster)<>(select count(*) from edu_schedule_people(p_kos,null,roster)) then
      raise exception 'Salah satu peserta tidak tersedia';end if;
  end if;
  return jsonb_build_object('class_id',cid,'program_id',pid,'date',start_date,'repeat_until',stop_date,'start',begins,
    'duration',duration,'trainer',trainer,'location',place,'participants',roster,
    'kind',coalesce(p->>'kind','Reguler'),'method',coalesce(p->>'method',cfg.method,'Tatap muka'),'replaces',replacement);
end $$;

create function public.edu_schedule_preview(p_kos uuid,p_id uuid,p jsonb) returns jsonb
language plpgsql stable security definer set search_path=public as $$
declare x jsonb; d date; conflicts jsonb:='[]'; current_conflicts jsonb; ids uuid[]; n int:=0;
begin
  perform bb_kustom(p_kos,'settings');
  if not edu_ready(p_kos) then raise exception 'Ruang kerja pendidikan belum aktif';end if;
  x:=edu_schedule_input(p_kos,p_id,p);
  if jsonb_typeof(x->'participants')='array' then ids:=array(select value::uuid from jsonb_array_elements_text(x->'participants') as t(value));end if;
  for d in select value::date from generate_series((x->>'date')::date::timestamp,coalesce((x->>'repeat_until')::date,(x->>'date')::date)::timestamp,interval '7 days') value loop
    n:=n+1;
    current_conflicts:=edu_schedule_conflicts(p_kos,p_id,(d+(x->>'start')::time) at time zone 'Asia/Jakarta',
      (x->>'duration')::int,(x->>'class_id')::uuid,x->>'trainer',x->>'location',ids);
    if jsonb_array_length(current_conflicts)>0 then conflicts:=conflicts||jsonb_build_array(jsonb_build_object('date',d,'items',current_conflicts));end if;
  end loop;
  return jsonb_build_object('count',n,'conflicts',conflicts);
end $$;

create function public.edu_schedule_save(p_kos uuid,p_id uuid,p jsonb) returns jsonb
language plpgsql security definer set search_path=public as $$
declare x jsonb; check_result jsonb; d date; slot timestamptz; oid uuid; rid uuid; first_id uuid; gid uuid;
  prior record; ids uuid[]; state text; reminder int:=nullif(p->>'reminder_minutes','')::int;
  req uuid:=case when p_id is null then nullif(p->>'request_key','')::uuid end;
  receipt edu_session_profiles;
begin
  perform bb_kustom(p_kos,'settings');
  if not edu_ready(p_kos) then raise exception 'Ruang kerja pendidikan belum aktif';end if;
  -- Same workspace lock as Business Builder numbering; covers create, edit and batch saves.
  perform pg_advisory_xact_lock(hashtext('bbno'||p_kos::text));
  if req is not null then
    select * into receipt from edu_session_profiles where kos_id=p_kos and request_key=req;
    if found then
      if receipt.request_signature is distinct from md5((p-'request_key')::text) then raise exception 'Permintaan ini sudah dipakai. Buka formulir baru untuk membuat jadwal lain';end if;
      return jsonb_build_object('id',receipt.session_id,'count',receipt.request_count);
    end if;
  end if;
  x:=edu_schedule_input(p_kos,p_id,p);
  check_result:=edu_schedule_preview(p_kos,p_id,p);
  if jsonb_array_length(check_result->'conflicts')>0 then
    raise exception 'Jadwal bentrok pada % dengan % (%)',
      check_result->'conflicts'->0->>'date',check_result->'conflicts'->0->'items'->0->>'name',
      array_to_string(array(select jsonb_array_elements_text(check_result->'conflicts'->0->'items'->0->'reasons')),', ');
  end if;
  select id into oid from bb_objects where kos_id=p_kos and key='sesi' and active;
  if oid is null then raise exception 'Modul sesi tidak aktif';end if;
  if jsonb_typeof(x->'participants')='array' then ids:=array(select value::uuid from jsonb_array_elements_text(x->'participants') as t(value));end if;
  if (check_result->>'count')::int>1 then gid:=gen_random_uuid();end if;
  if p_id is not null then select * into prior from edu_schedule_rows(p_kos) where id=p_id;gid:=prior.repeat_group;end if;
  for d in select value::date from generate_series((x->>'date')::date::timestamp,coalesce((x->>'repeat_until')::date,(x->>'date')::date)::timestamp,interval '7 days') value loop
    slot:=(d+(x->>'start')::time) at time zone 'Asia/Jakarta';
    rid:=coalesce(p_id,gen_random_uuid());
    state:='Terjadwal';
    if p_id is not null then
      state:=case when prior.start_at<>slot or prior.minutes<>(x->>'duration')::int then 'Dijadwalkan Ulang' else prior.status end;
      if prior.status='Dibatalkan' and prior.start_at=slot then raise exception 'Pilih waktu baru untuk menjadwalkan ulang sesi yang dibatalkan';end if;
    end if;
    perform bb_record_save(rid,p_kos,oid,coalesce((select data from bb_records where id=rid),'{}')||
      jsonb_build_object('nama',left(trim(p->>'name'),120),'kelas_id',x->>'class_id','mulai',slot,'lokasi',x->>'location'),null);
    insert into edu_session_profiles(session_id,kos_id,program_id,start_at,minutes,kind,status,trainer,material,note,method,participants,replaces,repeat_group,reminder_minutes,request_key,request_signature,request_count)
    values(rid,p_kos,(x->>'program_id')::uuid,slot,(x->>'duration')::int,x->>'kind',state,x->>'trainer',
      left(coalesce(p->>'material',''),2000),left(coalesce(p->>'note',''),2000),x->>'method',ids,(x->>'replaces')::uuid,gid,reminder,
      case when first_id is null then req end,case when first_id is null and req is not null then md5((p-'request_key')::text) end,
      case when first_id is null and req is not null then (check_result->>'count')::int end)
    on conflict(session_id) do update set program_id=excluded.program_id,start_at=excluded.start_at,minutes=excluded.minutes,kind=excluded.kind,
      status=excluded.status,trainer=excluded.trainer,material=excluded.material,note=excluded.note,method=excluded.method,participants=excluded.participants,
      replaces=excluded.replaces,repeat_group=excluded.repeat_group,reminder_minutes=excluded.reminder_minutes,
      reminder_sent_at=case when edu_session_profiles.start_at=excluded.start_at and edu_session_profiles.reminder_minutes is not distinct from excluded.reminder_minutes
        then edu_session_profiles.reminder_sent_at else null end;
    if p_id is not null then
      if prior.start_at<>slot then perform bb_event(rid,'ubah','Sesi dijadwalkan ulang');end if;
    end if;
    first_id:=coalesce(first_id,rid);
  end loop;
  return jsonb_build_object('id',first_id,'count',check_result->'count');
end $$;

-- Existing class-generated sessions and any Builder writes must pass the same validation.
create function public.edu_schedule_record_guard() returns trigger
language plpgsql security definer set search_path=public as $$
declare s record; collisions jsonb;
begin
  if tg_op='UPDATE' and old.data->>'mulai' is not distinct from new.data->>'mulai'
    and old.data->>'kelas_id' is not distinct from new.data->>'kelas_id' and old.data->>'lokasi' is not distinct from new.data->>'lokasi'
    and old.archived_at is not distinct from new.archived_at then return null;end if;
  if not exists(select from bb_objects where id=new.object_id and key='sesi') or not edu_ready(new.kos_id) then return null;end if;
  perform pg_advisory_xact_lock(hashtext('bbno'||new.kos_id::text));
  select * into s from edu_schedule_rows(new.kos_id) where id=new.id;
  if not found or s.status='Dibatalkan' then return null;end if;
  collisions:=edu_schedule_conflicts(new.kos_id,s.id,s.start_at,s.minutes,s.class_id,s.trainer,s.location,s.participants);
  if jsonb_array_length(collisions)>0 then raise exception 'Jadwal bentrok dengan % (%)',
    collisions->0->>'name',array_to_string(array(select jsonb_array_elements_text(collisions->0->'reasons')),', ');end if;
  update edu_session_profiles set start_at=s.start_at,reminder_sent_at=null,status='Dijadwalkan Ulang'
    where session_id=s.id and start_at<>s.start_at and status in ('Terjadwal','Dijadwalkan Ulang');
  if exists(select from edu_session_profiles where session_id=s.id and start_at<>s.start_at) then
    raise exception 'Waktu sesi yang sudah dimulai tidak dapat diubah';
  end if;
  return null;
end $$;
create constraint trigger edu_schedule_record_guard after insert or update on public.bb_records
deferrable initially deferred for each row execute function public.edu_schedule_record_guard();

do $$ declare source text:=pg_get_functiondef('public.bb_record_save(uuid,uuid,uuid,jsonb,text)'::regprocedure);
  old text:='  select * into r from bb_records where id = p_id for update;';
begin
  if position(old in source)=0 then raise exception 'Builder record lock changed';end if;
  execute replace(source,old,'  if o.key = ''sesi'' and edu_ready(p_kos) then perform pg_advisory_xact_lock(hashtext(''bbno''||p_kos::text));end if;'||chr(10)||old);
end $$;

-- Existing schedules in the class and admission screens continue to use the same set of visible sessions.
create or replace function public.edu_objects(p_kos uuid,p_key text,p_id uuid default null) returns setof public.bb_records
language sql stable security definer set search_path=public as $$
  select r.* from bb_records r join bb_objects o on o.id=r.object_id and o.kos_id=r.kos_id
  where r.kos_id=p_kos and o.key=p_key and o.active and r.archived_at is null and (p_id is null or r.id=p_id)
    and (p_key<>'sesi' or not exists(select from edu_session_profiles e where e.session_id=r.id and e.status='Dibatalkan'));
$$;

do $$ declare source text:=pg_get_functiondef('public.edu_class_generate(uuid,uuid,date,date)'::regprocedure);
  old text:='select from edu_objects(p_kos,''sesi'') where data->>''kelas_id''=p_class::text and (data->>''mulai'')::timestamptz=slot';
begin
  if position(old in source)=0 then raise exception 'Class recurrence query changed';end if;
  execute replace(source,old,'select from edu_schedule_rows(p_kos) where class_id=p_class and start_at=slot');
end $$;

create function public.edu_schedule_status(p_kos uuid,p_id uuid,p_status text) returns void
language plpgsql security definer set search_path=public as $$
declare s record;
begin
  perform bb_kustom(p_kos,'settings');
  if not edu_ready(p_kos) then raise exception 'Ruang kerja pendidikan belum aktif';end if;
  perform pg_advisory_xact_lock(hashtext('bbno'||p_kos::text));
  select * into s from edu_schedule_rows(p_kos) where id=p_id;
  if not found or p_status is null then raise exception 'Sesi tidak ditemukan';end if;
  if s.status=p_status then return;end if;
  if s.status not in ('Terjadwal','Dijadwalkan Ulang','Berlangsung') or
    p_status not in ('Berlangsung','Selesai','Dibatalkan') or (s.status='Berlangsung' and p_status='Berlangsung') then raise exception 'Perubahan status sesi tidak valid';end if;
  insert into edu_session_profiles(session_id,kos_id,program_id,start_at,minutes,kind,status,trainer,material,note,method,participants)
  values(s.id,p_kos,s.program_id,s.start_at,s.minutes,s.kind,p_status,s.trainer,s.material,s.note,s.method,s.participants)
  on conflict(session_id) do update set status=excluded.status;
  perform bb_event(p_id,'ubah','Status sesi: '||p_status);
end $$;

create function public.edu_schedule_calendar(p_kos uuid,p_from date,p_to date) returns jsonb
language plpgsql stable security definer set search_path=public as $$
declare today date:=(now() at time zone 'Asia/Jakarta')::date;
begin
  perform bb_kustom(p_kos,'ops');
  if not edu_ready(p_kos) or p_from is null or p_to is null or p_from>p_to or p_to-p_from>91 then raise exception 'Periode kalender tidak valid';end if;
  return (
  with all_sessions as materialized (select *,(start_at at time zone 'Asia/Jakarta')::date local_day from edu_schedule_rows(p_kos)),
  selected as (select * from all_sessions where local_day between p_from and p_to order by start_at,id)
  select jsonb_build_object(
    'sessions',coalesce((select jsonb_agg((to_jsonb(s)-'participants')||jsonb_build_object('people',(select count(*) from edu_schedule_people(p_kos,s.class_id,s.participants))) order by s.start_at,s.id) from selected s),'[]'),
    'stats',(select jsonb_build_object('today',count(*) filter(where local_day=today and status<>'Dibatalkan'),
      'week',count(*) filter(where local_day between date_trunc('week',today::timestamp)::date and date_trunc('week',today::timestamp)::date+6 and status<>'Dibatalkan'),
      'running',count(*) filter(where status='Berlangsung'),'total',count(*)) from all_sessions)));
end $$;

create function public.edu_schedule_detail(p_kos uuid,p_id uuid) returns jsonb
language plpgsql stable security definer set search_path=public as $$
declare s record;
begin
  perform bb_kustom(p_kos,'ops');
  if not edu_ready(p_kos) then raise exception 'Ruang kerja pendidikan belum aktif';end if;
  select * into s from edu_schedule_rows(p_kos) where id=p_id;
  if not found then raise exception 'Sesi tidak ditemukan';end if;
  return (with attendance as (
    select distinct on (a.data->>'peserta') a.data->>'peserta' participant_id,a.data->>'kehadiran' status
    from edu_objects(p_kos,'absensi') a where a.data->>'sesi'=p_id::text order by a.data->>'peserta',a.updated_at desc,a.id
  ), roster as (
    select * from edu_schedule_people(p_kos,s.class_id,s.participants)
    union
    select r.id,r.title,coalesce(r.data->>'nomor_peserta',r.number),o.key
    from attendance a join bb_records r on r.id::text=a.participant_id and r.kos_id=p_kos
    join bb_objects o on o.id=r.object_id and o.key in ('siswa','peserta')
  )
  select jsonb_build_object('session',to_jsonb(s),'people',coalesce((select jsonb_agg(to_jsonb(p)||jsonb_build_object('attendance',a.status) order by p.name)
    from roster p left join attendance a on a.participant_id=p.id::text),'[]'),
    'events',coalesce((select jsonb_agg(jsonb_build_object('text',e.text,'at',e.created_at) order by e.created_at desc) from bb_events e where e.kos_id=p_kos and e.record_id=p_id),'[]')));
end $$;

insert into public.notif_event_types(code,category,priority,audience,area,title,push_default,link,module)
values('EducationSessionReminder','pengingat','normal','area','ops','Pengingat sesi belajar',true,'/catatan/sesi?buka={id}','Jadwal & Sesi')
on conflict(code) do nothing;
create function public.edu_schedule_reminders() returns integer
language plpgsql security definer set search_path=public as $$
declare row record; sent int:=0;
begin
  for row in select p.* from edu_session_profiles p join bb_records r on r.id=p.session_id and r.archived_at is null
    where p.reminder_minutes is not null and p.reminder_sent_at is null and p.status in ('Terjadwal','Dijadwalkan Ulang')
      and p.start_at>now() and p.start_at<=now()+interval '1 day' and p.start_at-make_interval(mins=>p.reminder_minutes)<=now()
      and edu_ready(p.kos_id) order by p.start_at limit 100 for update of p skip locked
  loop
    begin
      perform notif_emit(row.kos_id,'EducationSessionReminder',row.session_id::text||':'||extract(epoch from row.start_at)::text,'ops',
        concat((select title from bb_records where id=row.session_id),' · ',to_char(row.start_at at time zone 'Asia/Jakarta','DD/MM/YYYY HH24:MI'),' WIB'),
        null,'{}',null,'bb_record',row.session_id);
      update edu_session_profiles set reminder_sent_at=now() where session_id=row.session_id;
      sent:=sent+1;
    exception when others then
      raise warning 'Pengingat sesi % gagal (%).',row.session_id,sqlstate;
    end;
  end loop;
  return sent;
end $$;
do $$
begin
  if to_regprocedure('cron.schedule(text,text,text)') is not null then
    perform cron.schedule('prasara-edu-session-reminders','* * * * *','select public.edu_schedule_reminders()');
  end if;
end $$;

revoke execute on function public.edu_schedule_rows(uuid),public.edu_schedule_people(uuid,uuid,uuid[]),public.edu_schedule_key(text),
  public.edu_schedule_conflicts(uuid,uuid,timestamptz,integer,uuid,text,text,uuid[]),public.edu_schedule_input(uuid,uuid,jsonb),
  public.edu_schedule_preview(uuid,uuid,jsonb),public.edu_schedule_save(uuid,uuid,jsonb),public.edu_schedule_record_guard(),
  public.edu_schedule_status(uuid,uuid,text),public.edu_schedule_calendar(uuid,date,date),public.edu_schedule_detail(uuid,uuid),public.edu_schedule_reminders()
  from public,anon,authenticated;
grant execute on function public.edu_schedule_preview(uuid,uuid,jsonb),public.edu_schedule_save(uuid,uuid,jsonb),
  public.edu_schedule_status(uuid,uuid,text),public.edu_schedule_calendar(uuid,date,date),public.edu_schedule_detail(uuid,uuid) to authenticated;

-- Home uses the session's assigned trainer and roster, including sessions without a class.
do $$ declare source text:=pg_get_functiondef('public.edu_dashboard(uuid)'::regprocedure);
  old text:=$body$select r.id,r.title,r.data->>'kelas_id' class_id,r.data->>'lokasi' location,
        (r.data->>'mulai')::timestamptz at time zone 'Asia/Jakarta' start_local
      from edu_objects(p_kos,'sesi') r where r.data->>'mulai' is not null$body$;
  old_agenda text:='select s.id,s.title,s.class_id,s.location,s.start_local,c.title class_name,c.trainer,c.occupied';
  old_join text:='from today_sessions s join current_students p on p.class_id=s.class_id';
begin
  if position(old in source)=0 or position(old_agenda in source)=0 or position(old_join in source)=0 then
    raise exception 'Education home schedule query changed';
  end if;
  source:=replace(source,old,$body$select r.id,r.name title,r.class_id::text class_id,r.location,
        r.start_at at time zone 'Asia/Jakarta' start_local,r.trainer,r.participants
      from edu_schedule_rows(p_kos) r where r.status<>'Dibatalkan'$body$);
  source:=replace(source,old_agenda,$body$select s.id,s.title,s.class_id,s.location,s.start_local,c.title class_name,s.trainer,s.participants,
        case when s.participants is not null then (select count(*) from edu_schedule_people(p_kos,null,s.participants)) else c.occupied end occupied$body$);
  execute replace(source,old_join,$body$from today_sessions s join current_students p on
        (case when s.participants is not null then p.id=any(s.participants) else p.class_id=s.class_id end)$body$);
end $$;
