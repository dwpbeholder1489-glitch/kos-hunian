-- OAuth credentials are opaque and scoped to one opted-in business.
create table prasara_private.assistant_chatgpt_grants (
  business_id uuid primary key references public.kos(id) on delete cascade,
  user_id uuid not null,
  enabled_at timestamptz not null,
  generation uuid not null default gen_random_uuid(),
  token_hash bytea unique,
  expires_at timestamptz
);

create table prasara_private.assistant_chatgpt_codes (
  code_hash bytea primary key,
  business_id uuid not null references prasara_private.assistant_chatgpt_grants(business_id) on delete cascade,
  generation uuid not null,
  challenge text not null,
  expires_at timestamptz not null
);
create index assistant_chatgpt_code_business on prasara_private.assistant_chatgpt_codes(business_id);
alter table prasara_private.assistant_chatgpt_grants enable row level security;
alter table prasara_private.assistant_chatgpt_codes enable row level security;
revoke all on prasara_private.assistant_chatgpt_grants, prasara_private.assistant_chatgpt_codes from public, anon, authenticated;

create function prasara_private.assistant_revoke_chatgpt()
returns trigger language plpgsql security definer set search_path = pg_catalog, public
as $$
begin
  delete from prasara_private.assistant_chatgpt_grants where business_id = old.kos_id;
  return new;
end $$;
revoke all on function prasara_private.assistant_revoke_chatgpt() from public, anon, authenticated;
create trigger assistant_revoke_chatgpt after update on public.assistant_read_access
for each row when ((old.user_id, old.enabled_at, old.revoked_at) is distinct from
                  (new.user_id, new.enabled_at, new.revoked_at))
execute function prasara_private.assistant_revoke_chatgpt();

alter table public.assistant_read_activity alter column source set default (
  case when current_setting('prasara.assistant_source', true) = 'chatgpt'
    then 'chatgpt' else 'business_assistant_pilot_check' end
);

create function public.assistant_chatgpt_issue(p_business uuid, p_challenge text)
returns text language plpgsql security definer set search_path = pg_catalog, public
as $$
declare
  k public.kos;
  a public.assistant_read_access;
  v_generation uuid;
  v_code text := encode(extensions.gen_random_bytes(32), 'hex');
begin
  if p_challenge is null or p_challenge !~ '^[A-Za-z0-9_-]{43}$' then
    raise exception 'PKCE tidak valid' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('assistant_read:' || p_business, 0));
  k := prasara_private.assistant_owner(p_business);
  select * into a from public.assistant_read_access
    where kos_id = k.id and user_id = auth.uid() and revoked_at is null;
  if a.kos_id is null or not prasara_private.assistant_available(k) then
    raise exception 'Aktifkan akses baca untuk bisnis ini di Integrasi' using errcode = '42501';
  end if;

  insert into prasara_private.assistant_chatgpt_grants(business_id, user_id, enabled_at)
  values (k.id, a.user_id, a.enabled_at)
  on conflict (business_id) do update set
    user_id = excluded.user_id, enabled_at = excluded.enabled_at,
    generation = gen_random_uuid(), token_hash = null, expires_at = null
  returning generation into v_generation;
  delete from prasara_private.assistant_chatgpt_codes where business_id = k.id;
  insert into prasara_private.assistant_chatgpt_codes values (
    extensions.digest(v_code, 'sha256'), k.id, v_generation, p_challenge, clock_timestamp() + interval '5 minutes'
  );
  return v_code;
end $$;

create function public.assistant_chatgpt_exchange(p_code text, p_verifier text)
returns jsonb language plpgsql security definer set search_path = pg_catalog, public
as $$
declare
  c prasara_private.assistant_chatgpt_codes;
  v_token text := encode(extensions.gen_random_bytes(32), 'hex');
  v_hash bytea;
  v_challenge text;
