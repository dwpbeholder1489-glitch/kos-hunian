-- Accounting Center: read-only journal search; no ledger writes or synchronizations.
-- Search posted rows only, before pagination, using the native Finance scope.
create or replace function public.finance_accounting_journal_search(
 p_kos uuid,p_from date,p_to date,p_branch uuid,p_filter text,p_query text,p_offset integer default 0
) returns jsonb language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare
 b uuid; k text:=coalesce(p_filter,'all'); q text:=lower(btrim(p_query)); off integer:=coalesce(p_offset,0);
 lim constant integer:=40; result jsonb;
begin
 if auth.uid() is null then raise exception 'Tidak punya akses keuangan' using errcode='42501'; end if;
 b:=prasara_private.finance_scope(p_kos,p_from,p_to,p_branch);
 if q is null or char_length(q) not between 2 and 128 or off not between 0 and 10000
   or k not in ('all','manual','automatic','adjustment','reversal') then
  raise exception 'Pencarian jurnal atau filter tidak valid' using errcode='22023';
 end if;
 with book as materialized (
  select * from prasara_private.finance_journal_rows(p_kos,p_from,p_to,b is not null)
 ), entries as materialized (
  select j.journal_id id,j.number,j.entry_date date,j.description,j.kind,j.source_type,j.source_id,
   coalesce(sum(greatest(j.delta,0)),0) debit,coalesce(sum(greatest(-j.delta,0)),0) credit,
   prasara_private.finance_accounting_entry_category(p_kos,j.journal_id,j.kind,j.source_type) category
  from book j where (b is null or j.branch_id=b)
   and (strpos(lower(coalesce(j.number,'')),q)>0 or strpos(lower(coalesce(j.description,'')),q)>0)
  group by j.journal_id,j.number,j.entry_date,j.description,j.kind,j.source_type,j.source_id
 ), page as materialized (
  select * from entries e where k='all' or e.category=k order by e.date desc,e.number desc,e.id limit lim+1 offset off
 )
 select jsonb_build_object(
  'source','posted_journal','from',p_from,'to',p_to,'branch_id',b,
  'location_gap',b is not null and exists(select 1 from book j where j.branch_id is null),
  'rows',coalesce((select jsonb_agg(to_jsonb(x) order by x.date desc,x.number desc,x.id)
   from (select * from page order by date desc,number desc,id limit lim) x),'[]'::jsonb),
  'next_offset',case when (select count(*) from page)>lim and off+lim<=10000 then off+lim end
 ) into result;
 return result;
end $$;
revoke all on function public.finance_accounting_journal_search(uuid,date,date,uuid,text,text,integer) from public,anon,authenticated;
grant execute on function public.finance_accounting_journal_search(uuid,date,date,uuid,text,text,integer) to authenticated;
