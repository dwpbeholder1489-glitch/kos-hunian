-- Attendance uses the existing Builder records consumed by classes, progress and the education dashboard.
create table public.edu_attendance_rules (
  kos_id uuid primary key references public.kos(id) on delete cascade,
  debit_statuses text[] not null default '{Hadir}' check(debit_statuses <@ array['Hadir','Izin','Sakit','Alpa']),
  late_minutes int not null default 10 check(late_minutes between 0 and 120),
  debit_replacement boolean not null default false,
  self_checkin boolean not null default false,
  checkin_before int not null default 15 check(checkin_before between 0 and 120),
  checkin_after int not null default 30 check(checkin_after between 0 and 120)
);
create table public.edu_attendance_meta (
  record_id uuid primary key references public.bb_records(id) on delete cascade,
  note text not null default '' check(length(note)<=1000),
  checked_at timestamptz,
  late_mins int not null default 0 check(late_mins between 0 and 1440),
  source text not null default 'Manual' check(source in ('Manual','Mandiri')),
  debit boolean not null
);
create table public.edu_teacher_attendance (
  session_id uuid primary key references public.bb_records(id) on delete cascade,
  kos_id uuid not null references public.kos(id) on delete cascade,
  trainer text not null,
  status text not null check(status in ('Hadir','Izin','Sakit','Alpa')),
  note text not null default '' check(length(note)<=1000)
);
create table public.edu_attendance_passes (
  kos_id uuid not null references public.kos(id) on delete cascade,
  participant_id uuid primary key references public.bb_records(id) on delete cascade,
  token_hash bytea unique not null,
  expires_at timestamptz not null
);
alter table public.edu_attendance_rules enable row level security;
alter table public.edu_attendance_meta enable row level security;
alter table public.edu_teacher_attendance enable row level security;
alter table public.edu_attendance_passes enable row level security;
revoke all on public.edu_attendance_rules,public.edu_attendance_meta,public.edu_teacher_attendance,public.edu_attendance_passes from public,anon,authenticated;

alter table public.edu_admissions add column session_quota int check(session_quota between 1 and 500);
update public.edu_admissions a set session_quota=p.sessions from public.edu_packages p where a.package_id=p.id;
create function public.edu_admission_session_quota() returns trigger
language plpgsql set search_path=public as $$
begin
  select sessions into new.session_quota from edu_packages where id=new.package_id and kos_id=new.kos_id;
  return new;
end $$;
create trigger edu_admission_session_quota before insert on public.edu_admissions
for each row execute function public.edu_admission_session_quota();

create function public.edu_att_defaults(p_kos uuid) returns public.edu_attendance_rules
language sql stable security definer set search_path=public as $$
  select p_kos,coalesce(r.debit_statuses,array['Hadir']),coalesce(r.late_minutes,10),
    coalesce(r.debit_replacement,false),coalesce(r.self_checkin,false),coalesce(r.checkin_before,15),coalesce(r.checkin_after,30)
  from (select 1) init left join edu_attendance_rules r on r.kos_id=p_kos
$$;

create function public.edu_att_rule_save(p_kos uuid,p jsonb) returns void
language plpgsql security definer set search_path=public as $$
begin
  perform bb_kustom(p_kos,'ops');
  if not edu_ready(p_kos) or bb_role(p_kos) is distinct from 'pemilik' then raise exception 'Hanya pemilik yang dapat mengubah aturan absensi'; end if;
  insert into edu_attendance_rules values(p_kos,array(select jsonb_array_elements_text(p->'debit_statuses')),
    (p->>'late_minutes')::int,(p->>'debit_replacement')::bool,(p->>'self_checkin')::bool,(p->>'checkin_before')::int,(p->>'checkin_after')::int)
  on conflict(kos_id) do update set debit_statuses=excluded.debit_statuses,late_minutes=excluded.late_minutes,
    debit_replacement=excluded.debit_replacement,self_checkin=excluded.self_checkin,checkin_before=excluded.checkin_before,checkin_after=excluded.checkin_after;
end $$;

