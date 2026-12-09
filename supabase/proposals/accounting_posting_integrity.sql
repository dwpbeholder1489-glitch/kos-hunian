-- Preserve existing public RPCs and mappings; serialize the accounting write paths
-- on the same per-business transaction lock already used by journal approval.
create or replace function public.acct_manual(p_kos uuid, p_date date, p_description text, p_lines jsonb)
returns text language plpgsql security definer set search_path = public as $$
declare
  v_entry uuid;
  v_no text;
  ln jsonb;
  v_account uuid;
  v_d numeric := 0;
  v_c numeric := 0;
  d numeric;
  c numeric;
  validated jsonb := '[]'::jsonb;
  max_amount constant numeric := 999999999999.99;
begin
  if not coalesce(member_can(p_kos, 'team'), false) then raise exception 'Jurnal manual hanya oleh pemilik'; end if;
  if not coalesce(plan_has(p_kos, 'jurnal_manual'), false) then raise exception 'BATAS_PAKET: Jurnal manual tersedia mulai Paket Bisnis.'; end if;
  if p_date is null or not isfinite(p_date) or p_date > (now() at time zone 'Asia/Jakarta')::date then raise exception 'Tanggal tidak valid'; end if;
  if coalesce(length(trim(p_description)), 0) < 5 then raise exception 'Tuliskan keterangan (minimal 5 huruf)'; end if;
  if jsonb_typeof(p_lines) is distinct from 'array' then raise exception 'Baris jurnal harus berupa daftar'; end if;
  if jsonb_array_length(p_lines) < 2 then raise exception 'Minimal dua baris'; end if;

  perform pg_advisory_xact_lock(hashtext('acct:' || p_kos::text));
  if acct_period_closed(p_kos, p_date) then raise exception 'Periode % sudah ditutup', to_char(p_date, 'MM/YYYY'); end if;
  perform acct_ensure(p_kos);
  for ln in select * from jsonb_array_elements(p_lines) loop
    if jsonb_typeof(ln) is distinct from 'object' then raise exception 'Baris jurnal tidak valid'; end if;
    select a.id into v_account from acct_accounts a where a.kos_id = p_kos and a.code = ln->>'code' and a.active;
    if v_account is null then raise exception 'Akun % tidak ada', ln->>'code'; end if;
    d := coalesce((ln->>'debit')::numeric, 0);
    c := coalesce((ln->>'credit')::numeric, 0);
    if d not between 0 and max_amount or c not between 0 and max_amount or d <> round(d, 2) or c <> round(c, 2) then
      raise exception 'Debit/kredit harus nonnegatif, dalam batas angka jurnal, dan tepat hingga dua desimal';
    end if;
    if d > 0 and c > 0 then raise exception 'Setiap baris hanya debit atau kredit, tidak minus'; end if;
    -- Legacy forms may submit extra zero rows; they are not ledger lines.
    if d > 0 or c > 0 then
      validated := validated || jsonb_build_array(jsonb_build_object('account_id', v_account, 'debit', d, 'credit', c, 'memo', nullif(ln->>'memo', '')));
      v_d := v_d + d;
      v_c := v_c + c;
    end if;
  end loop;
  if v_d <> v_c or v_d = 0 or jsonb_array_length(validated) < 2 then
    raise exception 'Jurnal tidak seimbang: debit % ≠ kredit %', v_d, v_c;
  end if;

  v_no := acct_next_number(p_kos, p_date);
  insert into acct_entries(kos_id, number, entry_date, description, kind, created_by)
    values (p_kos, v_no, p_date, trim(p_description), 'manual', actor_email()) returning id into v_entry;
  insert into acct_lines(entry_id, kos_id, account_id, debit, credit, memo)
    select v_entry, p_kos, x.account_id, x.debit, x.credit, x.memo
    from jsonb_to_recordset(validated) x(account_id uuid, debit numeric, credit numeric, memo text);
  perform config_log(p_kos, 'jurnal_manual', v_no, null, jsonb_build_object('tanggal', p_date, 'baris', p_lines), trim(p_description), 'tinggi', actor_email());
  return v_no;
end $$;

create or replace function public.acct_sync_internal(p_kos uuid)
returns int language plpgsql security definer set search_path = public as $$
declare
  r record;
  v_entry uuid;
  v_date date;
  v_today date := (now() at time zone 'Asia/Jakarta')::date;
  n int := 0;
  v_first boolean;
  inserted_lines int;
  stored_difference numeric;
