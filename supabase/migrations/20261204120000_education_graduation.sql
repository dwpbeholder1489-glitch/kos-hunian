create table public.edu_graduation_rules (
  program_id uuid primary key references public.bb_records(id) on delete cascade,
  kos_id uuid not null references public.kos(id) on delete cascade,
  minimum_attendance int not null default 0 check(minimum_attendance between 0 and 100),
  minimum_score int not null default 0 check(minimum_score between 0 and 100),
  minimum_materials int not null default 0 check(minimum_materials between 0 and 500),
  minimum_tasks int not null default 0 check(minimum_tasks between 0 and 500),
  minimum_competency int not null default 0 check(minimum_competency between 0 and 100),
  certificate_enabled boolean not null default false,
  kind text not null check(kind in ('Penyelesaian Kursus','Kenaikan Tingkat','Penghargaan','Kelulusan Akademik','Partisipasi Workshop','Kompetensi Internal')),
  theme text not null check(theme in ('green','gold','navy')),
  signer text not null default '' check(length(signer)<=120),
  signer_role text not null default '' check(length(signer_role)<=100),
  show_logo boolean not null default true
);
create sequence public.edu_certificate_serial;
revoke all on sequence public.edu_certificate_serial from public,anon,authenticated;
create table public.edu_graduations (
  id uuid primary key default gen_random_uuid(),
  kos_id uuid not null references public.kos(id) on delete cascade,
  program_id uuid not null references public.bb_records(id) on delete cascade,
  participant_id uuid not null references public.bb_records(id) on delete cascade,
  graduated_on date not null,
  evidence jsonb not null,
  certificate_id uuid unique references public.bb_records(id) on delete restrict,
  certificate_no text unique,
  verify_token uuid unique,
  issued_at timestamptz,
  document jsonb,
  portal boolean not null default false,
  unique(program_id,participant_id)
);
create index edu_graduations_by_kos on public.edu_graduations(kos_id,program_id);
create index edu_graduations_by_person on public.edu_graduations(participant_id) where portal;
alter table public.edu_graduation_rules enable row level security;
alter table public.edu_graduations enable row level security;
revoke all on public.edu_graduation_rules,public.edu_graduations from public,anon,authenticated;
create trigger zz_kos_open_guard before insert or update or delete on public.edu_graduation_rules for each row execute function public.kos_open_guard();
create trigger zz_kos_open_guard before insert or update or delete on public.edu_graduations for each row execute function public.kos_open_guard();

create function public.edu_graduation_save_rule(p_kos uuid,p_program uuid,p jsonb) returns void
language plpgsql security definer set search_path=public as $$
begin
  perform edu_material_guard(p_kos);
  perform bb_kustom(p_kos,'settings');
  if not exists(select from edu_objects(p_kos,'program',p_program)) then raise exception 'Program tidak tersedia'; end if;
  if (p->>'certificate_enabled')::boolean and nullif(btrim(p->>'signer'),'') is null then raise exception 'Isi nama penandatangan sertifikat'; end if;
  perform pg_advisory_xact_lock(hashtext('bbno'||p_kos::text));
  insert into edu_graduation_rules values(p_program,p_kos,(p->>'minimum_attendance')::int,(p->>'minimum_score')::int,
    (p->>'minimum_materials')::int,(p->>'minimum_tasks')::int,(p->>'minimum_competency')::int,
    (p->>'certificate_enabled')::boolean,p->>'kind',p->>'theme',coalesce(btrim(p->>'signer'),''),coalesce(btrim(p->>'signer_role'),''),(p->>'show_logo')::boolean)
  on conflict(program_id) do update set minimum_attendance=excluded.minimum_attendance,minimum_score=excluded.minimum_score,
    minimum_materials=excluded.minimum_materials,minimum_tasks=excluded.minimum_tasks,minimum_competency=excluded.minimum_competency,
    certificate_enabled=excluded.certificate_enabled,kind=excluded.kind,theme=excluded.theme,signer=excluded.signer,
    signer_role=excluded.signer_role,show_logo=excluded.show_logo;
end $$;

create function public.edu_graduation_roster(p_kos uuid,p_program uuid)
returns table(id uuid,name text,number text,object_key text,class_id uuid)
language sql stable security definer set search_path=public as $$
  select p.id,p.name,p.number,p.object_key,p.class_id from edu_eval_people(p_kos) p
  where p_program=any(p.programs)
    or exists(select from edu_evaluations e where e.kos_id=p_kos and e.program_id=p_program and e.participant_id=p.id)
    or exists(select from edu_graduations g where g.kos_id=p_kos and g.program_id=p_program and g.participant_id=p.id)
    or exists(select from edu_schedule_rows(p_kos) s where s.program_id=p_program and s.status<>'Dibatalkan' and p.id=any(s.participants))
