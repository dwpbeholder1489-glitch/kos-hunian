create table public.edu_chapters (
  id uuid primary key default gen_random_uuid(),
  kos_id uuid not null references public.kos(id) on delete cascade,
  program_id uuid not null references public.bb_records(id) on delete cascade,
  title text not null check(length(trim(title)) between 1 and 120),
  level text not null default '' check(length(level)<=80),
  position int not null default 1 check(position between 1 and 999),
  outcome text not null default '' check(length(outcome)<=2000),
  prerequisite text not null default '' check(length(prerequisite)<=2000)
);
create index edu_chapters_by_program on public.edu_chapters(kos_id,program_id,position);
create table public.edu_lessons (
  id uuid primary key default gen_random_uuid(),
  kos_id uuid not null references public.kos(id) on delete cascade,
  program_id uuid not null references public.bb_records(id) on delete cascade,
  chapter_id uuid references public.edu_chapters(id) on delete set null,
  session_id uuid references public.bb_records(id) on delete set null,
  package_id uuid references public.edu_packages(id) on delete restrict,
  class_id uuid references public.bb_records(id) on delete restrict,
  title text not null check(length(trim(title)) between 1 and 120),
  kind text not null check(kind in ('Video','PDF','Gambar','Teks','Presentasi','Panduan Praktik','Tugas','Ujian')),
  description text not null default '' check(length(description)<=1000),
  body text not null default '' check(length(body)<=20000),
  resource_url text check(resource_url ~ '^https://[^[:space:]]+$' and length(resource_url)<=2000),
  instructor text not null default '' check(length(instructor)<=120),
  position int not null default 1 check(position between 1 and 999),
  access text not null check(access in ('Tim','Peserta')),
  published_at timestamptz,
  updated_at timestamptz not null default now()
);
create index edu_lessons_by_program on public.edu_lessons(kos_id,program_id,chapter_id,position);
create index edu_lessons_by_session on public.edu_lessons(kos_id,session_id) where session_id is not null;
create table public.edu_lesson_progress (
  lesson_id uuid not null references public.edu_lessons(id) on delete cascade,
  participant_id uuid not null references public.bb_records(id) on delete cascade,
  answer text check(length(answer)<=10000),
  completed_at timestamptz not null default now(),
  score integer check(score between 0 and 100),
  feedback text check(length(feedback)<=2000),
  evaluation_id uuid references public.bb_records(id) on delete set null,
  primary key(lesson_id,participant_id)
);
alter table public.edu_chapters enable row level security;
alter table public.edu_lessons enable row level security;
alter table public.edu_lesson_progress enable row level security;
revoke all on public.edu_chapters,public.edu_lessons,public.edu_lesson_progress from public,anon,authenticated;
create trigger zz_kos_open_guard before insert or update or delete on public.edu_chapters for each row execute function public.kos_open_guard();
create trigger zz_kos_open_guard before insert or update or delete on public.edu_lessons for each row execute function public.kos_open_guard();

create function public.edu_material_guard(p_kos uuid) returns void
language plpgsql stable security definer set search_path=public as $$
begin
  perform bb_kustom(p_kos,'ops');
  if not edu_ready(p_kos) then raise exception 'Ruang kerja pendidikan belum aktif'; end if;
end $$;

create function public.edu_chapter_save(p_kos uuid,p_id uuid,p jsonb) returns uuid
language plpgsql security definer set search_path=public as $$
declare program uuid:=(p->>'program_id')::uuid; saved uuid:=coalesce(p_id,gen_random_uuid());
begin
  perform edu_material_guard(p_kos);
  if program is null or not exists(select from edu_objects(p_kos,'program',program)) then raise exception 'Pilih program'; end if;
  if p_id is not null and not exists(select from edu_chapters where id=p_id and kos_id=p_kos and program_id=program for update) then raise exception 'Bab tidak ditemukan'; end if;
  insert into edu_chapters values(saved,p_kos,program,trim(p->>'title'),coalesce(p->>'level',''),(p->>'position')::int,
    coalesce(p->>'outcome',''),coalesce(p->>'prerequisite',''))
  on conflict(id) do update set title=excluded.title,level=excluded.level,position=excluded.position,
    outcome=excluded.outcome,prerequisite=excluded.prerequisite;
  return saved;
