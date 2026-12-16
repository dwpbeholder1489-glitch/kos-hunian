
-- Explicit, deny-by-default access. Grant/revoke from a privileged operator only.
create table public.owner_terminal_access (
  user_id uuid primary key references auth.users(id) on delete cascade,
  granted_at timestamptz not null default now(),
  revoked_at timestamptz
);
alter table public.owner_terminal_access enable row level security;
revoke all on public.owner_terminal_access from public, anon, authenticated;
grant select on public.owner_terminal_access to authenticated;
create policy owner_terminal_read_own_grant on public.owner_terminal_access for select to authenticated
  using (user_id = (select auth.uid()) and revoked_at is null and coalesce((select auth.jwt()->>'is_anonymous'),'false') = 'false');

create table public.owner_terminal_preferences (
  user_id uuid primary key references public.owner_terminal_access(user_id) on delete cascade,
  settings jsonb not null,
  updated_at timestamptz not null default now(),
  constraint owner_terminal_preferences_shape check ((
    jsonb_typeof(settings) = 'object'
    and settings ?& array['theme','density','workspace','landing','hideValues','collapsed','locale','currency']
    and settings - array['theme','density','workspace','landing','hideValues','collapsed','locale','currency'] = '{}'::jsonb
    and settings->>'theme' in ('light','dark','system')
    and settings->>'density' in ('compact','comfortable')
    and settings->>'landing' in ('','monitor','portfolio','capital','intelligence','settings')
    and settings->>'locale' in ('id-ID','en-US')
    and settings->>'currency' in ('IDR','USD','SGD','EUR')
    and jsonb_typeof(settings->'hideValues') = 'boolean'
    and jsonb_typeof(settings->'collapsed') = 'boolean'
    and jsonb_typeof(settings->'workspace') = 'string'
    and (settings->>'workspace' in ('all','personal') or settings->>'workspace' ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$')
  ) is true)
);
alter table public.owner_terminal_preferences enable row level security;
revoke all on public.owner_terminal_preferences from public, anon, authenticated;
grant select, insert, update on public.owner_terminal_preferences to authenticated;
create policy owner_terminal_read_own_preferences on public.owner_terminal_preferences for select to authenticated
  using (user_id = (select auth.uid()) and exists(select 1 from public.owner_terminal_access a where a.user_id = (select auth.uid())));
create policy owner_terminal_create_own_preferences on public.owner_terminal_preferences for insert to authenticated
  with check (user_id = (select auth.uid()) and exists(select 1 from public.owner_terminal_access a where a.user_id = (select auth.uid()))
    and case when settings->>'workspace' in ('all','personal') then true
      when settings->>'workspace' ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then exists(
        select 1 from public.kos k where k.id=(settings->>'workspace')::uuid and k.suspended_at is null
          and public.is_member_any(k.id)) else false end);
create policy owner_terminal_change_own_preferences on public.owner_terminal_preferences for update to authenticated
  using (user_id = (select auth.uid()) and exists(select 1 from public.owner_terminal_access a where a.user_id = (select auth.uid())))
  with check (user_id = (select auth.uid()) and exists(select 1 from public.owner_terminal_access a where a.user_id = (select auth.uid()))
    and case when settings->>'workspace' in ('all','personal') then true
      when settings->>'workspace' ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then exists(
        select 1 from public.kos k where k.id=(settings->>'workspace')::uuid and k.suspended_at is null
          and public.is_member_any(k.id)) else false end);

create table public.owner_terminal_access_audit (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  event text not null check(event='open'),
  occurred_at timestamptz not null default now()
);
alter table public.owner_terminal_access_audit enable row level security;
revoke all on public.owner_terminal_access_audit from public, anon, authenticated;
grant insert (user_id,event) on public.owner_terminal_access_audit to authenticated;
create policy owner_terminal_append_own_audit on public.owner_terminal_access_audit for insert to authenticated
  with check (user_id = (select auth.uid()) and exists(select 1 from public.owner_terminal_access a where a.user_id = (select auth.uid())));