$$;

create function public.edu_graduation_evidence(p_kos uuid,p_program uuid,p_person uuid) returns jsonb
language sql stable security definer set search_path=public as $$
  with metrics as (select edu_eval_metrics(p_kos,p_person,p_program) m),
  enrolled as (select coalesce((select min(a.starts_on) from edu_admissions a where a.kos_id=p_kos and a.program_id=p_program
      and a.participant_id=p_person and a.status='Diterima'),
      (select (r.created_at at time zone 'Asia/Jakarta')::date from bb_records r where r.id=p_person and r.kos_id=p_kos)) since),
  sessions as materialized (select s.* from edu_schedule_rows(p_kos) s where s.program_id=p_program
    and s.status<>'Dibatalkan' and (s.status='Selesai' or s.start_at+make_interval(mins=>s.minutes)<=now())),
  attendance as (select count(*) total,count(*) filter(where a.status='Hadir') present
    from sessions s left join edu_att_records(p_kos,array(select id from sessions),p_person) a on a.session_id=s.id::text
    where a.id is not null or ((s.start_at at time zone 'Asia/Jakarta')::date>=(select since from enrolled)
      and exists(select from edu_schedule_people(p_kos,s.class_id,s.participants) p where p.id=p_person))),
  learning as (
    select count(*) filter(where l.kind not in ('Tugas','Ujian')) materials,
      count(*) filter(where l.kind in ('Tugas','Ujian') and q.answer is not null) tasks
    from edu_lesson_progress q join edu_lessons l on l.id=q.lesson_id and l.kos_id=p_kos and l.program_id=p_program
    where q.participant_id=p_person
  ), measurements as (
    select round(100.0*a.present/nullif(a.total,0),2) attendance,(m->>'progress')::numeric score,
      round(100.0*(m->>'achieved')::numeric/nullif((m->>'total')::numeric,0),2) competency,
      l.materials,l.tasks,a.total,a.present,m->'indicators' indicators
    from attendance a cross join metrics cross join learning l
  )
  select jsonb_build_object('measurements',to_jsonb(v),'criteria',coalesce(to_jsonb(r)-'kos_id'-'program_id','{}'),
    'eligible',r.program_id is not null and
      (r.minimum_attendance=0 or coalesce(v.attendance>=r.minimum_attendance,false)) and
      (r.minimum_score=0 or coalesce(v.score>=r.minimum_score,false)) and
      v.materials>=r.minimum_materials and v.tasks>=r.minimum_tasks and
      (r.minimum_competency=0 or coalesce(v.competency>=r.minimum_competency,false)))
  from measurements v left join edu_graduation_rules r on r.program_id=p_program and r.kos_id=p_kos
$$;

create function public.edu_graduation_catalog(p_kos uuid,p_program uuid default null) returns jsonb
language plpgsql stable security definer set search_path=public as $$
begin
  perform edu_material_guard(p_kos);
  if p_program is not null and not exists(select from edu_objects(p_kos,'program',p_program)) then raise exception 'Program tidak tersedia'; end if;
  return edu_class_catalog(p_kos)-'participants'||jsonb_build_object(
    'rules',coalesce((select jsonb_agg(to_jsonb(r)-'kos_id') from edu_graduation_rules r where r.kos_id=p_kos),'[]'),
    'rows',case when p_program is null then '[]'::jsonb else coalesce((
      select jsonb_agg(to_jsonb(p)||jsonb_build_object('evidence',x.data-'measurements'||
        jsonb_build_object('measurements',(x.data->'measurements')-'indicators'),
        'graduated_on',g.graduated_on,'certificate_no',g.certificate_no,'certificate_id',g.certificate_id)
        order by p.name,p.id)
      from edu_graduation_roster(p_kos,p_program) p
      left join edu_graduations g on g.kos_id=p_kos and g.program_id=p_program and g.participant_id=p.id
      cross join lateral (select edu_graduation_evidence(p_kos,p_program,p.id) data) x
    ),'[]') end,
    'trend',coalesce((select jsonb_agg(jsonb_build_object('month',m.month::date,'total',(
      select count(*) from edu_graduations g where g.kos_id=p_kos and (p_program is null or g.program_id=p_program)
        and g.graduated_on>=m.month::date and g.graduated_on<(m.month+interval '1 month')::date
    )) order by m.month) from generate_series(date_trunc('month',now() at time zone 'Asia/Jakarta')-interval '3 months',
      date_trunc('month',now() at time zone 'Asia/Jakarta'),interval '1 month') m(month)),'[]'),
    'summary',coalesce((select jsonb_agg(jsonb_build_object('program_id',g.program_id,'graduated',g.graduated,'issued',g.issued))
      from (select program_id,count(*) graduated,count(certificate_id) issued from edu_graduations where kos_id=p_kos group by program_id) g),'[]'));
