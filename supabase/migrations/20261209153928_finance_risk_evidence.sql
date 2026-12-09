-- Financial risk evidence reads posted data only; no inferred loan schedule or reconstructed stock valuations.
create function prasara_private.finance_risk_concentration(
  p_kos uuid,p_from date,p_to date,p_branch uuid,p_kind text
) returns jsonb
language sql stable set search_path=pg_catalog,public as $$
  with rows as materialized (
    select r.dimension_id contact_id,r.label,r.scoped,r.revenue amount
    from prasara_private.finance_sales_profitability_rows(p_kos,p_from,p_to,p_branch,'customer') r
    where p_kind='customer' and r.source_type in ('sale','return') and r.revenue<>0
    union all
    select c.id,c.name,p_branch is null or coalesce(b.id=p_branch,false),j.delta
    from prasara_private.finance_journal_rows(p_kos,p_from,p_to,p_branch is not null) j
    left join public.purchase_returns r on j.source_type='purchase_return' and r.kos_id=p_kos and r.id=j.source_id
    left join public.purchases p on p.kos_id=p_kos and p.id=case j.source_type
      when 'purchase' then j.source_id when 'purchase_return' then r.purchase_id end
    left join public.contacts c on c.kos_id=p_kos and c.id=p.contact_id and c.kind='supplier'
      and (r.contact_id is null or r.contact_id=p.contact_id)
    left join public.branches b on b.id=j.branch_id and b.kos_id=p_kos
    where p_kind='supplier' and j.sys_key='persediaan' and j.source_type in ('purchase','purchase_return')
      and (p_branch is null or b.id=p_branch or b.id is null)
  ), balances as (
    select contact_id,label,sum(amount) amount
    from rows where scoped and contact_id is not null group by contact_id,label
  ), evidence as (
    select sum(amount) filter(where scoped) total,
      coalesce(sum(amount) filter(where scoped and contact_id is null),0) unknown,
      count(*) filter(where scoped and contact_id is null)>0 unknown_identities,
      coalesce(bool_or(not scoped),false) branch_gap,
      (select count(*) from balances) identities,
      (select coalesce(bool_or(amount<0),false) from balances) negative,
      (select jsonb_build_object('id',contact_id,'key',p_kind||':'||contact_id::text,'label',label,'amount',amount)
        from balances where amount>0 order by amount desc,contact_id limit 1) best
    from rows
  )
  select jsonb_build_object(
    'top',best,'total',case when not branch_gap then total end,'known_total',total,
    'share',case when not branch_gap and not unknown_identities and not negative and total>0 and best is not null
      then (best->>'amount')::numeric/total*100 end,
    'unknown',case when total is not null then unknown end,'unknown_identities',unknown_identities,'branch_gap',branch_gap,'contact_count',identities,
    'basis',case when p_kind='customer' then 'posted_net_retail_sales' else 'posted_net_inventory_purchases' end,
    'reason',case when branch_gap then 'Atribusi jurnal ke cabang belum lengkap; tidak ada angka konsentrasi cabang yang pasti.'
      when unknown_identities then 'Sebagian jurnal tidak terhubung ke kontak sah; pelanggan/supplier terbesar keseluruhan belum dapat dipastikan.'
      when total is null then 'Belum ada jurnal transaksi yang mendukung pengukuran.'
      when total<=0 or negative then 'Saldo bersih kelompok tidak seluruhnya nonnegatif atau total tidak positif.'
      when best is null then 'Belum ada kontak terverifikasi dengan nilai positif.' end)
  from evidence;
$$;

