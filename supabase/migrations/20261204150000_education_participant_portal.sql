-- Family invitations use the existing participant pass and require a matching
-- verified account. Rotating or revoking the pass also revokes family access.
create table public.edu_portal_family (
  participant_id uuid primary key references public.bb_records(id) on delete cascade,
  email text not null,
  invitation_hash bytea not null unique,
  pass_token uuid not null,
  user_id uuid references auth.users(id) on delete set null
);
alter table public.edu_portal_family enable row level security;
revoke all on public.edu_portal_family from public, anon, authenticated;

create function public.edu_portal_invite(p_kos uuid,p_person uuid,p_email text) returns uuid
language plpgsql security definer set search_path=public as $$
declare invitation uuid:=gen_random_uuid(); token uuid; mail text:=lower(trim(p_email));
begin
  if not coalesce(edu_comm_manager(p_kos),false) then raise exception 'Hanya pengelola yang dapat mengundang wali';end if;
  if mail is null or length(mail)>254 or mail !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$' then
    raise exception 'Masukkan email wali yang valid';
  end if;
  token:=edu_att_pass(p_kos,p_person,false);
  insert into edu_portal_family(participant_id,email,invitation_hash,pass_token)
  values(p_person,mail,sha256(convert_to(invitation::text,'UTF8')),token)
  on conflict(participant_id) do update set email=excluded.email,invitation_hash=excluded.invitation_hash,
    pass_token=excluded.pass_token,user_id=null;
  return invitation;
end $$;

create function public.edu_portal_family_access(p_invitation uuid default null) returns jsonb
language plpgsql security definer set search_path=public as $$
declare account uuid:=auth.uid(); mail text;
begin
  select lower(email) into mail from auth.users where id=account and email_confirmed_at is not null;
  if mail is null then raise exception 'Masuk dengan email wali yang terverifikasi';end if;
  if p_invitation is not null then
    update edu_portal_family f set user_id=account
    from edu_attendance_passes a
    where f.invitation_hash=sha256(convert_to(p_invitation::text,'UTF8')) and f.email=mail
      and (f.user_id is null or f.user_id=account) and a.participant_id=f.participant_id
      and a.token_hash=sha256(convert_to(f.pass_token::text,'UTF8')) and a.expires_at>now() and edu_ready(a.kos_id);
    if not found then raise exception 'Undangan tidak berlaku untuk akun ini';end if;
  end if;
  return coalesce((select jsonb_agg(jsonb_build_object('token',f.pass_token,'name',p.title,'business',k.name) order by k.name,p.title)
    from edu_portal_family f join edu_attendance_passes a on a.participant_id=f.participant_id
      and a.token_hash=sha256(convert_to(f.pass_token::text,'UTF8')) and a.expires_at>now()
    join bb_records p on p.id=f.participant_id and p.kos_id=a.kos_id and p.archived_at is null
    join kos k on k.id=a.kos_id where f.user_id=account and f.email=mail and edu_ready(a.kos_id)), '[]');
end $$;

create function public.edu_portal_home(p_token uuid) returns jsonb
language plpgsql stable security definer set search_path=public as $$
declare pass edu_attendance_passes:=edu_material_pass(p_token); learning jsonb;
begin
  learning:=edu_att_person_data(pass.kos_id,pass.participant_id,true);
  return learning || (select jsonb_build_object(
    'business',jsonb_build_object('name',k.name,'logo',k.profile->>'logo_path'),
    'profile',jsonb_build_object('name',p.name,'number',p.number,'program',program_record.title,
      'class',class_record.title,'trainer',class_record.data->>'pelatih'),
    'progress',(select e->'progress' from jsonb_array_elements(edu_eval_portal(p_token)) e limit 1),
    'balance',(select coalesce(sum((b->>'balance')::numeric),0) from jsonb_array_elements(edu_bill_portal(p_token)) b),
    'announcement',(select a->>'title' from jsonb_array_elements(edu_comm_portal_announcements(p_token)) a limit 1),
    'sessions',coalesce((select jsonb_agg(entry.value||jsonb_build_object('trainer',s.trainer,'location',s.location,
      'minutes',s.minutes,'material',s.material) order by entry.ord)
      from jsonb_array_elements(learning->'sessions') with ordinality entry(value,ord)
      left join edu_schedule_rows(pass.kos_id) s on s.id=(entry.value->>'id')::uuid),'[]')
  ) from kos k join edu_eval_people(pass.kos_id) p on p.id=pass.participant_id
    left join bb_records program_record on program_record.id=p.programs[1] and program_record.kos_id=k.id
    left join bb_records class_record on class_record.id=p.class_id and class_record.kos_id=k.id
    where k.id=pass.kos_id);
end $$;
revoke all on function public.edu_portal_home(uuid),public.edu_portal_invite(uuid,uuid,text),public.edu_portal_family_access(uuid) from public,anon,authenticated;
grant execute on function public.edu_portal_home(uuid) to anon,authenticated;
grant execute on function public.edu_portal_invite(uuid,uuid,text),public.edu_portal_family_access(uuid) to authenticated;
