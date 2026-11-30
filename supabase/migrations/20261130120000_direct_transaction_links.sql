create table public.transaction_links (
  digest bytea primary key,
  kind text not null,
  transaction_id uuid not null,
  kos_id uuid not null references public.kos(id) on delete cascade,
  expires_at timestamptz not null,
  revoked_at timestamptz
);
alter table public.transaction_links enable row level security;
revoke all on public.transaction_links from anon, authenticated;
create index transaction_links_expiry on public.transaction_links(expires_at);

-- Explicit customer fields. Never return a source row, cost, internal notes or contact details.
create function public._transaction_link_detail(p_kind text,p_id uuid)
returns table (business_id uuid, area text, path text, creator uuid, detail jsonb)
language sql stable set search_path=public as $$
  select o.kos_id,'sell,finance','/grosir?pesanan='||o.id,null::uuid,
    jsonb_build_object('title',case when o.status='penawaran' then 'Penawaran' else 'Pesanan' end,
      'number',o.number,'date',o.order_date,
      'status',case when o.status='dikonfirmasi' and o.prepared_at is not null then 'siap' else o.status end,'total',o.total,'due',o.valid_until,
      'lines',(select jsonb_agg(jsonb_build_object('name',l.name,'qty',l.qty,'unit',l.unit,'price',l.price) order by l.id)
        from so_lines l where l.order_id=o.id and l.kos_id=o.kos_id),
      'tracking',(select jsonb_agg(jsonb_build_object('status',d.status,'date',d.ship_date,'number',d.number,'courier',d.courier,'tracking_no',d.tracking_no) order by d.ship_date,d.number)
        from so_deliveries d where d.order_id=o.id and d.kos_id=o.kos_id))
  from so_orders o where p_kind='order' and o.id=p_id
  union all
  select o.kos_id,'ops,sell','/pesanan?pesanan='||o.id,null::uuid,
    jsonb_build_object('title','Pesanan','number',o.number,'date',o.received_at,'status',o.status,'total',o.total,
      'due',o.due_at,'paid',svc_paid(o.id),'pickup',o.pickup_status,'delivery',o.delivery_status,'lines',(select jsonb_agg(jsonb_build_object('name',l.name,'qty',l.qty,'unit',l.unit,'price',l.price) order by l.id)
        from svc_order_lines l where l.order_id=o.id and l.kos_id=o.kos_id))
  from svc_orders o where p_kind='service' and o.id=p_id
  union all
  select o.kos_id,'ops,sell','/pesanan?pesanan='||o.id,null::uuid,
    jsonb_build_object('title','Pengantaran pesanan','number',o.number,'date',o.received_at,'status',o.status,
      'due',o.due_at,'pickup',o.pickup_status,'delivery',o.delivery_status)
  from svc_orders o where p_kind='service-logistics' and o.id=p_id
  union all
  select s.kos_id,'sell,finance','/struk/'||s.id,s.created_by,
    jsonb_build_object('title','Penjualan','number',s.number,'date',s.sale_date,'status',s.status,'total',s.total,'method',s.pay_method,'due',s.due_date,
      'outstanding',case when s.amt_kasbon>0 then coalesce((select r.open_amount from receivable_open_core(s.kos_id,s.contact_id) r where r.sale_id=s.id),0) end,
      'lines',(select jsonb_agg(jsonb_build_object('name',l.name,'qty',l.qty,'unit',l.unit,'price',l.price) order by l.id)
        from sale_lines l where l.sale_id=s.id and l.kos_id=s.kos_id))
  from sales s where p_kind='sale' and s.id=p_id
  union all
  select d.kos_id,'sell,finance','/dokumen/grosir/'||d.order_id||'?faktur='||d.id,null::uuid,
    jsonb_build_object('title','Faktur grosir','number',d.number,'date',s.sale_date,'status',s.status,'total',s.total,'method',s.pay_method,'due',s.due_date,
      'outstanding',case when s.amt_kasbon>0 then coalesce((select r.open_amount from receivable_open_core(s.kos_id,s.contact_id) r where r.sale_id=s.id),0) end,
      'lines',(select jsonb_agg(jsonb_build_object('name',l.name,'qty',l.qty,'unit',l.unit,'price',l.price) order by l.id)
        from sale_lines l where l.sale_id=s.id and l.kos_id=d.kos_id))
  from so_deliveries d join sales s on s.id=d.sale_id and s.kos_id=d.kos_id where p_kind='wholesale' and d.id=p_id
  union all
  select d.kos_id,'sell,finance','/dokumen/grosir/'||d.order_id||'?sj='||d.id,null::uuid,
    jsonb_build_object('title','Surat jalan','number',d.number,'date',d.ship_date,'status',d.status,
      'tracking',jsonb_build_array(jsonb_build_object('status',d.status,'date',d.ship_date,'number',d.number,'courier',d.courier,'tracking_no',d.tracking_no)))
  from so_deliveries d where p_kind='shipment' and d.id=p_id
  union all
  select q.kos_id,'settings,finance','/proyek/penawaran/'||q.id,null::uuid,
    jsonb_build_object('title','Penawaran proyek','number',q.number,'description',q.title,'date',q.quote_date,'status',q.status,
      'total',q.total,'due',q.valid_until,'lines',(select jsonb_agg(jsonb_build_object(
        'name',l.description,'qty',l.qty,'unit',l.unit,'price',l.price) order by l.sort)
        from prj_quote_lines l where l.quote_id=q.id and l.kos_id=q.kos_id))
  from prj_quotes q where p_kind='quote' and q.id=p_id
  union all
  select i.kos_id,'finance','/proyek/tagihan/'||i.id,null::uuid,
    jsonb_build_object('title','Tagihan proyek','number',i.number,'description',i.description,'date',i.issue_date,'status',i.status,
      'total',i.amount,'due',i.due_date,'paid',(select coalesce(sum(case when p.kind='kembali' then -p.amount else p.amount end),0)
        from prj_payments p where p.invoice_id=i.id and p.kos_id=i.kos_id and p.status='selesai' and p.kind in ('bayar','kembali')))
  from prj_invoices i where p_kind='project-invoice' and i.id=p_id
  union all
  select i.kos_id,'rent','/tagihan?invoice='||i.id,null::uuid,
    jsonb_build_object('title','Tagihan','description',coalesce(i.description,case when i.kind='sewa' then 'Sewa kamar' else 'Tagihan tambahan' end),
      'date',i.period_start,'period_end',i.period_end,'due',i.due_date,'total',i.amount,'status',i.status,'paid',
      (select coalesce(sum(p.amount),0) from payments p where p.invoice_id=i.id and p.kos_id=i.kos_id and p.status='terverifikasi'))
  from invoices i where p_kind='invoice' and i.id=p_id
  union all
  select p.kos_id,'rent','/pembayaran?pembayaran='||p.id,null::uuid,
    jsonb_build_object('title','Pembayaran','number','KW-'||to_char(p.paid_at,'YYYYMMDD')||'-'||upper(left(p.id::text,4)),'date',p.paid_at,'status',p.status,'total',p.amount,'method',p.method,
      'description',i.description,'due',i.due_date)
  from payments p join invoices i on i.id=p.invoice_id and i.kos_id=p.kos_id where p_kind='payment' and p.id=p_id
  union all
  select n.kos_id,'sell,finance','/struk/'||r.sale_id,s.created_by,
    jsonb_build_object('title','Nota kredit','number',n.number,'date',n.issued_date,'due',n.valid_until,'total',n.amount,'status',n.status,
      'outstanding',greatest(0,credit_note_balance(n.id)))
  from credit_notes n join sale_returns r on r.id=n.return_id and r.kos_id=n.kos_id join sales s on s.id=r.sale_id and s.kos_id=n.kos_id where p_kind='credit' and n.id=p_id
  union all
  select b.kos_id,'rent','/booking?booking='||b.id,null::uuid,
    jsonb_build_object('title','Booking kamar','number',b.number,'date',b.check_in,'period_end',b.check_out,
      'status',b.status,'total',coalesce(b.total,b.rent),'paid',case when b.status='aktif' then b.dp_amount end,
      'description',r.code)
  from bookings b join rooms r on r.id=b.room_id and r.kos_id=b.kos_id where p_kind='booking' and b.id=p_id
  union all
  select l.kos_id,'rent','/penghuni?penghuni='||l.occupant_id,null::uuid,
    jsonb_build_object('title','Sewa kamar','description',r.code,'date',l.start_date,'period_end',l.end_date,
      'status',l.status,'total',l.rent)
  from leases l join rooms r on r.id=l.room_id and r.kos_id=l.kos_id where p_kind='lease' and l.id=p_id
  union all
  select r.kos_id,'sell','/meja?tab=reservasi&reservasi='||r.id,null::uuid,
    jsonb_build_object('title','Reservasi meja','number',r.number,'date',r.starts_at,'status',r.status,
      'description',r.party||' orang')
  from kul_reservations r where p_kind='reservation' and r.id=p_id
  union all
  select l.kos_id,'sell,rent','/crm?prospek='||l.id,null::uuid,null::jsonb
  from crm_leads l where p_kind='request' and l.id=p_id
