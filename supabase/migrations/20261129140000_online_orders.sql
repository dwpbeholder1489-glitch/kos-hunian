alter table public.so_orders add column online_manual boolean not null default false,
  add column online_checks jsonb not null default '{}';

create index so_orders_online_date on public.so_orders(kos_id,order_date desc,created_at desc)
  where source='portal' or online_manual;

-- Form staf memakai mesin so_save yang sama. Penanda lokal tidak memberi akses portal baru.
do $$
declare
  definition text := pg_get_functiondef('public.so_save(uuid,uuid,jsonb)'::regprocedure);
  anchor text := 'insert into so_orders(id, kos_id, number, contact_id, status, order_date, created_by, branch_id)';
  ending text := '(select stock_loc(p_kos)))';
begin
  if strpos(definition,anchor)=0 or strpos(definition,ending)=0 then raise exception 'Titik pembuatan pesanan tidak ditemukan'; end if;
  definition := replace(definition,anchor,'insert into so_orders(id, kos_id, number, contact_id, status, order_date, created_by, branch_id, online_manual)');
  execute replace(definition,ending,'(select stock_loc(p_kos)), coalesce(p->>''online'', '''') = ''true'')');
end $$;

create function public.so_online_ready(o public.so_orders)
returns boolean language sql stable security definer set search_path=public as $$
  select o.status in ('dikonfirmasi','sebagian') and o.prepared_at is not null
    and exists(select 1 from so_lines l where l.order_id=o.id and l.kos_id=o.kos_id and l.qty>l.qty_sent)
    and not exists(select 1 from so_lines l where l.order_id=o.id and l.kos_id=o.kos_id and l.qty>l.qty_sent
      and (o.online_checks->>l.id::text) is distinct from ((l.qty-l.qty_sent)::text || ':' || l.unit_qty::text));
$$;
revoke all on function public.so_online_ready(public.so_orders) from public,anon,authenticated;

create function public.so_online_check(p_order uuid,p_line uuid,p_checked boolean)
returns jsonb language plpgsql security definer set search_path=public as $$
declare o so_orders; l so_lines; v_checks jsonb; v_prepared timestamptz; v_ready boolean; v_was_ready boolean; v_proc jsonb;
begin
  select * into o from so_orders where id=p_order for update;
  if not found or not coalesce(member_in('sell',o.kos_id),false) then raise exception 'Pesanan tidak ditemukan'; end if;
  perform so_guard(o.kos_id,'sell');
  if o.source<>'portal' and not o.online_manual then raise exception 'Pesanan ini tidak tersedia di Pesanan Online'; end if;
  if p_checked is null then raise exception 'Status checklist diperlukan'; end if;
  if o.status not in ('dikonfirmasi','sebagian') or o.closed_at is not null then raise exception 'Pesanan tidak sedang diproses'; end if;
  select * into l from so_lines where id=p_line and order_id=o.id and kos_id=o.kos_id and qty>qty_sent;
  if not found then raise exception 'Produk sudah tidak menunggu penyerahan'; end if;
  if p_checked then
    v_proc := so_procurement(o.id)->'lines';
    if not exists(select 1 from jsonb_array_elements(v_proc) x
      where x->>'id'=l.id::text and (x->>'ready')::numeric >= (x->>'remaining')::numeric)
    then raise exception 'Stok siap untuk produk ini belum mencukupi'; end if;
  end if;
  v_prepared := o.prepared_at;
  v_was_ready := so_online_ready(o);
  v_checks := case when p_checked then o.online_checks || jsonb_build_object(l.id::text,(l.qty-l.qty_sent)::text || ':' || l.unit_qty::text)
    else o.online_checks-l.id::text end;
  o.online_checks := v_checks;
  o.prepared_at := coalesce(o.prepared_at,now());
  v_ready := so_online_ready(o);
  if p_checked and v_ready and exists(select 1 from jsonb_array_elements(v_proc) x
    where (x->>'remaining')::numeric > (x->>'ready')::numeric)
  then raise exception 'Sebagian stok berubah; periksa kembali barang pesanan'; end if;
  v_prepared := case when v_ready then o.prepared_at when not v_was_ready then v_prepared end;
  update so_orders set online_checks=v_checks,prepared_at=v_prepared,updated_at=now() where id=o.id;
  return jsonb_build_object('checks',v_checks,'ready',v_ready);
end $$;
revoke all on function public.so_online_check(uuid,uuid,boolean) from public,anon;
grant execute on function public.so_online_check(uuid,uuid,boolean) to authenticated;

-- Tracking portal membaca transaksi dan checklist yang sama.
do $$
declare definition text := pg_get_functiondef('public.cx_track(uuid,text,uuid)'::regprocedure);
  anchor text := '''created_at'', o.created_at, ''confirmed_at'', o.confirmed_at';
begin
  if strpos(definition,anchor)=0 then raise exception 'Titik tracking pesanan tidak ditemukan'; end if;
  execute replace(definition,anchor,'''checklist_ready'', so_online_ready(o), ' || anchor);
end $$;

create function public.online_orders_dashboard(p_kos uuid,p_from date,p_to date,p_kind text,p_payment text,p_status text,p_query text,p_offset integer)
returns jsonb language plpgsql stable security definer set search_path=public as $$
declare v_today date := (now() at time zone 'Asia/Jakarta')::date; v_result jsonb;
begin
  if not coalesce(member_in('sell,finance',p_kos),false) then raise exception 'Tidak punya akses ke pesanan online'; end if;
  perform so_guard(p_kos,'sell,finance');
  if p_from is null or p_to is null or p_from>p_to then raise exception 'Rentang tanggal tidak valid'; end if;
  with receivables as materialized (select sale_id,open_amount from receivable_open(p_kos,null)), candidates as (
    select o, o.id,o.status,o.order_date,o.number,o.created_at,o.total,
      coalesce(c.name,'Pelanggan') as customer,
      case when o.source='portal' and o.portal_guest_hash is not null then 'business'
           when o.source='portal' then 'customer' else 'staff' end as channel,
      case when o.source='portal' and o.portal_guest_hash is not null then 'retail' else 'wholesale' end as kind,
      o.portal_kind,o.portal_fulfillment as fulfillment
    from so_orders o join contacts c on c.id=o.contact_id and c.kos_id=o.kos_id
    where o.kos_id=p_kos and (o.source='portal' or o.online_manual)
      and (o.order_date between p_from and p_to or o.order_date between v_today-6 and v_today
        or (o.status='selesai' and (o.closed_at at time zone 'Asia/Jakarta')::date=v_today)
        or (o.status='selesai' and exists(select 1 from so_deliveries d where d.order_id=o.id and d.kos_id=p_kos
          and (d.received_at at time zone 'Asia/Jakarta')::date=v_today)))
      and (coalesce(trim(p_query),'')='' or strpos(lower(concat_ws(' ',c.name,o.number)),left(lower(trim(p_query)),100))>0
        or exists(select 1 from so_lines l where l.order_id=o.id and l.kos_id=p_kos
          and strpos(lower(l.name),left(lower(trim(p_query)),100))>0))
  ), enriched as (
    select c.id,c.status,c.order_date,c.number,c.created_at,c.customer,c.channel,c.kind,c.portal_kind,c.fulfillment,
      c.total,coalesce(ls.products,0) as products,coalesce(ls.items,0) as items,
      coalesce(pay.paid,0) as paid,
      greatest(c.total-coalesce(pay.returned,0)-coalesce(pay.paid,0),0) as due,
      case when c.status='batal' then 'cancelled'
           when c.status='penawaran' then 'new'
           when c.status='selesai' and ds.in_transit=0 then 'done'
           when ds.in_transit>0 then 'transit'
           when so_online_ready(c.o) then 'ready' else 'processing' end as stage,
      (coalesce(ds.received_at,(c.o).closed_at) at time zone 'Asia/Jakarta')::date as completed_on,
      coalesce((c.portal_kind is distinct from 'penawaran' or c.status<>'penawaran') and c.status<>'batal',false) as counted
    from candidates c
    cross join lateral (select count(distinct l.product_id) as products,sum(l.qty) as items from so_lines l where l.order_id=c.id and l.kos_id=p_kos) ls
    cross join lateral (select count(*) filter(where d.status='dikirim') as in_transit,max(d.received_at) filter(where d.status='diterima') received_at
      from so_deliveries d where d.order_id=c.id and d.kos_id=p_kos) ds
    left join lateral (
      select sum(greatest(s.total-coalesce(r.total,0)-coalesce(ar.open_amount,0),0)) as paid,sum(r.total) as returned
      from so_deliveries d join sales s on s.id=d.sale_id and s.kos_id=p_kos and s.status='selesai'
      left join receivables ar on ar.sale_id=s.id
      left join lateral (select sum(total) as total from sale_returns sr where sr.kos_id=p_kos and sr.sale_id=s.id) r on true
      where d.order_id=c.id and d.kos_id=p_kos and d.status<>'gagal'
    ) pay on true
  ), matching as (
    select e.*,case when not counted then 'none' when due<=0.005 and (paid>0 or status='selesai') then 'paid'
      when paid>0 then 'partial' else 'unpaid' end as payment
    from enriched e
  ), scope as (
    select * from matching where coalesce(p_kind,'all')='all' or kind=p_kind
  ), filtered as (
    select * from scope where (order_date between p_from and p_to or (p_status='done_today' and completed_on=v_today))
    and case coalesce(p_status,'all') when 'done_today' then stage='done' and completed_on=v_today
      when 'active' then stage in ('processing','transit','ready') when 'processing' then stage in ('processing','transit') when 'value' then counted when 'all' then true else stage=p_status end
    and case coalesce(p_payment,'all') when 'outstanding' then counted and due>0.005 when 'received' then counted and paid>0 when 'all' then true else payment=p_payment end
  ), recent as (
    select day::date as day,count(s.id) as orders,coalesce(sum(s.total),0) as value
    from generate_series(v_today-6,v_today,interval '1 day') day
    left join scope s on s.order_date=day::date and s.counted group by day
  )
  select jsonb_build_object(
    'today',v_today,
    'counts',(select jsonb_build_object(
      'new',count(*) filter(where stage='new' and order_date between p_from and p_to),
      'processing',count(*) filter(where stage in ('processing','transit') and order_date between p_from and p_to),
      'ready',count(*) filter(where stage='ready' and order_date between p_from and p_to),
      'done_today',count(*) filter(where stage='done' and completed_on=v_today)
    ) from scope),
    'payments',(select jsonb_build_object('value',coalesce(sum(total) filter(where order_date=v_today),0),
      'yesterday',coalesce(sum(total) filter(where order_date=v_today-1),0),
      'paid',coalesce(sum(paid) filter(where order_date=v_today),0),
      'due',coalesce(sum(due) filter(where order_date=v_today),0)) from scope where counted),
    'types',(select jsonb_build_object('all',count(*),'retail',count(*) filter(where kind='retail'),'wholesale',count(*) filter(where kind='wholesale'))
      from matching where order_date between p_from and p_to),
    'trend',(select jsonb_agg(to_jsonb(r) order by day) from recent r),
    'total',(select count(*) from filtered),
    'rows',(select coalesce(jsonb_agg(to_jsonb(f) order by order_date desc,created_at desc,id desc),'[]')
      from (select * from filtered order by order_date desc,created_at desc,id desc limit 30 offset greatest(0,coalesce(p_offset,0))) f)
  ) into v_result;
  return v_result;
end $$;
revoke all on function public.online_orders_dashboard(uuid,date,date,text,text,text,text,integer) from public,anon;
grant execute on function public.online_orders_dashboard(uuid,date,date,text,text,text,text,integer) to authenticated;
