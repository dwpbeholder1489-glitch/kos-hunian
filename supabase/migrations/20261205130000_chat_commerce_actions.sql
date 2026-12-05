-- Commerce actions reuse the conversation ACL, product catalogue and SO/portal workflows.
create function public.cx_commerce_product(p_conv uuid, p_product uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare c customer_conversations; p products; b uuid;
begin
  select * into c from customer_conversations where id = p_conv;
  if c.id is null or c.channel not in ('toko','grosir') or not member_in(cx_area(c), c.kos_id) then
    raise exception 'Percakapan tidak ditemukan';
  end if;
  select * into p from products where id = p_product and kos_id = c.kos_id and active;
  if p.id is null then return null; end if;
  b := stock_loc(c.kos_id);
  return jsonb_build_object(
    'id', p.id, 'name', p.name, 'base_unit', p.base_unit, 'stock', portal_stock(p,b),
    'photo', (select coalesce(m.thumb_path,m.path) from media_links l join media m on m.id=l.media_id and m.kos_id=l.kos_id
      where l.kos_id=p.kos_id and l.entity='product' and l.entity_id=p.id
        and m.deleted_at is null and m.uploaded_at is not null order by l.sort,l.created_at,l.id limit 1),
    'units', (select coalesce(jsonb_agg(jsonb_build_object('name',u.name,'qty',u.qty,
      'price',(price_for(c.kos_id,c.contact_id,p.id,u.name)->>'price')::numeric) order by u.sort,u.name),'[]'::jsonb)
      from product_units u where u.product_id=p.id and u.kos_id=p.kos_id),
    'can_stock', member_in('stock',c.kos_id),
    'can_order', cx_chat_on(c.kos_id) and (cx_room_meta(c)->>'can_order')::boolean,
    'can_share', cx_chat_on(c.kos_id)
  );
end $$;
revoke all on function public.cx_commerce_product(uuid,uuid) from public, anon;
grant execute on function public.cx_commerce_product(uuid,uuid) to authenticated;

create function public.cx_quote_from_room(p_conv uuid,p_order uuid,p_message uuid,p_lines jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare c customer_conversations; old_message customer_messages; res jsonb; lines jsonb; o so_orders;
begin
  select * into c from customer_conversations where id=p_conv;
  if c.id is null or c.channel not in ('toko','grosir') or not member_in(cx_area(c),c.kos_id) then
    raise exception 'Percakapan tidak ditemukan';
  end if;
  perform so_guard(c.kos_id);
  if not cx_chat_on(c.kos_id) then raise exception 'Chat pelanggan sedang dimatikan'; end if;
  if c.contact_id is null then raise exception 'Penawaran memerlukan pelanggan yang tertaut'; end if;
  if p_order is null or p_message is null or jsonb_typeof(p_lines) is distinct from 'array' then raise exception 'Penawaran tidak valid'; end if;
  if jsonb_array_length(p_lines) not between 1 and 50 then raise exception 'Pilih 1 sampai 50 baris penawaran'; end if;

  perform pg_advisory_xact_lock(hashtext('cx:' || c.id::text));
  select * into old_message from customer_messages where id=p_message;
  if found then
    if old_message.conversation_id is distinct from c.id or old_message.kind <> 'penawaran'
      or old_message.payload->>'order_id' is distinct from p_order::text then raise exception 'Permintaan tidak valid'; end if;
    return jsonb_build_object('ok',true,'duplicate',true,'order_id',p_order);
  end if;
  if exists(select 1 from so_orders where id=p_order) then raise exception 'ID pesanan sudah dipakai'; end if;
  if exists (select 1 from jsonb_array_elements(p_lines) l
    where not exists (select 1 from products p join product_units u on u.product_id=p.id
      where p.kos_id=c.kos_id and p.active and p.id::text=l->>'product_id' and u.name=l->>'unit')) then
    raise exception 'Produk atau satuan tidak lagi tersedia';
  end if;
  select jsonb_agg(jsonb_build_object('product_id',l->>'product_id','unit',l->>'unit','qty',l->'qty') order by idx)
    into lines from jsonb_array_elements(p_lines) with ordinality t(l,idx);

  perform so_save(p_order,c.kos_id,jsonb_build_object('contact_id',c.contact_id,'lines',lines,'confirm',false));
  update so_orders set portal_kind='penawaran', portal_guest_hash=c.guest_hash
    where id=p_order and kos_id=c.kos_id returning * into o;
  if c.guest_hash is not null then perform portal_quote_publish(o.id, ''); end if;
  res := cx_post(c,'business',p_message,'penawaran','',
    jsonb_build_object('order_id',o.id,'type','so_order','number',o.number,'total',o.total,'items',jsonb_array_length(lines),'ready',true),null);
  if res ? 'error' then raise exception '%', res->>'error'; end if;
  return res || jsonb_build_object('order_id',o.id);
end $$;
revoke all on function public.cx_quote_from_room(uuid,uuid,uuid,jsonb) from public, anon;
grant execute on function public.cx_quote_from_room(uuid,uuid,uuid,jsonb) to authenticated;

-- Follow-up derives findings from live chat, existing orders, receivables and stock only.
create function public.followup_chat_commerce(p_kos uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  with room_refs as (
    select c.id as conv_id,c.updated_at,c.reference_id::text as order_key
    from customer_conversations c where c.kos_id=p_kos and c.channel in ('toko','grosir') and c.reference_type='so_order'
    union
    select c.id,c.updated_at,m.payload->>'order_id'
    from customer_messages m join customer_conversations c on c.id=m.conversation_id and c.kos_id=m.kos_id
    where m.kos_id=p_kos and c.channel in ('toko','grosir') and m.kind in ('pesanan','penawaran','pembayaran')
      and m.payload ? 'order_id'
  ), linked as (
    select distinct on (o.id) o.*, r.conv_id
    from so_orders o join room_refs r on r.order_key=o.id::text
    where o.kos_id=p_kos and module_on(p_kos,'u_penawaran')
    order by o.id,r.updated_at desc,r.conv_id
  ), needs as (
    select 'chat_belum_dibalas' as code, c.id::text || ':' || c.last_at::text as key, c.last_at as at,
      jsonb_build_object('id',c.id,'name',coalesce(nullif(c.customer_name,''),ct.name,'Pelanggan'),'at',c.last_at) as item
    from customer_conversations c left join contacts ct on ct.id=c.contact_id and ct.kos_id=c.kos_id
    where c.kos_id=p_kos and c.channel in ('toko','grosir') and c.status <> 'selesai'
      and c.last_sender='customer' and c.last_at is not null and cx_chat_on(p_kos)
    union all
    select 'chat_penawaran', o.id::text, o.created_at,
      jsonb_build_object('id',o.id,'number',o.number,'conversation_id',o.conv_id,'amount',o.total)
    from linked o where o.status='penawaran' and o.closed_at is null and o.portal_kind is distinct from 'pesanan'
      and o.source is distinct from 'portal'
    union all
    select 'chat_pesanan', o.id::text, o.created_at,
      jsonb_build_object('id',o.id,'number',o.number,'conversation_id',o.conv_id,'amount',o.total)
    from linked o where o.status='dikonfirmasi' and o.prepared_at is null and o.closed_at is null
    union all
    select 'chat_pembayaran', o.id::text, o.created_at,
      jsonb_build_object('id',o.id,'number',o.number,'conversation_id',o.conv_id,'amount',sum(r.open_amount))
    from linked o join so_deliveries d on d.order_id=o.id and d.kos_id=o.kos_id and d.status <> 'gagal'
    join receivable_open(p_kos) r on r.sale_id=d.sale_id and r.open_amount > 0.5
    where o.status <> 'batal' group by o.id,o.number,o.conv_id,o.created_at
    union all
    select 'chat_stok_kurang', o.id::text || ':' || p.id::text, o.created_at,
      jsonb_build_object('id',p.id,'order_id',o.id,'number',o.number,'conversation_id',o.conv_id,
        'name',p.name,'qty',need.qty,'available',avail.qty,'unit',p.base_unit)
    from linked o cross join lateral (
      select l.product_id,sum(greatest(l.qty-l.qty_sent,0)*l.unit_qty) as qty
      from so_lines l where l.order_id=o.id and l.kos_id=o.kos_id group by l.product_id
    ) need join products p on p.id=need.product_id and p.kos_id=o.kos_id
    cross join lateral (select coalesce(o.branch_id,branch_main_id(o.kos_id)) as id) b
    cross join lateral (select case when p.is_kit then kit_avail(p.id,b.id) else
      coalesce((select qty from stock_levels where product_id=p.id and branch_id=b.id),0)
      - stock_held_at(p.id,b.id) - stock_reserved_at(p.id,b.id,o.id) end as qty) avail
    where o.status in ('dikonfirmasi','sebagian') and need.qty > greatest(avail.qty,0)
  ), ranked as (
    select *, row_number() over (partition by code order by at,key) as rn from needs
  ), grouped as (
    select code, count(*) n, jsonb_agg(item order by rn) filter (where rn<=100) items,
      array_agg(key order by rn) keys from ranked group by code
  )
  select coalesce(jsonb_agg(x), '[]'::jsonb)
  from grouped g cross join lateral jsonb_array_elements(followup_item(g.code,
    case when g.code='chat_stok_kurang' then 'tinggi' else 'sedang' end,g.n,g.items,g.keys,null)) x;
$$;
revoke all on function public.followup_chat_commerce(uuid) from public, anon, authenticated;

do $$
declare area text := pg_get_functiondef('public.followup_area(text)'::regprocedure);
        scan text := pg_get_functiondef('public.followup_scan(uuid)'::regprocedure);
begin
  if strpos(area,'select case p_code')=0 or strpos(scan,'  return v_out;')=0 then
    raise exception 'Definisi Pusat Tindak Lanjut berubah';
  end if;
  execute replace(area,'select case p_code','select case p_code
    when ''chat_belum_dibalas'' then ''sell''
    when ''chat_penawaran'' then ''sell''
    when ''chat_pesanan'' then ''sell''
    when ''chat_pembayaran'' then ''finance''
    when ''chat_stok_kurang'' then ''stock''');
  execute replace(scan,'  return v_out;', '  return v_out || followup_chat_commerce(p_kos);');
end $$;
