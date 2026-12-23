-- Satu sewa per kamar tetap menjadi sumber tagihan; relasi pendamping tidak membuat sewa/tagihan baru.
create table public.lease_companions (
  id uuid primary key default gen_random_uuid(),
  kos_id uuid not null references public.kos(id) on delete restrict,
  lease_id uuid not null references public.leases(id) on delete restrict,
  occupant_id uuid not null references public.occupants(id) on delete restrict,
  joined_on date not null,
  left_on date,
  ended_by_lease boolean not null default false,
  created_at timestamptz not null default now(),
  check (left_on is null or left_on >= joined_on)
);
create unique index lease_companions_one_active on public.lease_companions(occupant_id) where left_on is null;
create index lease_companions_kos on public.lease_companions(kos_id);
create index lease_companions_lease on public.lease_companions(lease_id);
alter table public.lease_companions enable row level security;
create policy lease_companions_read on public.lease_companions for select to authenticated using (public.member_can(kos_id, 'rent'));
revoke all on public.lease_companions from anon, authenticated;
grant select on public.lease_companions to authenticated;
create trigger zz_kos_open_guard before insert or update or delete on public.lease_companions for each row execute function public.kos_open_guard();

-- Enforce same-business, capacity, and no simultaneous primary/companion membership.
create function public.lease_companion_guard() returns trigger language plpgsql security definer set search_path=public as $$
declare l leases; cap integer; n integer;
begin
  select * into l from leases where id=new.lease_id for update;
  if l.id is null or l.kos_id<>new.kos_id or l.occupant_id=new.occupant_id then raise exception 'Sewa atau penghuni pendamping tidak valid'; end if;
  perform 1 from occupants where id=new.occupant_id and kos_id=new.kos_id for update;
  if not found then raise exception 'Penghuni tidak ditemukan'; end if;
  if new.joined_on<l.start_date then raise exception 'Tanggal masuk sebelum sewa'; end if;
  if new.left_on is null then
    if l.status<>'aktif' then raise exception 'Sewa sudah berakhir'; end if;
    if exists(select 1 from leases where occupant_id=new.occupant_id and status='aktif') then raise exception 'Penghuni sudah memiliki sewa aktif'; end if;
    select capacity into cap from rooms where id=l.room_id and kos_id=l.kos_id for update;
    select count(*) into n from lease_companions where lease_id=l.id and left_on is null and id<>new.id;
    if cap is not null and n+2>cap then raise exception 'Kapasitas kamar tidak mencukupi. Ubah kapasitas kamar terlebih dahulu.'; end if;
  end if;
  return new;
end $$;
create trigger lease_companion_validate before insert or update on public.lease_companions for each row execute function public.lease_companion_guard();

create function public.lease_primary_companion_guard() returns trigger language plpgsql security definer set search_path=public as $$
begin
  if new.status='aktif' then
    perform 1 from occupants where id=new.occupant_id and kos_id=new.kos_id for update;
    if exists(select 1 from lease_companions where occupant_id=new.occupant_id and left_on is null) then
      raise exception 'Penghuni masih menjadi pendamping di kamar lain. Catat keluar terlebih dahulu.';
    end if;
  end if;
  return new;
end $$;
create trigger lease_primary_companion_validate before insert or update of status,occupant_id on public.leases for each row execute function public.lease_primary_companion_guard();

create function public.lease_companion_close() returns trigger language plpgsql security definer set search_path=public as $$
begin
  if old.status='aktif' and new.status<>'aktif' then
    update lease_companions set left_on=greatest(joined_on,coalesce(new.end_date,(now() at time zone 'Asia/Jakarta')::date)),ended_by_lease=true
    where lease_id=new.id and left_on is null;
  end if;
  return new;
end $$;
create trigger lease_companion_close after update of status on public.leases for each row execute function public.lease_companion_close();

create function public.lease_companion_move() returns trigger language plpgsql security definer set search_path=public as $$
begin
  if new.prev_lease_id is not null and new.status='aktif' then
    insert into lease_companions(kos_id,lease_id,occupant_id,joined_on)
    select new.kos_id,new.id,c.occupant_id,greatest(new.start_date,c.joined_on)
    from lease_companions c join leases prior on prior.id=c.lease_id
    where prior.id=new.prev_lease_id and prior.kos_id=new.kos_id and prior.occupant_id=new.occupant_id
      and prior.status='selesai' and c.ended_by_lease;
  end if;
  return new;
end $$;
create trigger lease_companion_move after insert on public.leases for each row execute function public.lease_companion_move();

create function public.room_companion_capacity_guard() returns trigger language plpgsql security definer set search_path=public as $$
begin
  if new.capacity is not null and (new.capacity<1 or new.capacity < (select count(*)+1 from lease_companions c join leases l on l.id=c.lease_id where l.room_id=new.id and l.status='aktif' and c.left_on is null)) then
    raise exception 'Kapasitas tidak boleh kurang dari jumlah penghuni aktif';
  end if;
  return new;
