-- Asisten Bisnis tahap 1: satu server MCP untuk ChatGPT & Claude, refresh token,
-- mode Baca + Pratinjau (draf transaksi yang disimpan pemilik dari PRASARA).
-- Asisten TIDAK pernah menulis transaksi: pratinjau hanya membuat draf; pemilik menekan Simpan di PRASARA
-- (sesi pemilik) dan draf dieksekusi lewat jalur yang sama dengan form Kas (expense_record / cash_entries).

-- 1. Klien OAuth per bisnis: ChatGPT dan Claude bisa terhubung bersamaan.
alter table prasara_private.assistant_chatgpt_codes drop constraint assistant_chatgpt_codes_business_id_fkey;
alter table prasara_private.assistant_chatgpt_grants
  add column client text not null default 'chatgpt' check (client in ('chatgpt', 'claude')),
  add column refresh_hash bytea unique,
  add column refresh_expires_at timestamptz,
  add column connected_at timestamptz;
alter table prasara_private.assistant_chatgpt_grants drop constraint assistant_chatgpt_grants_pkey;
alter table prasara_private.assistant_chatgpt_grants add primary key (business_id, client);
alter table prasara_private.assistant_chatgpt_codes add column client text not null default 'chatgpt';
alter table prasara_private.assistant_chatgpt_codes
  add foreign key (business_id, client) references prasara_private.assistant_chatgpt_grants(business_id, client) on delete cascade;
create index assistant_grants_token on prasara_private.assistant_chatgpt_grants(token_hash);

-- 2. Mode akses: baca saja (bawaan) atau baca + pratinjau draf.
alter table public.assistant_read_access add column allow_drafts boolean not null default false;
-- Mengaktifkan lagi setelah dicabut selalu kembali ke baca saja.
create function prasara_private.assistant_access_reset_mode()
returns trigger language plpgsql set search_path = pg_catalog, public
as $$
begin
  if old.revoked_at is not null and new.revoked_at is null or old.user_id <> new.user_id then
    new.allow_drafts := false;
  end if;
  return new;
end $$;
revoke all on function prasara_private.assistant_access_reset_mode() from public, anon, authenticated;
create trigger assistant_access_reset_mode before update on public.assistant_read_access
  for each row execute function prasara_private.assistant_access_reset_mode();

-- 3. Audit: detail & referensi transaksi.
alter table public.assistant_read_activity
  add column detail jsonb,
  add column ref_id uuid,
  drop constraint assistant_read_activity_outcome_check;
alter table public.assistant_read_activity add constraint assistant_read_activity_outcome_check
  check (outcome in ('ok', 'invalid_period', 'report_failed', 'invalid_input', 'not_allowed',
                     'draft_created', 'draft_existing', 'saved', 'rejected', 'failed'));

-- 4. Draf transaksi dari asisten.
create table prasara_private.assistant_drafts (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.kos(id) on delete cascade,
  user_id uuid not null,
  client text not null check (client in ('chatgpt', 'claude')),
  kind text not null check (kind in ('biaya', 'prive', 'pendapatan_lain')),
  date date not null,
  amount numeric(14,2) not null check (amount > 0),
  account text not null check (account in ('kas', 'bank')),
  category_id uuid,
  description text,
  idem_key text not null,
  status text not null default 'menunggu' check (status in ('menunggu', 'disimpan', 'ditolak')),
  ref_table text,
  ref_id uuid,
  created_at timestamptz not null default clock_timestamp(),
  expires_at timestamptz not null default clock_timestamp() + interval '3 days',
  decided_at timestamptz,
  unique (business_id, client, idem_key)
);
create index assistant_drafts_business on prasara_private.assistant_drafts(business_id, created_at desc);
alter table prasara_private.assistant_drafts enable row level security;
revoke all on prasara_private.assistant_drafts from public, anon, authenticated;

-- Nama akun bisnis (bawaan acct_ensure bila bagan akun belum dibuat).
create function prasara_private.assistant_account_name(p_kos uuid, p_key text)
returns text language sql stable security definer set search_path = pg_catalog, public
as $$
  select coalesce((select name from public.acct_accounts where kos_id = p_kos and sys_key = p_key),
    case p_key when 'kas' then 'Kas' when 'bank' then 'Bank' when 'prive' then 'Prive (diambil pemilik)'
      when 'pendapatan_lain' then 'Pendapatan lain' when 'beban_operasional' then 'Beban operasional'
      when 'aset_tetap' then 'Aset tetap & investasi' when 'beban_lain' then 'Beban non-operasional' else p_key end);
$$;
revoke all on function prasara_private.assistant_account_name(uuid, text) from public, anon, authenticated;

-- 5. Pemeriksaan transaksi (satu sumber untuk pratinjau asisten DAN tombol Simpan di PRASARA).
create function prasara_private.assistant_tx_check(
  p_kos uuid, p_kind text, p_date date, p_amount numeric, p_account text, p_category uuid, p_description text,
  p_except uuid default null
) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public
as $$
declare
  v_today date := (now() at time zone 'Asia/Jakarta')::date;
  problems jsonb := '[]';
  warnings jsonb := '[]';
  c public.expense_categories;
  v_debit text; v_credit text;
  v_dup jsonb;
  v_effect text;