create function prasara_private.finance_risk_inventory(p_kos uuid,p_asof date)
returns jsonb
language sql stable set search_path=pg_catalog,public as $$
  with items as materialized (
    select p.id,p.name,p.base_unit,p.stock,p.cost
    from public.products p where p.kos_id=p_kos and p.stock>0 and p.consign_contact_id is null
  ), movement as materialized (
    select m.product_id,sum(m.delta) qty,
      max((m.created_at at time zone 'Asia/Jakarta')::date) filter(where m.delta>0) last_in,
      max((m.created_at at time zone 'Asia/Jakarta')::date) filter(where m.kind='jual' and m.delta<0) last_sale
    from public.stock_moves m join items i on i.id=m.product_id
    where m.kos_id=p_kos and m.created_at<((p_asof+1)::timestamp at time zone 'Asia/Jakarta')
    group by m.product_id
  ), observed as (
    select i.*,m.last_in,m.last_sale,coalesce(m.qty=i.stock and m.last_in is not null,false) traceable,
      coalesce(m.qty=i.stock and m.last_in<=p_asof-90 and (m.last_sale is null or m.last_sale<p_asof-90),false) inactive
    from items i left join movement m on m.product_id=i.id
  ), counts as (
    select exists(select 1 from public.products p where p.kos_id=p_kos) catalog_present,
      count(*) filter(where not o.traceable) untraced,
      count(*) filter(where o.inactive) proven_inactive,
      count(*) filter(where o.inactive and coalesce(o.cost,0)<=0) cost_missing,
      coalesce(sum(round(o.stock*o.cost,2)) filter(where o.inactive and o.cost>0),0) known_value
    from observed o
  ), sample as (
    select o.id product_id,o.name,o.base_unit,o.stock,
      case when o.cost>0 then round(o.stock*o.cost,2) end value,o.last_in last_in_date,o.last_sale last_sale_date
    from observed o where o.inactive order by coalesce(o.stock*o.cost,0) desc,o.id limit 20
  )
  select jsonb_build_object('as_of',p_asof,'days_without_sales',90,
    'inactive_count',case when c.catalog_present and c.untraced=0 then c.proven_inactive end,
    'inactive_value',case when c.catalog_present and c.untraced=0 and c.cost_missing=0 then c.known_value end,
    'known_count',case when c.catalog_present then c.proven_inactive end,
    'known_value',case when c.catalog_present then c.known_value end,
    'untraced_count',c.untraced,'cost_missing_count',c.cost_missing,
    'valuation','current_owned_stock_times_weighted_catalog_cost',
    'rows',(select coalesce(jsonb_agg(to_jsonb(s) order by s.value desc nulls last,s.product_id),'[]'::jsonb) from sample s),
    'reason',case when not c.catalog_present then 'Katalog belum berisi produk.'
      when c.untraced>0 then 'Sebagian stok positif tidak dapat direkonsiliasi dengan riwayat mutasi.'
      when c.cost_missing>0 then 'Sebagian stok tidak aktif belum memiliki modal tercatat; total rupiah tidak dipastikan.' end)
  from counts c;
$$;

create function public.finance_risk_evidence(p_kos uuid,p_from date,p_to date,p_branch uuid default null)
returns jsonb language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare b uuid; today date:=(now() at time zone 'Asia/Jakarta')::date; cutoff date:=least(p_to,today);
  retail boolean; debt jsonb; customers jsonb; suppliers jsonb; inventory jsonb;