end $$;
create trigger room_companion_capacity_validate before update of capacity on public.rooms for each row execute function public.room_companion_capacity_guard();

create function public.lease_companion_add(p_lease uuid,p_occupant uuid,p_name text,p_phone text,p_joined date) returns uuid
language plpgsql security definer set search_path=public as $$
declare l leases; oid uuid; cid uuid; dt date; v_today date := (now() at time zone 'Asia/Jakarta')::date;
begin
  select * into l from leases where id=p_lease for update;
  if l.id is null or auth.uid() is null or not member_in('rent',l.kos_id) then raise exception 'Sewa tidak ditemukan'; end if;
  if l.status<>'aktif' then raise exception 'Sewa sudah berakhir'; end if;
  dt:=coalesce(p_joined,greatest(l.start_date,v_today));
  if dt<l.start_date or dt>greatest(l.start_date,v_today) then raise exception 'Tanggal masuk tidak valid'; end if;
  if p_occupant is null then raise exception 'Identitas penghuni wajib diisi'; end if;
  if p_name is not null then
    if length(trim(p_name))<1 or length(trim(p_name))>150 then raise exception 'Nama penghuni tidak valid'; end if;
    insert into occupants(id,kos_id,name,phone) values(p_occupant,l.kos_id,trim(p_name),nullif(trim(p_phone),''))
    on conflict (id) do nothing;
  end if;
  select id into oid from occupants where id=p_occupant and kos_id=l.kos_id for update;
  if oid is null then raise exception 'Penghuni tidak ditemukan'; end if;
  select id into cid from lease_companions where lease_id=l.id and occupant_id=oid and left_on is null;
  if cid is not null then return cid; end if;
  insert into lease_companions(kos_id,lease_id,occupant_id,joined_on) values(l.kos_id,l.id,oid,dt) returning id into cid;
  return cid;
end $$;
create function public.lease_companion_leave(p_id uuid,p_left date) returns void language plpgsql security definer set search_path=public as $$
declare c lease_companions; l leases; dt date := coalesce(p_left,(now() at time zone 'Asia/Jakarta')::date);
begin
  select * into c from lease_companions where id=p_id;
  if c.id is null or auth.uid() is null or not member_in('rent',c.kos_id) then raise exception 'Penghuni tidak ditemukan'; end if;
  select * into l from leases where id=c.lease_id for update;
  select * into c from lease_companions where id=p_id for update;
  if c.left_on is not null then return; end if;
  if l.status<>'aktif' or dt<c.joined_on or dt>(now() at time zone 'Asia/Jakarta')::date then raise exception 'Tanggal keluar tidak valid'; end if;
  update lease_companions set left_on=dt,ended_by_lease=false where id=c.id;
end $$;
revoke execute on function public.lease_companion_guard(),public.lease_primary_companion_guard(),public.lease_companion_close(),public.lease_companion_move(),public.room_companion_capacity_guard() from public,anon,authenticated;
revoke execute on function public.lease_companion_add(uuid,uuid,text,text,date),public.lease_companion_leave(uuid,date) from public,anon;
grant execute on function public.lease_companion_add(uuid,uuid,text,text,date),public.lease_companion_leave(uuid,date) to authenticated;

-- Split tagihan: nominal per orang disimpan sebagai pembagian, bukan tagihan/pendapatan kedua.
create table public.invoice_shares (
  id uuid primary key default gen_random_uuid(),
  kos_id uuid not null references public.kos(id) on delete restrict,
  invoice_id uuid not null references public.invoices(id) on delete cascade,
  occupant_id uuid not null references public.occupants(id) on delete restrict,
  amount numeric not null check(amount>=0),
  unique(invoice_id,occupant_id)
);
create index invoice_shares_kos on public.invoice_shares(kos_id);
alter table public.invoice_shares enable row level security;
create policy invoice_shares_read on public.invoice_shares for select to authenticated using (public.member_can(kos_id,'rent'));
revoke all on public.invoice_shares from anon,authenticated;
grant select on public.invoice_shares to authenticated;
create trigger zz_kos_open_guard before insert or update or delete on public.invoice_shares for each row execute function public.kos_open_guard();
alter table public.payments add column payer_occupant_id uuid references public.occupants(id) on delete restrict;

-- A companion overlaps the billed period (or is already explicitly allocated to this invoice).
create function public.invoice_share_person(p_invoice uuid,p_occupant uuid) returns boolean language sql stable security definer set search_path=public as $$
 select exists(select 1 from invoices i join occupants o on o.id=p_occupant and o.kos_id=i.kos_id where i.id=p_invoice and
 (i.occupant_id=o.id or exists(select 1 from lease_companions c where c.lease_id=i.lease_id and c.kos_id=i.kos_id and c.occupant_id=o.id
  and c.joined_on<=coalesce(i.period_end,i.due_date) and (c.left_on is null or c.left_on>=coalesce(i.period_start,i.due_date)))
 or exists(select 1 from invoice_shares s where s.invoice_id=i.id and s.occupant_id=o.id)
 or exists(select 1 from payments p where p.invoice_id=i.id and p.payer_occupant_id=o.id)));
