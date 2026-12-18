-- Read-only queue. Never return raw draft contents or change registration state.
create or replace function public.admin_registration_queue(p_status text default 'all', p_limit integer default 25, p_offset integer default 0)
returns jsonb language plpgsql stable security definer set search_path = pg_catalog as $$
declare
  v_status text := coalesce(p_status, 'all');
  v_limit int := least(greatest(coalesce(p_limit, 25), 1), 50);
  v_offset int := greatest(coalesce(p_offset, 0), 0);
  v_since timestamptz := now() - interval '90 days';
  v_result jsonb;
begin
  if auth.uid() is null or not coalesce(public.admin_can('customers.view'), false)
     or not coalesce(public.admin_role() in ('operations', 'super_admin'), false) then
    raise exception 'Tidak punya izin melihat antrean pendaftaran' using errcode = '42501';
  end if;
  if v_status not in ('all', 'unverified', 'draft_incomplete', 'workspace_exists') or v_offset > 5000 then
    raise exception 'Filter antrean pendaftaran tidak valid' using errcode = '22023';
  end if;
  with candidates as (
    select d.user_id from public.reg_drafts d where d.updated_at >= v_since
    union
    select k.owner_id from public.kos k where k.created_at >= v_since
  ), classified as (
    select u.id as user_id, u.email, w.id as business_id, w.name as business_name,
      case when w.id is not null then 'workspace_exists'
           when u.email_confirmed_at is null then 'unverified'
           else 'draft_incomplete' end as status,
      greatest(d.updated_at, w.created_at) as activity_at
    from candidates c join auth.users u on u.id = c.user_id
    left join public.reg_drafts d on d.user_id = u.id
    left join lateral (
      select k.id, k.name, k.created_at from public.kos k where k.owner_id = u.id
      order by k.created_at desc nulls last, k.id desc limit 1
    ) w on true
  ), page as (
    select * from classified where v_status = 'all' or status = v_status
    order by activity_at desc, user_id limit (v_limit + 1) offset v_offset
  )
  select jsonb_build_object(
    'rows', coalesce((select jsonb_agg(to_jsonb(s) order by s.activity_at desc, s.user_id)
      from (select * from page order by activity_at desc, user_id limit v_limit) s), '[]'::jsonb),
    'has_more', (select count(*) > v_limit from page) and v_offset + v_limit <= 5000,
    'limit', v_limit, 'offset', v_offset
  ) into v_result;
  return v_result;
end $$;
revoke all on function public.admin_registration_queue(text, integer, integer) from public, anon;
grant execute on function public.admin_registration_queue(text, integer, integer) to authenticated;
