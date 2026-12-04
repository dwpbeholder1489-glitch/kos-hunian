-- Structured assessments project completed scores into the existing Evaluasi Builder records.
create table public.edu_evaluations (
  id uuid primary key default gen_random_uuid(),
  kos_id uuid not null references public.kos(id) on delete cascade,
  participant_id uuid not null references public.bb_records(id) on delete cascade,
  program_id uuid not null references public.bb_records(id) on delete restrict,
  lesson_id uuid references public.edu_lessons(id) on delete set null,
  record_id uuid unique references public.bb_records(id) on delete restrict,
  certificate_id uuid unique references public.bb_records(id) on delete restrict,
  title text not null check(length(trim(title)) between 1 and 120),
  kind text not null check(kind in ('Teori','Praktik','Kombinasi','Tugas','Proyek')),
  assessment_on date not null,
  assessor text not null check(length(trim(assessor)) between 1 and 120),
  objective text not null default '' check(length(objective)<=2000),
  strengths text not null default '' check(length(strengths)<=2000),
  improvement text not null default '' check(length(improvement)<=2000),
  recommendation text not null default '' check(length(recommendation)<=2000),
  target numeric(5,2) not null check(target between 1 and 100),
  indicators jsonb not null check(jsonb_typeof(indicators)='array' and jsonb_array_length(indicators) between 1 and 30),
  score numeric(5,2) check(score between 0 and 100),
  published boolean not null default false check(not published or score is not null),
  updated_at timestamptz not null default now()
);
create index edu_evaluation_person on public.edu_evaluations(kos_id,participant_id,program_id,assessment_on desc);
alter table public.edu_evaluations enable row level security;
revoke all on public.edu_evaluations from public,anon,authenticated;
create trigger zz_kos_open_guard before insert or update or delete on public.edu_evaluations for each row execute function public.kos_open_guard();

create function public.edu_eval_people(p_kos uuid)
returns table(id uuid,name text,number text,object_key text,class_id uuid,programs uuid[])
language sql stable security definer set search_path=public as $$
  select r.id,r.title,coalesce(r.data->>'nomor_peserta',r.number),o.key,c.id,
    array(select distinct id from (
      select p.id from bb_records p join bb_objects po on po.id=p.object_id and po.key='program' and po.active
      where p.kos_id=p_kos and p.archived_at is null and p.id::text in (r.data->>'program',c.data->>'program')
      union select a.program_id from edu_admissions a where a.kos_id=p_kos and a.participant_id=r.id and a.status='Diterima'
    ) all_programs)
  from bb_records r join bb_objects o on o.id=r.object_id and o.kos_id=p_kos and o.key in ('siswa','peserta') and o.active
  left join bb_records c on c.id::text=r.data->>'kelas_id' and c.kos_id=p_kos and c.archived_at is null
  where r.kos_id=p_kos and r.archived_at is null
$$;

create function public.edu_eval_metrics(p_kos uuid,p_person uuid,p_program uuid,p_public boolean default false)
returns jsonb language sql stable security definer set search_path=public as $$
  with evidence as (
    select distinct on (i->>'key') i from edu_evaluations e cross join lateral jsonb_array_elements(e.indicators) i
    where e.kos_id=p_kos and e.participant_id=p_person and e.program_id=p_program
      and e.score is not null and (not p_public or e.published)
    order by i->>'key', e.assessment_on desc,e.updated_at desc,e.id desc
  )
  select jsonb_build_object('progress',round(sum((i->>'normalized')::numeric*(i->>'weight')::numeric)/nullif(sum((i->>'weight')::numeric),0),2),
    'achieved',count(*) filter(where (i->>'normalized')::numeric >= (i->>'target')::numeric),'total',count(*),
    'indicators',coalesce(jsonb_agg(i order by i->>'label'),'[]'))
  from evidence
$$;

create function public.edu_eval_save(p_kos uuid,p_id uuid,p jsonb) returns uuid
language plpgsql security definer set search_path=public as $$
declare old edu_evaluations; program uuid:=(p->>'program_id')::uuid; person uuid:=(p->>'participant_id')::uuid;
  lesson uuid:=nullif(p->>'lesson_id','')::uuid; saved uuid:=coalesce(p_id,gen_random_uuid());
  entry jsonb; clean jsonb:='[]'; item_key text; keys text[]:='{}'; method text; raw text; result numeric;
  scale numeric; weight numeric; goal numeric; total numeric:=0; weighted numeric:=0; missing int:=0; score numeric;
  target numeric:=(p->>'target')::numeric; assessed date:=(p->>'assessment_on')::date; publish boolean:=coalesce((p->>'published')::boolean,false);
  rec uuid; obj uuid;
