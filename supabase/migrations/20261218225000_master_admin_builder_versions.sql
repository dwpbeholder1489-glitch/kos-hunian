-- Additive, append-only Builder drafts. The onboarding engine continues reading biz_templates.
begin;
create table public.admin_builder_versions (
  template_code text not null references public.biz_templates(code) on update cascade,
  version integer not null check (version > 0),
  spec jsonb not null check (jsonb_typeof(spec) = 'object'),
  note text not null check (length(note) between 5 and 240),
  restored_from integer,
  created_by uuid not null,
  created_at timestamptz not null default now(),
  primary key (template_code, version),
  foreign key (template_code, restored_from) references public.admin_builder_versions(template_code, version) on update cascade
);
alter table public.admin_builder_versions enable row level security;
revoke all on table public.admin_builder_versions from public, anon, authenticated;

create function public.admin_builder_catalog()
returns jsonb language plpgsql stable security definer set search_path = pg_catalog as $$
begin
  if auth.uid() is null or not coalesce(public.admin_can('system.view'), false)
    then raise exception using errcode='42501',message='Tidak punya izin Business Builder'; end if;
  return (with usage_by_template as (
    select template_code,count(*) as n from public.kos
    where template_code is not null and closed_at is null and setup_status='active'
    group by template_code
  ) select coalesce(jsonb_agg(jsonb_build_object(
    'code',t.code,'name',t.name,'engine',t.engine,'updated_at',t.updated_at,
    'active_businesses',coalesce(u.n,0),
    'categories',coalesce((select jsonb_agg(jsonb_build_object('name',c.name,'active',c.active) order by c.name)
      from public.biz_categories c where c.template=t.code),'[]'::jsonb),
    'latest_version',(select max(v.version) from public.admin_builder_versions v where v.template_code=t.code)
  ) order by t.name,t.code),'[]'::jsonb)
  from public.biz_templates t left join usage_by_template u on u.template_code=t.code);
end $$;

create function public.admin_builder_detail(p_code text,p_before integer default null)
returns jsonb language plpgsql stable security definer set search_path = pg_catalog as $$
declare t public.biz_templates%rowtype;
begin
  if auth.uid() is null or not coalesce(public.admin_can('system.view'), false)
    then raise exception using errcode='42501',message='Tidak punya izin Business Builder'; end if;
  select * into strict t from public.biz_templates where code=p_code;
  return jsonb_build_object(
    'modules',coalesce(t.spec->'modules','[]'::jsonb),
    'available_modules',coalesce((select jsonb_agg(jsonb_build_object('code',m.code,'name',m.name) order by m.name,m.code)
      from public.modules m where t.engine=any(m.applies_to) and m.status='available' and m.impl_status='production_ready' and not m.core),'[]'::jsonb),
    'history',coalesce((select jsonb_agg(jsonb_build_object('version',v.version,'note',v.note,'created_at',v.created_at,
      'restored_from',v.restored_from,'modules',coalesce(v.spec->'modules','[]'::jsonb)) order by v.version desc)
      from (select version,note,created_at,restored_from,spec from public.admin_builder_versions
        where template_code=p_code and (p_before is null or version<p_before) order by version desc limit 21) v),'[]'::jsonb));
end $$;

create function public.admin_builder_create_version(p_code text,p_note text,p_modules text[] default null,p_restore integer default null)
returns integer language plpgsql security definer set search_path = pg_catalog as $$
declare t public.biz_templates%rowtype; v_spec jsonb; v_version integer; v_note text:=btrim(p_note);
begin
  if auth.uid() is null or not coalesce(public.admin_can('system.view'),false)
    or not coalesce(public.admin_platform_owner(),false)
    then raise exception using errcode='42501',message='Hanya Owner Platform yang dapat menyimpan versi'; end if;
  if v_note is null or length(v_note) not between 5 and 240 or (p_restore is not null and p_modules is not null)
    then raise exception using errcode='22023',message='Periksa catatan atau sumber versi'; end if;
  select * into strict t from public.biz_templates where code=p_code for update;
  if p_restore is not null then
    select spec into strict v_spec from public.admin_builder_versions where template_code=p_code and version=p_restore;
  else
    v_spec:=t.spec;
    if p_modules is not null then
      if cardinality(p_modules)>100
        or cardinality(p_modules)<>(select count(distinct x.code) from unnest(p_modules) x(code))
        or exists (select 1 from unnest(p_modules) x(code)
          where not exists (select 1 from public.modules m where m.code=x.code and t.engine=any(m.applies_to)
            and m.status='available' and m.impl_status='production_ready' and not m.core)
          and not coalesce((t.spec->'modules') ? x.code,false))
      then raise exception using errcode='22023',message='Daftar modul tidak valid untuk template ini'; end if;
      v_spec:=jsonb_set(v_spec,'{modules}',to_jsonb(p_modules));
    end if;
  end if;
  select coalesce(max(version),0)+1 into v_version from public.admin_builder_versions where template_code=p_code;
  insert into public.admin_builder_versions(template_code,version,spec,note,created_by,restored_from)
  values(p_code,v_version,v_spec,v_note,auth.uid(),p_restore);
  insert into public.admin_log(actor_email,action,detail)
  values(public.actor_email(),'buat_versi_builder',jsonb_build_object('template',p_code,'version',v_version,'restored_from',p_restore));
  return v_version;
end $$;

revoke execute on function public.admin_builder_catalog(), public.admin_builder_detail(text,integer),
  public.admin_builder_create_version(text,text,text[],integer) from public,anon,authenticated;
grant execute on function public.admin_builder_catalog(), public.admin_builder_detail(text,integer),
  public.admin_builder_create_version(text,text,text[],integer) to authenticated;
commit;
