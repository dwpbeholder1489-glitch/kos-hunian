-- Pilot baca dengan sesi PRASARA. Kredensial eksternal belum diterbitkan.
create table public.assistant_read_access (
  kos_id uuid primary key references public.kos(id) on delete cascade,
  user_id uuid not null,
  enabled_at timestamptz not null default now(),
  revoked_at timestamptz
);

create table public.assistant_read_activity (
  id uuid primary key default gen_random_uuid(),
  kos_id uuid not null references public.kos(id) on delete cascade,
  user_id uuid not null,
  occurred_at timestamptz not null default clock_timestamp(),
  source text not null default 'business_assistant_pilot_check',
  action text not null,
  period_from date,
  period_to date,
  outcome text not null check (outcome in ('ok', 'invalid_period', 'report_failed'))
);

create index assistant_read_activity_scope
  on public.assistant_read_activity (kos_id, user_id, occurred_at desc);

alter table public.assistant_read_access enable row level security;
alter table public.assistant_read_activity enable row level security;
revoke all on public.assistant_read_access, public.assistant_read_activity from public, anon, authenticated;

create trigger zz_kos_open_guard before insert or update or delete on public.assistant_read_access
  for each row execute function public.kos_open_guard();
create trigger zz_kos_open_guard before insert or update or delete on public.assistant_read_activity
  for each row execute function public.kos_open_guard();

create schema if not exists prasara_private;
revoke all on schema prasara_private from public, anon, authenticated;

create function prasara_private.assistant_owner(p_kos uuid)
returns public.kos
language plpgsql stable security definer set search_path = pg_catalog, public
as $$
declare k public.kos;
begin
  select * into k from public.kos where id = p_kos and owner_id = auth.uid();
  if k.id is null or auth.jwt() ? 'client_id'
     or (auth.jwt()->>'is_anonymous') = 'true'
     or not public.member_in('finance', p_kos) then
    raise exception 'Akses Asisten Bisnis ditolak' using errcode = '42501';
  end if;
  return k;
end $$;

create function prasara_private.assistant_available(k public.kos)
returns boolean
language sql stable set search_path = pg_catalog, public
as $$
  select k.setup_status = 'active' and k.closed_at is null
    and public.plan_has(k.id, 'integrasi') and public.module_on(k.id, 'u_akuntansi');
$$;

revoke all on function prasara_private.assistant_owner(uuid),
  prasara_private.assistant_available(public.kos) from public, anon, authenticated;

create function public.assistant_read_status(p_kos uuid)
returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public
as $$
declare k public.kos := prasara_private.assistant_owner(p_kos);
begin
  return jsonb_build_object(
    'available', prasara_private.assistant_available(k),
    'enabled', exists (select 1 from public.assistant_read_access
      where kos_id = k.id and user_id = auth.uid() and revoked_at is null),
    'mode', 'read',
    'activity', coalesce((
      select jsonb_agg(to_jsonb(a) order by a.occurred_at desc) from (
        select id, occurred_at, source, action, period_from, period_to, outcome
        from public.assistant_read_activity
        where kos_id = k.id and user_id = auth.uid()
        order by occurred_at desc, id desc limit 30
      ) a
    ), '[]'::jsonb)
  );
end $$;

create function public.assistant_read_set(p_kos uuid, p_enabled boolean)
returns void
language plpgsql security definer set search_path = pg_catalog, public
as $$
declare k public.kos := prasara_private.assistant_owner(p_kos);
begin
  if p_enabled is null then raise exception 'Status akses wajib diisi' using errcode = '22023'; end if;
  perform pg_advisory_xact_lock(hashtextextended('assistant_read:' || k.id, 0));
  k := prasara_private.assistant_owner(p_kos);
  if p_enabled then
    if not prasara_private.assistant_available(k) then
      raise exception 'Pilot memerlukan bisnis aktif, Paket Pro, dan modul Pembukuan' using errcode = '42501';
    end if;
    insert into public.assistant_read_access(kos_id, user_id) values (k.id, auth.uid())
    on conflict (kos_id) do update
      set user_id = excluded.user_id, enabled_at = excluded.enabled_at, revoked_at = null
      where assistant_read_access.revoked_at is not null or assistant_read_access.user_id <> excluded.user_id;
  else
    update public.assistant_read_access set revoked_at = clock_timestamp()
    where kos_id = k.id and user_id = auth.uid() and revoked_at is null;
  end if;
end $$;

create function public.assistant_read_report(p_kos uuid, p_report text, p_from date, p_to date)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public
as $$
declare
  k public.kos := prasara_private.assistant_owner(p_kos);
  v_today date := (now() at time zone 'Asia/Jakarta')::date;
  v_result jsonb;
  v_outcome text := 'ok';
begin
  if p_report is null or p_report not in ('financials', 'cashflow') then
    raise exception 'Jenis laporan tidak didukung' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('assistant_read:' || k.id, 0));
  k := prasara_private.assistant_owner(p_kos);
  if not prasara_private.assistant_available(k) or not exists (
    select 1 from public.assistant_read_access
    where kos_id = k.id and user_id = auth.uid() and revoked_at is null
  ) then
    raise exception 'Akses baca Asisten Bisnis belum aktif' using errcode = '42501';
  end if;

  if (select count(*) from public.assistant_read_activity
      where kos_id = k.id and user_id = auth.uid()
        and occurred_at > clock_timestamp() - interval '1 minute') >= 10 then
    return jsonb_build_object('ok', false, 'code', 'rate_limited');
  end if;

  if p_from is null or p_to is null or not isfinite(p_from) or not isfinite(p_to)
     or p_from > p_to or p_to > v_today then
    v_outcome := 'invalid_period';
  elsif p_to - p_from > 400 then
    v_outcome := 'invalid_period';
  else
    begin
      v_result := case p_report
        when 'financials' then public.biz_financials(k.id, p_from, p_to)
        when 'cashflow' then public.acct_cashflow(k.id, p_from, p_to)
      end;
    exception when others then
      -- Subtransaksi report dibatalkan sebelum status gagal dicatat.
      v_outcome := 'report_failed';
    end;
  end if;

  insert into public.assistant_read_activity(kos_id, user_id, action, period_from, period_to, outcome)
  values (k.id, auth.uid(), p_report, p_from, p_to, v_outcome);

  if v_outcome <> 'ok' then
    return jsonb_build_object('ok', false, 'code', v_outcome);
  end if;

  return jsonb_build_object('ok', true, 'mode', 'read', 'report', p_report,
    'business_id', k.id, 'currency', 'IDR', 'data', v_result);
end $$;

revoke all on function public.assistant_read_status(uuid), public.assistant_read_set(uuid, boolean),
  public.assistant_read_report(uuid, text, date, date) from public, anon, authenticated;
grant execute on function public.assistant_read_status(uuid), public.assistant_read_set(uuid, boolean),
  public.assistant_read_report(uuid, text, date, date) to authenticated;