begin
  perform pg_advisory_xact_lock(hashtext('acct:' || p_kos::text));
  -- Closed businesses remain read-only archives; callers may still load reports.
  if exists (select 1 from kos where id = p_kos and closed_at is not null) then return 0; end if;
  perform acct_ensure(p_kos);
  for r in
    with d as (select source_type, source_id, max(src_date) as src_date, max(descr) as descr, sys_key, round(sum(amount), 2) as amt
               from acct_desired(p_kos) group by source_type, source_id, sys_key),
    p as (select l.source_type, l.source_id, a.sys_key, round(sum(l.debit - l.credit), 2) as amt
          from acct_lines l join acct_accounts a on a.id = l.account_id
          where l.kos_id = p_kos and l.source_type is not null group by l.source_type, l.source_id, a.sys_key),
    diff as (select coalesce(d.source_type, p.source_type) st, coalesce(d.source_id, p.source_id) sid, coalesce(d.sys_key, p.sys_key) k,
                    coalesce(d.amt, 0) - coalesce(p.amt, 0) delta, d.src_date, d.descr
             from d full join p on p.source_type = d.source_type and p.source_id = d.source_id and p.sys_key = d.sys_key)
    select st, sid, max(src_date) src_date, max(descr) descr, jsonb_agg(jsonb_build_object('k', k, 'v', delta)) lines
    from diff where delta <> 0 group by st, sid
  loop
    v_first := not exists (select 1 from acct_lines where kos_id = p_kos and source_type = r.st and source_id = r.sid);
    v_date := case when v_first and r.src_date is not null and not acct_period_closed(p_kos, r.src_date) then r.src_date else v_today end;
    -- Keep the native open-today correction rule. If the destination itself is
    -- locked, fail atomically instead of silently dropping or backdating a source.
    if acct_period_closed(p_kos, v_date) then
      raise exception 'Periode % ditutup; sinkronisasi jurnal % % tidak dilakukan', to_char(v_date, 'MM/YYYY'), r.st, r.sid;
    end if;
    insert into acct_entries(kos_id, number, entry_date, description, kind, source_type, source_id, created_by)
    values (p_kos, acct_next_number(p_kos, v_date), v_date,
            case when v_first then coalesce(r.descr, r.st)
                 when r.descr is null then 'Pembalikan: ' || coalesce((select description from acct_entries where kos_id = p_kos and source_type = r.st and source_id = r.sid and kind = 'posting' order by created_at limit 1), r.st) || ' (dibatalkan/dihapus)'
                 else 'Koreksi: ' || r.descr || ' (diubah)' end,
            case when v_first then 'posting' else 'koreksi' end, r.st, r.sid, 'sistem')
    returning id into v_entry;
    insert into acct_lines(entry_id, kos_id, account_id, debit, credit, source_type, source_id)
    select v_entry, p_kos, a.id, greatest((x->>'v')::numeric, 0), greatest(-(x->>'v')::numeric, 0), r.st, r.sid
    from jsonb_array_elements(r.lines) x join acct_accounts a on a.kos_id = p_kos and a.sys_key = x->>'k';
    get diagnostics inserted_lines = row_count;
    select sum(debit) - sum(credit) into stored_difference from acct_lines where entry_id = v_entry;
    if inserted_lines <> jsonb_array_length(r.lines) or inserted_lines < 2 or stored_difference is distinct from 0::numeric then
      raise exception 'Akun sumber tidak lengkap atau jurnal tidak seimbang untuk % %', r.st, r.sid;
    end if;
    n := n + 1;
  end loop;
  return n;
end $$;

create or replace function public.acct_period_set(p_kos uuid, p_month date, p_close boolean, p_note text)
returns void language plpgsql security definer set search_path = public as $$
declare v_m date;
begin
  if not coalesce(member_can(p_kos, 'team'), false) then raise exception 'Tutup/buka periode hanya oleh pemilik'; end if;
  if p_month is null or not isfinite(p_month) or p_close is null then raise exception 'Bulan atau tindakan periode tidak valid'; end if;
  v_m := date_trunc('month', p_month)::date;
  if p_close and v_m >= date_trunc('month', (now() at time zone 'Asia/Jakarta')::date)::date then raise exception 'Hanya bulan yang sudah lewat yang bisa ditutup'; end if;
  if coalesce(length(trim(p_note)), 0) < 5 then raise exception 'Tuliskan alasan (minimal 5 huruf)'; end if;

  perform pg_advisory_xact_lock(hashtext('acct:' || p_kos::text));
  if p_close then perform acct_sync_internal(p_kos); end if;
  insert into acct_periods(kos_id, month, closed_at, closed_by, note) values (p_kos, v_m, case when p_close then now() end, actor_email(), trim(p_note))
  on conflict (kos_id, month) do update set closed_at = case when p_close then now() end, closed_by = actor_email(), note = trim(p_note);
  perform config_log(p_kos, case when p_close then 'tutup_periode' else 'buka_periode' end, to_char(v_m, 'YYYY-MM'), null, null, p_note, 'tinggi', actor_email());
end $$;

-- Replacements retain the existing allow-list; explicit grants document the API.
revoke execute on function public.acct_sync_internal(uuid) from public, anon, authenticated;
revoke execute on function public.acct_manual(uuid,date,text,jsonb), public.acct_period_set(uuid,date,boolean,text) from public, anon;
grant execute on function public.acct_manual(uuid,date,text,jsonb), public.acct_period_set(uuid,date,boolean,text) to authenticated;