begin
  perform edu_material_guard(p_kos);
  if not exists(select from edu_objects(p_kos,'program',program)) or not exists(select from edu_eval_people(p_kos) where id=person)
    then raise exception 'Peserta atau program tidak tersedia'; end if;
  if lesson is not null and not exists(select from edu_lessons where id=lesson and kos_id=p_kos and program_id=program)
    then raise exception 'Materi atau tugas tidak sesuai program'; end if;
  if p_id is not null then
    select * into old from edu_evaluations where id=p_id and kos_id=p_kos for update;
    if not found then raise exception 'Evaluasi tidak ditemukan'; end if;
    if old.participant_id<>person or old.program_id<>program then raise exception 'Peserta dan program evaluasi yang sudah disimpan tidak dapat diubah'; end if;
  end if;
  if jsonb_typeof(p->'indicators') is distinct from 'array' or jsonb_array_length(p->'indicators') not between 1 and 30 then
    raise exception 'Isi 1 sampai 30 indikator penilaian'; end if;
  for entry in select value from jsonb_array_elements(p->'indicators') loop
    item_key:=edu_schedule_key(entry->>'label');
    if item_key='' or length(item_key)>100 or item_key=any(keys) then raise exception 'Nama indikator harus unik (maksimum 100 karakter)'; end if;
    keys:=array_append(keys,item_key);
    method:=entry->>'method';
    if method is null or method not in ('Angka','Huruf','Persentase','Rubrik','Checklist','Lulus/Tidak Lulus')
      then raise exception 'Metode penilaian tidak valid'; end if;
    if coalesce(entry->>'aspect','') not in ('Teori','Praktik','Umum') then raise exception 'Aspek penilaian tidak valid'; end if;
    weight:=(entry->>'weight')::numeric; goal:=(entry->>'target')::numeric;
    if weight is null or weight not between 0.01 and 100 or goal is null or goal not between 1 and 100
      or length(coalesce(entry->>'note',''))>1000 or length(coalesce(entry->>'descriptor',''))>1000 then raise exception 'Bobot, target atau catatan indikator tidak valid'; end if;
    scale:=case when method in ('Angka','Rubrik') then (entry->>'max')::numeric else 100 end;
    if scale is null or scale not between 1 and 10000 or (method='Rubrik' and (scale>10 or trunc(scale)<>scale)) then raise exception 'Skala penilaian tidak valid'; end if;
    raw:=nullif(trim(entry->>'value'),'');
    if raw is null then result:=null;missing:=missing+1;
    elsif method='Huruf' then
      result:=case upper(raw) when 'A' then 100 when 'B' then 85 when 'C' then 70 when 'D' then 55 when 'E' then 40 end;
    elsif method='Checklist' then
      result:=case raw when 'Ya' then 100 when 'Tidak' then 0 end;
    elsif method='Lulus/Tidak Lulus' then
      result:=case raw when 'Lulus' then 100 when 'Tidak Lulus' then 0 end;
    else
      if raw !~ '^[0-9]{1,5}(\.[0-9]{1,4})?$' or raw::numeric>scale or (method='Rubrik' and (trunc(raw::numeric)<>raw::numeric)) then raise exception 'Nilai indikator di luar skala'; end if;
      result:=round(raw::numeric/scale*100,4);
    end if;
    if raw is not null and result is null then raise exception 'Nilai indikator tidak sesuai metode'; end if;
    total:=total+weight;
    weighted:=weighted+coalesce(result*weight,0);
    clean:=clean||jsonb_build_array(jsonb_build_object('key',item_key,'label',trim(entry->>'label'),'method',method,
      'aspect',entry->>'aspect','max',scale,'weight',weight,'target',goal,'value',raw,'normalized',result,
      'descriptor',coalesce(entry->>'descriptor',''),'note',coalesce(entry->>'note','')));
  end loop;
  if total<>100 then raise exception 'Jumlah bobot indikator harus 100%%'; end if;
  if missing=0 then
    if assessed>(now() at time zone 'Asia/Jakarta')::date then raise exception 'Tanggal hasil evaluasi belum tiba'; end if;
    score:=round(weighted/total,2);
  elsif publish or old.record_id is not null then
    raise exception 'Lengkapi semua nilai untuk menerbitkan atau memperbarui hasil';
  end if;
  if old.certificate_id is not null and (score<target or not publish) then raise exception 'Evaluasi ini sudah digunakan untuk sertifikat. Hasil harus tetap memenuhi target dan terbit'; end if;
  if score is not null then
    select id into obj from bb_objects where kos_id=p_kos and key='evaluasi' and active;
    if obj is null then raise exception 'Catatan evaluasi belum aktif'; end if;
    rec:=coalesce(old.record_id,gen_random_uuid());
    perform bb_record_save(rec,p_kos,obj,jsonb_build_object('nama',trim(p->>'title'),'peserta',person,'tanggal',assessed,'progres',score,
      'catatan',left(concat_ws(E'\n',nullif(p->>'strengths',''),nullif(p->>'improvement',''),nullif(p->>'recommendation','')),2000)),null);
  end if;
  insert into edu_evaluations(id,kos_id,program_id,participant_id,lesson_id,record_id,title,kind,assessment_on,assessor,objective,strengths,improvement,recommendation,target,indicators,score,published)
  values(saved,p_kos,program,person,lesson,rec,trim(p->>'title'),p->>'kind',assessed,trim(p->>'assessor'),coalesce(p->>'objective',''),
    coalesce(p->>'strengths',''),coalesce(p->>'improvement',''),coalesce(p->>'recommendation',''),target,clean,score,publish)
  on conflict(id) do update set lesson_id=excluded.lesson_id,record_id=excluded.record_id,title=excluded.title,kind=excluded.kind,
    assessment_on=excluded.assessment_on,assessor=excluded.assessor,objective=excluded.objective,strengths=excluded.strengths,
    improvement=excluded.improvement,recommendation=excluded.recommendation,target=excluded.target,indicators=excluded.indicators,
    score=excluded.score,published=excluded.published,updated_at=now();
  return saved;
