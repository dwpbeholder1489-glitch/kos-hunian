-- Invoice handoff from ChatGPT. The owner commits from the normal PRASARA forms.
create table prasara_private.invoice_intake_receipts (
  business_id uuid not null references public.kos(id) on delete cascade,
  kind text not null check (kind in ('expense', 'purchase')),
  issuer_key text not null,
  reference_key text not null,
  transaction_id uuid not null,
  user_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (business_id, kind, issuer_key, reference_key)
);
alter table prasara_private.invoice_intake_receipts enable row level security;
revoke all on prasara_private.invoice_intake_receipts from public, anon, authenticated;

create function prasara_private.reserve_invoice(
  p_business uuid, p_kind text, p_issuer text, p_reference text, p_transaction uuid
) returns void language plpgsql set search_path = pg_catalog, public as $$
declare
  issuer_key text := lower(btrim(regexp_replace(normalize(p_issuer, NFKC), '[[:space:]]+', ' ', 'g')));
  reference_key text := lower(btrim(regexp_replace(normalize(p_reference, NFKC), '[[:space:]]+', ' ', 'g')));
begin
  if issuer_key is null or length(issuer_key) not between 1 and 100
     or reference_key is null or length(reference_key) not between 1 and 80 then
    raise exception 'Penerbit dan nomor nota harus valid.' using errcode = '22023';
  end if;
  insert into prasara_private.invoice_intake_receipts(business_id, kind, issuer_key, reference_key, transaction_id, user_id)
    values (p_business, p_kind, issuer_key, reference_key, p_transaction, auth.uid())
    on conflict do nothing;
  if not found then raise exception 'Nomor nota ini sudah dipakai. Periksa catatan yang ada sebelum mengoreksi.' using errcode = '23505'; end if;
end $$;
revoke all on function prasara_private.reserve_invoice(uuid,text,text,text,uuid) from public, anon, authenticated;

create function public.expense_record(
  p_business uuid, p_date date, p_amount numeric, p_category uuid, p_account text, p_description text
) returns jsonb language plpgsql set search_path = pg_catalog, public as $$
declare c public.expense_categories; v_id uuid;
begin
  if p_category is not null then
    select * into c from public.expense_categories where id = p_category and kos_id = p_business;
    if not found then raise exception 'Kategori pengeluaran tidak ditemukan.' using errcode = '22023'; end if;
  end if;
  insert into public.expenses(kos_id, date, amount, category_id, kind, account, description)
    values (p_business, p_date, p_amount, p_category, coalesce(c.kind, 'operasional'), p_account, p_description)
    returning id into v_id;
  return jsonb_build_object('id', v_id);
end $$;

create function public.expense_from_invoice(
  p_business uuid, p_date date, p_amount numeric, p_category uuid, p_account text,
  p_issuer text, p_reference text, p_description text
) returns jsonb language plpgsql security definer set search_path = pg_catalog, public as $$
declare result jsonb;
begin
  if auth.uid() is null or not public.member_in('finance', p_business) then
    raise exception 'Akses pengeluaran ditolak.' using errcode = '42501';
  end if;
  if p_category is null or p_account is null or p_account not in ('kas', 'bank')
     or p_date is null or p_date > (now() at time zone 'Asia/Jakarta')::date
     or p_amount is null or p_amount not between 1 and 999999999999
     or p_amount <> trunc(p_amount) then
    raise exception 'Periksa kategori, tanggal, jumlah, dan akun pembayaran.' using errcode = '22023';
  end if;
  if public.acct_period_closed(p_business, p_date) then raise exception 'Periode pembukuan sudah ditutup.'; end if;
  result := public.expense_record(p_business, p_date, p_amount, p_category, p_account, p_description);
  perform prasara_private.reserve_invoice(p_business, 'expense', p_issuer, p_reference, (result->>'id')::uuid);
  perform public.acct_sync_internal(p_business);
  return result;
end $$;

create function public.purchase_draft_finish_invoice(
  p_kos uuid, p_id uuid, p_revision integer, p jsonb, p_reference text
) returns jsonb language plpgsql security definer set search_path = pg_catalog, public as $$
declare supplier uuid := nullif(p->>'contact', '')::uuid; result jsonb;
begin
  perform public.purchase_draft_guard(p_kos);
  if auth.uid() is null or supplier is null or not exists (
    select 1 from public.contacts
    where id = supplier and kos_id = p_kos and kind = 'supplier' and archived_at is null
  ) then raise exception 'Pilih supplier aktif yang sesuai faktur.'; end if;
  if public.acct_period_closed(p_kos, (p->>'date')::date) then raise exception 'Periode pembukuan sudah ditutup.'; end if;
  result := public.purchase_draft_finish(p_kos, p_id, p_revision, p);
  if not coalesce((result->>'duplicate')::boolean, false) then
    perform prasara_private.reserve_invoice(p_kos, 'purchase', supplier::text, p_reference, (result->>'id')::uuid);
    perform public.acct_sync_internal(p_kos);
  end if;
  return result;
