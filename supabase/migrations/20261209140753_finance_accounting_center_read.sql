-- Existing native corrections remain distinct from ordinary automatic posting.
create function prasara_private.finance_accounting_entry_category(p_kos uuid,p_entry uuid,p_kind text,p_source text)
returns text language sql stable set search_path=pg_catalog,public as $$
  select coalesce(
    (select case when r.kind in ('adjustment','reversal') then r.kind else 'manual' end
       from prasara_private.journal_requests r where r.kos_id=p_kos and r.posted_id=p_entry and r.status='posted' limit 1),
    case when p_source='asset_dep' then 'adjustment' when p_kind='koreksi' then 'reversal'
         when p_kind='manual' then 'manual' else 'automatic' end
  );
$$;

create function prasara_private.finance_accounting_is_adjustment(p_kos uuid,p_entry uuid,p_source text)
returns boolean language sql stable set search_path=pg_catalog,public as $$
  select coalesce(p_source='asset_dep',false) or exists(
    select 1 from prasara_private.journal_requests r
    left join prasara_private.journal_requests parent on parent.kos_id=r.kos_id and parent.posted_id=r.original_id and parent.status='posted'
    where r.kos_id=p_kos and r.posted_id=p_entry and r.status='posted'
      and (r.kind='adjustment' or (r.kind='reversal' and parent.kind='adjustment'))
  );
$$;
revoke all on function prasara_private.finance_accounting_entry_category(uuid,uuid,text,text),
  prasara_private.finance_accounting_is_adjustment(uuid,uuid,text) from public,anon,authenticated;

-- Accounting Center read views are derived from the same immutable posted journal
-- as Finance. No business synchronization or posting is performed here.
create function public.finance_accounting_read(
  p_kos uuid,p_from date,p_to date,p_branch uuid,p_view text,
  p_filter text default null,p_code text default null,p_offset integer default 0
) returns jsonb language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare
 b uuid; k text:=coalesce(p_filter,'all'); lim integer:=40; off integer:=coalesce(p_offset,0);
 o jsonb; wanted_entry uuid; signed integer; ledger_min date; gap boolean; accounts jsonb;