begin
  if auth.uid() is null then raise exception 'Akses keuangan diperlukan' using errcode='42501'; end if;
  b:=prasara_private.finance_scope(p_kos,p_from,p_to,p_branch);
  if not coalesce(public.plan_has(p_kos,'laporan_lanjutan'),false) then
    raise exception 'Bukti risiko memerlukan akses laporan lanjutan' using errcode='42501';
  end if;
  select business_type='retail' into retail from public.kos where id=p_kos;
  if cutoff>=p_from then
    with book as materialized (
      select j.*,p.kind cash_kind,l.id loan_id,l.due_date,
        b is null or coalesce(j.branch_id=b,false) scoped
      from prasara_private.finance_journal_rows(p_kos,null,cutoff,b is not null) j
      left join public.cash_entries p on j.source_type='cash_entry' and j.source_id=p.id and p.kos_id=p_kos
      left join public.loans l on p.loan_id=l.id and l.kos_id=p_kos
      where b is null or j.branch_id=b or j.branch_id is null
    ), aggregate_data as (
      select count(*) filter(where scoped)>0 has_posted,
        coalesce(bool_or(sys_key='pinjaman' and not scoped),false) branch_debt_gap,
        coalesce(sum(-delta) filter(where scoped and sys_key='pinjaman'),0) debt_balance,
        coalesce(bool_or(not scoped and sys_key in ('pinjaman','beban_bunga') and entry_date>=p_from
          and (cash_kind is not distinct from 'bayar_pinjaman' or cash_kind is null)),false) payment_branch_gap,
        count(*) filter(where scoped and sys_key in ('pinjaman','beban_bunga') and entry_date>=p_from and cash_kind='bayar_pinjaman')>0 has_payments
      from book
    ), payments as (
      select j.journal_id,
        coalesce(sum(j.delta) filter(where sys_key='pinjaman'),0) principal,
        coalesce(sum(j.delta) filter(where sys_key='beban_bunga'),0) interest,
        coalesce(sum(j.delta) filter(where sys_key in ('kas','bank')),0) cash
      from book j where j.scoped and j.entry_date>=p_from and j.cash_kind='bayar_pinjaman' group by j.journal_id
    ), paid as (
      select coalesce(sum(principal) filter(where principal+interest=-cash),0) principal,
        coalesce(sum(interest) filter(where principal+interest=-cash),0) interest,
        coalesce(bool_or(principal+interest<>-cash),false) mismatch
      from payments
    ), final_dates as (
      select j.loan_id,j.due_date,sum(-j.delta) posted_principal
      from book j where b is null and j.scoped and j.sys_key='pinjaman' and j.loan_id is not null and j.due_date is not null
      group by j.loan_id,j.due_date having sum(-j.delta)>0 order by j.due_date,j.loan_id limit 10
    )
    select jsonb_build_object(
      'financing_balance',case when has_posted and not branch_debt_gap then debt_balance end,
      'actual_principal_paid',case when has_payments and not payment_branch_gap and not paid.mismatch then paid.principal end,
      'actual_interest_paid',case when has_payments and not payment_branch_gap and not paid.mismatch then paid.interest end,
      'actual_debt_service',case when has_payments and not payment_branch_gap and not paid.mismatch then paid.principal+paid.interest end,
      'scheduled_principal',null,'scheduled_interest',null,'debt_service',null,'dscr',null,
      'final_maturities',(select coalesce(jsonb_agg(to_jsonb(a) order by a.due_date,a.loan_id),'[]'::jsonb) from final_dates a),
      'coverage',jsonb_build_object('has_posted',has_posted,'branch_debt_gap',branch_debt_gap,'payment_branch_gap',payment_branch_gap,
        'payment_mismatch',paid.mismatch,'contractual_schedule_available',false),
      'reason','Daftar pinjaman tidak menyimpan jadwal kontraktual pokok dan bunga per tanggal. Pembayaran aktual serta tanggal jatuh tempo akhir tidak digunakan untuk menebak DSCR.')
    into debt from aggregate_data cross join paid;
  else
    debt:=jsonb_build_object('financing_balance',null,'scheduled_principal',null,'scheduled_interest',null,
      'debt_service',null,'dscr',null,'reason','Periode belum berjalan.');
  end if;

  if coalesce(retail,false) and cutoff>=p_from then
    customers:=prasara_private.finance_risk_concentration(p_kos,p_from,cutoff,b,'customer');
    suppliers:=prasara_private.finance_risk_concentration(p_kos,p_from,cutoff,b,'supplier');
  else
    customers:=jsonb_build_object('top',null,'share',null,'total',null,'unknown',null,'reason',
      case when cutoff<p_from then 'Periode belum berjalan.' else 'Dimensi penjualan/pembelian ritel tidak tersedia untuk tipe bisnis ini.' end);
    suppliers:=customers;
  end if;
  if coalesce(retail,false) and cutoff>=p_from and cutoff=today and b is null then
    inventory:=prasara_private.finance_risk_inventory(p_kos,today);
  else
    inventory:=jsonb_build_object('inactive_count',null,'inactive_value',null,'rows','[]'::jsonb,'reason',
      case when b is not null then 'Stok historis atau nilai stok per cabang belum memiliki data yang dapat diaudit.'
        when not coalesce(retail,false) then 'Ukuran ini memerlukan katalog dan mutasi stok ritel.'
        when cutoff<p_from then 'Periode belum berjalan.'
        else 'Nilai stok tersedia hanya per hari ini; stok/modal hari ini bukan nilai historis.' end);
  end if;
  return jsonb_build_object('branch_id',b,'from',p_from,'to',p_to,'effective_to',case when cutoff>=p_from then cutoff end,
    'debt',debt,'concentration',jsonb_build_object('customer',customers,'supplier',suppliers),'inventory',inventory,
    'coverage',jsonb_build_object('financial_source','posted_journal','retail',coalesce(retail,false),
       'actual_through_today',cutoff<p_to));
end $$;
revoke all on function prasara_private.finance_risk_concentration(uuid,date,date,uuid,text),
  prasara_private.finance_risk_inventory(uuid,date),public.finance_risk_evidence(uuid,date,date,uuid) from public,anon,authenticated;
grant execute on function public.finance_risk_evidence(uuid,date,date,uuid) to authenticated;
