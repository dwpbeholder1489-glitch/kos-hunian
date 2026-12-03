-- Keep education profile photographs in the existing private attachment bucket.
alter table public.attachments drop constraint attachments_entity_check;
alter table public.attachments add constraint attachments_entity_check
  check (entity in ('bb_record','svc_order','maint_ticket','occupant','expense','project','room_item','room_inspection','contract','edu_admission','edu_instructor'));

do $$
declare source text := pg_get_functiondef('public.att_target(text,uuid)'::regprocedure);
begin
  if position('  if p_entity = ''edu_admission'' then' in source) = 0 then
    raise exception 'Attachment target signature changed';
  end if;
  execute replace(source, '  if p_entity = ''edu_admission'' then', $patch$  if p_entity = 'edu_instructor' then
    select i.kos_id, 'team,finance', 'team,finance'
      into kos_id, read_area, write_area
      from edu_instructors i join staff s on s.id=i.staff_id and s.kos_id=i.kos_id
      where i.staff_id=p_id;
    if kos_id is null then raise exception 'Data tidak ditemukan'; end if;
    perform edu_instructor_guard(kos_id);
  elsif p_entity = 'edu_admission' then$patch$);
end $$;

-- Instructor entries use staff_id, not the conventional id column.
create function public.att_edu_instructor_gone()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  update attachments
    set deleted_at=now(), deleted_by=coalesce(actor_email(),'sistem') || ' (pengajar dihapus)'
    where kos_id=old.kos_id and entity='edu_instructor' and entity_id=old.staff_id and deleted_at is null;
  return old;
end $$;
revoke all on function public.att_edu_instructor_gone() from public, anon, authenticated;

create trigger att_edu_instructor_gone after delete on public.edu_instructors
  for each row execute function public.att_edu_instructor_gone();
