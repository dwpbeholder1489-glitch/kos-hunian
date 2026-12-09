-- Read-only workspace. Does not synchronize posting, seed accounts, or create finance records.
-- Source: immutable acct_entries/acct_lines; standard PRASARA accrual-simple or cash basis remains unchanged.
create function prasara_private.finance_scope(p_kos uuid,p_from date,p_to date,p_branch uuid)
returns uuid language plpgsql stable set search_path=pg_catalog,public as $$
declare locked_branch uuid;
begin
  if p_kos is null or not coalesce(public.member_in('finance',p_kos),false)
     or not exists(select 1 from public.kos where id=p_kos and suspended_at is null) then
    raise exception 'Tidak punya akses keuangan' using errcode='42501';
  end if;
  if p_from is null or p_to is null or not isfinite(p_from) or not isfinite(p_to)
      or p_from < date '1900-01-01' or p_to > ((now() at time zone 'Asia/Jakarta')::date + 366)
      or p_to < p_from or p_to - p_from > 400 then
    raise exception 'Periode laporan tidak valid (maks. 401 hari)' using errcode='22023';
  end if;
  if p_branch is not null and not exists(select 1 from public.branches where id=p_branch and kos_id=p_kos) then
    raise exception 'Lokasi tidak tersedia untuk bisnis ini' using errcode='42501';
  end if;
  if not coalesce(public.member_can(p_kos,'team'),false) then
    select branch_id into locked_branch from public.member_locations
      where kos_id=p_kos and user_id=auth.uid() and locked;
    if locked_branch is not null and p_branch is not null and locked_branch<>p_branch then
      raise exception 'Tidak punya akses ke lokasi ini' using errcode='42501';
    end if;
    if locked_branch is not null and not exists(select 1 from public.branches where id=locked_branch and kos_id=p_kos) then
      raise exception 'Lokasi kerja tidak valid' using errcode='42501';
    end if;
  end if;
  return coalesce(p_branch,locked_branch);
end $$;

create function prasara_private.finance_journal_rows(p_kos uuid,p_from date,p_to date,p_loc boolean)
returns table (
  journal_id uuid, line_id bigint, entry_date date, number text, kind text,
  source_type text, source_id uuid, description text, branch_id uuid,
  code text, name text, type text, sys_key text, cls text, delta numeric, registered_capex boolean
)
language sql stable set search_path=pg_catalog,public as $$
  select e.id,l.id,e.entry_date,e.number,e.kind,e.source_type,e.source_id,e.description,
    case when p_loc then
      case when e.source_type in ('asset_open','asset_disposal') then ax.branch_id
           when e.source_type='asset_dep' then ad.branch_id
           else public.acct_line_branch(e.source_type,e.source_id) end
    end,
    a.code,a.name,a.type,a.sys_key,
    case when a.type='beban' and a.sys_key in ('beban_amortisasi','amortisasi') then 'amortisasi'
         else public.biz_fin_class(a.type,a.sys_key) end,
    l.debit-l.credit,
    case when p_from is not null and e.source_type='expense' and a.sys_key='aset_tetap' then exists(
      select 1 from public.fixed_assets fa where fa.kos_id=p_kos and fa.expense_id=e.source_id and fa.source='beli'
    ) else false end
  from public.acct_entries e
  join public.acct_lines l on l.entry_id=e.id and l.kos_id=e.kos_id
  join public.acct_accounts a on a.id=l.account_id and a.kos_id=e.kos_id
  left join public.fixed_assets ax on p_loc and e.source_type in ('asset_open','asset_disposal') and ax.kos_id=p_kos and ax.id=e.source_id
  left join lateral (
    select fa.branch_id from public.asset_dep_rows(p_kos) dep
      join public.fixed_assets fa on fa.id=dep.asset_id and fa.kos_id=p_kos
    where p_loc and e.source_type='asset_dep' and dep.dep_id=e.source_id
  ) ad on p_loc and e.source_type='asset_dep'
  where e.kos_id=p_kos and e.entry_date<=p_to and (p_from is null or e.entry_date>=p_from)
    and l.debit<>l.credit;
