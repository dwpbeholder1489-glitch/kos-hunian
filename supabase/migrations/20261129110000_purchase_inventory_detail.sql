-- Tambahkan konteks penerimaan ke mutasi yang sudah dibukukan oleh purchase_receive.
alter table public.stock_moves add column purchase_line_id uuid references public.purchase_lines(id) on delete set null,
  add column receipt_detail jsonb;
create index stock_moves_purchase_line on public.stock_moves(purchase_line_id) where purchase_line_id is not null;

do $$
declare
  v_sql text := pg_get_functiondef('public.purchase_receive(uuid,jsonb,date,boolean)'::regprocedure);
  v_original text := $old$insert into stock_moves(kos_id, product_id, kind, delta, stock_after, value, ref_id, note)
    values (b.kos_id, p.id, 'beli', v_base, p.stock + v_base, round(v_qty * v_price, 2), b.id, b.number);$old$;
begin
  if strpos(v_sql,v_original) = 0 then raise exception 'Titik pencatatan mutasi penerimaan tidak ditemukan'; end if;
  execute replace(v_sql,v_original,$new$insert into stock_moves(kos_id, product_id, kind, delta, stock_after, value, ref_id, note, purchase_line_id, receipt_detail)
    values (b.kos_id, p.id, 'beli', v_base, p.stock + v_base, round(v_qty * v_price, 2), b.id, b.number, l.id,
      jsonb_build_object('cost_before',p.cost,'cost_after',round(v_new_cost,2),'price',v_price,'qty',v_qty,
        'base_unit',p.base_unit,'method','weighted_average','recorded_at',clock_timestamp()));$new$);
end $$;

