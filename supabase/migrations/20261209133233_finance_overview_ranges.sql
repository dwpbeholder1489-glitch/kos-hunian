-- Extend existing posted-journal reports; no new accounting source or data writes.
create or replace function prasara_private.finance_period(p_kos uuid,p_from date,p_to date,p_branch uuid,p_advanced boolean,p_rows boolean default false)
returns jsonb language sql stable set search_path=pg_catalog,public as $$
  with book as materialized (
    select * from prasara_private.finance_journal_rows(p_kos,null,p_to,p_branch is not null)
  ), scoped as materialized (
    select * from book where p_branch is null or branch_id=p_branch
  ), historic as (
    select count(*) as balance_count,
      sum(delta) filter(where cls='kas') cash,
      sum(delta) filter(where type='aset') assets,
      sum(delta) filter(where type='aset' and entry_date<p_from) opening_assets,
      count(*) filter(where entry_date<p_from) opening_count,
      -sum(delta) filter(where type='kewajiban') liabilities,
      -sum(delta) filter(where type in ('ekuitas','pendapatan','beban')) equity,
      -sum(delta) filter(where type in ('ekuitas','pendapatan','beban') and entry_date<p_from) opening_equity,
      sum(delta) filter(where type='aset' and cls<>'aset_tetap') current_assets,
      -sum(delta) filter(where type='kewajiban' and cls<>'pinjaman') current_liabilities
    from scoped
  ), flows as (
    select count(distinct journal_id) journal_count,
      -sum(delta) filter(where cls in ('pendapatan_usaha','retur')) revenue,
      sum(delta) filter(where cls='hpp') cogs,
      sum(delta) filter(where cls='beban_operasional') operating_expense,
      -sum(delta) filter(where cls='pendapatan_lain') other_income,
      sum(delta) filter(where cls='beban_lain') other_expense,
      sum(delta) filter(where cls='penyusutan') depreciation,
      sum(delta) filter(where cls='amortisasi') amortization,
      sum(delta) filter(where cls='bunga') interest,
      sum(delta) filter(where cls='pajak') tax,
      -sum(delta) filter(where type in ('pendapatan','beban')) net_income
    from scoped where entry_date>=p_from
  ), cash_flows as (
    select count(*) filter(where cash_class='unclassified') unclassified_count,
      coalesce(sum(abs(amount)) filter(where cash_class='unclassified'),0) unclassified,
      coalesce(sum(abs(amount)) filter(where cash_class='investment_unknown'),0) unclassified_investing,
      coalesce(sum(amount) filter(where cash_class='operating'),0) operating_cash,
      coalesce(-sum(amount) filter(where cash_class='capex'),0) capex,
      coalesce(sum(amount) filter(where cash_class in ('capex','disposal','investment_unknown')),0) investing_cash,
      coalesce(sum(amount) filter(where cash_class='financing'),0) financing_cash,
      coalesce(sum(amount) filter(where amount>0),0) cash_in,
      coalesce(-sum(amount) filter(where amount<0),0) cash_out
    from prasara_private.finance_cash_rows(p_kos,p_from,p_to,p_branch)
    where p_advanced
  ), cost_gap as (
    select count(*) as no_cost_sales
    from public.sale_lines sl
    where sl.kos_id=p_kos and sl.cost=0 and sl.line_total>0 and exists (
      select 1 from scoped j where j.entry_date>=p_from and j.kind<>'koreksi'
        and j.source_type='sale' and j.source_id=sl.sale_id
    )
  ), branch_gap as (
    select
      count(distinct journal_id) filter(where type in ('pendapatan','beban') and entry_date>=p_from) as income_missing,
      count(distinct journal_id) filter(where type in ('aset','kewajiban','ekuitas','pendapatan','beban')) as balance_missing,
      count(distinct journal_id) filter(where cls='kas' and entry_date>=p_from) as cashflow_missing,
      count(distinct journal_id) filter(where cls='kas') as cash_balance_missing
    from book where p_branch is not null and branch_id is null
  ), metrics as (
    select f.journal_count,h.balance_count,case when f.journal_count>0 and g.income_missing=0 then coalesce(f.revenue,0) end revenue,
      case when f.journal_count>0 and g.income_missing=0 then coalesce(f.cogs,0) end cogs,
      case when f.journal_count>0 and g.income_missing=0 then coalesce(f.operating_expense,0) end operating_expense,
      case when f.journal_count>0 and g.income_missing=0 then coalesce(f.other_income,0) end other_income,
      case when f.journal_count>0 and g.income_missing=0 then coalesce(f.other_expense,0) end other_expense,
      case when f.journal_count>0 and g.income_missing=0 then coalesce(f.depreciation,0) end depreciation,
      case when f.journal_count>0 and g.income_missing=0 then coalesce(f.amortization,0) end amortization,
      case when f.journal_count>0 and g.income_missing=0 then coalesce(f.interest,0) end interest,
      case when f.journal_count>0 and g.income_missing=0 then coalesce(f.tax,0) end tax,
      case when f.journal_count>0 and g.income_missing=0 then coalesce(f.net_income,0) end net_income,
      case when h.balance_count>0 and g.cash_balance_missing=0 then coalesce(h.cash,0) end cash,
      case when p_advanced and h.balance_count>0 and g.balance_missing=0 then coalesce(h.assets,0) end assets,
      case when p_advanced and h.opening_count>0 and g.balance_missing=0 then coalesce(h.opening_assets,0) end opening_assets,
      case when p_advanced and h.balance_count>0 and g.balance_missing=0 then coalesce(h.liabilities,0) end liabilities,
      case when p_advanced and h.balance_count>0 and g.balance_missing=0 then coalesce(h.equity,0) end equity,
      case when p_advanced and h.balance_count>0 and g.balance_missing=0 then coalesce(h.opening_equity,0) end opening_equity,
      case when p_advanced and h.balance_count>0 and g.balance_missing=0 then coalesce(h.current_assets,0) end current_assets,
      case when p_advanced and h.balance_count>0 and g.balance_missing=0 then coalesce(h.current_liabilities,0) end current_liabilities,
      case when p_advanced and f.journal_count>0 and g.cashflow_missing=0 and cf.unclassified_count=0 then cf.operating_cash end operating_cash,
      case when p_advanced and f.journal_count>0 and g.cashflow_missing=0 and cf.unclassified_count=0 then cf.investing_cash end investing_cash,
      case when p_advanced and f.journal_count>0 and g.cashflow_missing=0 and cf.unclassified_count=0 then cf.financing_cash end financing_cash,
      case when p_advanced and f.journal_count>0 and g.cashflow_missing=0 then cf.cash_in end cash_in,
      case when p_advanced and f.journal_count>0 and g.cashflow_missing=0 then cf.cash_out end cash_out,
      case when p_advanced and f.journal_count>0 and g.cashflow_missing=0 and cf.unclassified_count=0
             and cf.unclassified_investing=0 then cf.capex end capex,
      to_jsonb(g)||to_jsonb(cg)||case when p_advanced then jsonb_build_object('cash_unclassified',cf.unclassified,
        'cash_unclassified_count',cf.unclassified_count,'capex_unclassified',cf.unclassified_investing)
        else '{}'::jsonb end||
      jsonb_build_object('notes',to_jsonb(array_remove(array[
        case when cg.no_cost_sales>0 then cg.no_cost_sales::text||' baris penjualan terposting punya modal tercatat Rp0; laba di jurnal perlu ditinjau.' end,
        case when g.income_missing+g.balance_missing>0 then 'Sebagian jurnal belum memiliki lokasi; angka cabang yang terdampak tidak ditaksir.' end,
        case when p_advanced and cf.unclassified_count>0 then 'Ada arus kas yang belum bisa dipisahkan berdasarkan bukti akun lawan; arus operasi dan FCF tidak ditaksir.' end,
        case when p_advanced and cf.unclassified_investing>0 then 'Ada arus aset atau investasi yang belum tertaut ke perolehan aset tetap; CAPEX dan FCF tidak ditaksir.' end
      ],null))) coverage
    from historic h cross join flows f cross join cash_flows cf cross join branch_gap g cross join cost_gap cg
  )
  select to_jsonb(m)||jsonb_build_object('from',p_from,'to',p_to,
    'gross_profit',m.revenue-m.cogs,
    'operating_profit',m.revenue-m.cogs-m.operating_expense-m.depreciation-m.amortization,
    'ebit',m.net_income+m.interest+m.tax,
    'ebitda',m.net_income+m.interest+m.tax+m.depreciation+m.amortization,
    'fcf',m.operating_cash-m.capex,
    'working_capital',m.current_assets-m.current_liabilities)
    ||case when p_rows then jsonb_build_object(
      'equityMovements',case when m.equity is not null and m.net_income is not null then
        jsonb_build_array(jsonb_build_object('key','opening_equity','label','Ekuitas pembukaan','amount',m.opening_equity),
                         jsonb_build_object('key','net_income','label','Laba bersih periode','amount',m.net_income))
        ||coalesce((
          select jsonb_agg(jsonb_build_object('key','equity','label',e.name,'amount',e.amount) order by e.code)
          from (select code,name,-sum(delta) amount from scoped
            where type='ekuitas' and entry_date>=p_from group by code,name having sum(delta)<>0) e
        ),'[]'::jsonb)
        ||jsonb_build_array(jsonb_build_object('key','equity','label','Ekuitas penutupan','amount',m.equity))
      else '[]'::jsonb end,
      'statements',jsonb_build_object(
      'income',case when (m.coverage->>'income_missing')::bigint=0 then coalesce((
        select jsonb_agg(to_jsonb(x) order by x.code) from (
          select code,name,type,sys_key,cls,
            sum(case when type='pendapatan' then -delta else delta end) amount
          from scoped where entry_date>=p_from and type in ('pendapatan','beban')
          group by code,name,type,sys_key,cls having sum(delta)<>0
        ) x), '[]'::jsonb) end,
      'balance',case when p_advanced and (m.coverage->>'balance_missing')::bigint=0 then coalesce((
        select jsonb_agg(to_jsonb(x) order by x.code) from (
          select code,name,type,sys_key,cls,sum(case when type='aset' then delta else -delta end) amount
          from scoped where type in ('aset','kewajiban','ekuitas')
          group by code,name,type,sys_key,cls having sum(delta)<>0
          union all select '~retained','Laba ditahan','ekuitas',null,'laba_ditahan',-sum(delta)
          from scoped where type in ('pendapatan','beban') having coalesce(sum(delta),0)<>0
        ) x), '[]'::jsonb) end
    )) else '{}'::jsonb end
  from metrics m;
