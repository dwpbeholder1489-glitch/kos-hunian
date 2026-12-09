-- Preserve signatures and grants. Fail closed if an older or newer function body
-- no longer matches: do not install only a subset of portal visibility rules.
do $migration$
declare
  patch record;
  source text;
begin
  for patch in
    select * from (values
      ('public.edu_public_workspace(text)',
        'and edu_ready(pg.kos_id);',
        'and edu_ready(pg.kos_id) and private.edu_setting_enabled(pg.kos_id,''modules'',''public_portal'');'),
      ('public.edu_admission_public(text,jsonb,text)',
        'if workspace is null or',
        'if workspace is null or not private.edu_setting_enabled(workspace,''modules'',''admissions'') or not private.edu_setting_enabled(workspace,''portal'',''registration'') or'),
      ('public.edu_portal(text)',
        'jsonb_build_object(''business'',k.name)',
        'jsonb_build_object(''business'',k.name,''admissions_enabled'',private.edu_setting_enabled(k.id,''modules'',''admissions'') and private.edu_setting_enabled(k.id,''portal'',''registration''))'),
      ('public.edu_material_pass(uuid)',
        'if not found or not edu_ready(p.kos_id) then',
        'if not found or not edu_ready(p.kos_id) or not private.edu_setting_enabled(p.kos_id,''modules'',''participant_portal'') then'),
      ('public.edu_att_portal(uuid,uuid)',
        'if not found or not edu_ready(pass.kos_id) then',
        'if not found or not edu_ready(pass.kos_id) or not private.edu_setting_enabled(pass.kos_id,''modules'',''participant_portal'') or not private.edu_setting_enabled(pass.kos_id,''modules'',''attendance'') then'),
      ('public.edu_portal_invite(uuid,uuid,text)',
        'token:=edu_att_pass(p_kos,p_person,false);',
        $body$if not private.edu_setting_enabled(p_kos,'modules','participant_portal')
           or not private.edu_setting_enabled(p_kos,'portal','guardian') then
          raise exception 'Akses wali tidak aktif';
        end if;
        token:=edu_att_pass(p_kos,p_person,false);$body$),
      -- Replace the guard in both the invitation UPDATE and family list SELECT.
      ('public.edu_portal_family_access(uuid)',
        'and edu_ready(a.kos_id)',
        $body$and edu_ready(a.kos_id)
          and private.edu_setting_enabled(a.kos_id,'modules','participant_portal')
          and private.edu_setting_enabled(a.kos_id,'portal','guardian')$body$),
      ('public.edu_material_portal(uuid)',
        'begin',
        $body$begin
        if not private.edu_setting_enabled(pass.kos_id,'portal','materials')
           or not private.edu_setting_enabled(pass.kos_id,'modules','materials') then return '[]'::jsonb; end if;
        $body$),
      ('public.edu_material_portal(uuid)',
        '''score'',q.score,''feedback'',q.feedback,',
        $body$'score',case when private.edu_setting_enabled(pass.kos_id,'portal','grades') then q.score end,
        'feedback',case when private.edu_setting_enabled(pass.kos_id,'portal','grades') then q.feedback end,$body$),
      ('public.edu_material_portal(uuid)',
        'left join edu_lesson_progress q on q.lesson_id=l.id and q.participant_id=pass.participant_id)',
        $body$left join edu_lesson_progress q on q.lesson_id=l.id and q.participant_id=pass.participant_id
        where l.kind not in ('Tugas','Ujian') or private.edu_setting_enabled(pass.kos_id,'modules','assignments'))$body$),
      ('public.edu_material_complete(uuid,uuid,text)',
        'if not found then raise exception ''Materi tidak tersedia''; end if;',
        $body$if not found
           or not private.edu_setting_enabled(pass.kos_id,'portal','materials')
           or not private.edu_setting_enabled(pass.kos_id,'modules','materials')
           or (lesson.kind in ('Tugas','Ujian') and not private.edu_setting_enabled(pass.kos_id,'modules','assignments'))
          then raise exception 'Materi tidak tersedia'; end if;$body$),
      ('public.edu_material_files(uuid,uuid)',
        'where id=p_lesson) then raise exception ''Materi tidak tersedia'';',
        $body$where id=p_lesson and (kind not in ('Tugas','Ujian') or private.edu_setting_enabled(pass.kos_id,'modules','assignments')))
           or not private.edu_setting_enabled(pass.kos_id,'portal','materials')
           or not private.edu_setting_enabled(pass.kos_id,'modules','materials')
          then raise exception 'Materi tidak tersedia';$body$),
      ('public.edu_eval_portal(uuid)',
        'begin',
        $body$begin
        if not private.edu_setting_enabled(pass.kos_id,'portal','grades')
           or not private.edu_setting_enabled(pass.kos_id,'modules','evaluation') then return '[]'::jsonb; end if;
        $body$),
      ('public.edu_eval_portal(uuid)',
        '''certificate'',(select c.title from edu_objects(pass.kos_id,''sertifikat'',e.certificate_id) c where c.id=e.certificate_id),',
        $body$'certificate',case when private.edu_setting_enabled(pass.kos_id,'portal','certificates')
             and private.edu_setting_enabled(pass.kos_id,'modules','certificates')
          then (select c.title from edu_objects(pass.kos_id,'sertifikat',e.certificate_id) c where c.id=e.certificate_id) end,$body$),
      ('public.edu_graduation_portal(uuid)',
        'begin',
        $body$begin
        if not private.edu_setting_enabled(pass.kos_id,'portal','certificates')
           or not private.edu_setting_enabled(pass.kos_id,'modules','certificates') then return '[]'::jsonb; end if;
        $body$),
      ('public.edu_bill_portal(uuid)',
        'begin',
        $body$begin
        if not private.edu_setting_enabled(pass.kos_id,'modules','billing') then return '[]'::jsonb; end if;
        $body$),
      ('public.edu_comm_portal_announcements(uuid)',
        'begin',
        $body$begin
        if not private.edu_setting_enabled(pass.kos_id,'modules','communication') then return '[]'::jsonb; end if;
        $body$),
      ('public.edu_comm_portal(uuid,text,jsonb)',
        'begin',
        $body$begin
        if not private.edu_setting_enabled(pass.kos_id,'modules','communication') then raise exception 'Komunikasi tidak aktif'; end if;
        $body$),
      ('public.edu_comm_portal_file(uuid,text,uuid,jsonb)',
        'begin',
        $body$begin
        if not private.edu_setting_enabled(pass.kos_id,'modules','communication') then raise exception 'Komunikasi tidak aktif'; end if;
        $body$),
      ('public.edu_comm_announcement_files(uuid,uuid)',
        'begin',
        $body$begin
        if not private.edu_setting_enabled(pass.kos_id,'modules','communication') then raise exception 'Komunikasi tidak aktif'; end if;
        $body$),
      ('public.edu_portal_home(uuid)',
        $$learning:=edu_att_person_data(pass.kos_id,pass.participant_id,true);$$,
        $body$learning:=edu_att_person_data(pass.kos_id,pass.participant_id,true);
        if not private.edu_setting_enabled(pass.kos_id,'modules','attendance') then
          learning:=learning-'totals';
          learning:=jsonb_set(learning,'{sessions}',coalesce((
            select jsonb_agg(entry.value-'status'-'late_mins'-'note'-'checked_at'-'debit'-'can_checkin' order by entry.ord)
            from jsonb_array_elements(learning->'sessions') with ordinality as entry(value,ord)
          ),'[]'::jsonb));
        end if;
        if not private.edu_setting_enabled(pass.kos_id,'modules','schedule') then
          learning:=jsonb_set(learning,'{sessions}','[]'::jsonb);
        end if;
        if not private.edu_setting_enabled(pass.kos_id,'modules','billing') and jsonb_typeof(learning->'enrollment')='object' then
          learning:=jsonb_set(learning,'{enrollment}',(learning->'enrollment')-'bill_status');
        end if;$body$),
      ('public.edu_portal_home(uuid)',
        '''business'',jsonb_build_object(''name'',k.name,''logo'',k.profile->>''logo_path''),',
        $body$'business',jsonb_build_object('name',k.name,'logo',k.profile->>'logo_path'),
          'features',jsonb_build_object(
            'schedule',private.edu_setting_enabled(k.id,'modules','schedule'),
            'attendance',private.edu_setting_enabled(k.id,'modules','attendance'),
            'materials',private.edu_setting_enabled(k.id,'portal','materials') and private.edu_setting_enabled(k.id,'modules','materials'),
            'assignments',private.edu_setting_enabled(k.id,'portal','materials') and private.edu_setting_enabled(k.id,'modules','assignments'),
            'grades',private.edu_setting_enabled(k.id,'portal','grades') and private.edu_setting_enabled(k.id,'modules','evaluation'),
            'certificates',private.edu_setting_enabled(k.id,'portal','certificates') and private.edu_setting_enabled(k.id,'modules','certificates'),
            'billing',private.edu_setting_enabled(k.id,'modules','billing'),
            'communication',private.edu_setting_enabled(k.id,'modules','communication')),$body$)
    ) as patches(signature, needle, replacement)
  loop
    source:=pg_get_functiondef(to_regprocedure(patch.signature));
    if source is null or position(patch.needle in source)=0 then
      raise exception 'Education portal signature changed: %',patch.signature;
    end if;
    if patch.signature<>'public.edu_portal_family_access(uuid)' then
      if (length(source)-length(replace(source,patch.needle,'')))/length(patch.needle)<>1 then
        raise exception 'Education portal patch is ambiguous: %',patch.signature;
      end if;
    elsif (length(source)-length(replace(source,patch.needle,'')))/length(patch.needle)<>2 then
      raise exception 'Education portal family guards changed';
    end if;
    execute replace(source,patch.needle,patch.replacement);
  end loop;
end
$migration$;