begin
  if p_kind is null or p_kind not in ('biaya', 'prive', 'pendapatan_lain') then
    problems := problems || jsonb_build_object('field', 'jenis', 'message', 'Jenis harus biaya, prive, atau pendapatan_lain.');
  end if;
  if p_amount is null or p_amount < 1 or p_amount > 999999999999 or p_amount <> trunc(p_amount) then
    problems := problems || jsonb_build_object('field', 'jumlah', 'message', 'Jumlah harus rupiah bulat lebih dari 0.');
  end if;
  if p_date is null then
    problems := problems || jsonb_build_object('field', 'tanggal', 'message', 'Tanggal wajib diisi (YYYY-MM-DD).');
  elsif p_date > v_today then
    problems := problems || jsonb_build_object('field', 'tanggal', 'message', 'Tanggal tidak boleh setelah hari ini (WIB).');
  elsif public.acct_period_closed(p_kos, p_date) then
    problems := problems || jsonb_build_object('field', 'tanggal', 'message', 'Periode pembukuan bulan itu sudah ditutup.');
  elsif p_date < v_today - 31 then
    warnings := warnings || jsonb_build_object('code', 'tanggal_lama', 'message', 'Tanggal lebih dari 31 hari yang lalu. Pastikan memang transaksi lama.');
  end if;
  if p_account is null or p_account not in ('kas', 'bank') then
    problems := problems || jsonb_build_object('field', 'akun', 'message', 'Akun harus kas atau bank. Tanyakan pemilik bila belum jelas.');
  end if;
  if length(p_description) > 200 then
    problems := problems || jsonb_build_object('field', 'keterangan', 'message', 'Keterangan maksimal 200 huruf.');
  end if;
  if p_kind = 'biaya' then
    if p_category is null then
      problems := problems || jsonb_build_object('field', 'kategori', 'message', 'Pilih kategori biaya dari daftar bisnis ini.');
    else
      select * into c from public.expense_categories where id = p_category and kos_id = p_kos;
      if c.id is null then
        problems := problems || jsonb_build_object('field', 'kategori', 'message', 'Kategori biaya tidak ditemukan di bisnis ini.');
      end if;
    end if;
  elsif p_category is not null then
    problems := problems || jsonb_build_object('field', 'kategori', 'message', 'Kategori hanya untuk jenis biaya.');
  end if;

  -- Kemungkinan dobel (tidak memblokir; pemilik yang memutuskan).
  select coalesce(jsonb_agg(d order by d->>'tanggal' desc), '[]') into v_dup from (
    select jsonb_build_object('sumber', 'PRASARA', 'tanggal', e.date, 'jumlah', e.amount, 'akun', e.account,
             'keterangan', e.description, 'kategori', (select name from public.expense_categories where id = e.category_id)) d
      from public.expenses e
     where p_kind = 'biaya' and e.kos_id = p_kos and e.amount = p_amount and e.date between p_date - 3 and p_date + 3
    union all
    select jsonb_build_object('sumber', 'PRASARA', 'tanggal', x.date, 'jumlah', x.amount, 'akun', x.account, 'keterangan', x.description)
      from public.cash_entries x
     where p_kind in ('prive', 'pendapatan_lain') and x.kos_id = p_kos and x.kind = p_kind and x.amount = p_amount
       and x.date between p_date - 3 and p_date + 3
    union all
    select jsonb_build_object('sumber', 'Draf asisten', 'tanggal', a.date, 'jumlah', a.amount, 'akun', a.account, 'keterangan', a.description)
      from prasara_private.assistant_drafts a
     where a.business_id = p_kos and a.kind = p_kind and a.amount = p_amount and a.status = 'menunggu'
       and a.expires_at > clock_timestamp() and a.date between p_date - 3 and p_date + 3
       and a.id is distinct from p_except
    limit 10
  ) s;
  if jsonb_array_length(v_dup) > 0 then
    warnings := warnings || jsonb_build_object('code', 'mungkin_dobel',
      'message', 'Ada catatan dengan jumlah sama dalam 3 hari. Periksa apakah ini transaksi yang sama.');
  end if;

  v_debit := case p_kind
    when 'biaya' then case coalesce(c.kind, 'operasional') when 'operasional' then 'beban_operasional' when 'modal' then 'aset_tetap' else 'beban_lain' end
    when 'prive' then 'prive' else p_account end;
  v_credit := case p_kind when 'pendapatan_lain' then 'pendapatan_lain' else p_account end;
  v_effect := case
    when p_kind = 'biaya' and coalesce(c.kind, 'operasional') = 'modal' then 'Menambah aset tetap dan mengurangi saldo ' || coalesce(p_account, '?') || '. Tidak mengurangi laba bulan ini.'
    when p_kind = 'biaya' then 'Mengurangi laba dan saldo ' || coalesce(p_account, '?') || '.'
    when p_kind = 'prive' then 'Mengurangi saldo ' || coalesce(p_account, '?') || ' dan ekuitas pemilik. Bukan biaya, tidak mengurangi laba.'
    else 'Menambah laba (pendapatan di luar usaha utama) dan saldo ' || coalesce(p_account, '?') || '.' end;

  return jsonb_build_object(
    'ok', jsonb_array_length(problems) = 0,
    'problems', problems, 'warnings', warnings, 'duplicates', v_dup,
    'category', case when c.id is null then null else jsonb_build_object('id', c.id, 'name', c.name, 'kind', c.kind) end,
    'effect', v_effect,
    'journal', case when jsonb_array_length(problems) = 0 then jsonb_build_array(
      jsonb_build_object('akun', prasara_private.assistant_account_name(p_kos, v_debit), 'debit', p_amount, 'kredit', 0),
      jsonb_build_object('akun', prasara_private.assistant_account_name(p_kos, v_credit), 'debit', 0, 'kredit', p_amount)
    ) else '[]'::jsonb end
  );