end $$;

create function public.edu_eval_catalog(p_kos uuid) returns jsonb
language plpgsql stable security definer set search_path=public as $$
begin
  perform edu_material_guard(p_kos);
  return edu_class_catalog(p_kos)-'participants'||jsonb_build_object(
    'people',coalesce((select jsonb_agg(to_jsonb(r) order by r.name) from edu_eval_people(p_kos) r),'[]'),
    'evaluations',coalesce((select jsonb_agg(to_jsonb(e)-'indicators'-'objective'-'strengths'-'improvement'-'recommendation'
      order by e.assessment_on desc,e.updated_at desc) from edu_evaluations e where e.kos_id=p_kos),'[]'),
    'progress',coalesce((select jsonb_agg(to_jsonb(x)) from (
      select e.participant_id,e.program_id,edu_eval_metrics(p_kos,e.participant_id,e.program_id)-'indicators' as metrics
      from (select distinct participant_id,program_id from edu_evaluations where kos_id=p_kos and score is not null) e) x),'[]'),
    'lessons',coalesce((select jsonb_agg(jsonb_build_object('id',id,'name',title,'program_id',program_id) order by title)
      from edu_lessons where kos_id=p_kos),'[]'),
    'instructors',to_jsonb(edu_instructor_options(p_kos)));
end $$;

create function public.edu_eval_detail(p_kos uuid,p_id uuid) returns jsonb
language plpgsql stable security definer set search_path=public as $$
begin
  perform edu_material_guard(p_kos);
  return (select to_jsonb(e) from edu_evaluations e where e.kos_id=p_kos and (e.id=p_id or e.record_id=p_id));
end $$;