create index edu_absensi_session_lookup on public.bb_records(kos_id,(data->>'sesi'),(data->>'peserta'),updated_at desc)
where archived_at is null and data ? 'kehadiran';
create index edu_absensi_person_lookup on public.bb_records(kos_id,(data->>'peserta'),(data->>'sesi'))
where archived_at is null and data ? 'kehadiran';

create function public.edu_att_records(p_kos uuid,p_sessions uuid[],p_person uuid default null)
returns table(id uuid,session_id text,person_id text,status text,note text,checked_at timestamptz,late_mins int,source text,debit boolean)
language sql stable security definer set search_path=public as $$
  select distinct on (r.data->>'sesi',r.data->>'peserta')
    r.id,r.data->>'sesi',r.data->>'peserta',r.data->>'kehadiran',coalesce(m.note,''),m.checked_at,coalesce(m.late_mins,0),coalesce(m.source,'Manual'),m.debit
  from bb_records r join bb_objects o on o.id=r.object_id and o.kos_id=p_kos and o.key='absensi' and o.active
  left join edu_attendance_meta m on m.record_id=r.id
  where r.kos_id=p_kos and r.archived_at is null and r.data ? 'kehadiran'
    and (p_sessions is null or r.data->>'sesi'=any(p_sessions::text[]))
    and (p_person is null or r.data->>'peserta'=p_person::text)
  order by r.data->>'sesi',r.data->>'peserta',r.updated_at desc,r.id
$$;

create function public.edu_att_dashboard(p_kos uuid,p_from date,p_to date)
returns jsonb language plpgsql stable security definer set search_path=public as $$
begin
  perform bb_kustom(p_kos,'ops');
  if not edu_ready(p_kos) or p_from is null or p_to is null or p_to<p_from or p_to-p_from>62 then raise exception 'Periode absensi tidak valid'; end if;
  return (
    with sessions as materialized (
      select s.* from edu_schedule_rows(p_kos) s where s.status<>'Dibatalkan'
        and s.start_at>=p_from::timestamp at time zone 'Asia/Jakarta' and s.start_at<(p_to+1)::timestamp at time zone 'Asia/Jakarta'
    ), marks as materialized (
      select a.* from edu_att_records(p_kos,array(select id from sessions)) a
    )
    select jsonb_build_object('rules',(select to_jsonb(r)-'kos_id' from edu_att_defaults(p_kos) r),
      'owner',bb_role(p_kos)='pemilik',
      'sessions',coalesce((select jsonb_agg((to_jsonb(s)-'participants'-'material'-'note')||jsonb_build_object(
        'expected',cardinality(roster.ids),'roster',roster.ids,
        'unmarked',(select count(*) from unnest(roster.ids) pid where not exists(select from marks a where a.session_id=s.id::text and a.person_id=pid::text)),
        'records',coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'status',a.status,'name',r.title,'object_key',o.key,'late',a.late_mins))
          from marks a join bb_records r on r.kos_id=p_kos and r.id::text=a.person_id join bb_objects o on o.id=r.object_id where a.session_id=s.id::text),'[]'),
        'teacher_status',(select t.status from edu_teacher_attendance t where t.session_id=s.id and edu_schedule_key(t.trainer)=edu_schedule_key(s.trainer)))
        order by s.start_at,s.id) from sessions s cross join lateral
        (select array(select id from edu_schedule_people(p_kos,s.class_id,s.participants)) ids) roster),'[]')));
end $$;

create function public.edu_att_session(p_kos uuid,p_session uuid)
returns jsonb language plpgsql stable security definer set search_path=public as $$
declare detail jsonb;
begin
  detail:=edu_schedule_detail(p_kos,p_session);
  return detail || jsonb_build_object(
    'records',coalesce((select jsonb_agg(to_jsonb(a)) from edu_att_records(p_kos,array[p_session]) a),'[]'),
    'teacher',(select jsonb_build_object('status',a.status,'note',a.note) from edu_teacher_attendance a
      where a.session_id=p_session and edu_schedule_key(a.trainer)=edu_schedule_key(detail->'session'->>'trainer')));
end $$;