end $$;
revoke all on function prasara_private.assistant_tx_check(uuid, text, date, numeric, text, uuid, text, uuid) from public, anon, authenticated;

create function prasara_private.assistant_draft_json(d prasara_private.assistant_drafts)
returns jsonb language sql stable security definer set search_path = pg_catalog, public
as $$
  select jsonb_build_object(
    'id', d.id, 'business_id', d.business_id, 'client', d.client, 'jenis', d.kind, 'tanggal', d.date,
    'jumlah', d.amount, 'akun', d.account, 'kategori_id', d.category_id,
    'kategori', (select name from public.expense_categories where id = d.category_id),
    'keterangan', d.description, 'status', d.status,
    'kedaluwarsa', d.status = 'menunggu' and d.expires_at <= clock_timestamp(),
    'ref_table', d.ref_table, 'ref_id', d.ref_id,
    'created_at', d.created_at, 'expires_at', d.expires_at, 'decided_at', d.decided_at,
    'path', '/integrasi?tab=asisten&draf=' || d.id);
$$;
revoke all on function prasara_private.assistant_draft_json(prasara_private.assistant_drafts) from public, anon, authenticated;

-- 6. Pemilik masuk dengan kredensial asisten: grant yang masih sah.
create function prasara_private.assistant_grant_owner(g prasara_private.assistant_chatgpt_grants)
returns public.kos language plpgsql stable security definer set search_path = pg_catalog, public
as $$
declare k public.kos;
begin
  if g.business_id is null or not exists (
    select 1 from public.assistant_read_access a
    where a.kos_id = g.business_id and a.user_id = g.user_id and a.enabled_at = g.enabled_at and a.revoked_at is null
  ) then return null; end if;
  select b.* into k
  from public.kos b join public.kos_members m on m.kos_id = b.id
  where b.id = g.business_id and b.owner_id = g.user_id and b.suspended_at is null
    and m.user_id = g.user_id and m.active and m.role = 'pemilik';
  if k.id is null or not prasara_private.assistant_available(k) then return null; end if;
  return k;
end $$;
revoke all on function prasara_private.assistant_grant_owner(prasara_private.assistant_chatgpt_grants) from public, anon, authenticated;

-- 7. OAuth: kode, token, refresh (rotasi). Klien = 'chatgpt' | 'claude'.
create function public.assistant_oauth_issue(p_business uuid, p_challenge text, p_client text)
returns text language plpgsql security definer set search_path = pg_catalog, public
as $$
declare
  k public.kos;
  a public.assistant_read_access;
  v_generation uuid;
  v_code text := encode(extensions.gen_random_bytes(32), 'hex');
begin
  if p_client is null or p_client not in ('chatgpt', 'claude') then
    raise exception 'Klien tidak dikenal' using errcode = '22023';
  end if;
  if p_challenge is null or p_challenge !~ '^[A-Za-z0-9_-]{43}$' then
    raise exception 'PKCE tidak valid' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('assistant_read:' || p_business, 0));
  k := prasara_private.assistant_owner(p_business);
  select * into a from public.assistant_read_access
    where kos_id = k.id and user_id = auth.uid() and revoked_at is null;
  if a.kos_id is null or not prasara_private.assistant_available(k) then
    raise exception 'Aktifkan akses Asisten Bisnis untuk bisnis ini di Integrasi' using errcode = '42501';
  end if;

  insert into prasara_private.assistant_chatgpt_grants(business_id, client, user_id, enabled_at)
  values (k.id, p_client, a.user_id, a.enabled_at)
  on conflict (business_id, client) do update set
    user_id = excluded.user_id, enabled_at = excluded.enabled_at,
    generation = gen_random_uuid(), token_hash = null, expires_at = null,
    refresh_hash = null, refresh_expires_at = null
  returning generation into v_generation;
  delete from prasara_private.assistant_chatgpt_codes where business_id = k.id and client = p_client;
  insert into prasara_private.assistant_chatgpt_codes(code_hash, business_id, generation, challenge, expires_at, client)
  values (extensions.digest(v_code, 'sha256'), k.id, v_generation, p_challenge, clock_timestamp() + interval '5 minutes', p_client);
  return v_code;
