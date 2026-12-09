-- Expose only aggregate operational counts and the education storefront's public
-- slug. Never return guardian identities, invitations, pass tokens, or member emails.
create function public.edu_access_summary(p_kos uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare counts jsonb; portal jsonb;
begin
  if p_kos is null or auth.uid() is null or not public.edu_ready(p_kos) or not (
    exists(select 1 from public.kos k where k.id=p_kos and k.owner_id=auth.uid())
    or coalesce(public.member_can(p_kos,'settings'),false)
  ) then
    raise exception 'Ringkasan akses pendidikan tidak tersedia' using errcode='42501';
  end if;
  counts:=jsonb_build_object(
    'owners',(select count(*) from public.kos_members m where m.kos_id=p_kos and m.active and m.role='pemilik'),
    'admins',(select count(*) from public.kos_members m where m.kos_id=p_kos and m.active and m.role='pengelola'),
    'teachers',(select count(*) from public.edu_instructors i
      join public.staff s on s.id=i.staff_id and s.kos_id=i.kos_id and s.active
      where i.kos_id=p_kos),
    'participants',(select count(*) from public.bb_records r
      join public.bb_objects o on o.kos_id=r.kos_id and o.id=r.object_id and o.active and o.key in ('siswa','peserta')
      where r.kos_id=p_kos and r.archived_at is null),
    'guardians',(select count(distinct f.user_id) from public.edu_portal_family f
      join public.edu_attendance_passes a on a.participant_id=f.participant_id and a.kos_id=p_kos
        and a.token_hash=sha256(convert_to(f.pass_token::text,'UTF8')) and a.expires_at>now()
      join auth.users u on u.id=f.user_id and u.email_confirmed_at is not null and lower(u.email)=f.email
      join public.bb_records r on r.id=f.participant_id and r.kos_id=a.kos_id and r.archived_at is null
      join public.bb_objects o on o.id=r.object_id and o.kos_id=r.kos_id and o.active and o.key in ('siswa','peserta')
      where private.edu_setting_enabled(p_kos,'modules','participant_portal')
        and private.edu_setting_enabled(p_kos,'portal','guardian')
    )
  );
  select jsonb_build_object('slug',case when live.available then p.slug end,
    'published',coalesce(live.available,false),
    'admissions',coalesce(live.available,false) and private.edu_setting_enabled(p_kos,'modules','admissions')
      and private.edu_setting_enabled(p_kos,'portal','registration'))
  into portal from public.public_pages p
  cross join lateral (select public.edu_public_workspace(p.slug)=p_kos as available) live
  where p.kos_id=p_kos and p.enabled;
  return jsonb_build_object('counts',counts,'public_portal',
    coalesce(portal,jsonb_build_object('slug',null,'published',false,'admissions',false)));
end
$$;
revoke all on function public.edu_access_summary(uuid) from public,anon,authenticated;
grant execute on function public.edu_access_summary(uuid) to authenticated;