end $$;

create function public.edu_lesson_save(p_kos uuid,p_id uuid,p jsonb) returns uuid
language plpgsql security definer set search_path=public as $$
declare program uuid:=(p->>'program_id')::uuid; chapter uuid:=nullif(p->>'chapter_id','')::uuid;
  session uuid:=nullif(p->>'session_id','')::uuid; pack uuid:=nullif(p->>'package_id','')::uuid;
  klass uuid:=nullif(p->>'class_id','')::uuid; saved uuid:=coalesce(p_id,gen_random_uuid()); old edu_lessons;
begin
  perform edu_material_guard(p_kos);
  if program is null or not exists(select from edu_objects(p_kos,'program',program)) then raise exception 'Pilih program'; end if;
  if chapter is not null and not exists(select from edu_chapters where id=chapter and kos_id=p_kos and program_id=program) then raise exception 'Bab tidak sesuai program'; end if;
  if session is not null and not exists(select from edu_schedule_rows(p_kos) s where id=session and program_id=program and status<>'Dibatalkan'
    and (klass is null or class_id=klass)) then raise exception 'Sesi tidak sesuai program atau kelas'; end if;
  if pack is not null and not exists(select from edu_packages where id=pack and kos_id=p_kos and program_id=program) then raise exception 'Paket tidak sesuai program'; end if;
  if klass is not null and not exists(select from edu_objects(p_kos,'kelas',klass) where data->>'program'=program::text) then raise exception 'Kelas tidak sesuai program'; end if;
  if p_id is not null then
    select * into old from edu_lessons where id=p_id and kos_id=p_kos for update;
    if not found then raise exception 'Materi tidak ditemukan'; end if;
    if (old.program_id<>program or old.kind<>p->>'kind') and exists(select from edu_lesson_progress where lesson_id=p_id)
      then raise exception 'Program dan jenis materi tidak dapat diubah setelah ada progres'; end if;
  end if;
  insert into edu_lessons(id,kos_id,program_id,chapter_id,session_id,package_id,class_id,title,kind,description,body,resource_url,instructor,position,access,published_at)
  values(saved,p_kos,program,chapter,session,pack,klass,trim(p->>'title'),p->>'kind',coalesce(p->>'description',''),coalesce(p->>'body',''),
    nullif(trim(p->>'resource_url'),''),coalesce(p->>'instructor',''),(p->>'position')::int,p->>'access',nullif(p->>'published_at','')::timestamptz)
  on conflict(id) do update set program_id=excluded.program_id,chapter_id=excluded.chapter_id,session_id=excluded.session_id,
    package_id=excluded.package_id,class_id=excluded.class_id,title=excluded.title,kind=excluded.kind,description=excluded.description,
    body=excluded.body,resource_url=excluded.resource_url,instructor=excluded.instructor,position=excluded.position,
    access=excluded.access,published_at=excluded.published_at,updated_at=now();
  return saved;
end $$;

create function public.edu_material_catalog(p_kos uuid) returns jsonb
language plpgsql stable security definer set search_path=public as $$
begin
  perform edu_material_guard(p_kos);
  return edu_class_catalog(p_kos) - 'participants' || jsonb_build_object(
    'chapters',coalesce((select jsonb_agg(to_jsonb(c) order by position,title) from edu_chapters c where kos_id=p_kos),'[]'),
    'lessons',coalesce((select jsonb_agg((to_jsonb(l)-'body'-'resource_url')||
      jsonb_build_object('state',case when published_at is null then 'Draf' when published_at>now() then 'Terjadwal' else 'Terbit' end,
        'completed',(select count(*) from edu_lesson_progress p where p.lesson_id=l.id))
      order by position,title) from edu_lessons l where kos_id=p_kos and exists(select from edu_objects(p_kos,'program',l.program_id))),'[]'),
    'packages',coalesce((select jsonb_agg(jsonb_build_object('id',id,'name',name,'program_id',program_id) order by name) from edu_packages where kos_id=p_kos),'[]'),
    'sessions',coalesce((select jsonb_agg(jsonb_build_object('id',s.id,'name',s.name,'program_id',s.program_id,'start_at',s.start_at,'class_id',s.class_id)
      order by s.start_at desc) from (select * from edu_schedule_rows(p_kos) where status<>'Dibatalkan' order by start_at desc limit 500) s),'[]'),
    'instructors',to_jsonb(edu_instructor_options(p_kos))
  );