end $$;

create function prasara_private.assistant_new_tokens(p_business uuid, p_client text)
returns jsonb language plpgsql security definer set search_path = pg_catalog, public
as $$
declare
  v_token text := encode(extensions.gen_random_bytes(32), 'hex');
  v_refresh text := encode(extensions.gen_random_bytes(32), 'hex');
begin
  update prasara_private.assistant_chatgpt_grants
     set token_hash = extensions.digest(v_token, 'sha256'), expires_at = clock_timestamp() + interval '8 hours',
         refresh_hash = extensions.digest(v_refresh, 'sha256'), refresh_expires_at = clock_timestamp() + interval '30 days',
         connected_at = coalesce(connected_at, clock_timestamp())
   where business_id = p_business and client = p_client;
  return jsonb_build_object('access_token', v_token, 'token_type', 'Bearer', 'expires_in', 28800,
    'refresh_token', v_refresh, 'scope', 'reports:read drafts:write');
end $$;
revoke all on function prasara_private.assistant_new_tokens(uuid, text) from public, anon, authenticated;

create function public.assistant_oauth_exchange(p_code text, p_verifier text, p_client text)
returns jsonb language plpgsql security definer set search_path = pg_catalog, public
as $$
declare
  c prasara_private.assistant_chatgpt_codes;
  g prasara_private.assistant_chatgpt_grants;
  v_hash bytea;
  v_challenge text;
begin
  if p_code is null or p_code !~ '^[a-f0-9]{64}$'
     or p_verifier is null or p_verifier !~ '^[A-Za-z0-9._~-]{43,128}$' then return null; end if;
  v_hash := extensions.digest(p_code, 'sha256');
  v_challenge := rtrim(translate(encode(extensions.digest(p_verifier, 'sha256'), 'base64'), '+/', '-_'), '=');

  select * into c from prasara_private.assistant_chatgpt_codes
    where code_hash = v_hash and challenge = v_challenge and client = p_client and expires_at > clock_timestamp();
  if c.business_id is null then return null; end if;
  perform pg_advisory_xact_lock(hashtextextended('assistant_read:' || c.business_id, 0));
  delete from prasara_private.assistant_chatgpt_codes
    where code_hash = v_hash and expires_at > clock_timestamp();
  if not found then return null; end if;

  select * into g from prasara_private.assistant_chatgpt_grants
    where business_id = c.business_id and client = c.client and generation = c.generation;
  if prasara_private.assistant_grant_owner(g) is null then return null; end if;
  return prasara_private.assistant_new_tokens(g.business_id, g.client);
end $$;

create function public.assistant_oauth_refresh(p_refresh text, p_client text)
returns jsonb language plpgsql security definer set search_path = pg_catalog, public
as $$
declare
  g prasara_private.assistant_chatgpt_grants;
  v_hash bytea;
begin
  if p_refresh is null or p_refresh !~ '^[a-f0-9]{64}$' then return null; end if;
  v_hash := extensions.digest(p_refresh, 'sha256');
  select * into g from prasara_private.assistant_chatgpt_grants where refresh_hash = v_hash and client = p_client;
  if g.business_id is null then return null; end if;
  perform pg_advisory_xact_lock(hashtextextended('assistant_read:' || g.business_id, 0));
  select * into g from prasara_private.assistant_chatgpt_grants
    where refresh_hash = v_hash and client = p_client and refresh_expires_at > clock_timestamp();
  if prasara_private.assistant_grant_owner(g) is null then return null; end if;
  return prasara_private.assistant_new_tokens(g.business_id, g.client);
end $$;

-- Pembungkus lama (rute ChatGPT sebelum migrasi ini) tetap berjalan.
create or replace function public.assistant_chatgpt_issue(p_business uuid, p_challenge text)
returns text language sql security definer set search_path = pg_catalog, public
as $$ select public.assistant_oauth_issue(p_business, p_challenge, 'chatgpt') $$;
create or replace function public.assistant_chatgpt_exchange(p_code text, p_verifier text)
returns jsonb language sql security definer set search_path = pg_catalog, public
as $$ select public.assistant_oauth_exchange(p_code, p_verifier, 'chatgpt') $$;

create or replace function public.assistant_chatgpt_connection(p_business uuid, p_disconnect boolean default false)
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
    where g.business_id = k.id and g.user_id = auth.uid()
      and (g.expires_at > clock_timestamp() or g.refresh_expires_at > clock_timestamp())
      and a.user_id = g.user_id and a.enabled_at = g.enabled_at and a.revoked_at is null
  );
end $$;

