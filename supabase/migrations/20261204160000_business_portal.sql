-- Education already handles its own admissions. Offer the portal editor by default
-- while retaining the explicit module setting and the existing publication entitlement.
update public.modules set applies_to=array_append(applies_to,'kustom')
where code in ('u_halaman','u_crm') and not ('kustom'=any(applies_to));

do $$
declare src text:=pg_get_functiondef('public.module_on(uuid,text)'::regprocedure);
  needle text:='select (m.core or exists (';
  page_source text:=pg_get_functiondef('public.public_page_view(text)'::regprocedure);
  crm_check text:='or not module_on(k.id, ''u_crm'')';
begin
  if position(needle in src)=0 or position(crm_check in page_source)=0 then
    raise exception 'Portal module guards changed';
  end if;
  execute replace(src,needle,'select (m.core or (m.code=''u_halaman'' and edu_ready(k.id) and not exists (
      select 1 from business_modules pref where pref.kos_id=k.id and pref.module_code=m.code
    )) or exists (');
  execute replace(page_source,crm_check,'or (not edu_ready(k.id) and not module_on(k.id, ''u_crm''))');
end $$;

create or replace function public.edu_public_workspace(p_slug text) returns uuid
language sql stable security definer set search_path=public as $$
  select pg.kos_id from public_pages pg where pg.slug=lower(p_slug) and pg.enabled and pg.show_prices
    and pg.catalog_mode<>'tidak' and plan_has(pg.kos_id,'portal_bisnis') and module_on(pg.kos_id,'u_halaman') and edu_ready(pg.kos_id);
$$;

create table public.business_portal_settings (
  kos_id uuid primary key references public.kos(id) on delete cascade,
  theme jsonb not null default '{}'::jsonb
);
create table public.business_portal_visits (
  kos_id uuid not null references public.kos(id) on delete cascade,
  day date not null,
  visitor text not null,
  section text not null check (section in ('portal','pendaftaran')),
  primary key(kos_id,day,visitor,section)
);
alter table public.business_portal_settings enable row level security;
alter table public.business_portal_visits enable row level security;
revoke all on public.business_portal_settings,public.business_portal_visits from public,anon,authenticated;

create function public.business_portal_manage(p_kos uuid,p_theme jsonb default null) returns jsonb
language plpgsql security definer set search_path=public as $$
declare theme_data jsonb; hidden jsonb;
begin
  if not coalesce(member_in('settings',p_kos),false) then raise exception 'Tidak punya akses';end if;
  if p_theme is not null then
    if not exists(select from kos where id=p_kos and owner_id=auth.uid()) then raise exception 'Hanya pemilik yang dapat mengubah tampilan';end if;
    select coalesce(jsonb_agg(key),'[]') into hidden
    from (select distinct value as key from jsonb_array_elements_text(
      case when jsonb_typeof(p_theme->'hidden')='array' then p_theme->'hidden' else '[]'::jsonb end)
      where value ~ '^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$' limit 500) ids;
    theme_data:=jsonb_build_object(
      'color',case when p_theme->>'color' in ('hijau','biru','ungu','gelap') then p_theme->>'color' else 'hijau' end,
      'facilities',left(trim(coalesce(p_theme->>'facilities','')),1800),
      'testimonials',left(trim(coalesce(p_theme->>'testimonials','')),1800),
      'show_gallery',p_theme->>'show_gallery' is distinct from 'false',
      'show_about',p_theme->>'show_about' is distinct from 'false',
      'hidden',hidden);
    insert into business_portal_settings as s(kos_id,theme) values(p_kos,theme_data)
    on conflict(kos_id) do update set theme=excluded.theme;
  end if;
  return jsonb_build_object(
    'theme',coalesce((select theme from business_portal_settings where kos_id=p_kos),'{}'::jsonb),
    'visit_days',coalesce((select jsonb_agg(to_jsonb(d) order by d.day) from (
      select day,count(*) filter(where section='portal') as visits,count(*) filter(where section='pendaftaran') as forms
      from business_portal_visits where kos_id=p_kos and day >= (now() at time zone 'Asia/Jakarta')::date-29 group by day) d),'[]'::jsonb)
  );
end $$;

create function public.business_portal_theme(p_slug text) returns jsonb
language sql stable security definer set search_path=public as $$
  select coalesce(s.theme,'{}'::jsonb)-'hidden'||jsonb_build_object('education',edu_ready(pg.kos_id))
  from public_pages pg join kos k on k.id=pg.kos_id
  left join business_portal_settings s on s.kos_id=pg.kos_id
  where pg.slug=lower(p_slug) and pg.enabled and k.closed_at is null and k.suspended_at is null
    and k.setup_status='active' and plan_has(pg.kos_id,'portal_bisnis') and module_on(pg.kos_id,'u_halaman')
$$;

create function public.business_portal_visit(p_slug text,p_visitor text,p_section text) returns void
language plpgsql security definer set search_path=public as $$
begin
  if p_visitor !~ '^[a-f0-9]{64}$' or p_section not in ('portal','pendaftaran') then return;end if;
  insert into business_portal_visits(kos_id,day,visitor,section)
  select pg.kos_id,(now() at time zone 'Asia/Jakarta')::date,p_visitor,p_section
  from public_pages pg join kos k on k.id=pg.kos_id
  where pg.slug=lower(p_slug) and pg.enabled and k.closed_at is null and k.suspended_at is null
    and k.setup_status='active' and plan_has(pg.kos_id,'portal_bisnis') and module_on(pg.kos_id,'u_halaman')
  on conflict do nothing;
  delete from business_portal_visits v where v.kos_id=(select kos_id from public_pages where slug=lower(p_slug))
    and v.day<(now() at time zone 'Asia/Jakarta')::date-35;
end $$;

-- Apply publication filtering on both the public catalog and direct submissions.
do $$
declare src text:=pg_get_functiondef('public.edu_catalog_data(uuid,boolean)'::regprocedure);
  needle text:='where not p_public or coalesce(p.active,true)';
begin
  if position(needle in src)=0 then raise exception 'Education catalog visibility changed';end if;
  execute replace(src,needle,needle||' and not exists(select from business_portal_settings portal_settings
    where portal_settings.kos_id=p_kos and portal_settings.theme->''hidden'' ? r.id::text)');
end $$;

create or replace function public.edu_admission_public(p_slug text,p jsonb,p_hash text) returns jsonb
language plpgsql security definer set search_path=public as $$
declare workspace uuid:=edu_public_workspace(p_slug);
begin
  if workspace is null or coalesce(p_hash,'') !~ '^[a-f0-9]{64}$' or p->>'consent' is distinct from 'true' then
    raise exception 'Pendaftaran online tidak tersedia';
  end if;
  if exists(select from edu_packages pkg join business_portal_settings cfg on cfg.kos_id=pkg.kos_id
    where pkg.kos_id=workspace and pkg.id::text=p->>'package_id' and cfg.theme->'hidden' ? pkg.program_id::text)
    then raise exception 'Paket aktif tidak tersedia';end if;
  return edu_admission_create(workspace,p,p_hash);
end $$;

revoke all on function public.business_portal_manage(uuid,jsonb),public.business_portal_theme(text),public.business_portal_visit(text,text,text) from public,anon,authenticated;
grant execute on function public.business_portal_manage(uuid,jsonb) to authenticated;
grant execute on function public.business_portal_theme(text) to anon,authenticated;
grant execute on function public.business_portal_visit(text,text,text) to service_role;

do $$
declare src text:=pg_get_functiondef('public.edu_admission_list(uuid)'::regprocedure);
  marker text:='to_jsonb(a)-''device_hash''-''request_key''';
begin
  if position(marker in src)=0 then raise exception 'Admission listing changed';end if;
  execute replace(src,marker,marker||' || jsonb_build_object(''payment_status'',case
    when member_in(''finance'',p_kos) or member_in(''settings'',p_kos) then
      (select st.label from bb_records bill join bb_statuses st on st.id=bill.status_id
        where bill.id=a.bill_id and bill.kos_id=p_kos and bill.archived_at is null) end)');
end $$;
