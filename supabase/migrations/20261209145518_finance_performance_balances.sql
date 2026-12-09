-- Source-backed Module 5 balance snapshots. No synchronization or accounting writes.
create function public.finance_performance_balances(
  p_kos uuid,p_from date,p_to date,p_branch uuid default null
) returns jsonb language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare b uuid; advanced boolean;
begin
  b:=prasara_private.finance_scope(p_kos,p_from,p_to,p_branch);
  advanced:=coalesce(public.plan_has(p_kos,'laporan_lanjutan'),false);
  if not advanced then
    return jsonb_build_object('source','posted_journal','branch_id',b,'advanced',false,
      'opening',null,'closing',null,'costs',null,'coverage',null);
  end if;
  return (
    with journal as materialized (
      select j.*,
        case when j.type='aset' and j.sys_key='aset_tetap' then
          (j.source_type in ('asset_open','asset_disposal') and exists (
            select 1 from public.fixed_assets a where a.kos_id=p_kos and a.id=j.source_id
          )) or (j.source_type='expense' and exists (
            select 1 from public.fixed_assets a where a.kos_id=p_kos and a.expense_id=j.source_id and a.source='beli'
          ))
        else true end fixed_verified
      from prasara_private.finance_journal_rows(p_kos,null,p_to,b is not null) j
    ), snapshots as (
      select d.key,d.at,p.*
      from (values ('opening', p_from-1),('closing',p_to)) d(key,at)
      cross join lateral (
        select count(*) filter (where b is null or branch_id=b) scoped_rows,
          count(*) filter (where b is not null and branch_id is null) unscoped_rows,
          sum(delta) filter (where (b is null or branch_id=b) and type='aset') assets,
          -sum(delta) filter (where (b is null or branch_id=b) and type in ('ekuitas','pendapatan','beban')) equity,
          sum(delta) filter (where (b is null or branch_id=b) and cls='persediaan') inventory,
          sum(delta) filter (where (b is null or branch_id=b) and cls='kas') cash,
          sum(delta) filter (where (b is null or branch_id=b) and cls='piutang') receivables,
          sum(delta) filter (where (b is null or branch_id=b) and cls='aset_tetap') fixed_assets,
          -sum(delta) filter (where (b is null or branch_id=b) and cls='pinjaman') debt,
          count(*) filter (where (b is null or branch_id=b) and fixed_verified is not true and delta<>0) unverified_fixed_rows,
          count(*) filter (where (b is null or branch_id=b) and type='kewajiban' and delta<>0
            and coalesce(sys_key,'') not in ('pinjaman','utang','utang_pph','ppn_keluaran','deposit_penghuni','nota_kredit','titipan')) unverified_debt_rows
        from journal
        where entry_date<=d.at
      ) p
    ), values_by_period as (
      select key,at,scoped_rows,unscoped_rows,unverified_fixed_rows,unverified_debt_rows,
        case when scoped_rows>0 and unscoped_rows=0 then coalesce(assets,0) end assets,
        case when scoped_rows>0 and unscoped_rows=0 then coalesce(equity,0) end equity,
        case when scoped_rows>0 and unscoped_rows=0 then coalesce(inventory,0) end inventory,
        case when scoped_rows>0 and unscoped_rows=0 then coalesce(cash,0) end cash,
        case when scoped_rows>0 and unscoped_rows=0 then coalesce(receivables,0) end receivables,
        case when scoped_rows>0 and unscoped_rows=0 and unverified_fixed_rows=0 then coalesce(fixed_assets,0) end fixed_assets,
        case when scoped_rows>0 and unscoped_rows=0 and unverified_debt_rows=0 then coalesce(debt,0) end debt
      from snapshots
    ), aggregate_values as (
      select jsonb_object_agg(key,jsonb_build_object(
        'date',at,'assets',assets,'equity',equity,'inventory',inventory,'cash',cash,'receivables',receivables,
        'fixed_assets',fixed_assets,'debt',debt,'invested_capital',equity+debt
      )) value,jsonb_object_agg(key,jsonb_build_object(
        'scoped_rows',scoped_rows,'unscoped_rows',unscoped_rows,'unverified_fixed_rows',unverified_fixed_rows,'unverified_debt_rows',unverified_debt_rows
      )) coverage
      from values_by_period
    ), costs as (
      select count(*) filter(where b is not null and j.branch_id is null) unscoped_rows,
        count(c.id) filter(where b is null or j.branch_id=b) fixed_tagged_rows,
        sum(j.delta) filter(where c.id is not null and (b is null or j.branch_id=b)) fixed_operating_tagged
      from journal j
      left join public.expenses e on j.source_type='expense' and e.id=j.source_id and e.kos_id=p_kos
      left join public.expense_categories c on c.id=e.category_id and c.kos_id=p_kos and c.fixed_monthly
      where j.entry_date>=p_from and j.type='beban' and j.cls='beban_operasional'
    )
    select jsonb_build_object('source','posted_journal','branch_id',b,'advanced',true,
      'opening',v.value->'opening','closing',v.value->'closing',
      'coverage',v.coverage||jsonb_build_object('fixed_cost_unscoped_rows',c.unscoped_rows),
      'costs',jsonb_build_object('fixed_tagged_rows',c.fixed_tagged_rows,
        'fixed_operating_tagged',case when c.fixed_tagged_rows>0 and c.unscoped_rows=0 then c.fixed_operating_tagged end,
        'variable',null,'acquisition',null))
    from aggregate_values v cross join costs c
  );
end $$;
revoke all on function public.finance_performance_balances(uuid,date,date,uuid) from public,anon,authenticated;
grant execute on function public.finance_performance_balances(uuid,date,date,uuid) to authenticated;
comment on function public.finance_performance_balances(uuid,date,date,uuid) is
  'Posted journals as of day before start and end. Invested capital is gross book equity plus classified debt, not net of excess cash. Fixed operating costs are only the currently tagged posted subset; no residual, full BEP, or acquisition-cost estimate.';