-- Private write path shared by operational entry and the token-verified check-in RPC.
create function public.edu_att_write(p_kos uuid,p_session uuid,p_person uuid,p_status text,p_note text,p_late int,p_self boolean)
returns void language plpgsql security definer set search_path=public as $$
declare s record; cfg edu_attendance_rules; old record; rec uuid; obj bb_objects; stamp timestamptz:=now(); debit boolean;
begin
  select * into s from edu_schedule_rows(p_kos) where id=p_session;
  if not found or s.status='Dibatalkan' then raise exception 'Sesi tidak tersedia'; end if;
  if p_status is null or p_status not in ('Hadir','Izin','Sakit','Alpa') then raise exception 'Status absensi tidak valid'; end if;
  select * into cfg from edu_att_defaults(p_kos);
  select * into old from edu_att_records(p_kos,array[p_session],p_person);
  if (p_self or old.id is null) and not exists(select from edu_schedule_people(p_kos,s.class_id,s.participants) where id=p_person) then
    raise exception 'Peserta tidak terdaftar pada sesi ini';
  end if;
  if p_self then
    if not cfg.self_checkin or s.status not in ('Terjadwal','Dijadwalkan Ulang','Berlangsung') or
      stamp<s.start_at-make_interval(mins=>cfg.checkin_before) or stamp>s.start_at+make_interval(mins=>least(cfg.checkin_after,s.minutes)) then
      raise exception 'Check-in sedang ditutup';
    end if;
    if old.id is not null then
      if old.status='Hadir' then return; end if;
      raise exception 'Absensi sudah dicatat oleh pengelola';
    end if;
    p_late:=greatest(0,floor(extract(epoch from stamp-s.start_at)/60)::int);
  end if;
  p_late:=case when p_status='Hadir' and p_late>cfg.late_minutes then p_late else 0 end;
  debit:=case when not p_self and old.status=p_status and old.debit is not null then old.debit
    else p_status=any(cfg.debit_statuses) and (s.kind<>'Pengganti' or cfg.debit_replacement) end;
  select * into obj from bb_objects where kos_id=p_kos and key='absensi' and active;
  if not found then raise exception 'Jenis catatan absensi belum aktif'; end if;
  rec:=coalesce(old.id,gen_random_uuid());
  if not p_self then
    perform bb_record_save(rec,p_kos,obj.id,coalesce((select data from bb_records where id=rec),'{}')||
      jsonb_build_object('peserta',p_person,'sesi',p_session,'kehadiran',p_status),null);
  else
    -- A public credential is never passed through the administrative record RPC.
    insert into bb_records(id,kos_id,object_id,number,title,data,created_by)
    values(rec,p_kos,obj.id,obj.prefix||'-QR-'||rec::text,(select title from bb_records where id=p_person and kos_id=p_kos),
      jsonb_build_object('peserta',p_person,'sesi',p_session,'kehadiran','Hadir'),'check-in mandiri');
    perform bb_event(rec,'dibuat','Check-in mandiri');
  end if;
  insert into edu_attendance_meta values(rec,coalesce(p_note,''),case when p_self then stamp else old.checked_at end,p_late,
    case when p_self then 'Mandiri' else coalesce(old.source,'Manual') end,debit)
  on conflict(record_id) do update set note=excluded.note,late_mins=excluded.late_mins,debit=excluded.debit;
end $$;

create function public.edu_att_save(p_kos uuid,p_session uuid,p_people jsonb,p_teacher jsonb default null)
returns void language plpgsql security definer set search_path=public as $$
declare item jsonb; s record;
begin
  perform bb_kustom(p_kos,'ops');
  if not edu_ready(p_kos) or jsonb_typeof(p_people) is distinct from 'array' or jsonb_array_length(p_people)>500 then raise exception 'Daftar absensi tidak valid'; end if;
  perform pg_advisory_xact_lock(hashtext('bbno'||p_kos::text));
  select * into s from edu_schedule_rows(p_kos) where id=p_session and status<>'Dibatalkan';
  if not found then raise exception 'Sesi tidak tersedia'; end if;
  for item in select value from jsonb_array_elements(p_people) loop
    perform edu_att_write(p_kos,p_session,(item->>'id')::uuid,item->>'status',item->>'note',coalesce((item->>'late_mins')::int,0),false);
  end loop;
  if p_teacher is not null then
    if edu_schedule_key(s.trainer)='' then raise exception 'Sesi belum memiliki pengajar'; end if;
    insert into edu_teacher_attendance values(p_session,p_kos,s.trainer,p_teacher->>'status',coalesce(p_teacher->>'note',''))
    on conflict(session_id) do update set trainer=excluded.trainer,status=excluded.status,note=excluded.note;
  end if;
