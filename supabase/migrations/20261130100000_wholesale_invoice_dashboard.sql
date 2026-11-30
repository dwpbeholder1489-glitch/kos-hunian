-- Faktur memakai penjualan yang diterbitkan oleh surat jalan dan saldo piutang FIFO yang sama.
create function public.so_invoices(p_kos uuid,p_from date,p_to date,p_status text,p_query text,p_sort text,p_offset integer default 0)
returns jsonb language plpgsql stable security definer set search_path=public as $$
declare result jsonb;
begin
  perform so_guard(p_kos,'sell,finance');
  if p_from is null or p_to is null or p_from>p_to then raise exception 'Periode faktur tidak valid'; end if;
  with balances as materialized (select sale_id,open_amount from receivable_open(p_kos,null)),
  invoices as (
    select d.id,d.order_id,d.number as shipment,s.id as sale_id,s.number,s.sale_date,s.due_date,
      coalesce(c.name,'Pelanggan') as customer,s.total,coalesce(b.open_amount,0) as due
    from so_deliveries d join sales s on s.id=d.sale_id and s.kos_id=d.kos_id
    left join contacts c on c.id=s.contact_id and c.kos_id=d.kos_id
    left join balances b on b.sale_id=s.id
    where d.kos_id=p_kos and d.status<>'gagal' and s.status='selesai' and s.sale_date between p_from and p_to
      and (coalesce(trim(p_query),'')='' or strpos(lower(concat_ws(' ',s.number,d.number,c.name)),lower(left(trim(p_query),100)))>0
        or (regexp_replace(p_query,'[^0-9]','','g')<>'' and p_query ~* '^ *(rp *)?[0-9 .]+$'
          and strpos(trunc(s.total)::text,regexp_replace(p_query,'[^0-9]','','g'))>0))
  ), sorted as (
    select i.*,row_number() over(order by
      case when p_sort='old' then sale_date end asc,
      case when p_sort='value' then total end desc,
      case when p_sort='due' then due end desc,
      sale_date desc,number desc,id) as pos
    from invoices i where case p_status when 'paid' then due<=0.009 when 'open' then due>0.009 else true end
  )
  select jsonb_build_object(
    'summary',(select jsonb_build_object('count',count(*),'value',coalesce(sum(total),0),
      'open',count(*) filter(where due>0.009),'due',coalesce(sum(due),0),
      'paid',count(*) filter(where due<=0.009),'paid_value',coalesce(sum(total) filter(where due<=0.009),0)) from invoices),
    'total',(select count(*) from sorted),
    'rows',(select coalesce(jsonb_agg(to_jsonb(r) order by pos),'[]') from
      (select * from sorted order by pos limit 100 offset greatest(coalesce(p_offset,0),0)) r)
  ) into result;
  return result;
end $$;

create function public.so_invoice_detail(p_kos uuid,p_delivery uuid)
returns jsonb language plpgsql stable security definer set search_path=public as $$
declare d so_deliveries; s sales; balance numeric; finance boolean; result jsonb;
begin
  perform so_guard(p_kos,'sell,finance');
  select * into d from so_deliveries where kos_id=p_kos and id=p_delivery and status<>'gagal';
  if not found then return null; end if;
  select * into s from sales where kos_id=p_kos and id=d.sale_id and status='selesai';
  if not found then return null; end if;
  select open_amount into balance from receivable_open(p_kos,s.contact_id) where sale_id=s.id;
  finance := coalesce(member_in('finance',p_kos),false);
  select jsonb_build_object(
    'id',d.id,'order_id',d.order_id,'shipment',d.number,'sale_id',s.id,'number',s.number,'date',s.sale_date,
    'due_date',s.due_date,'subtotal',s.subtotal,'discount',s.discount,'total',s.total,'due',coalesce(balance,0),'can_pay',finance,
    'method',s.pay_method,'customer_id',s.contact_id,
    'customer',(select name from contacts where id=s.contact_id and kos_id=p_kos),
    'phone',(select phone from contacts where id=s.contact_id and kos_id=p_kos),
    'items',(select coalesce(jsonb_agg(jsonb_build_object('name',name,'qty',qty,'unit',unit,'price',price,'total',line_total) order by name,id),'[]')
      from sale_lines where sale_id=s.id and kos_id=p_kos),
    'returns',(select coalesce(sum(total),0) from sale_returns where sale_id=s.id and kos_id=p_kos),
    'payments',case when finance then (select coalesce(jsonb_agg(to_jsonb(p) order by date desc,id),'[]') from
      (select id,date,amount,account from debt_payments where kos_id=p_kos and contact_id=s.contact_id and kind='piutang' and status='selesai'
        order by date desc,created_at desc limit 30) p) end,
    'journals',case when finance then (select coalesce(jsonb_agg(jsonb_build_object('id',e.id,'number',e.number,'date',e.entry_date,'description',e.description,
      'lines',(select coalesce(jsonb_agg(jsonb_build_object('id',l.id,'name',a.name,'debit',l.debit,'credit',l.credit) order by l.id),'[]')
        from acct_lines l join acct_accounts a on a.id=l.account_id and a.kos_id=p_kos
        where l.kos_id=p_kos and l.entry_id=e.id)) order by e.entry_date desc,e.number),'[]')
      from acct_entries e where e.kos_id=p_kos and ((e.source_type='sale' and e.source_id=s.id) or
        (e.source_type='return' and exists(select 1 from sale_returns r where r.id=e.source_id and r.kos_id=p_kos and r.sale_id=s.id)))
    ) end
  ) into result;
  return result;
end $$;
revoke all on function public.so_invoices(uuid,date,date,text,text,text,integer),public.so_invoice_detail(uuid,uuid) from public,anon;
grant execute on function public.so_invoices(uuid,date,date,text,text,text,integer),public.so_invoice_detail(uuid,uuid) to authenticated;

-- Dokumen cetak memakai harga/kuantitas yang dibukukan bersama faktur.
do $$
declare definition text := pg_get_functiondef('public.so_document(uuid)'::regprocedure);
  anchor text := '''due_date'', s.due_date, ''status'', s.status) from sales s where s.id = dv.sale_id';
begin
  if strpos(definition,anchor)=0 then raise exception 'Titik pengisian dokumen faktur tidak ditemukan'; end if;
  execute replace(definition,anchor,$patch$'due_date', s.due_date, 'status', s.status, 'discount', s.discount,
    'lines', (select coalesce(jsonb_agg(jsonb_build_object('name', l.name, 'qty', l.qty, 'unit', l.unit, 'price', l.price, 'line_total', l.line_total) order by l.name,l.id),'[]')
      from sale_lines l where l.sale_id=s.id and l.kos_id=s.kos_id)) from sales s where s.id = dv.sale_id$patch$);
end $$;