begin
  if p_code is null or p_code !~ '^[a-f0-9]{64}$'
     or p_verifier is null or p_verifier !~ '^[A-Za-z0-9._~-]{43,128}$' then return null; end if;
  v_hash := extensions.digest(p_code, 'sha256');
  v_challenge := rtrim(translate(encode(extensions.digest(p_verifier, 'sha256'), 'base64'), '+/', '-_'), '=');

  select * into c from prasara_private.assistant_chatgpt_codes
    where code_hash = v_hash and challenge = v_challenge and expires_at > clock_timestamp();
  if c.business_id is null then return null; end if;
  perform pg_advisory_xact_lock(hashtextextended('assistant_read:' || c.business_id, 0));
  delete from prasara_private.assistant_chatgpt_codes
    where code_hash = v_hash and expires_at > clock_timestamp();
  if not found then return null; end if;

  update prasara_private.assistant_chatgpt_grants g
    set token_hash = extensions.digest(v_token, 'sha256'), expires_at = clock_timestamp() + interval '8 hours'
    from public.assistant_read_access a
    where g.business_id = c.business_id and g.generation = c.generation
      and a.kos_id = g.business_id and a.user_id = g.user_id and a.enabled_at = g.enabled_at and a.revoked_at is null;
  if not found then return null; end if;
  return jsonb_build_object('access_token', v_token, 'token_type', 'Bearer', 'expires_in', 28800, 'scope', 'reports:read');
end $$;

create function public.assistant_chatgpt_call(p_token text, p_report text, p_from date, p_to date)
returns jsonb language plpgsql security definer
set search_path = pg_catalog, public
set request.jwt.claim.sub = ''
set request.jwt.claims = '{}'
set prasara.assistant_source = 'chatgpt'
as $$
declare
  g prasara_private.assistant_chatgpt_grants;
  k public.kos;
  v_hash bytea;
  v_report jsonb;
begin
  if p_token is null or p_token !~ '^[a-f0-9]{64}$' then return null; end if;
  v_hash := extensions.digest(p_token, 'sha256');
  select * into g from prasara_private.assistant_chatgpt_grants where token_hash = v_hash;
  if g.business_id is null then return null; end if;

  perform pg_advisory_xact_lock(hashtextextended('assistant_read:' || g.business_id, 0));
  select * into g from prasara_private.assistant_chatgpt_grants
    where token_hash = v_hash and expires_at > clock_timestamp();
  if g.business_id is null or not exists (
    select 1 from public.assistant_read_access a
    where a.kos_id = g.business_id and a.user_id = g.user_id and a.enabled_at = g.enabled_at and a.revoked_at is null
  ) then return null; end if;

  -- Canonical reporting RPCs rely on auth.uid(). Use only the identity proven by the stored grant.
  -- The function-level SET clauses restore the original context on every exit.
  perform set_config('request.jwt.claim.sub', g.user_id::text, true);
  begin
    k := prasara_private.assistant_owner(g.business_id);
    if not prasara_private.assistant_available(k) then return null; end if;
    if p_report is null then return jsonb_build_object('business_name', k.name); end if;
    v_report := public.assistant_read_report(g.business_id, p_report, p_from, p_to);
    return v_report || jsonb_build_object('business_name', k.name);
  exception when insufficient_privilege then
    return null;
  end;
end $$;

create function public.assistant_chatgpt_connection(p_business uuid, p_disconnect boolean default false)
returns boolean language plpgsql security definer set search_path = pg_catalog, public
as $$
declare k public.kos := prasara_private.assistant_owner(p_business);
begin
  if p_disconnect then
    perform pg_advisory_xact_lock(hashtextextended('assistant_read:' || k.id, 0));
    delete from prasara_private.assistant_chatgpt_grants where business_id = k.id and user_id = auth.uid();
    return false;
  end if;
  return prasara_private.assistant_available(k) and exists (
    select 1 from prasara_private.assistant_chatgpt_grants g join public.assistant_read_access a on a.kos_id = g.business_id
    where g.business_id = k.id and g.user_id = auth.uid() and g.expires_at > clock_timestamp()
      and a.user_id = g.user_id and a.enabled_at = g.enabled_at and a.revoked_at is null
  );
end $$;

revoke all on function public.assistant_chatgpt_issue(uuid, text), public.assistant_chatgpt_exchange(text, text),
  public.assistant_chatgpt_call(text, text, date, date), public.assistant_chatgpt_connection(uuid, boolean)
  from public, anon, authenticated;
grant execute on function public.assistant_chatgpt_issue(uuid, text), public.assistant_chatgpt_connection(uuid, boolean) to authenticated;
grant execute on function public.assistant_chatgpt_exchange(text, text), public.assistant_chatgpt_call(text, text, date, date) to anon;