$$;

-- Only explicit journal evidence can classify cash. For a journal with multiple
-- competing counterpart groups, do not heuristically allocate it unless the amounts match exactly.
create function prasara_private.finance_cash_class(p_type text,p_sys text,p_source text,p_registered boolean)
returns text language sql immutable set search_path=pg_catalog,public as $$
  select case
    when p_sys in ('kas','bank') then 'internal'
    when p_source='asset_disposal' then 'disposal'
    when p_sys='saldo_awal' then 'opening'
    when p_type='ekuitas' or p_sys in ('modal','prive','pinjaman') then 'financing'
    when p_sys='aset_tetap' and p_registered then 'capex'
    when p_sys in ('aset_tetap','akum_penyusutan') then 'investment_unknown'
    when p_type in ('pendapatan','beban')
      or p_sys in ('persediaan','utang','ppn_masukan','ppn_keluaran','utang_pph',
        'uang_muka','deposit_penghuni','titipan') or p_sys like 'piutang%' then 'operating'
    else 'unclassified' end;
$$;

create function prasara_private.finance_cash_rows(p_kos uuid,p_from date,p_to date,p_branch uuid)
returns table (
  journal_id uuid,line_id bigint,entry_date date,number text,kind text,source_type text,source_id uuid,
  description text,code text,account text,cash_class text,amount numeric
)
language sql stable set search_path=pg_catalog,public as $$
  with lines as materialized (
    select * from prasara_private.finance_journal_rows(p_kos,p_from,p_to,p_branch is not null)
    where p_branch is null or branch_id=p_branch
  ), entries as (
    select l.journal_id,sum(l.delta) filter(where l.sys_key in ('kas','bank')) as net
    from lines l group by l.journal_id
    having coalesce(sum(l.delta) filter(where l.sys_key in ('kas','bank')),0)<>0
  ), counterpart as (
    select l.*,e.net,abs(l.delta) w,prasara_private.finance_cash_class(l.type,l.sys_key,l.source_type,l.registered_capex) category
    from entries e join lines l on l.journal_id=e.journal_id
    where coalesce(l.sys_key,'') not in ('kas','bank') and sign(l.delta)=-sign(e.net)
  ), allocation as (
    select c.journal_id,count(distinct c.category) classes,sum(c.w) weight
    from counterpart c group by c.journal_id
  ), metadata as (
    select distinct on (l.journal_id) l.journal_id,l.entry_date,l.number,l.kind,l.source_type,l.source_id,l.description
    from lines l order by l.journal_id,l.line_id
  )
  select c.journal_id,c.line_id,c.entry_date,c.number,c.kind,c.source_type,c.source_id,c.description,c.code,c.name,c.category,sign(c.net)*c.w
  from counterpart c join allocation a on a.journal_id=c.journal_id where a.weight=abs(c.net)
  union all
  select m.journal_id,null::bigint,m.entry_date,m.number,m.kind,m.source_type,m.source_id,m.description,
    null,null,case when a.classes=1 and a.weight>=abs(e.net)
      then (select min(c.category) from counterpart c where c.journal_id=e.journal_id)
      else 'unclassified' end,e.net
  from entries e join metadata m on m.journal_id=e.journal_id left join allocation a on a.journal_id=e.journal_id
  where a.weight is distinct from abs(e.net);
$$;

