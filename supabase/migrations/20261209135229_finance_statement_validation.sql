-- Posted statement validation.
create function public.finance_statement_validation(p_kos uuid,p_from date,p_to date,p_branch uuid default null)
returns jsonb language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare
  v_branch uuid;
  v_complete boolean;
  v_closed boolean;
  v_has_prior_close boolean;
  v_prior_month date;
  v_today date := (now() at time zone 'Asia/Jakarta')::date;
  v_result jsonb;
begin
  v_branch:=prasara_private.finance_scope(p_kos,p_from,p_to,p_branch);
  if not coalesce(public.plan_has(p_kos,'laporan_lanjutan'),false) then
    raise exception 'Validasi laporan memerlukan akses laporan lanjutan' using errcode='42501';
  end if;
  v_complete:=extract(day from p_from)=1
    and p_to=(date_trunc('month',p_to::timestamp)+interval '1 month - 1 day')::date
    and p_to<date_trunc('month',v_today::timestamp)::date;
  v_closed:=v_complete and not exists (
    select 1 from generate_series(date_trunc('month',p_from::timestamp),
                                   date_trunc('month',p_to::timestamp),interval '1 month') m
    where not exists (select 1 from public.acct_periods a
      where a.kos_id=p_kos and a.month=m::date and a.closed_at is not null)
  );
  v_prior_month:=(date_trunc('month',p_from::timestamp)-interval '1 month')::date;
  select exists(select 1 from public.acct_periods a where a.kos_id=p_kos and a.month=v_prior_month and a.closed_at is not null)
    into v_has_prior_close;

  with book as materialized (
    select * from prasara_private.finance_journal_rows(p_kos,null,p_to,v_branch is not null)
  ), scoped as materialized (
    select * from book where v_branch is null or branch_id=v_branch
  ), missing as (
    select v_branch is not null and (
      exists(select 1 from book where branch_id is null)
      or exists(select 1 from public.acct_entries e where e.kos_id=p_kos and e.entry_date<=p_to
                and not exists(select 1 from book b where b.journal_id=e.id))
    ) as location_gap
  ), scoped_headers as (
    -- Entries without any valid line are visible for whole-business audits only. They
    -- have no defensible branch anchor; a scoped caller does not receive their IDs.
    select e.id,e.number,e.entry_date
    from public.acct_entries e where e.kos_id=p_kos and e.entry_date<=p_to and v_branch is null
    union all
    select distinct journal_id,number,entry_date from scoped where v_branch is not null
  ), journal_amounts as (
    select h.id,h.number,h.entry_date,count(s.line_id) as lines,
           count(*) filter(where s.delta>0) dr, count(*) filter(where s.delta<0) cr,
           coalesce(sum(s.delta),0) difference
    from scoped_headers h left join scoped s on s.journal_id=h.id
    group by h.id,h.number,h.entry_date
  ), broken as materialized (
    select * from journal_amounts where lines<2 or dr=0 or cr=0 or difference<>0
  ), raw as (
    select count(distinct journal_id) filter(where entry_date>=p_from) journals,
           count(*) filter(where entry_date<p_from) prior_lines,
           count(*) filter(where entry_date<p_from and cls='kas') prior_cash_lines,
           count(*) filter(where cls='kas') cash_lines,
           count(distinct journal_id) filter(where entry_date>=p_from and sys_key='saldo_awal') new_opening_journals,
           coalesce(sum(delta) filter(where type='aset'),0) assets,
           coalesce(-sum(delta) filter(where type='kewajiban'),0) liabilities,
           coalesce(-sum(delta) filter(where type in ('ekuitas','pendapatan','beban')),0) equity,
           coalesce(sum(delta) filter(where cls='kas' and entry_date<p_from),0) cash_open,
           coalesce(sum(delta) filter(where cls='kas'),0) cash_close,
           coalesce(-sum(delta) filter(where type in ('ekuitas','pendapatan','beban') and entry_date<p_from),0) equity_open,
           coalesce(-sum(delta) filter(where type='ekuitas' and sys_key='saldo_awal' and entry_date>=p_from),0) equity_seed,
           coalesce(-sum(delta) filter(where type='ekuitas' and sys_key='modal' and entry_date>=p_from),0) contributions,
           coalesce(sum(delta) filter(where type='ekuitas' and sys_key='prive' and entry_date>=p_from),0) withdrawals,
           coalesce(-sum(delta) filter(where type='ekuitas' and coalesce(sys_key,'') not in ('saldo_awal','modal','prive') and entry_date>=p_from),0) other_equity,
           coalesce(-sum(delta) filter(where type in ('pendapatan','beban') and entry_date>=p_from),0) net_income
    from scoped
  ), cash as (
    select coalesce(sum(amount) filter(where cash_class='opening'),0) as opening_entries,
           coalesce(sum(amount) filter(where cash_class='operating'),0) as operating,
           coalesce(sum(amount) filter(where cash_class in ('capex','disposal')),0) as investing,
           coalesce(sum(amount) filter(where cash_class='financing'),0) as financing,
           coalesce(sum(amount) filter(where cash_class in ('unclassified','investment_unknown')),0) as unclassified,
           coalesce(sum(abs(amount)) filter(where cash_class in ('unclassified','investment_unknown')),0) as unclassified_absolute,
           count(*) filter(where cash_class in ('unclassified','investment_unknown')) as unclassified_count
    from prasara_private.finance_cash_rows(p_kos,p_from,p_to,v_branch)
  ), barriers as (
    -- Native monthly report approval also blocks these two coverage gaps.
    -- Scope explicitly; a branch never receives counts from other branches.
    select
      exists(select 1 from public.sales s join public.sale_lines l on l.sale_id=s.id and l.kos_id=s.kos_id
             where s.kos_id=p_kos and s.status='selesai' and s.sale_date between p_from and p_to
               and (v_branch is null or s.branch_id=v_branch) and l.cost=0 and l.line_total>0) as missing_cost,
      exists(select 1 from public.payments p where p.kos_id=p_kos and p.status='menunggu'
               and p.paid_at between p_from and p_to
               and (v_branch is null or public.acct_line_branch('payment',p.id)=v_branch)) as pending_payment,
      exists(select 1 from public.payments p where v_branch is not null and p.kos_id=p_kos and p.status='menunggu'
               and p.paid_at between p_from and p_to
               and public.acct_line_branch('payment',p.id) is null) as pending_unknown_branch
  ), period_values as (
    select r.*,c.*,r.assets-r.liabilities-r.equity as balance_difference,
      r.cash_open+c.opening_entries+c.operating+c.investing+c.financing as cash_expected,
      r.equity_open+r.equity_seed+r.contributions-r.withdrawals+r.other_equity+r.net_income as equity_expected,
      m.location_gap,b.missing_cost,b.pending_payment,b.pending_unknown_branch,
      (select count(*) from broken) as bad_journals,
      (select count(*) from scoped_headers) as header_count
    from raw r cross join cash c cross join missing m cross join barriers b
  ), flags as (
    select x.*,
      (not location_gap and journals>0 and (prior_lines>0 or new_opening_journals>0 or v_has_prior_close)) as have_period,
      (cash_lines>0 and (prior_cash_lines>0 or new_opening_journals>0 or v_has_prior_close)) as have_cash
    from period_values x
  ), checks as (
    select v.ordinal,v.key,v.label,v.status,v.detail,v.difference,v.audit
    from flags x cross join lateral (values
      (1,'journal_balance','Keseimbangan debit dan kredit',
        case when bad_journals>0 then 'fail' when location_gap or header_count=0 then 'unavailable' else 'pass' end,
        case when bad_journals>0 then format('%s jurnal tidak seimbang atau tidak memiliki pasangan debit/kredit.',bad_journals)
          when location_gap then 'Ada jurnal tanpa atribusi lokasi; cakupan cabang belum lengkap.'
          when header_count=0 then 'Belum ada jurnal terposting dalam cakupan.' else 'Setiap jurnal terposting mempunyai debit dan kredit yang seimbang.' end,
        case when bad_journals>0 then (select sum(abs(difference)) from broken) end,
        coalesce((select jsonb_agg(to_jsonb(b)) from (
          select id as journal_id,number,entry_date,difference from broken order by entry_date desc,number,id limit 20
        ) b),'[]'::jsonb)),
      (2,'balance_equation','Persamaan neraca',
        case when location_gap then 'unavailable' when balance_difference<>0 then 'fail' when not have_period then 'unavailable' else 'pass' end,
        case when location_gap or not have_period then 'Jurnal periode atau bukti saldo pembukaan belum cukup untuk memvalidasi neraca.'
          when balance_difference<>0 then 'Aset tidak sama dengan liabilitas ditambah ekuitas.' else 'Aset sama dengan liabilitas ditambah ekuitas.' end,
        case when (have_period or balance_difference<>0) and not location_gap then balance_difference end,null::jsonb),
      (3,'cash_rollforward','Rekonsiliasi kas dan bank',
        case when location_gap or not have_period or not have_cash then 'unavailable'
          when bad_journals>0 or unclassified_count>0 or cash_close<>cash_expected then 'fail' else 'pass' end,
        case when location_gap or not have_period or not have_cash then 'Saldo awal atau data kas dan bank untuk periode ini belum cukup.'
          when unclassified_count>0 then format('%s arus belum dapat diklasifikasikan dari akun lawan.',unclassified_count)
          when bad_journals>0 or cash_close<>cash_expected then 'Saldo akhir tidak terverifikasi terhadap penjumlahan arus kas aktual.'
          else 'Saldo awal, jurnal saldo awal terpisah, dan arus aktual cocok dengan saldo akhir.' end,
        case when have_period and have_cash then cash_close-cash_expected end,null::jsonb),
      (4,'equity_rollforward','Rekonsiliasi ekuitas',
        case when missing_cost then 'fail' when not have_period then 'unavailable' when bad_journals>0 or equity<>equity_expected then 'fail' else 'pass' end,
        case when missing_cost then 'Ada penjualan selesai dengan harga pokok nol; laba bersih dan ekuitas perlu diperiksa.'
          when not have_period then 'Saldo awal ekuitas atau jurnal periode belum cukup.'
          when bad_journals>0 or equity<>equity_expected then 'Pergerakan modal dan laba bersih tidak dapat memvalidasi ekuitas akhir.'
          else 'Ekuitas awal, modal, prive, mutasi lain dan laba bersih cocok dengan ekuitas akhir.' end,
        case when have_period then equity-equity_expected end,null::jsonb),
      (5,'period_alignment','Keselarasan periode',
        case when v_complete then 'pass' else 'fail' end,
        case when v_complete then 'Laporan menggunakan tanggal awal dan akhir bulan penuh yang sudah lewat.'
          else 'Validasi final memerlukan kalender bulan penuh yang sudah lewat; periode parsial tetap dapat dibaca.' end,
        null::numeric,null::jsonb),
      (6,'opening_continuity','Kesinambungan saldo awal',
        case when location_gap then 'unavailable'
          when prior_lines>0 and new_opening_journals>0 then 'fail'
          when not have_period or not v_complete then 'unavailable'
          when v_has_prior_close or (prior_lines=0 and new_opening_journals>0) then 'pass' else 'unavailable' end,
        case when location_gap then 'Ada jurnal tanpa atribusi lokasi.'
          when prior_lines>0 and new_opening_journals>0 then 'Ada jurnal saldo awal baru setelah riwayat pembukuan terbentuk; periksa kemungkinan saldo awal ganda.'
          when not have_period or not v_complete then 'Belum cukup bukti untuk menilai kesinambungan saldo awal.'
          when v_has_prior_close then 'Saldo awal dibawa dari jurnal hingga akhir bulan sebelumnya yang telah ditutup.'
          when prior_lines=0 and new_opening_journals>0 then 'Periode perdana memiliki jurnal saldo awal terpisah.'
          else 'Bulan sebelumnya belum memiliki penutupan resmi untuk membuktikan saldo awal.' end,
        null::numeric,null::jsonb),
      (7,'close_status','Status tutup buku',
        case when pending_payment or missing_cost or not v_complete then 'fail'
          when pending_unknown_branch then 'unavailable' when v_closed then 'pass' else 'unavailable' end,
        case when pending_payment then 'Ada pembayaran menunggu verifikasi; pemeriksaan penutupan belum lolos.'
          when missing_cost then 'Ada penjualan selesai tanpa harga pokok tercatat; pemeriksaan penutupan belum lolos.'
          when pending_unknown_branch then 'Cakupan pemeriksaan pembayaran menurut lokasi belum lengkap.'
          when v_closed then 'Seluruh bulan dalam rentang sudah ditutup pada Pembukuan.'
          when not v_complete then 'Rentang ini belum memenuhi syarat kalender untuk tutup buku.'
          else 'Satu atau lebih bulan belum ditutup pada Pembukuan; hasil pemeriksaan bukan status tutup buku.' end,
        null::numeric,null::jsonb)
    ) as v(ordinal,key,label,status,detail,difference,audit)
  )
  select jsonb_build_object(
     'branch_id',v_branch,'from',p_from,'to',p_to,'closed',v_closed,
     'ready',not x.pending_payment and not x.pending_unknown_branch
       and (select count(*)=6 from checks where key<>'close_status' and status='pass'),
     'checks',(select jsonb_agg(to_jsonb(v)-'ordinal' order by ordinal) from checks v),
     'reconciliation',jsonb_build_object(
       'balance',case when not x.location_gap and x.header_count>0 then jsonb_build_object(
         'assets',x.assets,'liabilities',x.liabilities,'equity',x.equity,'difference',x.balance_difference) end,
       'cash',case when not x.location_gap and x.cash_lines>0 then jsonb_build_object(
         'opening',case when x.have_cash then x.cash_open end,'opening_entries',x.opening_entries,
         'operating',x.operating,'investing',x.investing,'financing',x.financing,
         'unclassified',x.unclassified,'unclassified_absolute',x.unclassified_absolute,
         'closing',x.cash_close,'expected',case when x.have_cash then x.cash_expected end,
         'difference',case when x.have_cash then x.cash_close-x.cash_expected end) end,
       'equity',case when not x.location_gap and x.header_count>0 then jsonb_build_object(
         'opening',case when x.have_period then x.equity_open end,'opening_entries',x.equity_seed,
         'contributions',x.contributions,'withdrawals',x.withdrawals,'other',x.other_equity,
         'net_income',x.net_income,'closing',x.equity,'expected',case when x.have_period then x.equity_expected end,
         'difference',case when x.have_period then x.equity-x.equity_expected end) end)
  ) into v_result from flags x;
  return v_result;
end $$;

revoke all on function public.finance_statement_validation(uuid,date,date,uuid) from public,anon,authenticated;
grant execute on function public.finance_statement_validation(uuid,date,date,uuid) to authenticated;