end $$;

create function public.edu_graduation_detail(p_kos uuid,p_program uuid,p_person uuid) returns jsonb
language plpgsql stable security definer set search_path=public as $$
begin
  perform edu_material_guard(p_kos);
  if not exists(select from edu_graduation_roster(p_kos,p_program) where id=p_person) then raise exception 'Peserta belum terhubung ke program'; end if;
  return jsonb_build_object('evidence',edu_graduation_evidence(p_kos,p_program,p_person),
    'graduation',(select to_jsonb(g)-'kos_id' from edu_graduations g where g.kos_id=p_kos and g.program_id=p_program and g.participant_id=p_person));
end $$;

create function public.edu_graduation_issue(p_kos uuid,p_program uuid,p_people uuid[],p_date date,p_issue boolean,p_portal boolean)
returns jsonb language plpgsql security definer set search_path=public as $$
declare p record; rule edu_graduation_rules; g edu_graduations; proof jsonb; person uuid; program bb_records;
  cert uuid; obj uuid; code text; token uuid; business text; logo text; total int:=0; docs int:=0;
begin
  perform edu_material_guard(p_kos);
  perform bb_kustom(p_kos,'settings');
  if p_people is null or cardinality(p_people) not between 1 and 50 or array_position(p_people,null) is not null
    or p_date is null or p_date>(now() at time zone 'Asia/Jakarta')::date then raise exception 'Pilih 1–50 peserta dan tanggal yang sudah tiba'; end if;
  perform pg_advisory_xact_lock(hashtext('bbno'||p_kos::text));
  select * into program from edu_objects(p_kos,'program',p_program);
  if not found then raise exception 'Program tidak tersedia'; end if;
  select * into rule from edu_graduation_rules where kos_id=p_kos and program_id=p_program;
  if not found then raise exception 'Atur kriteria kelulusan program terlebih dahulu'; end if;
  if p_issue and (not rule.certificate_enabled or rule.signer='') then raise exception 'Aktifkan sertifikat dan isi penandatangan di template program'; end if;
  select k.name,case when rule.show_logo and k.profile->>'logo_path' ~ ('^'||p_kos::text||'/logo-[0-9a-f]{10}\.jpg$')
    then k.profile->>'logo_path' end into business,logo from kos k where k.id=p_kos;
  if p_issue then
    select id into obj from bb_objects where kos_id=p_kos and key='sertifikat' and active;
    if obj is null then raise exception 'Catatan sertifikat belum aktif'; end if;
  end if;
  for person in select distinct value from unnest(p_people) value order by value loop
    select * into p from edu_graduation_roster(p_kos,p_program) where id=person;
    if not found then raise exception 'Peserta belum terhubung ke program'; end if;
    select * into g from edu_graduations where kos_id=p_kos and program_id=p_program and participant_id=person for update;
    if not found then
      proof:=edu_graduation_evidence(p_kos,p_program,person);
      if not coalesce((proof->>'eligible')::boolean,false) then raise exception 'Syarat kelulusan belum terpenuhi untuk %',p.name; end if;
      insert into edu_graduations(kos_id,program_id,participant_id,graduated_on,evidence)
      values(p_kos,p_program,person,p_date,proof) returning * into g;
      total:=total+1;
    end if;
    if p_issue and g.certificate_id is null then
      select e.certificate_id into cert from edu_evaluations e
        where e.kos_id=p_kos and e.program_id=p_program and e.participant_id=person and e.certificate_id is not null
          and exists(select from edu_objects(p_kos,'sertifikat',e.certificate_id))
        order by e.assessment_on desc limit 1;
      if cert is null then
        cert:=gen_random_uuid();
        perform bb_record_save(cert,p_kos,obj,jsonb_build_object('nama',left('Sertifikat · '||program.title,120),
          'peserta',person,'tanggal',g.graduated_on),null);
      end if;
      token:=gen_random_uuid();
      code:='PRS-'||to_char(g.graduated_on,'YYYY')||'-'||to_char(nextval('public.edu_certificate_serial'),'FM00000000');
      update edu_graduations set certificate_id=cert,certificate_no=code,verify_token=token,issued_at=now(),portal=coalesce(p_portal,false),
        document=jsonb_build_object('business',business,'logo_path',logo,'name',p.name,'program',program.title,'kind',rule.kind,'theme',rule.theme,
          'signer',rule.signer,'signer_role',rule.signer_role,'number',code,'date',g.graduated_on,'token',token)
      where id=g.id;
      docs:=docs+1;
    end if;
  end loop;
  return jsonb_build_object('graduated',total,'issued',docs);