$$;
revoke all on function public._transaction_link_detail(text,uuid) from public,anon,authenticated;

create function public.transaction_staff_target(p_kind text,p_id uuid)
returns jsonb language sql stable security definer set search_path=public as $$
  select jsonb_build_object('kos_id',d.business_id,'path',d.path)
  from _transaction_link_detail(p_kind,p_id) d
  where auth.uid() is not null and member_in(d.area,d.business_id)
    and (p_kind not in ('sale','credit') or d.creator=auth.uid() or member_in('finance',d.business_id))
$$;
revoke all on function public.transaction_staff_target(text,uuid) from public,anon;
grant execute on function public.transaction_staff_target(text,uuid) to authenticated;

create function public.transaction_link_issue(p_kind text,p_id uuid)
returns text language plpgsql security definer set search_path=public as $$
declare d record; v_token text;
begin
  if coalesce(auth.role(),'') <> 'service_role' and transaction_staff_target(p_kind,p_id) is null then
    raise exception 'Transaksi tidak tersedia';
  end if;
  select * into d from _transaction_link_detail(p_kind,p_id);
  if p_kind='service' and coalesce(auth.role(),'') <> 'service_role' and not coalesce(member_in('sell,finance',d.business_id),false) then
    raise exception 'Transaksi tidak tersedia';
  end if;
  if d.business_id is null or d.detail is null then raise exception 'Transaksi tidak tersedia'; end if;
  v_token := replace(gen_random_uuid()::text||gen_random_uuid()::text,'-','');
  insert into transaction_links(digest,kind,transaction_id,kos_id,expires_at)
    values (sha256(convert_to(v_token,'UTF8')),p_kind,p_id,d.business_id,now()+interval '30 days');
  return v_token;