end $$;

revoke all on function public.expense_record(uuid,date,numeric,uuid,text,text),
  public.expense_from_invoice(uuid,date,numeric,uuid,text,text,text,text),
  public.purchase_draft_finish_invoice(uuid,uuid,integer,jsonb,text) from public, anon, authenticated;
grant execute on function public.expense_record(uuid,date,numeric,uuid,text,text),
  public.expense_from_invoice(uuid,date,numeric,uuid,text,text,text,text),
  public.purchase_draft_finish_invoice(uuid,uuid,integer,jsonb,text) to authenticated;

create table prasara_private.invoice_intake_corrections (
  id bigint generated always as identity primary key,
  business_id uuid not null references public.kos(id) on delete cascade,
  expense_id uuid not null,
  user_id uuid not null,
  old_values jsonb not null,
  new_values jsonb not null,
  corrected_at timestamptz not null default now()
);
alter table prasara_private.invoice_intake_corrections enable row level security;
revoke all on prasara_private.invoice_intake_corrections from public, anon, authenticated;

create function public.expense_correct_invoice(p_business uuid, p_expense uuid, p_expected jsonb, p_new jsonb)
returns jsonb language plpgsql security definer set search_path = pg_catalog, public as $$
declare
  v_expense public.expenses;
  v_day date := (p_new->>'date')::date;
  v_amount numeric := (p_new->>'amount')::numeric;
  v_account text := p_new->>'account';
  v_description text := p_new->>'description';
begin
  if auth.uid() is null or not exists (select 1 from public.kos where id = p_business and owner_id = auth.uid())
     or not public.member_in('finance', p_business) then
    raise exception 'Hanya pemilik yang bisa mengoreksi nota impor.' using errcode = '42501';
  end if;
  if not exists (select 1 from prasara_private.invoice_intake_receipts
    where business_id = p_business and kind = 'expense' and transaction_id = p_expense) then
    raise exception 'Pilih pengeluaran yang dicatat dari impor nota.' using errcode = '22023';
  end if;
  select * into v_expense from public.expenses where id = p_expense and kos_id = p_business for update;
  if not found or jsonb_build_object('date', v_expense.date, 'amount', v_expense.amount,
      'account', v_expense.account, 'description', v_expense.description) is distinct from p_expected then
    raise exception 'Catatan sudah berubah. Buka kembali sebelum mengoreksi.' using errcode = '40001';
  end if;
  if v_day is null or v_day > (now() at time zone 'Asia/Jakarta')::date
     or v_amount is null or v_amount not between 1 and 999999999999 or v_amount <> trunc(v_amount)
     or v_account is null or v_account not in ('kas', 'bank') or length(v_description) > 500 then
    raise exception 'Periksa tanggal, jumlah, akun, dan keterangan.' using errcode = '22023';
  end if;
  if public.acct_period_closed(p_business, v_expense.date) or public.acct_period_closed(p_business, v_day) then
    raise exception 'Periode pembukuan sudah ditutup.';
  end if;
  if exists (select 1 from public.fixed_assets where expense_id = p_expense)
     or exists (select 1 from public.payroll_runs where expense_id = p_expense and status = 'dibayar')
     or exists (select 1 from public.staff_advances where expense_id = p_expense and status = 'aktif') then
    raise exception 'Catatan ini terhubung ke modul lain. Koreksi melalui modul terkait.';
  end if;

  update public.expenses set date = v_day, amount = v_amount, account = v_account, description = v_description
    where id = p_expense and kos_id = p_business;
  insert into prasara_private.invoice_intake_corrections(business_id, expense_id, user_id, old_values, new_values)
    values (p_business, p_expense, auth.uid(), p_expected,
      jsonb_build_object('date', v_day, 'amount', v_amount, 'account', v_account, 'description', v_description));
  perform public.acct_sync_internal(p_business);
  return jsonb_build_object('id', p_expense);
end $$;
revoke all on function public.expense_correct_invoice(uuid,uuid,jsonb,jsonb) from public, anon, authenticated;
grant execute on function public.expense_correct_invoice(uuid,uuid,jsonb,jsonb) to authenticated;