begin
 b:=prasara_private.finance_scope(p_kos,p_from,p_to,p_branch);
 if p_view is null or p_view not in ('journal','entry','ledger','trial') or off not between 0 and 10000
   or (p_view='journal' and k not in ('all','manual','automatic','adjustment','reversal'))
   or (p_view='trial' and k not in ('all','after','before'))
   or (p_code is not null and length(p_code) not between 1 and 128) then
  raise exception 'Tampilan jurnal atau filter tidak valid' using errcode='22023';
 end if;
 if p_view in ('ledger','trial') and not coalesce(public.plan_has(p_kos,'laporan_lanjutan'),false) then
  raise exception 'Buku Besar dan Neraca Saldo memerlukan Laporan Lanjutan' using errcode='42501';
 end if;
 if p_view='entry' then
  if p_code is null or p_code!~'^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' then
   raise exception 'Identitas jurnal tidak valid' using errcode='22023';
  end if;
  wanted_entry:=p_code::uuid;
 end if;
 ledger_min:=case when p_view in ('journal','entry') then p_from end;
 -- The active chart and historical codes are both useful for selecting a ledger.
 if p_view='ledger' then
  select coalesce(jsonb_agg(jsonb_build_object('code',a.code,'name',a.name,'type',a.type,'active',a.active) order by a.code),'[]'::jsonb)
   into accounts from public.acct_accounts a where a.kos_id=p_kos;
  if p_code is null then
   select a.code into p_code from public.acct_accounts a where a.kos_id=p_kos order by (a.sys_key='kas') desc nulls last,a.active desc,a.code limit 1;
   if p_code is null then return jsonb_build_object('source','posted_journal','accounts',accounts,'rows','[]'::jsonb,'branch_id',b); end if;
  end if;
  select case when a.type in ('kewajiban','ekuitas','pendapatan') then -1 else 1 end
   into signed from public.acct_accounts a where a.kos_id=p_kos and a.code=p_code;
  if signed is null then raise exception 'Akun tidak tersedia pada bisnis ini' using errcode='22023'; end if;
 end if;
 if b is not null then
  select exists(select 1 from prasara_private.finance_journal_rows(p_kos,ledger_min,p_to,true) j
   where j.branch_id is null and (p_view<>'ledger' or j.code=p_code)) into gap;
 end if;
 if p_view in ('journal','entry') then
  with book as materialized (
   select * from prasara_private.finance_journal_rows(p_kos,p_from,p_to,b is not null) j
   where (b is null or j.branch_id=b) and (wanted_entry is null or j.journal_id=wanted_entry)
  ), entries as materialized (
   select j.journal_id as id,j.number,j.entry_date as date,j.description,j.kind,j.source_type,j.source_id,
    coalesce(sum(greatest(j.delta,0)),0) debit,coalesce(sum(greatest(-j.delta,0)),0) credit,
    prasara_private.finance_accounting_entry_category(p_kos,j.journal_id,j.kind,j.source_type) category
   from book j group by j.journal_id,j.number,j.entry_date,j.description,j.kind,j.source_type,j.source_id
  ), selected as (
   select * from entries e where k='all' or e.category=k order by e.date desc,e.number desc,e.id limit lim+1 offset off
  ), detail as (
   select j.journal_id as id,j.line_id,j.code,j.name,j.type,greatest(j.delta,0) debit,greatest(-j.delta,0) credit,l.memo
   from book j left join public.acct_lines l on l.id=j.line_id and l.kos_id=p_kos and l.entry_id=j.journal_id where p_view='entry' order by j.line_id limit lim+1 offset off
  )
  select case when p_view='entry' then jsonb_build_object('entry',(select to_jsonb(e) from entries e limit 1),
   'rows',coalesce((select jsonb_agg(to_jsonb(x) order by x.line_id) from (select * from detail order by line_id limit lim) x),'[]'::jsonb),
   'next_offset',case when (select count(*) from detail)>lim and off+lim<=10000 then off+lim end)
  else jsonb_build_object('rows',coalesce((select jsonb_agg(to_jsonb(x) order by x.date desc,x.number desc,x.id)
   from (select * from selected order by date desc,number desc,id limit lim) x),'[]'::jsonb),
   'next_offset',case when (select count(*) from selected)>lim and off+lim<=10000 then off+lim end) end into o;
 elsif p_view='ledger' then
  with book as materialized (
   select * from prasara_private.finance_journal_rows(p_kos,null,p_to,b is not null) j
   where j.code=p_code and (b is null or j.branch_id=b)
  ), balance as (
   select count(*) n,sum(delta)*signed closing,coalesce(sum(delta) filter(where entry_date<p_from),0)*signed opening from book
  ), history as (
   select j.journal_id as id,j.line_id,j.number,j.entry_date as date,j.description,j.source_type,j.source_id,
    greatest(j.delta,0) debit,greatest(-j.delta,0) credit,
    case when not coalesce(gap,false) then sum(j.delta) over(order by j.entry_date,j.number,j.journal_id,j.line_id rows unbounded preceding)*signed end balance
   from book j
  ), paged as (
   select * from history where date>=p_from order by date,number,id,line_id limit lim+1 offset off
  )
  select jsonb_build_object('accounts',accounts,'account',jsonb_build_object('code',p_code),'rows',coalesce((select jsonb_agg(to_jsonb(p) order by p.date,p.number,p.id,p.line_id)
    from (select * from paged order by date,number,id,line_id limit lim) p),'[]'::jsonb),
    'opening',case when not coalesce(gap,false) and n>0 then opening end,
    'closing',case when not coalesce(gap,false) and n>0 then closing end,
    'next_offset',case when (select count(*) from paged)>lim and off+lim<=10000 then off+lim end)
  into o from balance;
 else
  with book as materialized (
   select * from prasara_private.finance_journal_rows(p_kos,null,p_to,b is not null) j
   where (b is null or j.branch_id=b)
      and (k<>'before' or j.entry_date<p_from or not prasara_private.finance_accounting_is_adjustment(p_kos,j.journal_id,j.source_type))
  ), agg as materialized (
   select j.code,j.name,j.type,greatest(sum(j.delta),0) debit,greatest(-sum(j.delta),0) credit
   from book j group by j.code,j.name,j.type having sum(j.delta)<>0
  ), paged as (
   select * from agg order by code limit lim+1 offset off
  ), totals as (
   select count(*) n,coalesce(sum(debit),0) debit,coalesce(sum(credit),0) credit from agg
  )
  select jsonb_build_object('rows',coalesce((select jsonb_agg(to_jsonb(p) order by p.code) from (select * from paged order by code limit lim) p),'[]'::jsonb),
   'totals',case when not coalesce(gap,false) and exists(select 1 from book) then jsonb_build_object('debit',debit,'credit',credit,'difference',debit-credit) end,
   'next_offset',case when (select count(*) from paged)>lim and off+lim<=10000 then off+lim end)
  into o from totals;
 end if;
 return o||jsonb_build_object('source','posted_journal','from',p_from,'to',p_to,'branch_id',b,'location_gap',coalesce(gap,false));
end $$;
revoke all on function public.finance_accounting_read(uuid,date,date,uuid,text,text,text,integer) from public,anon,authenticated;
grant execute on function public.finance_accounting_read(uuid,date,date,uuid,text,text,text,integer) to authenticated;