create function prasara_private.finance_period(p_kos uuid,p_from date,p_to date,p_branch uuid,p_advanced boolean,p_rows boolean default false)
returns jsonb language sql stable set search_path=pg_catalog,public as $$
  with book as materialized (
    select * from prasara_private.finance_journal_rows(p_kos,null,p_to,p_branch is not null)
  ), scoped as materialized (
    select * from book where p_branch is null or branch_id=p_branch
  ), historic as (
    select count(*) as balance_count,
      sum(delta) filter(where cls='kas') cash,
      sum(delta) filter(where type='aset') assets,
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

create function public.finance_workspace(p_kos uuid,p_from date,p_to date,p_branch uuid default null)
returns jsonb language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare branch uuid; advanced boolean; current_report jsonb; prior_report jsonb; history jsonb; basis text;
  cmp_from date; cmp_to date; cmp_month date; months_span integer;
begin
  branch:=prasara_private.finance_scope(p_kos,p_from,p_to,p_branch);
  advanced:=coalesce(public.plan_has(p_kos,'laporan_lanjutan'),false);
  select case when business_type='retail' then 'akrual_sederhana' else 'kas' end into basis from public.kos where id=p_kos;
  current_report:=prasara_private.finance_period(p_kos,p_from,p_to,branch,advanced,true);
  -- Equal calendar-month windows for month/quarter/YTD; use matched elapsed
  -- day when the final month is incomplete. Explicit non-aligned filters use equal days.
  if extract(day from p_from)=1 then
    months_span:=(extract(year from p_to)-extract(year from p_from))::integer*12+
          (extract(month from p_to)-extract(month from p_from))::integer+1;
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
       'cashflow','Kas dan bank dari jurnal. CAPEX hanya pembayaran aset tetap yang tertaut ke aset tercatat, dikurangi koreksi akuisisi; penjualan aset dan perolehan nonkas tidak dihitung.',
       'scope','Entri tanpa lokasi tidak dibebankan ke cabang mana pun. Angka cakupan cabang yang belum lengkap dikembalikan null.',
       'balance','Pinjaman diperlakukan sebagai kewajiban tidak lancar; jadwal porsi lancar belum dipetakan dalam jurnal.'
     ),'current',current_report-'statements'-'equityMovements','prior',prior_report,'series',coalesce(history,'[]'::jsonb),
     'statements',current_report->'statements','coverage',current_report->'coverage','equityMovements',current_report->'equityMovements');
end $$;

-- Per-metric source lines; this does not query finance tables on behalf of an
-- unauthorized business or silently broaden a branch's scope. Values are contributions.
create function public.finance_source_rows(
  p_kos uuid,p_from date,p_to date,p_branch uuid default null,p_metric text default 'journal',
  p_limit integer default 25,p_offset integer default 0
) returns jsonb language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare branch uuid; advanced boolean; lim integer:=coalesce(p_limit,25); off integer:=coalesce(p_offset,0); result jsonb;
begin
  branch:=prasara_private.finance_scope(p_kos,p_from,p_to,p_branch);
  advanced:=coalesce(public.plan_has(p_kos,'laporan_lanjutan'),false);
  if p_metric is null or p_metric not in ('journal','revenue','gross_profit','net_income','ebit','ebitda',
     'cogs','operating_expense','other_income','other_expense','depreciation','amortization','interest','tax','operating_profit',
     'cash','assets','liabilities','equity','opening_equity','current_assets','current_liabilities','working_capital','operating_cash','capex','fcf','investing_cash','financing_cash','cash_in','cash_out')
     or lim not between 1 and 100 or off not between 0 and 10000 then
    raise exception 'Permintaan sumber laporan tidak valid' using errcode='22023';
  end if;
  if p_metric in ('assets','liabilities','equity','opening_equity','current_assets','current_liabilities','working_capital','operating_cash','capex','fcf','investing_cash','financing_cash','cash_in','cash_out')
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
      p_kos,case when p_metric in ('cash','assets','liabilities','equity','opening_equity','current_assets','current_liabilities','working_capital') then null else p_from end,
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

revoke all on function prasara_private.finance_scope(uuid,date,date,uuid),
  prasara_private.finance_journal_rows(uuid,date,date,boolean),
  prasara_private.finance_cash_class(text,text,text,boolean),
  prasara_private.finance_cash_rows(uuid,date,date,uuid),
  prasara_private.finance_period(uuid,date,date,uuid,boolean,boolean)
  from public,anon,authenticated;
revoke all on function public.finance_workspace(uuid,date,date,uuid),
  public.finance_source_rows(uuid,date,date,uuid,text,integer,integer)
  from public,anon,authenticated;
grant execute on function public.finance_workspace(uuid,date,date,uuid),
  public.finance_source_rows(uuid,date,date,uuid,text,integer,integer) to authenticated;