$$;
revoke execute on function public.invoice_share_person(uuid,uuid) from public,anon,authenticated;

create function public.invoice_share_set(p_invoice uuid,p_shares jsonb) returns void language plpgsql security definer set search_path=public as $$
declare i invoices; n integer; total numeric; unique_n integer; row jsonb; oid uuid; a numeric;
begin
  select * into i from invoices where id=p_invoice for update;
  if i.id is null or auth.uid() is null or not member_in('rent',i.kos_id) then raise exception 'Tagihan tidak ditemukan'; end if;
  if i.status='batal' or i.kind<>'sewa' then raise exception 'Pembagian hanya untuk tagihan sewa yang berlaku'; end if;
  if jsonb_typeof(p_shares) is distinct from 'array' then raise exception 'Pembagian tidak valid'; end if;
  n:=jsonb_array_length(p_shares);
  if n<2 or n>50 then raise exception 'Pilih minimal dua penghuni'; end if;
  select count(distinct (x->>'occupant_id')::uuid),sum((x->>'amount')::numeric) into unique_n,total from jsonb_array_elements(p_shares) x;
  if unique_n<>n or total is distinct from i.amount then raise exception 'Total pembagian harus sama dengan nominal tagihan'; end if;
  for row in select * from jsonb_array_elements(p_shares) loop
    oid:=(row->>'occupant_id')::uuid; a:=(row->>'amount')::numeric;
    if oid is null or a is null or a<0 or a<>round(a) or not invoice_share_person(i.id,oid) then raise exception 'Penghuni atau nominal pembagian tidak valid'; end if;
  end loop;
  if not exists(select 1 from jsonb_array_elements(p_shares) x where (x->>'occupant_id')::uuid=i.occupant_id) then raise exception 'Sertakan penghuni utama'; end if;
  -- Do not erase the attribution of someone who has already paid.
  if exists(select 1 from payments p where p.invoice_id=i.id and p.status in ('menunggu','terverifikasi') and p.payer_occupant_id is not null
     and not exists(select 1 from jsonb_array_elements(p_shares) x where (x->>'occupant_id')::uuid=p.payer_occupant_id)) then raise exception 'Sertakan penghuni yang sudah membayar'; end if;
  delete from invoice_shares where invoice_id=i.id;
  insert into invoice_shares(kos_id,invoice_id,occupant_id,amount)
  select i.kos_id,i.id,(x->>'occupant_id')::uuid,(x->>'amount')::numeric from jsonb_array_elements(p_shares) x;
end $$;
revoke execute on function public.invoice_share_set(uuid,jsonb) from public,anon;
grant execute on function public.invoice_share_set(uuid,jsonb) to authenticated;

create function public.payment_payer_guard() returns trigger language plpgsql security definer set search_path=public as $$
declare i invoices;
begin
  if tg_op='UPDATE' and new.payer_occupant_id is distinct from old.payer_occupant_id then
    raise exception 'Pembayar pada pembayaran tercatat tidak dapat diubah. Batalkan pembayaran jika perlu koreksi.';
  end if;
  if new.payer_occupant_id is not null then
    select * into i from invoices where id=new.invoice_id;
    if i.id is null or i.kos_id<>new.kos_id or not invoice_share_person(i.id,new.payer_occupant_id) then
      raise exception 'Pembayar bukan penghuni pada tagihan ini';
    end if;
  end if;
  return new;
end $$;
create trigger payment_payer_validate before insert or update of payer_occupant_id,invoice_id,kos_id on public.payments for each row execute function public.payment_payer_guard();
revoke execute on function public.payment_payer_guard() from public,anon,authenticated;

-- Changes to posted invoice amounts must not silently leave an inconsistent allocation.
create function public.invoice_share_amount_guard() returns trigger language plpgsql security definer set search_path=public as $$
begin
  if new.amount is distinct from old.amount and exists(select 1 from invoice_shares where invoice_id=new.id) then
    raise exception 'Tagihan ini dibagi antar penghuni; sesuaikan pembagian sebelum mengubah nominal.';
  end if;
  return new;
end $$;
create trigger invoice_share_amount_validate before update of amount on public.invoices for each row execute function public.invoice_share_amount_guard();
revoke execute on function public.invoice_share_amount_guard() from public,anon,authenticated;

create function public.invoice_share_clear(p_invoice uuid) returns void language plpgsql security definer set search_path=public as $$
declare i invoices;
begin
  select * into i from invoices where id=p_invoice for update;
  if i.id is null or auth.uid() is null or not member_in('rent',i.kos_id) then raise exception 'Tagihan tidak ditemukan'; end if;
  delete from invoice_shares where invoice_id=i.id;
end $$;
revoke execute on function public.invoice_share_clear(uuid) from public,anon;
grant execute on function public.invoice_share_clear(uuid) to authenticated;