create function public.edu_eval_history(p_kos uuid,p_person uuid,p_program uuid) returns jsonb
language plpgsql stable security definer set search_path=public as $$
begin
  perform edu_material_guard(p_kos);
  if not exists(select from edu_eval_people(p_kos) where id=p_person) then raise exception 'Peserta tidak tersedia'; end if;
  return jsonb_build_object(
    'metrics',edu_eval_metrics(p_kos,p_person,p_program),
    'history',coalesce((select jsonb_agg(jsonb_build_object('id',id,'title',title,'score',score,'date',assessment_on,'published',published,
      'recommendation',recommendation,'strengths',strengths,'improvement',improvement,'target',target) order by assessment_on desc,updated_at desc)
      from edu_evaluations where kos_id=p_kos and participant_id=p_person and program_id=p_program),'[]'),
    'legacy',coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'title',r.title,'date',r.data->>'tanggal','score',r.data->>'progres') order by r.updated_at desc)
      from edu_objects(p_kos,'evaluasi') r where r.data->>'peserta'=p_person::text and not exists(select from edu_evaluations e where e.record_id=r.id)),'[]'),
    'attendance',(select jsonb_build_object('present',count(*) filter(where a.status='Hadir'),'total',count(*)) from edu_att_records(p_kos,null,p_person) a
      join edu_schedule_rows(p_kos) s on s.id::text=a.session_id and s.program_id=p_program and s.status<>'Dibatalkan'),
    'learning',(select jsonb_build_object('materials',count(*) filter(where l.kind not in ('Tugas','Ujian') and q.completed_at is not null),
      'tasks',count(*) filter(where l.kind in ('Tugas','Ujian') and q.answer is not null),'graded',count(*) filter(where q.score is not null))
      from edu_lesson_progress q join edu_lessons l on l.id=q.lesson_id and l.kos_id=p_kos and l.program_id=p_program where q.participant_id=p_person),
    'certificates',coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'title',r.title)) from edu_objects(p_kos,'sertifikat') r
      where r.data->>'peserta'=p_person::text),'[]'));
end $$;

create function public.edu_eval_certificate(p_kos uuid,p_id uuid) returns uuid
language plpgsql security definer set search_path=public as $$
declare e edu_evaluations; obj uuid; cert uuid;
begin
  perform edu_material_guard(p_kos);
  select * into e from edu_evaluations where id=p_id and kos_id=p_kos for update;
  if not found or not e.published or e.score is null or e.score<e.target then raise exception 'Terbitkan evaluasi yang mencapai target terlebih dahulu'; end if;
  if e.certificate_id is not null then return e.certificate_id; end if;
  select id into obj from bb_objects where kos_id=p_kos and key='sertifikat' and active;
  if obj is null then raise exception 'Modul Sertifikat belum aktif'; end if;
  cert:=gen_random_uuid();
  perform bb_record_save(cert,p_kos,obj,jsonb_build_object('nama',left('Pencapaian · '||e.title,120),'peserta',e.participant_id,
    'tanggal',(now() at time zone 'Asia/Jakarta')::date),null);
  update edu_evaluations set certificate_id=cert where id=e.id;
  return cert;
end $$;

create function public.edu_eval_portal(p_token uuid) returns jsonb
language plpgsql stable security definer set search_path=public as $$
declare pass edu_attendance_passes:=edu_material_pass(p_token);
begin
  return (with results as materialized (select * from edu_evaluations e
      where e.kos_id=pass.kos_id and e.participant_id=pass.participant_id and e.published
      and exists(select from edu_eval_people(pass.kos_id) p where p.id=pass.participant_id)),
    metrics as materialized (select d.program_id,edu_eval_metrics(pass.kos_id,pass.participant_id,d.program_id,true)->'progress' progress
      from (select distinct program_id from results) d)
    select coalesce(jsonb_agg(jsonb_build_object('id',e.id,'title',e.title,'date',e.assessment_on,'score',e.score,'target',e.target,'progress',m.progress,
    'program',r.title,'strengths',e.strengths,'improvement',e.improvement,'recommendation',e.recommendation,'assessor',e.assessor,
    'certificate',(select c.title from edu_objects(pass.kos_id,'sertifikat',e.certificate_id) c where c.id=e.certificate_id),
    'indicators',e.indicators) order by e.assessment_on desc,e.updated_at desc),'[]')
    from results e join bb_records r on r.id=e.program_id join metrics m on m.program_id=e.program_id);
end $$;

revoke all on function public.edu_eval_people(uuid),public.edu_eval_metrics(uuid,uuid,uuid,boolean),public.edu_eval_save(uuid,uuid,jsonb),
  public.edu_eval_catalog(uuid),public.edu_eval_detail(uuid,uuid),public.edu_eval_history(uuid,uuid,uuid),
  public.edu_eval_certificate(uuid,uuid),public.edu_eval_portal(uuid) from public,anon,authenticated;
grant execute on function public.edu_eval_save(uuid,uuid,jsonb),public.edu_eval_catalog(uuid),public.edu_eval_detail(uuid,uuid),
  public.edu_eval_history(uuid,uuid,uuid),public.edu_eval_certificate(uuid,uuid) to authenticated;
grant execute on function public.edu_eval_portal(uuid) to anon,authenticated;
