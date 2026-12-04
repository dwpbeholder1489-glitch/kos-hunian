-- Reserve the private object in the existing attachment ledger so failed
-- upload attempts are collected by the normal attachment cleanup.
create function public.edu_admission_photo_prepare(p_slug text,p_request uuid,p_hash text,p_size integer) returns jsonb
language plpgsql security definer set search_path=public as $$
declare workspace uuid:=edu_public_workspace(p_slug); photo_id uuid:=gen_random_uuid(); object_path text; quota integer;
begin
  if workspace is null or p_request is null or coalesce(p_hash,'') !~ '^[a-f0-9]{64}$' then
    raise exception 'Pendaftaran online tidak tersedia';
  end if;
  if p_size is null or p_size not between 1 and 1048576 then raise exception 'Foto calon peserta tidak valid';end if;
  perform pg_advisory_xact_lock(hashtextextended('foto-pendaftaran:'||workspace::text,0));
  if (select count(*) from attachments a where a.kos_id=workspace and a.created_by='portal:'||p_hash
    and a.created_at>now()-interval '1 day')>=20 then raise exception 'Batas unggahan foto hari ini tercapai';end if;
  quota:=plan_limit(workspace,'lampiran_mb');
  if quota is not null and att_usage(workspace)+p_size>quota::bigint*1048576 then
    raise exception 'Ruang foto lembaga sedang penuh. Hubungi pengelola.';
  end if;
  object_path:=workspace||'/edu_admission/'||p_request||'/'||photo_id||'.jpg';
  insert into attachments(id,kos_id,entity,entity_id,path,name,mime,size,created_by)
  values(photo_id,workspace,'edu_admission',p_request,object_path,'foto-calon-peserta.jpg','image/jpeg',p_size,'portal:'||p_hash);
  return jsonb_build_object('id',photo_id,'path',object_path);
end $$;

do $$
declare src text:=pg_get_functiondef('public.edu_admission_public(text,jsonb,text)'::regprocedure);
  marker text:='  return edu_admission_create(workspace,p,p_hash);';
begin
  if position(marker in src)=0 then raise exception 'Online admission changed';end if;
  src:=replace(src,'declare workspace uuid:=edu_public_workspace(p_slug);',
    'declare workspace uuid:=edu_public_workspace(p_slug); photo attachments; result jsonb; admission_id uuid;');
  if position('photo attachments' in src)=0 then raise exception 'Online admission declarations changed';end if;
  execute replace(src,marker,$patch$  select a.* into photo from attachments a
  where a.id=(p->>'photo_id')::uuid and a.kos_id=workspace and a.entity='edu_admission'
    and a.entity_id=(p->>'request_key')::uuid and a.created_by='portal:'||p_hash
    and a.deleted_at is null and a.uploaded_at is null and a.created_at>now()-interval '1 hour'
  for update;
  if photo.id is null or not exists(select from storage.objects o where o.bucket_id='lampiran' and o.name=photo.path) then
    raise exception 'Foto calon peserta wajib diunggah';
  end if;
  result:=edu_admission_create(workspace,p,p_hash);
  admission_id:=(result->>'id')::uuid;
  if not exists(select from attachments a where a.kos_id=workspace and a.entity='edu_admission' and a.entity_id=admission_id
    and a.name='foto-calon-peserta.jpg' and a.uploaded_at is not null and a.deleted_at is null) then
    update attachments set entity_id=admission_id,uploaded_at=now(),created_by='portal pendaftaran' where id=photo.id;
  else
    update attachments set deleted_at=now(),deleted_by='sistem (pengiriman ulang)' where id=photo.id;
  end if;
  return result;$patch$);
end $$;

revoke all on function public.edu_admission_photo_prepare(text,uuid,text,integer) from public,anon,authenticated;
grant execute on function public.edu_admission_photo_prepare(text,uuid,text,integer) to service_role;
