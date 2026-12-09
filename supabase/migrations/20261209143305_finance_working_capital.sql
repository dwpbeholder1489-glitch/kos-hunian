-- Working-capital metrics from posted double-entry lines; no operational sync or writes.
create function public.finance_working_capital(p_kos uuid,p_from date,p_to date,p_branch uuid default null)
returns jsonb language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare b uuid; is_retail boolean; observed_to date; day_count integer; result jsonb;
begin
  if auth.uid() is null then raise exception 'Akses keuangan diperlukan' using errcode='42501'; end if;
  b:=prasara_private.finance_scope(p_kos,p_from,p_to,p_branch);
  if not coalesce(public.plan_has(p_kos,'laporan_lanjutan'),false) then
    raise exception 'Analisis modal kerja memerlukan akses laporan lanjutan' using errcode='42501';
  end if;
  select business_type='retail' into is_retail from public.kos where id=p_kos;
  is_retail:=coalesce(is_retail,false);
  observed_to:=least(p_to,(now() at time zone 'Asia/Jakarta')::date);
  day_count:=greatest(0,observed_to-p_from+1);

  with ledger as materialized (
    select j.*, case
      when j.type='aset' and j.sys_key in ('kas','bank') then 'cash'
      when j.type='aset' and j.sys_key='persediaan' then 'inventory'
      when j.type='aset' and j.sys_key='piutang' then 'trade_ar'
      when j.type='aset' and j.sys_key='piutang_jasa' then 'service_ar'
      when j.type='aset' and j.sys_key='ppn_masukan' then 'other_current_asset'
      when j.type='aset' and j.sys_key in ('aset_tetap','akum_penyusutan') then 'noncurrent'
      when j.type='kewajiban' and j.sys_key='utang' then 'trade_ap'
      when j.type='kewajiban' and j.sys_key in ('ppn_keluaran','utang_pph','uang_muka','titipan','nota_kredit') then 'other_current_liability'
      when j.type='aset' then 'unclassified_asset'
      when j.type='kewajiban' then 'unclassified_liability'
      else 'other' end bucket,
      case when j.source_type='supplier_invoice' then purchase.kos_id is not null else true end as supplier_linked,
      case when j.source_type='supplier_invoice' then purchase.branch_id else j.branch_id end scoped_branch
    from prasara_private.finance_journal_rows(p_kos,null,observed_to,b is not null) j
    left join public.supplier_invoices i on j.source_type='supplier_invoice' and i.id=j.source_id and i.kos_id=p_kos
    left join public.purchases purchase on purchase.id=i.purchase_id and purchase.kos_id=p_kos
    where day_count>0
  ), gap as (
    select
      coalesce(bool_or(l.scoped_branch is null and l.bucket not in ('noncurrent','other')) filter(where b is not null and l.entry_date<p_from),false) opening,
      coalesce(bool_or(l.scoped_branch is null and l.bucket not in ('noncurrent','other')) filter(where b is not null),false) closing,
      coalesce(bool_or(l.scoped_branch is null and l.cls in ('pendapatan_usaha','retur','hpp')) filter(where b is not null and l.entry_date>=p_from),false) income,
      coalesce(bool_or(l.scoped_branch is null and l.bucket='trade_ar' and l.source_type in ('sale','return')) filter(where b is not null and l.entry_date>=p_from),false) credit_sales,
      coalesce(bool_or(l.scoped_branch is null and l.bucket='trade_ap' and l.source_type in ('purchase','purchase_return','supplier_invoice','consign_move')) filter(where b is not null and l.entry_date>=p_from),false) credit_purchases
    from ledger l
  ), scoped as materialized (
    select * from ledger where b is null or scoped_branch=b
  ), by_account as (
    select bucket,code,
      coalesce(sum(case when type='kewajiban' then -delta else delta end) filter(where entry_date<p_from),0) ob,
      sum(case when type='kewajiban' then -delta else delta end) cb
    from scoped where bucket not in ('other','noncurrent') group by bucket,code
  ), bal as (
    select coalesce(sum(ob) filter(where bucket='cash'),0) cash_o,coalesce(sum(cb) filter(where bucket='cash'),0) cash_c,
      coalesce(sum(ob) filter(where bucket='inventory'),0) inv_o,coalesce(sum(cb) filter(where bucket='inventory'),0) inv_c,
      coalesce(sum(ob) filter(where bucket='trade_ar'),0) ar_o,coalesce(sum(cb) filter(where bucket='trade_ar'),0) ar_c,
      coalesce(sum(ob) filter(where bucket='service_ar'),0) service_o,coalesce(sum(cb) filter(where bucket='service_ar'),0) service_c,
      coalesce(sum(ob) filter(where bucket='trade_ap'),0) ap_o,coalesce(sum(cb) filter(where bucket='trade_ap'),0) ap_c,
      coalesce(sum(ob) filter(where bucket='other_current_asset'),0) oa_o,coalesce(sum(cb) filter(where bucket='other_current_asset'),0) oa_c,
      coalesce(sum(ob) filter(where bucket='other_current_liability'),0) ol_o,coalesce(sum(cb) filter(where bucket='other_current_liability'),0) ol_c,
      coalesce(bool_or(bucket='unclassified_asset' and ob<>0),false) ua_o,
      coalesce(bool_or(bucket='unclassified_asset' and cb<>0),false) ua_c,
      coalesce(bool_or(bucket='unclassified_liability' and ob<>0),false) ul_o,
      coalesce(bool_or(bucket='unclassified_liability' and cb<>0),false) ul_c
    from by_account
  ), context as (
    select exists(select 1 from scoped where entry_date<p_from) has_opening,
      exists(select 1 from scoped) has_closing,
      exists(select 1 from scoped where entry_date>=p_from) has_flow,
      exists(
        select 1 from public.sale_lines sl where sl.kos_id=p_kos
          and sl.line_total>0 and sl.cost=0 and exists(
            select 1 from scoped j where j.source_type='sale' and j.source_id=sl.sale_id
              and j.entry_date>=p_from and j.kind<>'koreksi'
          )
      ) missing_cogs,
      exists(select 1 from scoped where bucket='trade_ap' and source_type='consign_move') consignment_present
  ), flows as (
    select -coalesce(sum(delta) filter(where cls in ('pendapatan_usaha','retur')),0) revenue,
      coalesce(sum(delta) filter(where cls='hpp'),0) cogs,
      coalesce(sum(delta) filter(where bucket='trade_ar' and sys_key='piutang' and source_type in ('sale','return')),0) credit_sales,
      -coalesce(sum(delta) filter(where bucket='trade_ap' and source_type in ('purchase','purchase_return','supplier_invoice')),0) credit_purchases,
      coalesce(bool_or(bucket='trade_ap' and source_type='supplier_invoice' and not supplier_linked),false) missing_purchase_link
    from scoped where entry_date>=p_from
  ), fractions as (
    select x.*,g.*,bal.ua_c,bal.ul_c,bal.ua_o,bal.ul_o,flows.missing_purchase_link,
      case when has_opening and not g.opening then bal.cash_o end cash_open,
      case when has_closing and not g.closing then bal.cash_c end cash_close,
      case when has_opening and not g.opening and not bal.ua_o then bal.cash_o+bal.inv_o+bal.ar_o+bal.service_o+bal.oa_o end assets_open,
      case when has_closing and not g.closing and not bal.ua_c then bal.cash_c+bal.inv_c+bal.ar_c+bal.service_c+bal.oa_c end assets_close,
      case when has_opening and not g.opening and not bal.ul_o then bal.ap_o+bal.ol_o end liabilities_open,
      case when has_closing and not g.closing and not bal.ul_c then bal.ap_c+bal.ol_c end liabilities_close,
      case when has_opening and not g.opening then bal.inv_o end inventory_open,
      case when has_closing and not g.closing then bal.inv_c end inventory_close,
      case when has_opening and not g.opening then bal.ar_o+case when is_retail then 0 else bal.service_o end end ar_open,
      case when has_closing and not g.closing then bal.ar_c+case when is_retail then 0 else bal.service_c end end ar_close,
      case when has_opening and not g.opening then bal.ap_o end ap_open,
      case when has_closing and not g.closing then bal.ap_c end ap_close,
      case when has_opening and not g.opening then bal.cash_o+bal.ar_o+bal.service_o end quick_open,
      case when has_closing and not g.closing then bal.cash_c+bal.ar_c+bal.service_c end quick_close,
      case when has_flow and not g.income then flows.revenue end net_revenue,
      case when is_retail and has_flow and not g.income and not missing_cogs then flows.cogs end net_cogs,
      case when is_retail and has_flow and not g.credit_sales then flows.credit_sales end net_credit_sales,
      case when is_retail and has_flow and not g.credit_purchases and not flows.missing_purchase_link and (not consignment_present or (bal.ap_o=0 and bal.ap_c=0))
           then flows.credit_purchases end net_credit_purchases
    from bal cross join context x cross join gap g cross join flows
  ), averages as (
    select *,
      (inventory_open+inventory_close)/2 avg_inventory,
      (ar_open+ar_close)/2 avg_ar,(ap_open+ap_close)/2 avg_ap,
      assets_open-liabilities_open wc_open,assets_close-liabilities_close wc_close,
      (assets_open-liabilities_open+assets_close-liabilities_close)/2 avg_wc
    from fractions
  ), metrics as (
    select *,
      case when cash_close>=0 and liabilities_close>0 then cash_close/liabilities_close end cash_ratio,
      case when assets_close>=0 and liabilities_close>0 then assets_close/liabilities_close end current_ratio,
      case when cash_close>=0 and ar_close>=0 and quick_close>=0 and liabilities_close>0 then quick_close/liabilities_close end quick_ratio,
      case when avg_wc>0 and net_revenue>=0 then net_revenue/avg_wc end turnover,
      case when inventory_open>=0 and inventory_close>=0 and net_cogs>0 then avg_inventory/net_cogs*day_count end dio,
      case when ar_open>=0 and ar_close>=0 and net_credit_sales>0 then avg_ar/net_credit_sales*day_count end dso,
      case when ap_open>=0 and ap_close>=0 and net_credit_purchases>0 then avg_ap/net_credit_purchases*day_count end dpo
    from averages
  )
  select jsonb_build_object(
    'branch_id',b,'from',p_from,'to',p_to,'effective_to',case when day_count>0 then observed_to end,'days',day_count,
    'basis',case when is_retail then 'akrual_sederhana' else 'kas' end,'retail',is_retail,
    'metrics',jsonb_build_object('working_capital',wc_close,'current_ratio',current_ratio,'quick_ratio',quick_ratio,
      'cash_ratio',cash_ratio,'working_capital_turnover',turnover,'dio',dio,'dso',dso,'dpo',dpo,'ccc',dio+dso-dpo),
    'balances',jsonb_build_object(
      'opening',jsonb_build_object('cash',cash_open,'current_assets',assets_open,'current_liabilities',liabilities_open,
        'inventory',inventory_open,'trade_ar',ar_open,'trade_ap',ap_open,'quick_assets',quick_open,'working_capital',wc_open),
      'closing',jsonb_build_object('cash',cash_close,'current_assets',assets_close,'current_liabilities',liabilities_close,
        'inventory',inventory_close,'trade_ar',ar_close,'trade_ap',ap_close,'quick_assets',quick_close,'working_capital',wc_close),
      'average',jsonb_build_object('cash',(cash_open+cash_close)/2,'current_assets',(assets_open+assets_close)/2,
        'current_liabilities',(liabilities_open+liabilities_close)/2,'inventory',avg_inventory,'trade_ar',avg_ar,
        'trade_ap',avg_ap,'quick_assets',(quick_open+quick_close)/2,'working_capital',avg_wc)),
    'flows',jsonb_build_object('net_revenue',net_revenue,'cogs',net_cogs,'net_credit_sales',net_credit_sales,
      'net_credit_inventory_purchases',net_credit_purchases),
    'series',case when day_count>0 then coalesce((
      select jsonb_agg(jsonb_build_object('month',m::date,'from',m::date,'to',d.end_date,
        'trade_ar',case when x.have and not mg.gap_ar then coalesce(x.ar,0) end,
        'trade_ap',case when x.have and not mg.gap_ap then coalesce(x.ap,0) end) order by m)
      from generate_series(date_trunc('month',observed_to::timestamp)-interval '5 months',
           date_trunc('month',observed_to::timestamp),interval '1 month') m
      cross join lateral (select least(observed_to,(m+interval '1 month - 1 day')::date) as end_date) d
      cross join lateral (
       select count(*)>0 as have,sum(j.delta) filter(where j.bucket='trade_ar' or not is_retail and j.bucket='service_ar') ar,
        -sum(j.delta) filter(where j.bucket='trade_ap') ap from scoped j where j.entry_date<=d.end_date
      ) x
      cross join lateral (
       select coalesce(bool_or(j.bucket='trade_ar' or not is_retail and j.bucket='service_ar'),false) gap_ar,
              coalesce(bool_or(j.bucket='trade_ap'),false) gap_ap
       from ledger j where b is not null and j.scoped_branch is null and j.entry_date<=d.end_date
      ) mg
    ),'[]'::jsonb) else '[]'::jsonb end,
    'coverage',jsonb_build_object('source','posted_journal','has_opening',has_opening and not opening,
      'has_closing',has_closing and not closing,'has_flow',has_flow,
      'branch_gaps',opening or closing or income or credit_sales or credit_purchases,'clipped_to_today',observed_to<p_to,
      'unclassified_current_assets',ua_o or ua_c,'unclassified_current_liabilities',ul_o or ul_c,
      'credit_sales_basis','posted_trade_receivable_charged_net_of_credit_returns_gross_of_tax',
      'credit_purchase_basis','posted_stock_supplier_payable_charged_net_of_supplier_returns_gross_of_tax'),
    'reasons',jsonb_strip_nulls(jsonb_build_object(
      'working_capital',case when wc_close is null then case when closing then 'Saldo lokasi belum lengkap karena ada jurnal tanpa atribusi lokasi.'
        when not has_closing then 'Belum ada saldo dari jurnal yang diposting.'
        else 'Ada saldo aset atau kewajiban yang belum dipisahkan menurut jatuh tempo.' end end,
      'current_ratio',case when current_ratio is null then 'Perlu aset lancar terklasifikasi dan kewajiban lancar positif dengan saldo lokasi lengkap.' end,
      'quick_ratio',case when quick_ratio is null then 'Perlu kas, bank, piutang usaha neto, dan kewajiban lancar positif dengan saldo lokasi lengkap.' end,
      'cash_ratio',case when cash_ratio is null then 'Perlu saldo kas/bank nonnegatif dan kewajiban lancar positif dengan saldo lokasi lengkap.' end,
      'working_capital_turnover',case when turnover is null then 'Perlu penjualan bersih tercatat dan rata-rata modal kerja positif dari saldo awal dan akhir lengkap.' end,
      'dio',case when dio is null then case when not is_retail then 'DIO tidak tersedia pada basis kas/nonritel.'
        when missing_cogs then 'Ada produk terjual tanpa harga pokok yang tercatat.'
        when opening or closing or income then 'Atribusi persediaan atau HPP ke lokasi belum lengkap.'
        else 'Perlu saldo persediaan awal/akhir nonnegatif dan HPP positif yang diposting.' end end,
      'dso',case when dso is null then case when not is_retail then 'DSO tidak tersedia pada basis kas/nonritel.'
        when opening or closing or credit_sales then 'Atribusi piutang/penjualan kredit ke lokasi belum lengkap.'
        else 'Perlu saldo piutang usaha awal/akhir nonnegatif dan penjualan kredit setelah retur kredit yang positif.' end end,
      'dpo',case when dpo is null then case when not is_retail then 'DPO tidak tersedia pada basis kas/nonritel.'
        when opening or closing or credit_purchases then 'Atribusi utang/pembelian kredit ke lokasi belum lengkap.'
        when missing_purchase_link then 'Faktur supplier tidak terhubung dengan pembelian persediaan.'
        when consignment_present then 'Utang konsinyasi dan pembelian persediaan belum dapat dipisahkan dengan andal.'
        else 'Perlu saldo utang usaha awal/akhir nonnegatif dan pembelian persediaan kredit neto yang positif.' end end,
      'ccc',case when dio is null or dso is null or dpo is null then 'CCC baru dihitung ketika DIO, DSO, dan DPO masing-masing tersedia.' end
    ))
  ) into result from metrics;
  return result;
end $$;
revoke all on function public.finance_working_capital(uuid,date,date,uuid) from public,anon,authenticated;
grant execute on function public.finance_working_capital(uuid,date,date,uuid) to authenticated;