create function public.assistant_disconnect(p_business uuid, p_client text)
returns void language plpgsql security definer set search_path = pg_catalog, public
as $$
declare k public.kos := prasara_private.assistant_owner(p_business);
begin
  perform pg_advisory_xact_lock(hashtextextended('assistant_read:' || k.id, 0));
  delete from prasara_private.assistant_chatgpt_grants
   where business_id = k.id and user_id = auth.uid() and (p_client is null or client = p_client);
  insert into public.assistant_read_activity(kos_id, user_id, source, action, outcome, detail)
  values (k.id, auth.uid(), 'prasara', 'disconnect', 'ok', jsonb_build_object('klien', coalesce(p_client, 'semua')));
end $$;

-- 8. Mode pratinjau (pemilik).
create function public.assistant_mode_set(p_kos uuid, p_drafts boolean)
returns void language plpgsql security definer set search_path = pg_catalog, public
as $$
declare k public.kos := prasara_private.assistant_owner(p_kos);
begin
  if p_drafts is null then raise exception 'Mode wajib diisi' using errcode = '22023'; end if;
  perform pg_advisory_xact_lock(hashtextextended('assistant_read:' || k.id, 0));
  update public.assistant_read_access set allow_drafts = p_drafts
   where kos_id = k.id and user_id = auth.uid() and revoked_at is null;
  if not found then raise exception 'Aktifkan akses Asisten Bisnis terlebih dahulu' using errcode = '42501'; end if;
  insert into public.assistant_read_activity(kos_id, user_id, source, action, outcome, detail)
  values (k.id, auth.uid(), 'prasara', 'ubah_mode', 'ok', jsonb_build_object('pratinjau', p_drafts));
end $$;

-- Status (dipakai halaman Integrasi › Asisten Bisnis): tambah mode, koneksi per klien, draf.
create or replace function public.assistant_read_status(p_kos uuid)
returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public
as $$
declare k public.kos := prasara_private.assistant_owner(p_kos);
begin
  return jsonb_build_object(
    'available', prasara_private.assistant_available(k),
    'enabled', exists (select 1 from public.assistant_read_access
      where kos_id = k.id and user_id = auth.uid() and revoked_at is null),
    'allow_drafts', coalesce((select allow_drafts from public.assistant_read_access
      where kos_id = k.id and user_id = auth.uid() and revoked_at is null), false),
    'mode', 'read',
    'connections', coalesce((
      select jsonb_object_agg(g.client, jsonb_build_object('connected_at', g.connected_at,
               'active', g.expires_at > clock_timestamp() or g.refresh_expires_at > clock_timestamp()))
      from prasara_private.assistant_chatgpt_grants g join public.assistant_read_access a on a.kos_id = g.business_id
      where g.business_id = k.id and g.user_id = auth.uid() and g.token_hash is not null
        and a.user_id = g.user_id and a.enabled_at = g.enabled_at and a.revoked_at is null
    ), '{}'::jsonb),
    'drafts', coalesce((
      select jsonb_agg(prasara_private.assistant_draft_json(d) order by d.created_at desc) from (
        select * from prasara_private.assistant_drafts
        where business_id = k.id and user_id = auth.uid() order by created_at desc limit 30
      ) d
    ), '[]'::jsonb),
    'activity', coalesce((
      select jsonb_agg(to_jsonb(a) order by a.occurred_at desc) from (
        select id, occurred_at, source, action, period_from, period_to, outcome, detail, ref_id
        from public.assistant_read_activity
        where kos_id = k.id and user_id = auth.uid()
        order by occurred_at desc, id desc limit 30
      ) a
    ), '[]'::jsonb)
  );
end $$;

-- 9. Panggilan MCP (anon + token opak). p_tool null = hanya cek token (initialize, tools/list).
create function public.assistant_mcp_call(p_token text, p_tool text, p_args jsonb)
returns jsonb language plpgsql security definer set search_path = pg_catalog, public
as $$
declare
  g prasara_private.assistant_chatgpt_grants;
  k public.kos;
  acc public.assistant_read_access;
  v_hash bytea;
  v_today date := (now() at time zone 'Asia/Jakarta')::date;
  v_from date; v_to date; v_date date; v_amount numeric; v_cat uuid; v_kind text; v_account text; v_desc text; v_key text;
  v_check jsonb; v_out jsonb;
  d prasara_private.assistant_drafts;
