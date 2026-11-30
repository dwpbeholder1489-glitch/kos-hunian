-- Metadata has a separate allowlisted projection. It never reads the document detail.
create function public.link_banner_document(p_source text,p_key text)
returns jsonb language sql stable security definer set search_path=public as $$
  with target as (
    select l.kos_id,case l.kind
      when 'sale' then 'struk' when 'service' then 'lacak' when 'wholesale' then 'faktur' when 'shipment' then 'surat-jalan'
      when 'quote' then 'penawaran' when 'invoice' then 'tagihan' when 'project-invoice' then 'tagihan'
      when 'payment' then 'bayar' when 'booking' then 'booking' when 'reservation' then 'booking'
      when 'lease' then 'kontrak' when 'credit' then 'nota-kredit'
      when 'order' then case when o.status='penawaran' then 'penawaran' else 'lacak' end
      else 'lacak' end as context
    from transaction_links l
    left join so_orders o on l.kind='order' and o.id=l.transaction_id and o.kos_id=l.kos_id
    where p_source='t' and p_key ~ '^[a-f0-9]{64}$' and l.digest=sha256(convert_to(p_key,'UTF8'))
      and l.revoked_at is null and l.expires_at>now()
    union all
    select c.kos_id,'kontrak' from lease_contracts c
    where p_source='k' and length(p_key) between 40 and 112 and c.token=p_key
      and c.status in ('menunggu','aktif','ditolak','berakhir')
  )
  select (link_banner_snapshot(k.id,t.context,null,false) - array['tagline','title','description','custom','itemTitle','itemDescription'])
    || jsonb_build_object('context',t.context)
  from target t join kos k on k.id=t.kos_id and k.closed_at is null and k.suspended_at is null and k.setup_status='active'
$$;
revoke all on function public.link_banner_document(text,text) from public,anon,authenticated;
grant execute on function public.link_banner_document(text,text) to service_role;

-- Shared with existing fragment links. Only allowlisted fields leave the RPC.
create or replace function public.transaction_link_read(p_token text)
returns jsonb language sql stable security definer set search_path=public as $$
  select d.detail || jsonb_strip_nulls(jsonb_build_object(
    'business',k.name,'kind',l.kind,'business_logo',coalesce(nullif(k.profile->>'logo_path',''),cover.path),
    'logo_is_cover',nullif(k.profile->>'logo_path','') is null,
    'business_tagline',case when pg.enabled then pg.tagline end,
    'business_phone',coalesce(case when pg.enabled then nullif(pg.wa_phone,'') end,k.contact_phone),
    'business_color',b.color
  )) ||
  case when s.id is not null then jsonb_strip_nulls(jsonb_build_object(
    'kind',l.kind,'sold_at',s.sold_at,'subtotal',s.subtotal,'discount',s.discount,
    'portal_slug',live.slug,'lines',coalesce(items.lines,'[]'::jsonb)
  )) when service.id is not null then jsonb_strip_nulls(jsonb_build_object(
    'sold_at',service.received_at,'subtotal',service.subtotal,'discount',service.discount,
    'outstanding',greatest(service.total-svc_paid(service.id),0),
    'portal_slug',live.slug,'lines',coalesce(services.lines,'[]'::jsonb)
  )) else '{}'::jsonb end
  from transaction_links l
  join kos k on k.id=l.kos_id and k.suspended_at is null and k.closed_at is null
  cross join lateral _transaction_link_detail(l.kind,l.transaction_id) d
  left join link_banner_settings b on b.kos_id=k.id
  left join public_pages pg on pg.kos_id=k.id
  left join so_deliveries sh on l.kind='wholesale' and sh.id=l.transaction_id and sh.kos_id=l.kos_id
  left join sales s on s.kos_id=l.kos_id and s.id=case when l.kind='sale' then l.transaction_id else sh.sale_id end
  left join svc_orders service on l.kind='service' and service.id=l.transaction_id and service.kos_id=l.kos_id
  left join public_pages live on live.kos_id=l.kos_id and live.enabled and k.setup_status='active'
    and plan_has(k.id,'portal_bisnis') and module_on(k.id,'u_halaman') and module_on(k.id,'u_crm')
  left join lateral (
    select m.path from media_links x join media m on m.id=x.media_id and m.kos_id=x.kos_id
    where x.kos_id=k.id and x.entity in ('kos_cover','kos_gallery') and m.deleted_at is null and m.uploaded_at is not null
    order by (x.entity='kos_cover') desc,x.sort,x.created_at,x.id limit 1
  ) cover on true
  left join lateral (
    select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('name',sl.name,'qty',sl.qty,'unit',sl.unit,'price',sl.price,
      'total',sl.line_total,'photo',photo.path)) order by sl.id) as lines
    from sale_lines sl
    left join lateral (
      select coalesce(m.thumb_path,m.path) as path from media_links x join media m on m.id=x.media_id and m.kos_id=x.kos_id
      where x.kos_id=sl.kos_id and x.entity='product' and x.entity_id=sl.product_id
        and m.deleted_at is null and m.uploaded_at is not null
      order by x.sort,x.created_at,x.id limit 1
    ) photo on true
    where sl.sale_id=s.id and sl.kos_id=l.kos_id
  ) items on s.id is not null
  left join lateral (
    select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('name',sl.name,'qty',sl.qty,'unit',sl.unit,'price',sl.price,
      'total',sl.line_total,'photo',photo.path)) order by sl.id) as lines
    from svc_order_lines sl
    left join lateral (
      select coalesce(m.thumb_path,m.path) as path from media_links x join media m on m.id=x.media_id and m.kos_id=x.kos_id
      where x.kos_id=sl.kos_id and x.entity='service' and x.entity_id=sl.service_id
        and m.deleted_at is null and m.uploaded_at is not null
      order by x.sort,x.created_at,x.id limit 1
    ) photo on true
    where sl.order_id=service.id and sl.kos_id=l.kos_id
  ) services on service.id is not null
  where p_token ~ '^[a-f0-9]{64}$' and l.digest=sha256(convert_to(p_token,'UTF8')) and l.kos_id=d.business_id
    and l.expires_at>now() and l.revoked_at is null
$$;
