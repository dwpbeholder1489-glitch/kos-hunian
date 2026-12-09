-- Evidence for working-capital inputs. Reads the same journal rows and purchase
-- branch attribution as the metrics, without rebuilding or synchronizing books.
create function public.finance_capital_sources(
 p_kos uuid,p_from date,p_to date,p_branch uuid,p_metric text,p_limit integer default 25,p_offset integer default 0
) returns jsonb language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare b uuid; last_date date; lim integer:=coalesce(p_limit,25); off integer:=coalesce(p_offset,0);
begin
 b:=prasara_private.finance_scope(p_kos,p_from,p_to,p_branch);
 if not coalesce(public.plan_has(p_kos,'laporan_lanjutan'),false) then
  raise exception 'Rincian modal kerja memerlukan Laporan Lanjutan' using errcode='42501';
 end if;
 if p_metric is null or p_metric not in ('capital_inventory','capital_trade_ar','capital_trade_ap','capital_quick_assets',
    'capital_assets','capital_liabilities','capital_credit_sales','capital_credit_purchases')
    or lim not between 1 and 100 or off not between 0 and 10000 then raise exception 'Rincian modal kerja tidak valid' using errcode='22023'; end if;
 last_date:=least(p_to,(now() at time zone 'Asia/Jakarta')::date);
 return (
  with evidence as (
   select j.journal_id id,j.line_id,j.entry_date date,j.number,j.kind,j.source_type,j.source_id,j.description,
    j.code,j.name account,j.type account_type,
    case when j.type='kewajiban' then -j.delta else j.delta end amount,
    greatest(j.delta,0) debit,greatest(-j.delta,0) credit
   from prasara_private.finance_journal_rows(p_kos,
    case when p_metric in ('capital_credit_sales','capital_credit_purchases') then p_from end,last_date,b is not null) j
   left join public.supplier_invoices i on j.source_type='supplier_invoice' and i.id=j.source_id and i.kos_id=p_kos
   left join public.purchases p on p.id=i.purchase_id and p.kos_id=p_kos
   where last_date>=p_from and (b is null or b=case when j.source_type='supplier_invoice' then p.branch_id else j.branch_id end)
    and (case p_metric
       when 'capital_inventory' then j.type='aset' and j.sys_key='persediaan'
       when 'capital_trade_ar' then j.type='aset' and (j.sys_key='piutang' or j.sys_key='piutang_jasa'
          and not exists (select 1 from public.kos where id=p_kos and business_type='retail'))
       when 'capital_trade_ap' then j.type='kewajiban' and j.sys_key='utang'
       when 'capital_quick_assets' then j.type='aset' and j.sys_key in ('kas','bank','piutang','piutang_jasa')
       when 'capital_assets' then j.type='aset' and j.sys_key in ('kas','bank','piutang','piutang_jasa','persediaan','ppn_masukan')
       when 'capital_liabilities' then j.type='kewajiban' and j.sys_key in ('utang','ppn_keluaran','utang_pph','uang_muka','titipan','nota_kredit')
       when 'capital_credit_sales' then j.type='aset' and j.sys_key='piutang' and j.source_type in ('sale','return')
       when 'capital_credit_purchases' then j.type='kewajiban' and j.sys_key='utang'
          and j.source_type in ('purchase','purchase_return','supplier_invoice')
          and (j.source_type<>'supplier_invoice' or p.id is not null)
       else false end)
  ), paged as materialized (
   select * from evidence order by date desc,id,line_id limit lim+1 offset off
  )
  select jsonb_build_object('source','posted_journal','branch_id',b,'metric',p_metric,
    'rows',coalesce((select jsonb_agg(to_jsonb(a) order by a.date desc,a.id,a.line_id)
       from (select * from paged order by date desc,id,line_id limit lim) a),'[]'::jsonb),
    'next_offset',case when (select count(*) from paged)>lim and off+lim<=10000 then off+lim end)
 );
end $$;
revoke all on function public.finance_capital_sources(uuid,date,date,uuid,text,integer,integer) from public,anon,authenticated;
grant execute on function public.finance_capital_sources(uuid,date,date,uuid,text,integer,integer) to authenticated;