end $$;

create function public.edu_lesson_detail(p_kos uuid,p_id uuid) returns jsonb
language plpgsql stable security definer set search_path=public as $$
begin
  perform edu_material_guard(p_kos);
  return (select to_jsonb(l)||jsonb_build_object('progress',coalesce((
    select jsonb_agg((to_jsonb(q)-'lesson_id')||jsonb_build_object('name',r.title,'object_key',o.key) order by r.title)
    from edu_lesson_progress q join bb_records r on r.id=q.participant_id and r.kos_id=p_kos
    join bb_objects o on o.id=r.object_id where q.lesson_id=l.id
  ),'[]')) from edu_lessons l where l.id=p_id and l.kos_id=p_kos);
end $$;

-- Portal entitlements use current program/class membership and accepted registrations.
create function public.edu_material_visible(p_kos uuid,p_person uuid) returns setof public.edu_lessons
language sql stable security definer set search_path=public as $$
  select l.* from edu_lessons l join bb_records r on r.id=p_person and r.kos_id=p_kos and r.archived_at is null
  join bb_objects o on o.id=r.object_id and o.kos_id=p_kos and o.active and o.key in ('siswa','peserta')
  left join bb_records c on c.id::text=r.data->>'kelas_id' and c.kos_id=p_kos and c.archived_at is null
  where l.kos_id=p_kos and l.access='Peserta' and l.published_at<=now() and exists(select from edu_objects(p_kos,'program',l.program_id))
    and coalesce(r.data->>'status_peserta','Aktif') in ('Aktif','Baru')
    and (l.class_id is null or l.class_id=c.id)
    and (r.data->>'program'=l.program_id::text or c.data->>'program'=l.program_id::text
      or exists(select from edu_admissions a where a.kos_id=p_kos and a.participant_id=p_person and a.program_id=l.program_id and a.status='Diterima'
        and (now() at time zone 'Asia/Jakarta')::date between a.starts_on and a.starts_on+a.valid_days-1)
      or (l.session_id is not null and exists(select from edu_schedule_rows(p_kos) s cross join lateral edu_schedule_people(p_kos,s.class_id,s.participants) m
        where s.id=l.session_id and s.status<>'Dibatalkan' and s.program_id=l.program_id and m.id=p_person)))
    and (l.package_id is null or exists(select from edu_admissions a where a.kos_id=p_kos and a.participant_id=p_person
      and a.package_id=l.package_id and a.status='Diterima' and (now() at time zone 'Asia/Jakarta')::date between a.starts_on and a.starts_on+a.valid_days-1))
    and (l.session_id is null or exists(select from edu_schedule_rows(p_kos) s cross join lateral edu_schedule_people(p_kos,s.class_id,s.participants) m
      where s.id=l.session_id and s.status<>'Dibatalkan' and s.program_id=l.program_id and m.id=p_person));
$$;

create function public.edu_material_pass(p_token uuid) returns public.edu_attendance_passes
language plpgsql stable security definer set search_path=public as $$
declare p edu_attendance_passes;
begin
  select * into p from edu_attendance_passes where token_hash=sha256(convert_to(p_token::text,'UTF8')) and expires_at>now();
  if not found or not edu_ready(p.kos_id) then raise exception 'Tautan peserta tidak berlaku'; end if;
  return p;
end $$;

