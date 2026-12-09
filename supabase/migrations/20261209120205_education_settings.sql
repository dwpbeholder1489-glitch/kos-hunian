-- An optional overlay for education workspaces. Never rewrites business type,
-- Business Builder objects, enrollments, attendance, prices, or transactions.
create schema if not exists private;

create table public.edu_settings (
  kos_id uuid primary key references public.kos(id) on delete cascade,
  settings jsonb not null default '{}'::jsonb
    check (jsonb_typeof(settings) = 'object' and octet_length(settings::text) <= 16000),
  revision integer not null default 1 check (revision > 0),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null
);
alter table public.edu_settings enable row level security;
revoke all on table public.edu_settings from public, anon, authenticated;

create function private.edu_setting_enabled(p_kos uuid,p_group text,p_key text) returns boolean
language sql stable security definer set search_path='' as $$
  select case when p_group='modules' and p_key='inventory' then false
    else coalesce((select (s.settings #> array[p_group,p_key]) is distinct from 'false'::jsonb
      from public.edu_settings s where s.kos_id=p_kos),true) end;
$$;
revoke all on function private.edu_setting_enabled(uuid,text,text) from public,anon,authenticated;

create function public.edu_settings_get(p_kos uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare current_settings public.edu_settings;
        owner_access boolean;
begin
  select exists(select 1 from public.kos where id=p_kos and owner_id=auth.uid()) into owner_access;
  if auth.uid() is null or not public.edu_ready(p_kos) or not (owner_access or public.member_can(p_kos,'')) then
    raise exception 'Pengaturan pendidikan tidak tersedia' using errcode='42501';
  end if;
  select * into current_settings from public.edu_settings where kos_id=p_kos;
  return jsonb_build_object('settings',coalesce(current_settings.settings,'{}'),
    'revision',coalesce(current_settings.revision,0),'can_edit',owner_access);
end $$;
revoke all on function public.edu_settings_get(uuid) from public,anon,authenticated;
grant execute on function public.edu_settings_get(uuid) to authenticated;

create function private.edu_settings_validate(cfg jsonb) returns void
language plpgsql immutable set search_path='' as $$
declare f record; key_name text; w numeric; weight_total numeric:=0;
  allowed_modules text[]:=array['participants','admissions','programs','classes','schedule','instructors',
    'attendance','materials','evaluation','certificates','billing','participant_portal','communication',
    'inventory','assignments','public_portal'];
  all_fields text[]:=array['preset','methods','participant_label','instructor_label','learning_unit',
    'academic_period','class_mode','schedule_mode','modules','payment_methods','session_minutes',
    'session_quota','replacement_sessions','assessment_mode','weighting','grading_scale','rubric_enabled',
    'instructor_pay','extra_fields','portal','notifications','require_guardian'];
begin
  if jsonb_typeof(cfg) is distinct from 'object' or octet_length(cfg::text)>16000 then
    raise exception 'Format pengaturan pendidikan tidak valid';
  end if;
  if exists(select 1 from jsonb_object_keys(cfg) k where not (k=any(all_fields))) then
    raise exception 'Ada kolom pengaturan yang tidak dikenal';
  end if;
  if coalesce(cfg->>'preset','') not in ('bimbel','privat','renang','bahasa','musik','olahraga','kerja','online','kustom')
    or coalesce(cfg->>'learning_unit','') not in ('Sesi','Pertemuan','Jam','Modul')
    or coalesce(cfg->>'class_mode','') not in ('Kelompok','Privat 1:1','Rombongan belajar','Batch','Angkatan','Tim olahraga','Kelas online')
    or coalesce(cfg->>'schedule_mode','') not in ('Tetap','Fleksibel','Intensif')
    or coalesce(cfg->>'assessment_mode','') not in ('Angka','Rubrik','Kombinasi')
    or coalesce(cfg->>'grading_scale','') not in ('0–100','0–10','Huruf','Kompeten / Belum Kompeten')
    or coalesce(cfg->>'instructor_pay','') not in ('Bulanan','Per Jam','Per Sesi','Komisi') then
    raise exception 'Pilihan pengaturan tidak valid';
  end if;
  foreach key_name in array array['participant_label','instructor_label','academic_period'] loop
    if jsonb_typeof(cfg->key_name) is distinct from 'string'
      or length(trim(cfg->>key_name)) not between (case when key_name='academic_period' then 0 else 2 end)
        and (case when key_name='academic_period' then 60 else 32 end)
    then raise exception 'Periksa istilah dan periode akademik'; end if;
  end loop;
  foreach key_name in array array['replacement_sessions','rubric_enabled','notifications','require_guardian'] loop
    if jsonb_typeof(cfg->key_name) is distinct from 'boolean' then raise exception 'Sakelar pengaturan tidak valid'; end if;
  end loop;
  if jsonb_typeof(cfg->'methods') is distinct from 'array' or jsonb_typeof(cfg->'payment_methods') is distinct from 'array' then
    raise exception 'Metode tidak valid';
  end if;
  if jsonb_array_length(cfg->'methods') not between 1 and 3 or jsonb_array_length(cfg->'payment_methods') not between 1 and 5
    or exists(select 1 from jsonb_array_elements_text(cfg->'methods') v where v is null or v not in ('Luring','Daring','Hybrid'))
    or exists(select 1 from jsonb_array_elements_text(cfg->'payment_methods') v where v is null or v not in ('Tunai','Transfer bank','Transfer Bank','QRIS','E-wallet','Lainnya'))
    or (select count(distinct v) from jsonb_array_elements_text(cfg->'methods') v)<>jsonb_array_length(cfg->'methods')
    or (select count(distinct lower(v)) from jsonb_array_elements_text(cfg->'payment_methods') v)<>jsonb_array_length(cfg->'payment_methods')
  then raise exception 'Pilih metode yang tersedia tanpa duplikasi'; end if;
  if jsonb_typeof(cfg->'session_minutes') is distinct from 'number' or jsonb_typeof(cfg->'session_quota') is distinct from 'number'
     or coalesce(cfg->>'session_minutes','') !~ '^[0-9]{1,3}$' or coalesce(cfg->>'session_quota','') !~ '^[0-9]{1,3}$'
     or (cfg->>'session_minutes')::int not between 5 and 720 or (cfg->>'session_quota')::int not between 0 and 500
  then raise exception 'Durasi atau kuota sesi di luar batas'; end if;

  if jsonb_typeof(cfg->'modules') is distinct from 'object' then raise exception 'Status modul tidak valid'; end if;
  foreach key_name in array allowed_modules loop
    if jsonb_typeof(cfg->'modules'->key_name) is distinct from 'boolean' then raise exception 'Status modul tidak valid'; end if;
  end loop;
  if (cfg#>'{modules,inventory}') is distinct from 'false'::jsonb
     or exists(select 1 from jsonb_object_keys(cfg->'modules') k where not (k=any(allowed_modules))) then
    raise exception 'Modul belum tersedia';
  end if;
  if exists(select 1 from (values
      ('admissions','participants'),('admissions','programs'),('admissions','billing'),
      ('classes','participants'),('classes','programs'),('schedule','classes'),('attendance','schedule'),
      ('materials','programs'),('evaluation','participants'),('evaluation','programs'),
      ('certificates','evaluation'),('billing','participants'),('participant_portal','participants'),
      ('assignments','materials'),('public_portal','programs')) as req(module,dependency)
    where (cfg#>array['modules',req.module])='true'::jsonb
      and (cfg#>array['modules',req.dependency])='false'::jsonb) then
    raise exception 'Matikan modul yang bergantung terlebih dahulu, atau aktifkan kembali modul dasarnya';
  end if;

  if jsonb_typeof(cfg->'portal') is distinct from 'object'
     or exists(select 1 from jsonb_each(cfg->'portal') e where e.key not in ('registration','guardian','materials','grades','certificates') or jsonb_typeof(e.value)<>'boolean')
     or not ((cfg->'portal') ?& array['registration','guardian','materials','grades','certificates']) then
    raise exception 'Pengaturan akses portal tidak valid';
  end if;
  if jsonb_typeof(cfg->'weighting') is distinct from 'object'
    or not ((cfg->'weighting') ?& array['attendance','assignments','exams','practice']) then
    raise exception 'Bobot penilaian tidak valid';
  end if;
  for f in select * from jsonb_each(cfg->'weighting') loop
    if f.key not in ('attendance','assignments','exams','practice') or jsonb_typeof(f.value)<>'number'
      or f.value::text !~ '^[0-9]{1,3}$' then raise exception 'Bobot harus bilangan bulat 0–100'; end if;
    w:=f.value::text::numeric;
    if w>100 then raise exception 'Bobot harus bilangan bulat 0–100'; end if;
    weight_total:=weight_total+w;
  end loop;
  if weight_total not in (0,100) then raise exception 'Total bobot harus 100%% atau 0%% jika belum digunakan'; end if;

  if jsonb_typeof(cfg->'extra_fields') is distinct from 'array' then raise exception 'Kolom tambahan tidak valid'; end if;
  if jsonb_array_length(cfg->'extra_fields')>12 then raise exception 'Maksimal 12 kolom tambahan'; end if;
  for f in select value from jsonb_array_elements(cfg->'extra_fields') loop
    if jsonb_typeof(f.value) is distinct from 'object'
      or coalesce(f.value->>'key','') !~ '^[a-z][a-z0-9_]{0,39}$'
      or coalesce(f.value->>'key','') in ('name','phone','guardian','birth','gender','email','address','relation')
      or jsonb_typeof(f.value->'label') is distinct from 'string' or length(trim(f.value->>'label')) not between 2 and 48
      or coalesce(f.value->>'kind','') not in ('text','number','date','boolean')
      or jsonb_typeof(f.value->'required') is distinct from 'boolean'
      then raise exception 'Kolom pendaftaran tambahan tidak valid'; end if;
  end loop;
  if exists(select 1 from jsonb_array_elements(cfg->'extra_fields') e group by e->>'key' having count(*)>1) then
    raise exception 'Kode kolom tambahan tidak boleh duplikat';
  end if;
end $$;
revoke all on function private.edu_settings_validate(jsonb) from public,anon,authenticated;

create function public.edu_settings_save(p_kos uuid,p_settings jsonb,p_revision integer) returns jsonb
language plpgsql security definer set search_path='' as $$
declare saved public.edu_settings;
begin
  if auth.uid() is null or not public.edu_ready(p_kos) or not exists(
    select 1 from public.kos where id=p_kos and owner_id=auth.uid()
  ) then
    raise exception 'Hanya pemilik yang dapat mengubah pengaturan pendidikan' using errcode='42501';
  end if;
  perform private.edu_settings_validate(p_settings);
  perform pg_advisory_xact_lock(hashtextextended('edu-settings:'||p_kos::text,0));
  select * into saved from public.edu_settings where kos_id=p_kos;
  if coalesce(saved.revision,0) is distinct from p_revision then
    raise exception 'Pengaturan telah berubah. Muat ulang sebelum menyimpan' using errcode='40001';
  end if;
  if saved.settings is not distinct from p_settings then
    return jsonb_build_object('settings',saved.settings,'revision',saved.revision,'can_edit',true);
  end if;
  insert into public.edu_settings(kos_id,settings,revision,updated_by)
  values(p_kos,p_settings,1,auth.uid())
  on conflict(kos_id) do update set settings=excluded.settings,
    revision=edu_settings.revision+1,updated_at=now(),updated_by=excluded.updated_by
  returning * into saved;
  return jsonb_build_object('settings',saved.settings,'revision',saved.revision,'can_edit',true);
end $$;
revoke all on function public.edu_settings_save(uuid,jsonb,integer) from public,anon,authenticated;
grant execute on function public.edu_settings_save(uuid,jsonb,integer) to authenticated;

-- Public registration settings expose field definitions only, never saved answers.
-- Uses the existing public/plan gates and the new flag; the portal migration also
-- applies the same gates to the actual registration and upload entry points.
create function public.edu_admission_settings(p_slug text) returns jsonb
language sql stable security definer set search_path='' as $$
  select jsonb_build_object(
    'require_guardian',coalesce((s.settings->>'require_guardian')::boolean,true),
    'extra_fields',coalesce(s.settings->'extra_fields','[]'::jsonb),
    'participant_label',coalesce(s.settings->>'participant_label','Peserta'),
    'methods',coalesce(s.settings->'methods','["Luring","Daring","Hybrid"]'::jsonb))
  from (select public.edu_public_workspace(p_slug) as kos_id) w
  left join public.edu_settings s using(kos_id)
  where w.kos_id is not null
    and private.edu_setting_enabled(w.kos_id,'modules','public_portal')
    and private.edu_setting_enabled(w.kos_id,'modules','admissions')
    and private.edu_setting_enabled(w.kos_id,'portal','registration');
$$;
revoke all on function public.edu_admission_settings(text) from public,anon,authenticated;
grant execute on function public.edu_admission_settings(text) to anon,authenticated,service_role;

create function private.edu_admission_extra(p_kos uuid,p_extra jsonb) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare definitions jsonb; field jsonb; item jsonb; answer text; result jsonb:='{}';
begin
  if p_extra is not null and (jsonb_typeof(p_extra) is distinct from 'object' or octet_length(p_extra::text)>16000) then
    raise exception 'Jawaban kolom tambahan tidak valid';
  end if;
  select settings->'extra_fields' into definitions from public.edu_settings where kos_id=p_kos;
  for field in select value from jsonb_array_elements(coalesce(definitions,'[]')) loop
    item:=p_extra->(field->>'key');
    answer:=p_extra->>(field->>'key');
    if item is null or item='null'::jsonb or (jsonb_typeof(item)='string' and nullif(trim(answer),'') is null) then
      if (field->>'required')::boolean then raise exception 'Isi kolom %',field->>'label'; end if;
      continue;
    end if;
    case field->>'kind'
      when 'text' then
        if jsonb_typeof(item)<>'string' or length(answer)>500 then raise exception 'Periksa isi kolom %',field->>'label'; end if;
        item:=to_jsonb(trim(answer));
      when 'number' then
        if length(answer)>30 or answer!~'^-?[0-9]+(\.[0-9]+)?$' then raise exception 'Isi angka yang valid untuk %',field->>'label'; end if;
        item:=to_jsonb(answer::numeric);
      when 'date' then
        if answer!~'^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then raise exception 'Isi tanggal yang valid untuk %',field->>'label'; end if;
        begin
          item:=to_jsonb(answer::date);
        exception when datetime_field_overflow or invalid_datetime_format then
          raise exception 'Isi tanggal yang valid untuk %',field->>'label';
        end;
      when 'boolean' then
        if jsonb_typeof(item)<>'boolean' then raise exception 'Pilih Ya atau Tidak untuk %',field->>'label'; end if;
      else
        raise exception 'Tipe kolom pendaftaran tidak tersedia';
    end case;
    result:=result||jsonb_build_object(field->>'key',item);
  end loop;
  return result;
end $$;
revoke all on function private.edu_admission_extra(uuid,jsonb) from public,anon,authenticated;

-- Patch exact checked anchors so later upstream changes cannot silently bypass
-- protection. Preserve pricing, idempotency, quotas, photos and audit history.
do $$
declare admission text:=pg_get_functiondef('public.edu_admission_create(uuid,jsonb,text)'::regprocedure);
  decision text:=pg_get_functiondef('public.edu_admission_decide(uuid,uuid,text,text)'::regprocedure);
  reminders text:=pg_get_functiondef('public.edu_schedule_reminders()'::regprocedure);
  scheduling text:=pg_get_functiondef('public.edu_schedule_input(uuid,uuid,jsonb)'::regprocedure);
  mark_admission text:='if not edu_ready(p_kos) or request_id is null';
  mark_identity text:=$match$if length(person)<2 or length(guardian)<2 or phone !~ '^\+?[0-9]{7,16}$' or birth is null or birth > current_date
    or coalesce(p->>'gender','') not in ('Perempuan','Laki-laki') then raise exception 'Periksa identitas dan kontak wali'; end if;$match$;
  mark_extra text:=$match$'address',left(coalesce(p->>'address',''),500),'relation',left(coalesce(p->>'relation',''),40)),pkg.name,$match$;
  mark_decision text:='  perform bb_kustom(p_kos,''settings'');';
  mark_reminders text:='and edu_ready(p.kos_id) order by';
  mark_schedule text:='  if replacement is not null and';
begin
  if strpos(admission,mark_admission)=0 or strpos(admission,mark_identity)=0 or strpos(admission,mark_extra)=0
    or strpos(decision,mark_decision)=0 or strpos(reminders,mark_reminders)=0 or strpos(scheduling,mark_schedule)=0
  then raise exception 'Periksa fungsi pendidikan sebelum memasang pengaturan';end if;
  admission:=replace(admission,mark_admission,mark_admission||' or not private.edu_setting_enabled(p_kos,''modules'',''admissions'')');
  admission:=replace(admission,mark_identity,$patch$if length(person)<2 or phone !~ '^\+?[0-9]{7,16}$' or birth>current_date
    or (coalesce(p->>'gender','')<>'' and p->>'gender' not in ('Perempuan','Laki-laki'))
    or (coalesce((select (cfg.settings->>'require_guardian')::boolean from public.edu_settings cfg where cfg.kos_id=p_kos),true)
      and (length(guardian)<2 or birth is null or coalesce(p->>'gender','')=''))
    then raise exception 'Periksa identitas dan kontak pendaftaran'; end if;$patch$);
  admission:=replace(admission,mark_extra,$patch$'address',left(coalesce(p->>'address',''),500),'relation',left(coalesce(p->>'relation',''),40),
    'extra',private.edu_admission_extra(p_kos,p->'extra')),pkg.name,$patch$);
  execute admission;
  execute replace(decision,mark_decision,mark_decision||E'\n'||$patch$  if not private.edu_setting_enabled(p_kos,'modules','admissions') then raise exception 'Modul Pendaftaran nonaktif';end if;
$patch$);
  execute replace(reminders,mark_reminders,$patch$and edu_ready(p.kos_id) and private.edu_setting_enabled(p.kos_id,'modules','schedule')
      and coalesce((select (cfg.settings->>'notifications')::boolean from public.edu_settings cfg where cfg.kos_id=p.kos_id),true)
    order by$patch$);
  execute replace(scheduling,mark_schedule,$patch$  if p_id is null and coalesce(p->>'kind','Reguler')='Pengganti'
    and not coalesce((select (cfg.settings->>'replacement_sessions')::boolean from public.edu_settings cfg where cfg.kos_id=p_kos),true)
  then raise exception 'Sesi pengganti tidak aktif di Pengaturan Pendidikan';end if;
$patch$||mark_schedule);
end $$;