$$;

create function public.finance_workspace_overview(p_kos uuid,p_from date,p_to date,p_branch uuid,p_compare_mode text)
returns jsonb language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare branch uuid; advanced boolean; current_report jsonb; prior_report jsonb; history jsonb; basis text;
  cmp_from date; cmp_to date; cmp_month date; months_span integer;
begin
  branch:=prasara_private.finance_scope(p_kos,p_from,p_to,p_branch);
  advanced:=coalesce(public.plan_has(p_kos,'laporan_lanjutan'),false);
  select case when business_type='retail' then 'akrual_sederhana' else 'kas' end into basis from public.kos where id=p_kos;
  current_report:=prasara_private.finance_period(p_kos,p_from,p_to,branch,advanced,true);
  if p_compare_mode is null or p_compare_mode not in ('calendar','elapsed','week','quarter','year') then
    raise exception 'Mode pembanding tidak valid' using errcode='22023';
  end if;
  if p_compare_mode='week' and (p_to-p_from>6 or extract(isodow from p_from)<>1) then
    raise exception 'Pilih rentang minggu Senin hingga Minggu' using errcode='22023';
  end if;
  if p_compare_mode='quarter' and (p_from<>date_trunc('quarter',p_to::timestamp)::date)
    or p_compare_mode='year' and (p_from<>date_trunc('year',p_to::timestamp)::date) then
    raise exception 'Awal periode kalender tidak sesuai' using errcode='22023';
  end if;
  -- Equal calendar-month windows for month/quarter/YTD; use matched elapsed
  -- day when the final month is incomplete. Explicit non-aligned filters use equal days.
  if p_compare_mode='week' then
    cmp_from:=p_from-7;
    cmp_to:=p_to-7;
  elsif p_compare_mode in ('calendar','quarter','year') and extract(day from p_from)=1 then
    months_span:=case p_compare_mode when 'quarter' then 3 when 'year' then 12 else
      (extract(year from p_to)-extract(year from p_from))::integer*12+
      (extract(month from p_to)-extract(month from p_from))::integer+1 end;
    cmp_from:=(p_from-make_interval(months=>months_span))::date;
    cmp_month:=(date_trunc('month',p_to::timestamp)-make_interval(months=>months_span))::date;
    cmp_to:=(cmp_month+interval '1 month - 1 day')::date;
    if p_to<>(date_trunc('month',p_to::timestamp)+interval '1 month - 1 day')::date then
      cmp_to:=least(cmp_to,cmp_month+extract(day from p_to)::integer-1);
    end if;
  else
    cmp_from:=p_from-(p_to-p_from+1);
    cmp_to:=p_from-1;
  end if;
  prior_report:=prasara_private.finance_period(p_kos,cmp_from,cmp_to,branch,advanced,false);
  if advanced then
    select coalesce(jsonb_agg(
      prasara_private.finance_period(p_kos,m::date,least(p_to,(m+interval '1 month - 1 day')::date),branch,true,false)
      ||jsonb_build_object('month',m::date,'closed',exists(select 1 from public.acct_periods where kos_id=p_kos and month=m::date and closed_at is not null)) order by m), '[]'::jsonb)
    into history
    from generate_series(date_trunc('month',p_to::timestamp)-interval '5 months',date_trunc('month',p_to::timestamp),interval '1 month') m;
  end if;
  return jsonb_build_object('from',p_from,'to',p_to,'branch_id',branch,'advanced',advanced,'currency','IDR','basis',basis,
     'source','posted_journal','prior_from',cmp_from,'prior_to',cmp_to,
     'closed',not exists(select 1 from generate_series(date_trunc('month',p_from::timestamp),date_trunc('month',p_to::timestamp),interval '1 month') m
       where not exists(select 1 from public.acct_periods a where a.kos_id=p_kos and a.month=m::date and a.closed_at is not null)),
     'notes',jsonb_build_object(
       'income','EBIT adalah laba bersih sebelum beban bunga tercatat dan pajak penghasilan; EBITDA menambahkan penyusutan serta amortisasi yang terklasifikasi. Bunga pendapatan dan beban tanpa akun khusus tidak diestimasi.',
       'returns','ROA dan ROE menggunakan rata-rata saldo pembukaan dan penutupan yang positif. Nilai sesuai periode, tidak disetahunkan.',
       'cashflow','Kas dan bank dari jurnal. CAPEX hanya pembayaran aset tetap yang tertaut ke aset tercatat, dikurangi koreksi akuisisi; penjualan aset dan perolehan nonkas tidak dihitung.',
       'scope','Entri tanpa lokasi tidak dibebankan ke cabang mana pun. Angka cakupan cabang yang belum lengkap dikembalikan null.',
       'balance','Pinjaman diperlakukan sebagai kewajiban tidak lancar; jadwal porsi lancar belum dipetakan dalam jurnal.'
     ),'current',current_report-'statements'-'equityMovements','prior',prior_report,'series',coalesce(history,'[]'::jsonb),
     'statements',current_report->'statements','coverage',current_report->'coverage','equityMovements',current_report->'equityMovements');
