-- Extend the existing transaction token response for retail receipts.
create or replace function public.transaction_link_read(p_token text)
returns jsonb language sql stable security definer set search_path=public as $$
  select d.detail || jsonb_build_object('business',k.name) ||
    case when s.id is not null then jsonb_strip_nulls(jsonb_build_object(
      'kind','sale','sold_at',s.sold_at,'subtotal',s.subtotal,'discount',s.discount,
      'portal_slug',pg.slug
    )) else '{}'::jsonb end
  from transaction_links l
  join kos k on k.id=l.kos_id and k.suspended_at is null and k.closed_at is null
  cross join lateral _transaction_link_detail(l.kind,l.transaction_id) d
  left join sales s on l.kind='sale' and s.id=l.transaction_id and s.kos_id=l.kos_id
  left join public_pages pg on s.id is not null and pg.kos_id=l.kos_id and pg.enabled
    and k.setup_status='active' and plan_has(k.id,'portal_bisnis')
    and module_on(k.id,'u_halaman') and module_on(k.id,'u_crm')
  where p_token ~ '^[a-f0-9]{64}$' and l.digest=sha256(convert_to(p_token,'UTF8')) and l.kos_id=d.business_id
    and l.expires_at>now() and l.revoked_at is null
$$;
