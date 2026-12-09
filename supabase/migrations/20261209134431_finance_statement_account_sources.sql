-- Drill down from individual statement accounts, without expanding business/branch scope.
create function public.finance_statement_account_rows(
  p_kos uuid,p_from date,p_to date,p_branch uuid,
  p_scope text,p_code text default null,p_limit integer default 25,p_offset integer default 0
) returns jsonb language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare branch uuid; lim integer:=coalesce(p_limit,25); off integer:=coalesce(p_offset,0);
begin
  branch:=prasara_private.finance_scope(p_kos,p_from,p_to,p_branch);
  if p_scope is null or p_scope not in ('income','balance','flow_equity','noncurrent_assets','noncurrent_liabilities','opening_cash','opening_cash_entries')
      or (p_scope in ('income','balance','flow_equity') and (p_code is null or length(p_code) not between 1 and 128))
      or (p_scope in ('noncurrent_assets','noncurrent_liabilities','opening_cash','opening_cash_entries') and p_code is not null)
      or lim not between 1 and 100 or off not between 0 and 10000 then
    raise exception 'Rincian laporan tidak valid' using errcode='22023';
  end if;
  if p_scope<>'income' and not coalesce(public.plan_has(p_kos,'laporan_lanjutan'),false) then
    raise exception 'Rincian ini memerlukan Laporan Lanjutan' using errcode='42501';
  end if;
  return (
    with evidence as (
      select j.journal_id as id,j.line_id,j.entry_date as date,j.number,j.kind,
        j.source_type,j.source_id,j.description,j.code,j.name as account,j.cls as category,
        case when j.type in ('pendapatan','kewajiban','ekuitas') then -j.delta else j.delta end as amount,
        greatest(j.delta,0) as debit,greatest(-j.delta,0) as credit
      from prasara_private.finance_journal_rows(p_kos,case when p_scope in ('income','flow_equity') then p_from end,p_to,branch is not null) j
      where (branch is null or j.branch_id=branch)
        and (case p_scope
         when 'income' then j.code=p_code and j.type in ('pendapatan','beban')
         when 'balance' then j.code=p_code and j.type in ('aset','kewajiban','ekuitas')
         when 'flow_equity' then j.code=p_code and j.type='ekuitas'
         when 'noncurrent_assets' then j.type='aset' and j.cls='aset_tetap'
         when 'noncurrent_liabilities' then j.type='kewajiban' and j.cls='pinjaman'
         when 'opening_cash' then j.cls='kas' and j.entry_date<p_from
         else false
        end)
      union all
      select r.journal_id,r.line_id,r.entry_date,r.number,r.kind,r.source_type,r.source_id,r.description,
        r.code,r.account,r.cash_class,r.amount,null::numeric,null::numeric
      from prasara_private.finance_cash_rows(p_kos,p_from,p_to,branch) r
      where p_scope='opening_cash_entries' and r.cash_class='opening'
    ), page as materialized (
      select * from evidence order by date desc,id,line_id limit lim+1 offset off
    )
    select jsonb_build_object('source','posted_journal','scope',p_scope,'branch_id',branch,
      'rows',coalesce((select jsonb_agg(to_jsonb(r) order by r.date desc,r.id,r.line_id)
        from (select * from page order by date desc,id,line_id limit lim) r),'[]'::jsonb),
      'next_offset',case when (select count(*) from page)>lim and off+lim<=10000 then off+lim end)
  );
end $$;
revoke all on function public.finance_statement_account_rows(uuid,date,date,uuid,text,text,integer,integer) from public,anon,authenticated;
grant execute on function public.finance_statement_account_rows(uuid,date,date,uuid,text,text,integer,integer) to authenticated;