end $$;

create function public.edu_att_person_data(p_kos uuid,p_person uuid,p_public boolean)
returns jsonb language plpgsql stable security definer set search_path=public as $$
declare person bb_records; cfg edu_attendance_rules;
begin
  select * into person from (select * from edu_objects(p_kos,'siswa',p_person) union all select * from edu_objects(p_kos,'peserta',p_person)) p;
  if not found then raise exception 'Peserta tidak tersedia'; end if;
  select * into cfg from edu_att_defaults(p_kos);
  return (
    with marks as materialized (select * from edu_att_records(p_kos,null,p_person)),
    sessions as materialized (
      select s.id,s.name,s.start_at,s.status as session_status,s.kind,s.replaces,s.program_id,s.class_id,s.class_name,s.program_name,
        a.status,a.late_mins,case when p_public then null else a.note end note,a.checked_at,
        coalesce(a.debit,a.status=any(cfg.debit_statuses) and (s.kind<>'Pengganti' or cfg.debit_replacement),false) debit,
        cfg.self_checkin and s.status in ('Terjadwal','Dijadwalkan Ulang','Berlangsung') and a.id is null and
          now() between s.start_at-make_interval(mins=>cfg.checkin_before) and s.start_at+make_interval(mins=>least(cfg.checkin_after,s.minutes)) can_checkin
      from edu_schedule_rows(p_kos) s left join marks a on a.session_id=s.id::text
      where s.status<>'Dibatalkan' and (a.id is not null or
        (s.start_at>=now()-interval '1 day' and s.start_at<now()+interval '60 days' and
        exists(select from edu_schedule_people(p_kos,s.class_id,s.participants) p where p.id=p_person)))
    ), enrollment as (
      select a.session_quota quota,a.starts_on,a.starts_on+a.valid_days-1 valid_until,a.package_name,case when not p_public and member_in('finance',p_kos) then a.bill_id end bill_id,a.program_id,
        case when p_public or member_in('finance',p_kos) then status.label end bill_status
      from edu_admissions a left join bb_records b on b.id=a.bill_id and b.kos_id=p_kos and b.archived_at is null
      left join bb_statuses status on status.id=b.status_id
      where a.kos_id=p_kos and a.participant_id=p_person and a.status='Diterima'
    ), usage as (
      select count(*) filter(where s.debit) used from sessions s,enrollment e
      where s.program_id=e.program_id and (s.start_at at time zone 'Asia/Jakarta')::date between e.starts_on and e.valid_until
    )
    select jsonb_build_object('name',case when p_public then split_part(person.title,' ',1) else person.title end,
      'number',case when not p_public then coalesce(person.data->>'nomor_peserta',person.number) end,
      'object_key',(select key from bb_objects where id=person.object_id),
      'enrollment',(select (to_jsonb(e)-'program_id'-case when p_public then 'bill_id' else '' end)||jsonb_build_object('used',u.used,'remaining',case when e.quota is not null then greatest(0,e.quota-u.used) end)
        from enrollment e cross join usage u),
      'totals',(select jsonb_build_object('present',count(*) filter(where status='Hadir'),'late',count(*) filter(where late_mins>0),
        'absent',count(*) filter(where status='Alpa'),'excused',count(*) filter(where status in ('Izin','Sakit'))) from sessions),
      'sessions',coalesce((select jsonb_agg(to_jsonb(s) order by s.start_at desc) from
        (select * from sessions order by (status is null) desc,case when status is null then start_at end, start_at desc limit 180) s),'[]')));
end $$;