begin
  if p_token is null or p_token !~ '^[a-f0-9]{64}$' then return null; end if;
  v_hash := extensions.digest(p_token, 'sha256');
  select * into g from prasara_private.assistant_chatgpt_grants where token_hash = v_hash;
  if g.business_id is null then return null; end if;
  perform pg_advisory_xact_lock(hashtextextended('assistant_read:' || g.business_id, 0));
  select * into g from prasara_private.assistant_chatgpt_grants where token_hash = v_hash and expires_at > clock_timestamp();
  k := prasara_private.assistant_grant_owner(g);
  if k.id is null then return null; end if;
  select * into acc from public.assistant_read_access where kos_id = k.id and revoked_at is null;

  if p_tool is null then
    return jsonb_build_object('business_name', k.name, 'drafts_allowed', acc.allow_drafts);
  end if;

  begin
    if p_tool in ('laporan_keuangan', 'arus_kas') then
      v_from := (p_args->>'from')::date; v_to := (p_args->>'to')::date;
      return prasara_private.assistant_read_report(k.id, g.user_id, g.client,
               case p_tool when 'laporan_keuangan' then 'financials' else 'cashflow' end, v_from, v_to)
             || jsonb_build_object('business_name', k.name);
    end if;
  exception when invalid_datetime_format or datetime_field_overflow then
    raise exception 'Tanggal tidak valid' using errcode = '22007';
  end;

  if (select count(*) from public.assistant_read_activity
      where kos_id = k.id and user_id = g.user_id and occurred_at > clock_timestamp() - interval '1 minute') >= 20 then
    return jsonb_build_object('ok', false, 'code', 'rate_limited', 'message', 'Terlalu banyak permintaan. Tunggu satu menit.');
  end if;

  if p_tool = 'info_bisnis' then
    insert into public.assistant_read_activity(kos_id, user_id, source, action, outcome)
    values (k.id, g.user_id, g.client, 'info_bisnis', 'ok');
    return jsonb_build_object('ok', true, 'mode', 'read', 'business_name', k.name, 'business_type', k.business_type,
      'today', v_today, 'currency', 'IDR', 'timezone', 'Asia/Jakarta',
      'mode_pratinjau', acc.allow_drafts,
      'akun_pembayaran', jsonb_build_array(jsonb_build_object('kode', 'kas', 'nama', 'Kas (laci/tunai)'),
                                          jsonb_build_object('kode', 'bank', 'nama', 'Bank')),
      'jenis_transaksi', jsonb_build_array(
        jsonb_build_object('kode', 'biaya', 'arti', 'Pengeluaran usaha, contoh listrik, gaji, sewa. Wajib kategori.'),
        jsonb_build_object('kode', 'prive', 'arti', 'Uang usaha diambil pemilik untuk keperluan pribadi.'),
        jsonb_build_object('kode', 'pendapatan_lain', 'arti', 'Uang masuk di luar penjualan/usaha utama.')),
      'kategori_biaya', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'nama', name, 'jenis', kind) order by name)
                                  from public.expense_categories where kos_id = k.id), '[]'));
  end if;

  if p_tool = 'cari_transaksi' then
    begin
      v_from := (p_args->>'from')::date; v_to := (p_args->>'to')::date;
    exception when others then
      raise exception 'Tanggal tidak valid' using errcode = '22007';
    end;
    if v_from is null or v_to is null or v_from > v_to or v_to - v_from > 92 then
      insert into public.assistant_read_activity(kos_id, user_id, source, action, period_from, period_to, outcome)
      values (k.id, g.user_id, g.client, 'cari_transaksi', v_from, v_to, 'invalid_period');
      return jsonb_build_object('ok', false, 'code', 'invalid_period', 'message', 'Periode maksimal 92 hari dengan tanggal awal ≤ akhir.');
    end if;
    select coalesce(jsonb_agg(r order by r->>'tanggal' desc, r->>'dibuat' desc), '[]') into v_out from (
      select r from (
        select jsonb_build_object('jenis', 'biaya', 'tanggal', e.date, 'jumlah', e.amount, 'akun', e.account,
                 'kategori', (select name from public.expense_categories where id = e.category_id),
                 'keterangan', e.description, 'dibuat', e.created_at) r, e.date, e.created_at
          from public.expenses e where e.kos_id = k.id and e.date between v_from and v_to
        union all
        select jsonb_build_object('jenis', x.kind, 'tanggal', x.date, 'jumlah', x.amount, 'akun', x.account,
                 'keterangan', x.description, 'dibuat', x.created_at), x.date, x.created_at
          from public.cash_entries x where x.kos_id = k.id and x.date between v_from and v_to
      ) z order by z.date desc, z.created_at desc limit 60
    ) s;
    insert into public.assistant_read_activity(kos_id, user_id, source, action, period_from, period_to, outcome)
    values (k.id, g.user_id, g.client, 'cari_transaksi', v_from, v_to, 'ok');
    return jsonb_build_object('ok', true, 'mode', 'read', 'business_name', k.name, 'from', v_from, 'to', v_to,
      'catatan', 'Maksimal 60 catatan terbaru dari Pengeluaran dan Kas (uang lain-lain). Penjualan & pembelian tidak termasuk.',
      'transaksi', v_out);
  end if;

  if p_tool = 'pratinjau_transaksi' then
    if not acc.allow_drafts then
      insert into public.assistant_read_activity(kos_id, user_id, source, action, outcome)
      values (k.id, g.user_id, g.client, 'pratinjau', 'not_allowed');
      return jsonb_build_object('ok', false, 'code', 'mode_baca_saja',
        'message', 'Pemilik belum menyalakan mode Pratinjau di PRASARA › Integrasi › Asisten Bisnis.');
    end if;
    v_kind := p_args->>'jenis';
    v_account := p_args->>'akun';
    v_desc := nullif(btrim(p_args->>'keterangan'), '');
    begin
      v_date := (p_args->>'tanggal')::date;
      v_amount := (p_args->>'jumlah')::numeric;
      v_cat := nullif(p_args->>'kategori_id', '')::uuid;
    exception when others then
      insert into public.assistant_read_activity(kos_id, user_id, source, action, outcome)
      values (k.id, g.user_id, g.client, 'pratinjau', 'invalid_input');
      return jsonb_build_object('ok', false, 'code', 'invalid_input',
        'message', 'Format tanggal (YYYY-MM-DD), jumlah (angka), atau kategori_id (dari prasara_info_bisnis) tidak valid.');
    end;
    v_check := prasara_private.assistant_tx_check(k.id, v_kind, v_date, v_amount, v_account, v_cat, v_desc);
    if not (v_check->>'ok')::boolean then
      insert into public.assistant_read_activity(kos_id, user_id, source, action, outcome, detail)
      values (k.id, g.user_id, g.client, 'pratinjau', 'invalid_input', jsonb_build_object('jenis', v_kind, 'problems', v_check->'problems'));
      return jsonb_build_object('ok', false, 'code', 'perlu_dilengkapi', 'problems', v_check->'problems',
        'message', 'Data belum lengkap atau tidak valid. Tanyakan ke pemilik, jangan menebak.');
    end if;
    v_key := coalesce(nullif(btrim(p_args->>'kunci'), ''),
                      md5(concat_ws('|', v_kind, v_date, v_amount, v_account, v_cat, v_desc)));
    if length(v_key) > 80 then v_key := md5(v_key); end if;

    select * into d from prasara_private.assistant_drafts
     where business_id = k.id and client = g.client and idem_key = v_key;
    if d.id is not null then
      if (d.kind, d.date, d.amount, d.account, d.category_id, d.description)
         is distinct from (v_kind, v_date, v_amount, v_account, v_cat, v_desc) then
        return jsonb_build_object('ok', false, 'code', 'kunci_dipakai',
          'message', 'Kunci ini sudah dipakai untuk draf dengan isi berbeda. Gunakan kunci baru.');
      end if;
      insert into public.assistant_read_activity(kos_id, user_id, source, action, outcome, ref_id)
      values (k.id, g.user_id, g.client, 'pratinjau', 'draft_existing', d.id);
      v_out := prasara_private.assistant_draft_json(d) || jsonb_build_object('sudah_ada', true);
    else
      insert into prasara_private.assistant_drafts(business_id, user_id, client, kind, date, amount, account, category_id, description, idem_key)
      values (k.id, g.user_id, g.client, v_kind, v_date, v_amount, v_account, v_cat, v_desc, v_key)
      returning * into d;
      v_check := prasara_private.assistant_tx_check(k.id, v_kind, v_date, v_amount, v_account, v_cat, v_desc, d.id);
      insert into public.assistant_read_activity(kos_id, user_id, source, action, outcome, ref_id, detail)
      values (k.id, g.user_id, g.client, 'pratinjau', 'draft_created', d.id,
              jsonb_build_object('jenis', v_kind, 'jumlah', v_amount, 'tanggal', v_date, 'akun', v_account));
      v_out := prasara_private.assistant_draft_json(d) || jsonb_build_object('sudah_ada', false);
    end if;
    return jsonb_build_object('ok', true, 'mode', 'preview', 'business_name', k.name, 'tersimpan_di_pembukuan', false,
      'draf', v_out, 'dampak', v_check->'effect', 'jurnal', v_check->'journal',
      'peringatan', v_check->'warnings', 'kemungkinan_dobel', v_check->'duplicates',
      'langkah_berikutnya', 'Belum tercatat. Minta pemilik membuka tautan draf lalu menekan Simpan di PRASARA.');
  end if;

  raise exception 'Alat tidak dikenal' using errcode = '22023';
