-- Master Admin foundation: reuse the existing platform-owner allowlist, admin RPCs and audit trail.
-- No new tables, customer-data writes, or changes to tenant roles.
create or replace function public.admin_platform_owner()
returns boolean language sql stable security definer set search_path = pg_catalog as $$
  select exists (
    select 1 from public.app_admins a
    join auth.users u on lower(u.email) = lower(a.email)
    where u.id = auth.uid()
  );
$$;
revoke execute on function public.admin_platform_owner() from public, anon, authenticated;

create or replace function public.admin_can(p_perm text)
returns boolean language sql stable security definer set search_path = pg_catalog as $$
  select coalesce(p_perm = any(public.role_perms(public.admin_role())), false)
     and (p_perm <> 'staff.manage' or public.admin_platform_owner())
     and not ((public.admin_mfa_state() ->> 'enrolled')::boolean and public.admin_mfa_state() ->> 'aal' <> 'aal2');
$$;

create or replace function public.admin_me()
returns jsonb language sql stable security definer set search_path = pg_catalog as $$
  select case when public.admin_role() is null then null else
    jsonb_build_object('role', public.admin_role(),
      'platform_owner', public.admin_platform_owner(),
      'perms', to_jsonb(case when public.admin_platform_owner() then public.role_perms(public.admin_role())
                           else array_remove(public.role_perms(public.admin_role()), 'staff.manage') end),
      'email', (select email from auth.users where id = auth.uid()),
      'mfa', public.admin_mfa_state(),
      'needs_code', (public.admin_mfa_state() ->> 'enrolled')::boolean and public.admin_mfa_state() ->> 'aal' <> 'aal2') end;
$$;

-- Allow audit inserts through authorized SECURITY DEFINER workflows, not directly from app sessions.
revoke insert, update, delete, truncate on table public.admin_log from public, anon, authenticated;

-- Support remains opt-in, time limited, read-only, and audited. Keep only operational counts.
create or replace function public.admin_assist(p_kos uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare k kos; v_until timestamptz; v_today date := (now() at time zone 'Asia/Jakarta')::date; r jsonb;
begin
  if not admin_can('customers.assist') then raise exception 'Tidak punya izin akses bantuan'; end if;
  select * into k from kos where id = p_kos;
  if k.id is null then raise exception 'Bisnis tidak ditemukan'; end if;
  select max(expires_at) into v_until from support_access where kos_id = p_kos and revoked_at is null and expires_at > now();
  if v_until is null then raise exception 'Pemilik belum memberi izin akses bantuan (Pusat bantuan › Izinkan tim PRASARA membantu)'; end if;
  if k.business_type = 'retail' then
    r := jsonb_build_object(
      'Barang aktif', (select count(*) from products where kos_id = k.id and active),
      'Barang tanpa harga modal', (select count(*) from products where kos_id = k.id and active and cost = 0),
      'Barang stok minus', (select count(*) from products where kos_id = k.id and stock < 0),
      'Barang tanpa harga jual', (select count(distinct product_id) from product_units u where u.kos_id = k.id and u.price_retail = 0),
      'Penjualan hari ini', (select count(*) from sales where kos_id = k.id and sale_date = v_today and status = 'selesai'),
      'Penjualan dibatalkan 30 hari', (select count(*) from sales where kos_id = k.id and status = 'batal' and sold_at > now() - interval '30 days'),
      'Pesanan belum diterima', (select count(*) from purchases where kos_id = k.id and status in ('dipesan', 'sebagian')),
      'Jumlah pelanggan kasbon', (select count(*) from contacts where kos_id = k.id and kind = 'pelanggan'),
      'Catatan terakhir', (select max(created_at) from stock_moves where kos_id = k.id));
  else
    r := jsonb_build_object(
      'Kamar', (select count(*) from rooms where kos_id = k.id),
      'Kamar tanpa harga', (select count(*) from rooms where kos_id = k.id and coalesce(rent, 0) = 0 and status <> 'tidak_disewakan'),
      'Penghuni aktif', (select count(*) from leases where kos_id = k.id and status = 'aktif'),
      'Penghuni aktif tanpa nomor WA', (select count(*) from leases l join occupants o on o.id = l.occupant_id where l.kos_id = k.id and l.status = 'aktif' and coalesce(o.phone, '') = ''),
      'Sewa aktif tanpa tagihan', (select count(*) from leases l where l.kos_id = k.id and l.status = 'aktif' and not exists (select 1 from invoices i where i.lease_id = l.id)),
      'Tagihan telat', (select count(*) from invoice_summary where kos_id = k.id and overdue),
      'Bukti transfer menunggu', (select count(*) from payments where kos_id = k.id and status = 'menunggu'),
      'Pembayaran 30 hari', (select count(*) from payments where kos_id = k.id and created_at > now() - interval '30 days'),
      'Catatan terakhir', (select max(created_at) from payments where kos_id = k.id));
  end if;
  insert into admin_log(actor_email, action, kos_id, kos_name) values (actor_email(), 'akses_bantuan', k.id, k.name);
  return jsonb_build_object('until', v_until, 'type', k.business_type, 'data', r);
end $$;