create function public.edu_att_person(p_kos uuid,p_person uuid) returns jsonb
language plpgsql stable security definer set search_path=public as $$
begin
  perform bb_kustom(p_kos,'ops');
  if not edu_ready(p_kos) then raise exception 'Ruang kerja pendidikan belum aktif'; end if;
  return edu_att_person_data(p_kos,p_person,false);
end $$;

create function public.edu_att_pass(p_kos uuid,p_person uuid,p_revoke boolean default false) returns uuid
language plpgsql security definer set search_path=public as $$
declare token uuid:=gen_random_uuid();
begin
  perform bb_kustom(p_kos,'ops');
  if not edu_ready(p_kos) or not exists(select from edu_objects(p_kos,'siswa',p_person) union all select from edu_objects(p_kos,'peserta',p_person)) then
    raise exception 'Peserta tidak tersedia';
  end if;
  if p_revoke then
    delete from edu_attendance_passes where kos_id=p_kos and participant_id=p_person;
    return null;
  end if;
  insert into edu_attendance_passes values(p_kos,p_person,sha256(convert_to(token::text,'UTF8')),now()+interval '30 days')
  on conflict(participant_id) do update set token_hash=excluded.token_hash,expires_at=excluded.expires_at;
  return token;
end $$;

create function public.edu_att_portal(p_token uuid,p_session uuid default null) returns jsonb
language plpgsql security definer set search_path=public as $$
declare pass edu_attendance_passes;
begin
  select * into pass from edu_attendance_passes where token_hash=sha256(convert_to(p_token::text,'UTF8')) and expires_at>now();
  if not found or not edu_ready(pass.kos_id) then raise exception 'Tautan kehadiran tidak berlaku'; end if;
  if p_session is not null then
    perform pg_advisory_xact_lock(hashtext('bbno'||pass.kos_id::text));
    if not exists(select from edu_attendance_passes where participant_id=pass.participant_id and token_hash=pass.token_hash and expires_at>now() for share)
      then raise exception 'Tautan kehadiran tidak berlaku'; end if;
    perform edu_att_write(pass.kos_id,p_session,pass.participant_id,'Hadir','',0,true);
    return jsonb_build_object('checked_in',true);
  end if;
  return edu_att_person_data(pass.kos_id,pass.participant_id,true);
end $$;

-- Existing payroll honor calculation reads completed sessions. Explicit teacher absence excludes the
-- hourly/per-session portion while legacy sessions with no teacher attendance remain eligible.
do $$ declare src text:=pg_get_functiondef('public.edu_instructor_work(uuid,uuid,date)'::regprocedure);
  needle text:='and edu_schedule_key(s.trainer)=edu_schedule_key(i.schedule_name)';
begin
  if position(needle in src)=0 then raise exception 'Instructor workload query changed'; end if;
  execute replace(src,needle,needle||' and not exists(select from edu_teacher_attendance t where t.session_id=s.id
    and edu_schedule_key(t.trainer)=edu_schedule_key(s.trainer) and t.status<>''Hadir'')');
end $$;

revoke all on function public.edu_admission_session_quota(),public.edu_att_defaults(uuid),public.edu_att_rule_save(uuid,jsonb),
  public.edu_att_records(uuid,uuid[],uuid),public.edu_att_dashboard(uuid,date,date),public.edu_att_session(uuid,uuid),
  public.edu_att_write(uuid,uuid,uuid,text,text,int,boolean),public.edu_att_save(uuid,uuid,jsonb,jsonb),
  public.edu_att_person_data(uuid,uuid,boolean),public.edu_att_person(uuid,uuid),public.edu_att_pass(uuid,uuid,boolean),
  public.edu_att_portal(uuid,uuid) from public,anon,authenticated;
grant execute on function public.edu_att_rule_save(uuid,jsonb),public.edu_att_dashboard(uuid,date,date),public.edu_att_session(uuid,uuid),
  public.edu_att_save(uuid,uuid,jsonb,jsonb),public.edu_att_person(uuid,uuid),public.edu_att_pass(uuid,uuid,boolean) to authenticated;
grant execute on function public.edu_att_portal(uuid,uuid) to anon,authenticated;