end $$;

-- 10. Pemilik membuka & memutuskan draf dari PRASARA (sesi pemilik).
create function public.assistant_draft_get(p_id uuid)
returns jsonb language plpgsql security definer set search_path = pg_catalog, public
as $$
declare d prasara_private.assistant_drafts; k public.kos;
begin
  select * into d from prasara_private.assistant_drafts where id = p_id and user_id = auth.uid();
  if d.id is null then raise exception 'Draf tidak ditemukan' using errcode = '42501'; end if;
  k := prasara_private.assistant_owner(d.business_id);
  return prasara_private.assistant_draft_json(d) || jsonb_build_object(
    'business_name', k.name,
    'check', prasara_private.assistant_tx_check(k.id, d.kind, d.date, d.amount, d.account, d.category_id, d.description, d.id),
    'categories', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'kind', kind) order by name)
                            from public.expense_categories where kos_id = k.id), '[]'));
end $$;

create function public.assistant_draft_decide(p_id uuid, p_action text, p_category uuid default null)
returns jsonb language plpgsql security definer set search_path = pg_catalog, public
as $$
declare
  d prasara_private.assistant_drafts;
  k public.kos;
  v_check jsonb;
  v_ref uuid;
  v_table text;
  v_lines int;
  v_balanced boolean;
