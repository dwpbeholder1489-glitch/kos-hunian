-- Read-only accounting diagnostics. Never invoke acct_sync or bank_recon_get:
-- their native read paths can post transactions.
create function public.finance_accounting_diagnostics(p_kos uuid,p_from date,p_to date,p_branch uuid default null)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  v_branch uuid;
  v_validation jsonb;
  v_result jsonb;
  v_bank boolean;
  v_this_month date := date_trunc('month',now() at time zone 'Asia/Jakarta')::date;
  v_book_href text := '/pembukuan?tab=jurnal&bulan='||to_char(p_to,'YYYY-MM');
begin
  if auth.uid() is null then raise exception 'Tidak punya akses keuangan' using errcode='42501'; end if;
  v_branch:=prasara_private.finance_scope(p_kos,p_from,p_to,p_branch);
  v_bank:=v_branch is null and coalesce(public.plan_has(p_kos,'rekonsiliasi'),false);
  if coalesce(public.plan_has(p_kos,'laporan_lanjutan'),false) then
    v_validation:=public.finance_statement_validation(p_kos,p_from,p_to,v_branch);
  end if;

  with journal_book as materialized (
    select j.* from prasara_private.finance_journal_rows(p_kos,p_from,p_to,v_branch is not null) j
  ), raw_headers as materialized (
    select e.id,e.entry_date,e.number,e.kind,e.source_type,e.source_id
    from public.acct_entries e where e.kos_id=p_kos and e.entry_date between p_from and p_to
  ), branch_assignments as (
    select distinct journal_id,branch_id from journal_book
  ), headers as materialized (
    select e.* from raw_headers e
    where v_branch is null or exists(select 1 from branch_assignments b where b.journal_id=e.id and b.branch_id=v_branch)
  ), journal_math as (
    select e.id,e.entry_date,e.number,count(j.line_id) as lines,
      coalesce(sum(j.delta),0) as difference
    from headers e left join journal_book j on j.journal_id=e.id and (v_branch is null or j.branch_id=v_branch)
    group by e.id,e.entry_date,e.number
    having count(j.line_id)<2 or coalesce(sum(j.delta),0)<>0
      or not bool_or(j.delta>0) or not bool_or(j.delta<0)
  ), duplicate_posting as materialized (
    -- Native sync writes kind=posting only for the first document entry; subsequent
    -- deltas are kind=koreksi. Do not classify separate reversals as duplicates.
    select e.source_type,e.source_id
    from headers e
    where e.kind='posting' and e.source_type is not null and e.source_id is not null
      and 1<(select count(*) from public.acct_entries h where h.kos_id=p_kos and h.kind='posting'
             and h.source_type=e.source_type and h.source_id=e.source_id and h.entry_date<=p_to)
    group by e.source_type,e.source_id
  ), pos as materialized (
    select s.id,s.number,s.sale_date,s.total,s.cost_total
    from public.sales s
    where s.kos_id=p_kos and s.sale_date between p_from and p_to and s.status='selesai'
      and (v_branch is null or s.branch_id=v_branch)
  ), missing_journal as materialized (
    -- Explicit minimum of the verified acct_desired POS rule. A zero-total sale
    -- can still post inventory and HPP, but zero activity on both legs is not an issue.
    select s.id,s.number,s.sale_date
    from pos s
    where (s.total<>0 or s.cost_total<>0)
      and not exists(select 1 from public.acct_entries e
         join public.acct_lines l on l.entry_id=e.id and l.kos_id=e.kos_id
         join public.acct_accounts a on a.kos_id=e.kos_id and a.id=l.account_id
         where e.kos_id=p_kos and e.source_type='sale' and e.source_id=s.id
           and e.kind in ('posting','koreksi') and l.debit<>l.credit)
  ), missing_cost as materialized (
    select s.id,s.number,s.sale_date,count(*) lines
    from pos s join public.sale_lines l on l.sale_id=s.id and l.kos_id=p_kos
    where l.cost=0 and l.line_total>0 group by s.id,s.number,s.sale_date
  ), bank_months as materialized (
    -- Bank reconciliation is business-wide. Only ended calendar months intersected
    -- by the selected month-end, with a real reconciliation or actual bank movements.
    select m::date as month,(m+interval '1 month - 1 day')::date as month_end
    from generate_series(date_trunc('month',p_from::timestamp),date_trunc('month',p_to::timestamp),interval '1 month') m
    where v_bank and m<v_this_month and (m+interval '1 month - 1 day')::date<=p_to
  ), bank_rows as materialized (
    select e.entry_date,l.id,l.debit-l.credit as delta,br.month as mark_month
    from public.acct_accounts a join public.acct_lines l on l.account_id=a.id and l.kos_id=a.kos_id
    join public.acct_entries e on e.id=l.entry_id and e.kos_id=l.kos_id
    left join public.bank_recon_marks mk on mk.line_id=l.id and mk.kos_id=l.kos_id
    left join public.bank_recons br on br.id=mk.recon_id and br.kos_id=mk.kos_id
    where v_bank and a.kos_id=p_kos and a.sys_key='bank' and e.entry_date<=p_to and l.debit<>l.credit
  ), bank_review as materialized (
    select bm.month,r.status,r.statement_balance,
      case when r.statement_balance is not null then round(r.statement_balance-coalesce(
        (select sum(b.delta) from bank_rows b where b.entry_date<=bm.month_end and b.mark_month<=bm.month),0),2) end as difference
    from bank_months bm left join public.bank_recons r on r.kos_id=p_kos and r.month=bm.month
    where r.id is not null or exists(select 1 from bank_rows b where b.entry_date between bm.month and bm.month_end)
  ), bank_issues as materialized (
    select month,status,difference,
      '/pembukuan?tab=bank&bulan='||to_char(month,'YYYY-MM') as href
    from bank_review where status is distinct from 'selesai' or statement_balance is null or difference<>0
  ), validation_issues as (
    select c->>'key' as key,c->>'label' as label,c->>'detail' as detail,c->>'status' as status,c->'difference' as difference
    from jsonb_array_elements(coalesce(v_validation->'checks','[]'::jsonb)) c
    where c->>'key' in ('balance_equation','cash_rollforward','equity_rollforward','opening_continuity','close_status')
      and (c->>'status'='fail' or (c->>'status'='unavailable' and c->>'key'<>'close_status'))
  ), issues as (
    select 1 as rank,'unbalanced_journal' as key,'Jurnal tidak seimbang' as label,'critical' as status,count(*) as count,
      'Debit dan kredit berbeda, atau jurnal tidak mempunyai kedua sisi.' as detail,v_book_href as href,
      coalesce((select jsonb_agg(to_jsonb(x) order by x.date desc,x.journal_id) from (
        select id as journal_id,number,entry_date as date,difference,
               '/pembukuan?tab=jurnal&bulan='||to_char(entry_date,'YYYY-MM') as href
        from journal_math order by entry_date desc,id limit 10
      ) x),'[]'::jsonb) as anchors
    from journal_math having count(*)>0
    union all
    select 2,'duplicate_posting','Indikasi posting ganda','critical',count(*),
      'Ada lebih dari satu posting awal untuk sumber yang sama. Jurnal koreksi tidak dihitung.',
      v_book_href,coalesce((select jsonb_agg(to_jsonb(x) order by x.date desc,x.source_id) from (
        select distinct on (d.source_type,d.source_id) e.id as journal_id,d.source_type,d.source_id,e.number,e.entry_date as date,
               '/pembukuan?tab=jurnal&bulan='||to_char(e.entry_date,'YYYY-MM') as href
        from duplicate_posting d join headers e on e.source_type=d.source_type and e.source_id=d.source_id and e.kind='posting'
        order by d.source_type,d.source_id,e.entry_date desc,e.id limit 10
      ) x),'[]'::jsonb)
    from duplicate_posting having count(*)>0
    union all
    select 3,'missing_pos_journal','Penjualan selesai belum dijurnal','warning',count(*),
      'Transaksi POS selesai mempunyai nilai penjualan atau persediaan, tetapi tidak memiliki baris jurnal terposting. Periksa sebelum menganggap laporan lengkap.',
      '/penjualan',coalesce((select jsonb_agg(to_jsonb(x) order by x.date desc,x.source_id) from (
        select id as source_id,number,sale_date as date,'/struk/'||id as href
        from missing_journal order by sale_date desc,id limit 10
      ) x),'[]'::jsonb)
    from missing_journal having count(*)>0
    union all
    select 4,'missing_cost','Penjualan dengan HPP nol','warning',count(*),
      'Ada penjualan dengan baris bernilai jual positif dan modal tercatat nol. Periksa sebelum menggunakan angka laba.',
      '/penjualan',coalesce((select jsonb_agg(to_jsonb(x) order by x.date desc,x.source_id) from (
        select id as source_id,number,sale_date as date,lines,'/struk/'||id as href
        from missing_cost order by sale_date desc,id limit 10
      ) x),'[]'::jsonb)
    from missing_cost having count(*)>0
    union all
    select 5,'bank_reconciliation','Rekonsiliasi bank perlu diperiksa','warning',count(*),
      'Ada bulan dengan mutasi bank yang belum selesai direkonsiliasi atau saldo rekening korannya masih berbeda.',
      (select href from bank_issues order by month desc limit 1),
      coalesce((select jsonb_agg(to_jsonb(x) order by x.date desc) from (
        select month as date,case when status is null then 'belum_dicatat' else status end as reconciliation_status,difference,href
        from bank_issues order by month desc limit 10
      ) x),'[]'::jsonb)
    from bank_issues having count(*)>0
    union all
    select 6,'location_coverage','Cakupan jurnal cabang belum lengkap','unavailable',null,
      'Sebagian jurnal belum memiliki atribusi lokasi yang dapat diverifikasi. Temuan hanya meliputi jurnal yang diketahui milik cabang ini.',
      null,'[]'::jsonb
    where v_branch is not null and exists(select 1 from raw_headers e
      where not exists(select 1 from branch_assignments b where b.journal_id=e.id and b.branch_id is not null))
    union all
    select 7,'validation_'||c.key,c.label,case when c.status='fail' then 'warning' else 'unavailable' end,
      null,c.detail,'/finance','[]'::jsonb
    from validation_issues c
  )
  select jsonb_build_object('from',p_from,'to',p_to,'branch_id',v_branch,'source','posted_journal',
    'items',coalesce((select jsonb_agg(to_jsonb(i)-'rank' order by rank,key) from issues i),'[]'::jsonb),
    'coverage',jsonb_build_object(
      'journals',(select count(*) from headers),
      'pos_transactions',(select count(*) from pos),
      'bank_months',(select count(*) from bank_review),
      'bank_status',case when v_branch is not null then 'business_only'
          when not v_bank then 'not_entitled'
          when not exists(select 1 from bank_review) then 'no_evidence'
          else 'available' end,
      'validation_status',case when v_validation is null then 'not_entitled'
          when coalesce((v_validation->>'ready')::boolean,false) then 'ready' else 'review_needed' end,
      'scope_limited',exists(select 1 from issues where key='location_coverage')
    )) into v_result;
  return v_result;
end $$;

revoke all on function public.finance_accounting_diagnostics(uuid,date,date,uuid) from public,anon,authenticated;
grant execute on function public.finance_accounting_diagnostics(uuid,date,date,uuid) to authenticated;