end $$;

create or replace function public.finance_source_rows(
  p_kos uuid,p_from date,p_to date,p_branch uuid default null,p_metric text default 'journal',
  p_limit integer default 25,p_offset integer default 0
) returns jsonb language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare branch uuid; advanced boolean; lim integer:=coalesce(p_limit,25); off integer:=coalesce(p_offset,0); result jsonb;
begin
  branch:=prasara_private.finance_scope(p_kos,p_from,p_to,p_branch);
  advanced:=coalesce(public.plan_has(p_kos,'laporan_lanjutan'),false);
  if p_metric is null or p_metric not in ('journal','revenue','gross_profit','net_income','ebit','ebitda',
     'cogs','operating_expense','other_income','other_expense','depreciation','amortization','interest','tax','operating_profit',
     'cash','assets','opening_assets','liabilities','equity','opening_equity','current_assets','current_liabilities','working_capital','operating_cash','capex','fcf','investing_cash','financing_cash','cash_in','cash_out')
     or lim not between 1 and 100 or off not between 0 and 10000 then
    raise exception 'Permintaan sumber laporan tidak valid' using errcode='22023';
  end if;
  if p_metric in ('assets','opening_assets','liabilities','equity','opening_equity','current_assets','current_liabilities','working_capital','operating_cash','capex','fcf','investing_cash','financing_cash','cash_in','cash_out')
      and not advanced then
    raise exception 'Sumber laporan ini memerlukan Laporan Lanjutan' using errcode='42501';
  end if;
  with source as (
    select j.journal_id as id,j.line_id,j.entry_date as date,j.number,j.kind,j.source_type,j.source_id,j.description,
      j.code,j.name as account,j.type as account_type,j.sys_key,j.cls as category,
      case
        when p_metric in ('revenue','gross_profit','net_income','ebit','ebitda','equity','opening_equity','operating_profit','other_income','liabilities','current_liabilities') then -j.delta
        else j.delta
      end as amount,
      greatest(j.delta,0) as debit,greatest(-j.delta,0) as credit
    from prasara_private.finance_journal_rows(
      p_kos,case when p_metric in ('cash','assets','opening_assets','liabilities','equity','opening_equity','current_assets','current_liabilities','working_capital') then null else p_from end,
      p_to,branch is not null
    ) j
    where p_metric not in ('operating_cash','capex','fcf','investing_cash','financing_cash','cash_in','cash_out') and (branch is null or j.branch_id=branch)
      and case p_metric
        when 'journal' then true
        when 'revenue' then j.cls in ('pendapatan_usaha','retur')
        when 'gross_profit' then j.cls in ('pendapatan_usaha','retur','hpp')
        when 'net_income' then j.type in ('pendapatan','beban')
        when 'ebit' then j.type in ('pendapatan','beban') and j.cls not in ('bunga','pajak')
        when 'ebitda' then j.type in ('pendapatan','beban') and j.cls not in ('bunga','pajak','penyusutan','amortisasi')
        when 'operating_profit' then j.cls in ('pendapatan_usaha','retur','hpp','beban_operasional','penyusutan','amortisasi')
        when 'cogs' then j.cls='hpp'
        when 'operating_expense' then j.cls='beban_operasional'
        when 'other_income' then j.cls='pendapatan_lain'
        when 'other_expense' then j.cls='beban_lain'
        when 'depreciation' then j.cls='penyusutan'
        when 'amortization' then j.cls='amortisasi'
        when 'interest' then j.cls='bunga'
        when 'tax' then j.cls='pajak'
        when 'cash' then j.cls='kas'
        when 'assets' then j.type='aset'
        when 'opening_assets' then j.type='aset' and j.entry_date<p_from
        when 'liabilities' then j.type='kewajiban'
        when 'equity' then j.type in ('ekuitas','pendapatan','beban')
        when 'opening_equity' then j.type in ('ekuitas','pendapatan','beban') and j.entry_date<p_from
        when 'current_assets' then j.type='aset' and j.cls<>'aset_tetap'
        when 'current_liabilities' then j.type='kewajiban' and j.cls<>'pinjaman'
        when 'working_capital' then (j.type='aset' and j.cls<>'aset_tetap') or (j.type='kewajiban' and j.cls<>'pinjaman')
        else false end
    union all
    select c.journal_id,c.line_id,c.entry_date,c.number,c.kind,c.source_type,c.source_id,c.description,c.code,
      coalesce(c.account,'Alokasi arus kas'),null,null,c.cash_class,
      case when p_metric in ('capex','cash_out') then -c.amount else c.amount end,null,null
    from prasara_private.finance_cash_rows(p_kos,p_from,p_to,branch) c
    where (p_metric='operating_cash' and c.cash_class='operating') or (p_metric='capex' and c.cash_class='capex')
        or (p_metric='fcf' and c.cash_class in ('capex','operating'))
        or (p_metric='investing_cash' and c.cash_class in ('capex','disposal','investment_unknown'))
        or (p_metric='financing_cash' and c.cash_class='financing')
        or (p_metric='cash_in' and c.amount>0)
        or (p_metric='cash_out' and c.amount<0)
  ), page as materialized (
    select s.* from source s order by s.date desc,s.id,s.line_id nulls last limit (lim+1) offset off
  ), trimmed as (
    select * from page order by date desc,id,line_id nulls last limit lim
  )
  select jsonb_build_object('metric',p_metric,'branch_id',branch,'from',p_from,'to',p_to,
    'source','posted_journal',
    'rows',coalesce((select jsonb_agg(to_jsonb(x) order by x.date desc,x.id,x.line_id nulls last) from trimmed x),'[]'::jsonb),
    'next_offset',case when (select count(*) from page)>lim and off+lim<=10000 then off+lim end)
  into result;
  return result;
end $$;
revoke all on function public.finance_workspace_overview(uuid,date,date,uuid,text) from public,anon,authenticated;
grant execute on function public.finance_workspace_overview(uuid,date,date,uuid,text) to authenticated;
