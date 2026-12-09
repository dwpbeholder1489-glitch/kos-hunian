-- Proposal only: retail AR/AP evidence against the equivalent ledger controls, read-only.
-- Operational aging is live FIFO, not historical. Never pass a historical GL cutoff
-- alongside today's operational balance and present it as reconciled.
create or replace function public.finance_accounting_subledger(
  p_kos uuid, p_asof date default null, p_branch uuid default null
) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  local_today date := (now() at time zone 'Asia/Jakarta')::date;
  d date := coalesce(p_asof, local_today);
  branch uuid;
  unavailable text;
  output jsonb;
begin
  if auth.uid() is null then
    raise exception 'Tidak punya akses keuangan' using errcode = '42501';
  end if;
  branch := prasara_private.finance_scope(p_kos, d, d, p_branch);
  unavailable := case
    when branch is not null then 'branch_unavailable'
    when d <> local_today then 'historical_unavailable'
    when not exists (select 1 from public.kos k where k.id = p_kos and k.business_type = 'retail') then 'scope_unavailable'
  end;
  if unavailable is not null then
    return jsonb_build_object('asof', d, 'basis', 'live_trade_fifo', 'scope', 'retail_business',
      'ar', jsonb_build_object('status', unavailable, 'control_account', 'piutang'),
      'ap', jsonb_build_object('status', unavailable, 'control_account', 'utang'));
  end if;

  with controls(kind, sys_key, sign, contact_kind) as (
    values ('ar'::text, 'piutang'::text, 1, 'pelanggan'::text), ('ap', 'utang', -1, 'supplier')
  ), contacts as materialized (
    select c.id, c.kind, public.contact_balance(c.id) as balance
    from public.contacts c where c.kos_id = p_kos and c.kind in ('pelanggan','supplier')
  ), docs as materialized (
    select 'ar'::text as kind, r.contact_id, r.open_amount, r.sale_date as document_date
    from public.receivable_open(p_kos) r
    union all
    select 'ap', u.contact_id, u.open_amount, u.doc_date
    from public.payable_open(p_kos) u
  ), operational as (
    select c.kind,
      round(coalesce(sum(v.open_amount) filter (where x.id is not null and v.document_date <= d), 0), 2) as open_amount,
      count(v.open_amount) filter (where x.id is not null and v.document_date <= d) as documents,
      count(distinct x.id) filter (where v.open_amount is not null and v.document_date <= d) as contacts,
      count(v.open_amount) filter (where x.id is null or v.document_date is null or v.document_date > d) as unsafe_docs
    from controls c
    left join docs v on v.kind = c.kind
    left join contacts x on x.kind = c.contact_kind and x.id = v.contact_id
    group by c.kind
  ), credits as (
    select c.kind, round(coalesce(sum(-x.balance) filter (where x.balance < 0), 0), 2) as overpayment,
      round(coalesce(sum(x.balance), 0), 2) as contact_total
    from controls c left join contacts x on x.kind = c.contact_kind group by c.kind
  ), source_raw as materialized (
    select c.kind, s.source_type, s.source_id, s.src_date, s.amount * c.sign as amount, c.contact_kind
    from public.acct_desired(p_kos) s join controls c on c.sys_key = s.sys_key
    where s.amount <> 0
  ), source_rows as materialized (
    select s.kind, s.source_type, s.source_id, s.src_date, s.amount,
      case s.source_type
        when 'sale' then (select a.contact_id from public.sales a where a.kos_id = p_kos and a.id = s.source_id)
        when 'return' then (select a.contact_id from public.sale_returns a where a.kos_id = p_kos and a.id = s.source_id)
        when 'purchase' then (select a.contact_id from public.purchases a where a.kos_id = p_kos and a.id = s.source_id)
        when 'purchase_return' then (select a.contact_id from public.purchase_returns a where a.kos_id = p_kos and a.id = s.source_id)
        when 'supplier_invoice' then (select a.contact_id from public.supplier_invoices a where a.kos_id = p_kos and a.id = s.source_id)
        when 'debt_payment' then (select a.contact_id from public.debt_payments a where a.kos_id = p_kos and a.id = s.source_id)
        when 'consign_move' then (select z.consign_contact_id from public.stock_moves a
          join public.products z on z.kos_id = a.kos_id and z.id = a.product_id
          where a.kos_id = p_kos and a.id = s.source_id)
      end as party, s.contact_kind
    from source_raw s
  ), projection as materialized (
    select s.kind, s.source_type, s.source_id,
      round(coalesce(sum(s.amount) filter (where s.src_date <= d), 0), 2) as balance,
      bool_or(s.src_date is null or s.src_date > d or x.id is null or s.source_id is null) as unsafe,
      bool_or(s.src_date is null or s.src_date > d) as unsafe_date,
      min(s.src_date) as first_date
    from source_rows s left join contacts x on x.id = s.party and x.kind = s.contact_kind
    group by s.kind, s.source_type, s.source_id
  ), party_projection as (
    select kind, party, round(sum(amount), 2) balance from source_rows where src_date <= d group by kind,party
  ), party_aging as (
    select kind, contact_id, round(sum(open_amount), 2) open_amount from docs
    where document_date <= d group by kind,contact_id
  ), party_checks as (
    select c.kind,
      count(x.id) filter (where x.balance is null or
        round(x.balance, 2) <> coalesce(p.balance, 0) or greatest(round(x.balance, 2), 0) <> coalesce(a.open_amount, 0)) as party_gaps
    from controls c left join contacts x on x.kind = c.contact_kind
    left join party_projection p on p.kind = c.kind and p.party = x.id
    left join party_aging a on a.kind = c.kind and a.contact_id = x.id
    group by c.kind
  ), gl as materialized (
    select c.kind, e.source_type, e.source_id,
      round(sum((l.debit - l.credit) * c.sign), 2) as balance, count(*) as lines,
      count(distinct e.id) filter (where e.kind = 'posting') as initial_postings
    from controls c join public.acct_accounts a on a.kos_id = p_kos and a.sys_key = c.sys_key
    join public.acct_lines l on l.kos_id = a.kos_id and l.account_id = a.id
    join public.acct_entries e on e.kos_id = l.kos_id and e.id = l.entry_id
    where e.entry_date <= d and l.debit <> l.credit
    group by c.kind, e.source_type, e.source_id
  ), gl_totals as (
    select kind, round(sum(balance), 2) as balance, sum(lines) as lines from gl group by kind
  ), gaps as (
    select coalesce(p.kind, g.kind) as kind,
      count(*) filter (where
        coalesce(p.unsafe, false) or coalesce(p.balance, 0) <> coalesce(g.balance, 0)
        or (g.lines is not null and (g.source_type is null or g.source_id is null or g.initial_postings <> 1))
        or (p.first_date is not null and p.first_date <= d and g.lines is null)
      ) as count,
      count(p.kind) as source_count, count(*) filter (where p.unsafe_date) as unsafe_dates
    from projection p full join gl g on g.kind = p.kind and g.source_type = p.source_type and g.source_id = p.source_id
    group by coalesce(p.kind, g.kind)
  ), evidence as (
    select c.kind, c.sys_key, o.open_amount, cr.overpayment, o.open_amount - cr.overpayment as subledger_balance,
      coalesce(t.balance, 0) as gl_balance, o.documents, o.contacts,
      coalesce(g.count, 0) as source_gaps, o.unsafe_docs, cr.contact_total, pc.party_gaps, coalesce(g.unsafe_dates, 0) as unsafe_dates,
      coalesce(t.lines, 0) as ledger_lines, coalesce(g.source_count, 0) as source_count
    from controls c
    join operational o on o.kind = c.kind join credits cr on cr.kind = c.kind
    join party_checks pc on pc.kind = c.kind
    left join gl_totals t on t.kind = c.kind left join gaps g on g.kind = c.kind
  )
  select jsonb_object_agg(e.kind, jsonb_build_object(
    'status', case
      when e.source_count = 0 and e.ledger_lines = 0 and e.documents = 0 and e.unsafe_docs = 0
           and e.overpayment = 0 and e.contact_total = 0 and e.party_gaps = 0 then 'no_evidence'
      when e.source_gaps > 0 or e.unsafe_docs > 0 or e.party_gaps > 0 or e.contact_total <> e.subledger_balance then 'incomplete'
      when e.subledger_balance <> e.gl_balance then 'difference'
      else 'matched_total'
    end,
    'control_account', e.sys_key,
    'open_amount', case when e.unsafe_dates = 0 and (e.ledger_lines > 0 or e.source_count > 0 or e.documents > 0 or e.unsafe_docs > 0 or e.overpayment <> 0) then e.open_amount end,
    'overpayment', case when e.unsafe_dates = 0 and (e.ledger_lines > 0 or e.source_count > 0 or e.documents > 0 or e.unsafe_docs > 0 or e.overpayment <> 0) then e.overpayment end,
    'subledger_balance', case when e.unsafe_docs = 0 and e.unsafe_dates = 0 and (e.ledger_lines > 0 or e.source_count > 0 or e.documents > 0 or e.overpayment <> 0) then e.subledger_balance end,
    'gl_balance', case when e.ledger_lines > 0 then e.gl_balance end,
    'difference', case when e.unsafe_docs = 0 and e.unsafe_dates = 0 and e.ledger_lines > 0 then e.subledger_balance - e.gl_balance end,
    'documents', e.documents, 'contacts', e.contacts, 'source_gaps', e.source_gaps, 'unsafe_docs', e.unsafe_docs, 'party_gaps', e.party_gaps, 'unsafe_dates', e.unsafe_dates
  )) into output from evidence e;

  return jsonb_build_object('asof', d, 'basis', 'live_trade_fifo', 'scope', 'retail_business') || output;
end $$;

revoke all on function public.finance_accounting_subledger(uuid,date,uuid) from public,anon,authenticated;
grant execute on function public.finance_accounting_subledger(uuid,date,uuid) to authenticated;