create function public.edu_material_portal(p_token uuid) returns jsonb
language plpgsql stable security definer set search_path=public as $$
declare pass edu_attendance_passes:=edu_material_pass(p_token);
begin
  return coalesce((select jsonb_agg(jsonb_build_object(
    'id',l.id,'title',l.title,'kind',l.kind,'program',pr.title,'chapter',c.title,'description',l.description,'body',l.body,
    'resource_url',l.resource_url,'instructor',l.instructor,'completed',q.completed_at is not null,'answer',q.answer,'score',q.score,'feedback',q.feedback,
    'has_files',exists(select from attachments a where a.kos_id=pass.kos_id and a.entity='edu_lesson' and a.entity_id=l.id
      and a.deleted_at is null and a.uploaded_at is not null))
    order by pr.title,c.position nulls last,l.position,l.title)
    from edu_material_visible(pass.kos_id,pass.participant_id) l join bb_records pr on pr.id=l.program_id
    left join edu_chapters c on c.id=l.chapter_id
    left join edu_lesson_progress q on q.lesson_id=l.id and q.participant_id=pass.participant_id),'[]');
end $$;

create function public.edu_material_complete(p_token uuid,p_lesson uuid,p_answer text default null) returns void
language plpgsql security definer set search_path=public as $$
declare pass edu_attendance_passes:=edu_material_pass(p_token); lesson edu_lessons;
begin
  if not exists(select from edu_attendance_passes where participant_id=pass.participant_id and token_hash=pass.token_hash and expires_at>now() for share)
    then raise exception 'Tautan peserta tidak berlaku'; end if;
  select l.* into lesson from edu_material_visible(pass.kos_id,pass.participant_id) l where id=p_lesson;
  if not found then raise exception 'Materi tidak tersedia'; end if;
  if lesson.kind in ('Tugas','Ujian') then
    if nullif(trim(p_answer),'') is null then raise exception 'Isi jawaban sebelum mengirim'; end if;
    insert into edu_lesson_progress(lesson_id,participant_id,answer) values(p_lesson,pass.participant_id,trim(p_answer))
    on conflict(lesson_id,participant_id) do update set answer=excluded.answer,completed_at=now()
      where edu_lesson_progress.score is null;
    if not found then raise exception 'Jawaban sudah dinilai'; end if;
  else
    insert into edu_lesson_progress(lesson_id,participant_id) values(p_lesson,pass.participant_id) on conflict do nothing;
  end if;
end $$;

create function public.edu_material_review(p_kos uuid,p_lesson uuid,p_person uuid,p_score int,p_feedback text,p_record_evaluation boolean) returns void
language plpgsql security definer set search_path=public as $$
declare l edu_lessons; q edu_lesson_progress; obj uuid; evaluation uuid;
begin
  perform edu_material_guard(p_kos);
  select * into l from edu_lessons where id=p_lesson and kos_id=p_kos and kind in ('Tugas','Ujian');
  if not found or p_score is null or p_score not between 0 and 100 then raise exception 'Materi atau nilai tidak valid'; end if;
  select * into q from edu_lesson_progress where lesson_id=p_lesson and participant_id=p_person and answer is not null for update;
  if not found then raise exception 'Jawaban belum tersedia'; end if;
  evaluation:=q.evaluation_id;
  if p_record_evaluation or evaluation is not null then
    select id into obj from bb_objects where kos_id=p_kos and key='evaluasi' and active;
    if obj is null then raise exception 'Modul Evaluasi & Progres belum aktif'; end if;
    evaluation:=coalesce(evaluation,gen_random_uuid());
    perform bb_record_save(evaluation,p_kos,obj,jsonb_build_object('nama',l.title,'peserta',p_person,
      'tanggal',(now() at time zone 'Asia/Jakarta')::date,'progres',p_score,'catatan',coalesce(p_feedback,'')),null);
  end if;
  update edu_lesson_progress set score=p_score,feedback=p_feedback,evaluation_id=evaluation where lesson_id=p_lesson and participant_id=p_person;
end $$;