end $$;

create function public.edu_graduation_certificate(p_kos uuid,p_id uuid) returns jsonb
language plpgsql stable security definer set search_path=public as $$
begin
  perform edu_material_guard(p_kos);
  return (select jsonb_build_object('document',g.document,'portal',g.portal,'participant_id',g.participant_id,'program_id',g.program_id)
    from edu_graduations g where g.kos_id=p_kos and g.certificate_id=p_id
    and exists(select from edu_objects(p_kos,'sertifikat',g.certificate_id)));
end $$;

create function public.edu_graduation_verify(p_token uuid) returns jsonb
language sql stable security definer set search_path=public as $$
  select jsonb_build_object('number',g.certificate_no,'business',g.document->>'business','program',g.document->>'program',
    'kind',g.document->>'kind','date',g.graduated_on,'recipient',left(g.document->>'name',1)||'•••')
  from edu_graduations g
  where g.verify_token=p_token and edu_ready(g.kos_id)
    and exists(select from edu_objects(g.kos_id,'sertifikat',g.certificate_id))
$$;

create function public.edu_graduation_portal(p_token uuid) returns jsonb
language plpgsql stable security definer set search_path=public as $$
declare pass edu_attendance_passes:=edu_material_pass(p_token);
begin
  return coalesce((select jsonb_agg(g.document order by issued_at desc)
    from edu_graduations g where g.kos_id=pass.kos_id and g.participant_id=pass.participant_id and g.portal and g.document is not null
      and exists(select from edu_eval_people(pass.kos_id) p where p.id=pass.participant_id)
      and exists(select from edu_objects(g.kos_id,'sertifikat',g.certificate_id))),'[]');
end $$;

-- Existing structured evaluations can open the graduation workflow; this RPC can no longer bypass it.
create or replace function public.edu_eval_certificate(p_kos uuid,p_id uuid) returns uuid
language plpgsql security definer set search_path=public as $$
declare e edu_evaluations; cert uuid;
begin
  perform edu_material_guard(p_kos);
  select * into e from edu_evaluations where id=p_id and kos_id=p_kos;
  if not found then raise exception 'Evaluasi tidak ditemukan'; end if;
  perform edu_graduation_issue(p_kos,e.program_id,array[e.participant_id],(now() at time zone 'Asia/Jakarta')::date,true,false);
  select certificate_id into cert from edu_graduations where kos_id=p_kos and program_id=e.program_id and participant_id=e.participant_id;
  return cert;
end $$;

revoke all on function public.edu_graduation_save_rule(uuid,uuid,jsonb),public.edu_graduation_roster(uuid,uuid),
  public.edu_graduation_evidence(uuid,uuid,uuid),public.edu_graduation_catalog(uuid,uuid),public.edu_graduation_detail(uuid,uuid,uuid),
  public.edu_graduation_issue(uuid,uuid,uuid[],date,boolean,boolean),public.edu_graduation_certificate(uuid,uuid),
  public.edu_graduation_verify(uuid),public.edu_graduation_portal(uuid) from public,anon,authenticated;
grant execute on function public.edu_graduation_save_rule(uuid,uuid,jsonb),public.edu_graduation_catalog(uuid,uuid),
  public.edu_graduation_detail(uuid,uuid,uuid),public.edu_graduation_issue(uuid,uuid,uuid[],date,boolean,boolean),
  public.edu_graduation_certificate(uuid,uuid) to authenticated;
grant execute on function public.edu_graduation_verify(uuid),public.edu_graduation_portal(uuid) to anon,authenticated;