end $$;
revoke all on function public.transaction_link_issue(text,uuid) from public,anon;
grant execute on function public.transaction_link_issue(text,uuid) to authenticated, service_role;

create function public.transaction_link_read(p_token text)
returns jsonb language sql stable security definer set search_path=public as $$
  select d.detail || jsonb_build_object('business',k.name)
  from transaction_links l
  join kos k on k.id=l.kos_id and k.suspended_at is null and k.closed_at is null
  cross join lateral _transaction_link_detail(l.kind,l.transaction_id) d
  where p_token ~ '^[a-f0-9]{64}$' and l.digest=sha256(convert_to(p_token,'UTF8')) and l.kos_id=d.business_id
    and l.expires_at>now() and l.revoked_at is null
$$;
revoke all on function public.transaction_link_read(text) from public;
grant execute on function public.transaction_link_read(text) to anon,authenticated;

-- Expose a referenced credit note ID only through the original authorized receipt.
do $$
declare definition text := pg_get_functiondef('public.sale_detail(uuid)'::regprocedure);
        fragment text := $old$'credit_note', (select n.number from credit_notes n where n.return_id = r.id),$old$;
begin
  if strpos(definition,fragment)=0 then raise exception 'sale_detail credit note field missing'; end if;
  execute replace(definition,fragment,fragment ||
    $new$ 'credit_note_id', (select n.id from credit_notes n where n.return_id = r.id),$new$);
end $$;

create function public.transaction_links_purge()
returns void language sql security definer set search_path=public as $$
  delete from transaction_links where expires_at <= now()
$$;
revoke all on function public.transaction_links_purge() from public,anon,authenticated;
grant execute on function public.transaction_links_purge() to service_role;

-- Reuse the board's existing field masking and include the exact record, even outside the rolling window.
do $$
declare definition text := pg_get_functiondef('public.svc_board(uuid)'::regprocedure);
        predicate text := 'o.kos_id = p_kos and (o.status not in';
begin
  if strpos(definition,predicate)=0 then raise exception 'svc_board linked-order predicate missing'; end if;
  definition := replace(definition,'public.svc_board(p_kos uuid)','public.svc_board_linked(p_kos uuid, p_order uuid)');
  if strpos(definition,'public.svc_board_linked(')=0 then raise exception 'svc_board linked-order signature missing'; end if;
  execute replace(definition,predicate,'o.kos_id = p_kos and (o.id = p_order or o.status not in');
end $$;
revoke all on function public.svc_board_linked(uuid,uuid) from public,anon;
grant execute on function public.svc_board_linked(uuid,uuid) to authenticated;

-- Preserve the existing validation and return the exact reservation reference to its submitter.
do $$
declare definition text := pg_get_functiondef('public.public_resv_create(text,jsonb,text,integer)'::regprocedure);
        fragment text := $old$'number', r.number, 'kos_id', k.id,$old$;
begin
  if strpos(definition,fragment)=0 then raise exception 'public_resv_create result field missing'; end if;
  execute replace(definition,fragment,fragment || $new$ 'reservation_id', r.id,$new$);
end $$;
