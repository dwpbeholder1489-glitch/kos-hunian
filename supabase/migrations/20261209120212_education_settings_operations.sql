-- Disabling a module pauses new operational writes; no data or payment
-- history is deleted. Already-posted financial entries remain in Finance.
-- This only adds restrictions to the existing RPC role and plan checks.
do $migration$
declare patch record; src text; at_pos integer; gate text; sep constant text:=E'\nbegin\n';
begin
  for patch in select * from (values
    ('edu_program_save(uuid,uuid,jsonb)','programs'),
    ('edu_package_save(uuid,uuid,jsonb)','programs'),
    ('edu_class_save(uuid,uuid,jsonb)','classes'),
    ('edu_class_action(uuid,uuid,uuid,text)','classes'),
    ('edu_schedule_preview(uuid,uuid,jsonb)','schedule'),
    ('edu_schedule_save(uuid,uuid,jsonb)','schedule'),
    ('edu_schedule_status(uuid,uuid,text)','schedule'),
    ('edu_instructor_save(uuid,jsonb)','instructors'),
    ('edu_instructor_review(uuid,uuid,date,jsonb)','instructors'),
    ('edu_instructor_post_honor(uuid,uuid,date,numeric)','instructors'),
    ('edu_att_save(uuid,uuid,jsonb,jsonb)','attendance'),
    ('edu_att_rule_save(uuid,jsonb)','attendance'),
    ('edu_chapter_save(uuid,uuid,jsonb)','materials'),
    ('edu_lesson_save(uuid,uuid,jsonb)','materials'),
    ('edu_material_review(uuid,uuid,uuid,integer,text,boolean)','assignments'),
    ('edu_eval_save(uuid,uuid,jsonb)','evaluation'),
    ('edu_graduation_save_rule(uuid,uuid,jsonb)','certificates'),
    ('edu_graduation_issue(uuid,uuid,uuid[],date,boolean,boolean)','certificates'),
    ('edu_bill_create(uuid,jsonb)','billing'),
    ('edu_comm_save(uuid,uuid,jsonb)','communication')
  ) as x(signature,key)
  loop
    src:=pg_get_functiondef(to_regprocedure('public.'||patch.signature));
    at_pos:=strpos(src,sep);
    if src is null or at_pos=0 then raise exception 'Periksa fungsi pendidikan: %',patch.signature; end if;
    gate:=format(E'  if not public.member_can(p_kos,'''') then raise exception ''Akses pendidikan ditolak'' using errcode=''42501''; end if;\n  if not private.edu_setting_enabled(p_kos,''modules'',%L) then\n    raise exception ''Modul pendidikan nonaktif'';\n  end if;\n',patch.key);
    if patch.key='materials' and patch.signature like 'edu_lesson_save(%' then
      gate:=gate||$body$  if p->>'kind' in ('Tugas','Ujian') and not private.edu_setting_enabled(p_kos,'modules','assignments') then
    raise exception 'Modul Tugas & Ujian nonaktif';
  end if;
$body$;
    end if;
    execute substring(src from 1 for at_pos+length(sep)-1)||gate||substring(src from at_pos+length(sep));
  end loop;

  src:=pg_get_functiondef('public.edu_admission_photo_prepare(text,uuid,text,integer)'::regprocedure);
  if strpos(src,'if workspace is null or')=0 then raise exception 'Periksa pendaftaran foto'; end if;
  execute replace(src,'if workspace is null or','if workspace is null or not private.edu_setting_enabled(workspace,''modules'',''admissions'') or not private.edu_setting_enabled(workspace,''portal'',''registration'') or');

  src:=pg_get_functiondef('public.edu_comm_dispatch()'::regprocedure);
  if strpos(src,'and edu_ready(kos_id)')=0 or strpos(src,'and edu_ready(e.kos_id)')=0 then
    raise exception 'Periksa pengiriman pengumuman pendidikan';
  end if;
  src:=replace(src,'and edu_ready(kos_id)',$body$and edu_ready(kos_id)
    and private.edu_setting_enabled(kos_id,'modules','communication')
    and coalesce((select (cfg.settings->>'notifications')::boolean from public.edu_settings cfg
      where cfg.kos_id=edu_comm_announcements.kos_id),true)$body$);
  execute replace(src,'and edu_ready(e.kos_id)',$body$and edu_ready(e.kos_id)
    and private.edu_setting_enabled(e.kos_id,'modules','communication')$body$);
end
$migration$;