-- The service-only function scopes each signed file list by the same token and material ACL.
create function public.edu_material_files(p_token uuid,p_lesson uuid) returns table(name text,mime text,path text)
language plpgsql stable security definer set search_path=public as $$
declare pass edu_attendance_passes:=edu_material_pass(p_token);
begin
  if not exists(select from edu_material_visible(pass.kos_id,pass.participant_id) where id=p_lesson) then raise exception 'Materi tidak tersedia'; end if;
  return query select a.name,a.mime,a.path from attachments a where a.kos_id=pass.kos_id and a.entity='edu_lesson'
    and a.entity_id=p_lesson and a.deleted_at is null and a.uploaded_at is not null order by a.uploaded_at;
end $$;

alter table public.attachments drop constraint attachments_entity_check;
alter table public.attachments add constraint attachments_entity_check
  check (entity in ('bb_record','svc_order','maint_ticket','occupant','expense','project','room_item','room_inspection','contract','edu_admission','edu_instructor','edu_lesson'));
do $$
declare src text:=pg_get_functiondef('public.att_target(text,uuid)'::regprocedure);
  marker text:='  if p_entity = ''edu_instructor'' then';
begin
  if position(marker in src)=0 then raise exception 'Attachment target signature changed'; end if;
  execute replace(src,marker,$patch$  if p_entity = 'edu_lesson' then
    select l.kos_id,'ops','ops' into kos_id,read_area,write_area from edu_lessons l where l.id=p_id;
    if kos_id is null then raise exception 'Data tidak ditemukan'; end if;
    perform edu_material_guard(kos_id);
  elsif p_entity = 'edu_instructor' then$patch$);
end $$;
create trigger att_edu_lesson_gone after delete on public.edu_lessons
for each row execute function public.att_parent_gone('edu_lesson');

revoke all on function public.edu_material_guard(uuid),public.edu_chapter_save(uuid,uuid,jsonb),public.edu_lesson_save(uuid,uuid,jsonb),
  public.edu_material_catalog(uuid),public.edu_lesson_detail(uuid,uuid),public.edu_material_visible(uuid,uuid),public.edu_material_pass(uuid),
  public.edu_material_portal(uuid),public.edu_material_complete(uuid,uuid,text),public.edu_material_review(uuid,uuid,uuid,int,text,boolean),
  public.edu_material_files(uuid,uuid) from public,anon,authenticated;
grant execute on function public.edu_chapter_save(uuid,uuid,jsonb),public.edu_lesson_save(uuid,uuid,jsonb),public.edu_material_catalog(uuid),
  public.edu_lesson_detail(uuid,uuid),public.edu_material_review(uuid,uuid,uuid,int,text,boolean) to authenticated;
grant execute on function public.edu_material_portal(uuid),public.edu_material_complete(uuid,uuid,text) to anon,authenticated;
grant execute on function public.edu_material_files(uuid,uuid) to service_role;

-- Keep the dashboard reminder linked to both Builder tasks and portal submissions.
do $$
declare src text:=pg_get_functiondef('public.edu_dashboard(uuid)'::regprocedure);
  old text:=$old$select t.id,t.title,t.data->>'tenggat' due from edu_objects(p_kos,'materi_tugas') t
      where t.data->>'jenis'='Tugas' and t.data->'diperiksa' is distinct from 'true'::jsonb$old$;
begin
  if position(old in src)=0 then raise exception 'Education dashboard task query changed'; end if;
  src:=replace(src,old,$new$select t.id,t.title,t.data->>'tenggat' due,true legacy from edu_objects(p_kos,'materi_tugas') t
      where t.data->>'jenis'='Tugas' and t.data->'diperiksa' is distinct from 'true'::jsonb
      union all
      select l.id,l.title,null,false from edu_lessons l
      where l.kos_id=p_kos and l.kind in ('Tugas','Ujian') and exists(
        select from edu_lesson_progress q where q.lesson_id=l.id and q.answer is not null and q.score is null
      )$new$);
  execute replace(src,$old$'task_id',(select id from pending_tasks order by due nulls last,id limit 1)$old$,
    $new$'task_id',(select id from pending_tasks order by legacy,due nulls last,id limit 1),
        'task_legacy',(select legacy from pending_tasks order by legacy,due nulls last,id limit 1)$new$);
end $$;