create function public.purchase_product_detail(p_kos uuid, p_line uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  l purchase_lines;
  b purchases;
  p products;
  v_price numeric;
  v_history jsonb;
  v_finance boolean;
  v_journals jsonb;
begin
  if not coalesce(member_in('stock',p_kos),false) or not coalesce(module_on(p_kos,'r_belanja'),false) then
    raise exception 'Detail pembelian tidak tersedia';
  end if;
  select * into l from purchase_lines where id=p_line and kos_id=p_kos;
  if not found then return null; end if;
  select * into b from purchases where id=l.purchase_id and kos_id=p_kos;
  if not found then return null; end if;
  select * into p from products where id=l.product_id and kos_id=p_kos;
  select price_retail into v_price from product_units where product_id=p.id and name=l.unit and qty=l.unit_qty;
  v_finance := coalesce(member_in('finance',p_kos),false);

  with receipts as (
    select m.id,m.created_at,m.delta,m.stock_after,m.value,m.receipt_detail,
      coalesce((m.receipt_detail->>'recorded_at')::timestamptz,m.created_at) as recorded_at,
      coalesce((m.receipt_detail->>'qty')::numeric,m.delta / nullif(l.unit_qty,0)) as qty,
      coalesce((m.receipt_detail->>'price')::numeric,m.value / nullif(m.delta / nullif(l.unit_qty,0),0)) as price
    from stock_moves m where m.kos_id=p_kos and m.product_id=l.product_id and m.kind='beli'
      and m.ref_id=b.id and (m.purchase_line_id=l.id or (m.purchase_line_id is null and
        (select count(*) from purchase_lines pl where pl.kos_id=p_kos and pl.purchase_id=b.id and pl.product_id=l.product_id)=1))
  ), recent as (
    select id,created_at,kind,delta,stock_after,ref_id,note,
      coalesce((receipt_detail->>'recorded_at')::timestamptz,created_at) as recorded_at,
      case when kind='retur_beli' then (select purchase_id from purchase_returns where id=m.ref_id and kos_id=p_kos)
           when kind='beli' then ref_id
           when kind='batal' then (select id from purchases where id=m.ref_id and kos_id=p_kos) end as related_purchase,
      case when kind='jual' then ref_id
           when kind='retur_jual' then (select sale_id from sale_returns where id=m.ref_id and kos_id=p_kos)
           when kind='batal' then (select id from sales where id=m.ref_id and kos_id=p_kos) end as related_sale
    from stock_moves m where m.kos_id=p_kos and m.product_id=l.product_id
    order by recorded_at desc,id desc limit 100
  ), supplier_prices as (
    select m.id,m.created_at,m.delta,m.value,bp.id as purchase_id,bp.number,c.name as supplier,
      coalesce((m.receipt_detail->>'recorded_at')::timestamptz,m.created_at) as recorded_at
    from stock_moves m join purchases bp on bp.id=m.ref_id and bp.kos_id=m.kos_id
    left join contacts c on c.id=bp.contact_id and c.kos_id=bp.kos_id
    where m.kos_id=p_kos and m.product_id=l.product_id and m.kind='beli' and m.delta>0
    order by recorded_at desc,m.id desc limit 50
  ), audit as (
    select e.id,e.occurred_at,e.event_type,e.summary,
      case when e.actor_id is not null then prj_user_label(e.actor_id) end as actor
    from domain_events e where e.kos_id=p_kos and member_in(e.area,p_kos) and
      ((e.aggregate_type='purchase' and e.aggregate_id=b.id) or
        (e.aggregate_type='product' and e.aggregate_id=l.product_id))
    order by e.occurred_at desc,e.id desc limit 50
  )
  select jsonb_build_object(
    'receipts',(select coalesce(jsonb_agg(to_jsonb(r) order by recorded_at,id),'[]') from receipts r),
    'ordered_receipts',(select count(*)=count(distinct recorded_at) and
      abs(coalesce(sum(delta),0)-round(l.qty_received*l.unit_qty,3)) <= greatest(0.001,(count(*)+1)*0.0005)
      from receipts),
    'moves',(select coalesce(jsonb_agg(to_jsonb(r) order by recorded_at desc,id desc),'[]') from recent r),
    'supplier_prices',(select coalesce(jsonb_agg(to_jsonb(s) order by recorded_at desc,id desc),'[]') from supplier_prices s),
    'audit',(select coalesce(jsonb_agg(to_jsonb(a) order by occurred_at desc,id desc),'[]') from audit a)
  ) into v_history;

  if v_finance then
    select coalesce(jsonb_agg(to_jsonb(j) order by entry_date desc,number desc),'[]') into v_journals
    from (
      select e.id,e.number,e.entry_date,e.kind,e.description,e.source_type,
        (select coalesce(jsonb_agg(jsonb_build_object('id',al.id,'name',aa.name,'code',aa.code,
          'debit',al.debit,'credit',al.credit) order by al.id),'[]')
          from acct_lines al join acct_accounts aa on aa.id=al.account_id and aa.kos_id=p_kos
          where al.entry_id=e.id and al.kos_id=p_kos) as lines
      from acct_entries e where e.kos_id=p_kos and (
        (e.source_type='purchase' and e.source_id=b.id) or
        (e.source_type='purchase_return' and exists(select 1 from purchase_returns r
          where r.id=e.source_id and r.purchase_id=b.id and r.kos_id=p_kos)) or
        (e.source_type='supplier_invoice' and exists(select 1 from supplier_invoices i
          where i.id=e.source_id and i.purchase_id=b.id and i.kos_id=p_kos)))
      order by entry_date desc,number desc limit 100
    ) j;
  end if;

  return v_history || jsonb_build_object(
    'line',jsonb_build_object('id',l.id,'name',l.name,'qty',l.qty,'qty_received',l.qty_received,'unit',l.unit,
      'unit_qty',l.unit_qty,'order_price',l.order_price,'price',l.price,'line_total',l.line_total),
    'purchase',jsonb_build_object('id',b.id,'number',b.number,'date',b.purchase_date,'status',b.status,
      'pay_method',b.pay_method,'supplier',(select name from contacts where id=b.contact_id and kos_id=p_kos),
      'branch',(select name from branches where id=b.branch_id and kos_id=p_kos)),
    'product',jsonb_build_object('id',p.id,'base_unit',p.base_unit,'stock',p.stock,'cost',p.cost,
      'price',v_price,'value',round(greatest(p.stock,0)*p.cost,2)),
    'returns',(select coalesce(jsonb_agg(jsonb_build_object('id',r.id,'number',r.number,'date',r.return_date,'qty',rl.qty,'amount',rl.amount)
      order by r.created_at desc),'[]') from purchase_return_lines rl join purchase_returns r on r.id=rl.return_id and r.kos_id=rl.kos_id
      where rl.kos_id=p_kos and rl.purchase_line_id=l.id and r.purchase_id=b.id),
    'receipt_checks',(select coalesce(jsonb_agg(jsonb_build_object(
      'id',r.id,'at',r.created_at,'actor',prj_user_label(r.created_by),
      'unit',x->>'stock_unit','accepted',x->'accepted_base','damaged',x->'damaged_base',
      'excess',x->'excess_base','remaining',x->'remaining_base') order by r.created_at desc,r.id),'[]')
      from purchase_receipts r cross join lateral jsonb_array_elements(r.lines) x
      where r.kos_id=p_kos and r.purchase_id=b.id and x->>'line_id'=l.id::text),
    'can_finance',v_finance,'journals',v_journals
  );
end $$;

revoke all on function public.purchase_product_detail(uuid,uuid) from public,anon;
grant execute on function public.purchase_product_detail(uuid,uuid) to authenticated;