begin
  if p_action is null or p_action not in ('simpan', 'tolak') then
    raise exception 'Tindakan harus simpan atau tolak' using errcode = '22023';
  end if;
  select * into d from prasara_private.assistant_drafts where id = p_id and user_id = auth.uid();
  if d.id is null then raise exception 'Draf tidak ditemukan' using errcode = '42501'; end if;
  k := prasara_private.assistant_owner(d.business_id);
  perform pg_advisory_xact_lock(hashtextextended('assistant_read:' || k.id, 0));
  select * into d from prasara_private.assistant_drafts where id = p_id for update;

  if d.status = 'disimpan' and p_action = 'simpan' then
    return jsonb_build_object('ok', true, 'sudah_disimpan', true, 'ref_table', d.ref_table, 'ref_id', d.ref_id);
  end if;
  if d.status <> 'menunggu' then raise exception 'Draf ini sudah diputuskan (%).', d.status using errcode = '22023'; end if;

  if p_action = 'tolak' then
    update prasara_private.assistant_drafts set status = 'ditolak', decided_at = clock_timestamp() where id = d.id;
    insert into public.assistant_read_activity(kos_id, user_id, source, action, outcome, ref_id)
    values (k.id, auth.uid(), 'prasara', 'tolak_draf', 'rejected', d.id);
    return jsonb_build_object('ok', true, 'status', 'ditolak');
  end if;

  if d.expires_at <= clock_timestamp() then
    raise exception 'Draf sudah kedaluwarsa. Minta asisten membuat pratinjau baru.' using errcode = '22023';
  end if;
  if not prasara_private.assistant_available(k) or not exists (
    select 1 from public.assistant_read_access where kos_id = k.id and user_id = auth.uid() and revoked_at is null and allow_drafts
  ) then
    raise exception 'Mode Pratinjau Asisten Bisnis sedang nonaktif.' using errcode = '42501';
  end if;
  if d.kind = 'biaya' and p_category is not null then d.category_id := p_category; end if;
  v_check := prasara_private.assistant_tx_check(k.id, d.kind, d.date, d.amount, d.account, d.category_id, d.description, d.id);
  if not (v_check->>'ok')::boolean then
    raise exception '%', (select string_agg(p->>'message', ' ') from jsonb_array_elements(v_check->'problems') p) using errcode = '22023';
  end if;

  -- Jalur resmi yang sama dengan form Kas.
  if d.kind = 'biaya' then
    v_ref := (public.expense_record(k.id, d.date, d.amount, d.category_id, d.account, d.description)->>'id')::uuid;
    v_table := 'expenses';
  else
    insert into public.cash_entries(kos_id, kind, date, amount, account, description)
    values (k.id, d.kind, d.date, d.amount, d.account, d.description) returning id into v_ref;
    v_table := 'cash_entries';
  end if;
  perform public.acct_sync_internal(k.id);
  select count(*), coalesce(sum(debit) = sum(credit), false) into v_lines, v_balanced
    from public.acct_lines where kos_id = k.id and source_id = v_ref;

  update prasara_private.assistant_drafts
     set status = 'disimpan', decided_at = clock_timestamp(), ref_table = v_table, ref_id = v_ref, category_id = d.category_id
   where id = d.id;
  insert into public.assistant_read_activity(kos_id, user_id, source, action, outcome, ref_id, detail)
  values (k.id, auth.uid(), 'prasara', 'simpan_draf', 'saved', d.id,
          jsonb_build_object('jenis', d.kind, 'jumlah', d.amount, 'tanggal', d.date, 'akun', d.account,
                             'ref_table', v_table, 'ref_id', v_ref, 'klien', d.client,
                             'jurnal_baris', v_lines, 'jurnal_seimbang', v_balanced));
  return jsonb_build_object('ok', true, 'status', 'disimpan', 'ref_table', v_table, 'ref_id', v_ref,
                            'jurnal_baris', v_lines, 'jurnal_seimbang', v_balanced);
end $$;

revoke all on function public.assistant_oauth_issue(uuid, text, text), public.assistant_oauth_exchange(text, text, text),
  public.assistant_oauth_refresh(text, text), public.assistant_disconnect(uuid, text), public.assistant_mode_set(uuid, boolean),
  public.assistant_mcp_call(text, text, jsonb), public.assistant_draft_get(uuid), public.assistant_draft_decide(uuid, text, uuid),
  public.assistant_chatgpt_issue(uuid, text), public.assistant_chatgpt_exchange(text, text)
  from public, anon, authenticated;
grant execute on function public.assistant_oauth_issue(uuid, text, text), public.assistant_disconnect(uuid, text),
  public.assistant_mode_set(uuid, boolean), public.assistant_draft_get(uuid), public.assistant_draft_decide(uuid, text, uuid),
  public.assistant_chatgpt_issue(uuid, text) to authenticated;
grant execute on function public.assistant_oauth_exchange(text, text, text), public.assistant_oauth_refresh(text, text),
  public.assistant_mcp_call(text, text, jsonb), public.assistant_chatgpt_exchange(text, text) to anon;
