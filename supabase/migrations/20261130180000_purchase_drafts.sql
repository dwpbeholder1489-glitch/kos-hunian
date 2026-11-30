create table public.purchase_drafts (
  id uuid primary key,
  kos_id uuid not null references public.kos(id) on delete cascade,
  branch_id uuid references public.branches(id) on delete set null,
  number bigint generated always as identity,
  snapshot jsonb not null,
  revision integer not null default 1,
  updated_at timestamptz not null default now(),
  closed_at timestamptz,
  purchase_id uuid references public.purchases(id) on delete set null
);
create index purchase_drafts_open on public.purchase_drafts(kos_id,updated_at desc,id) where closed_at is null;
alter table public.purchase_drafts enable row level security;
revoke all on public.purchase_drafts from public,anon,authenticated;
grant select on public.purchase_drafts to authenticated;
create policy purchase_drafts_read on public.purchase_drafts for select to authenticated
using (closed_at is null and member_can(kos_id,'stock') and module_on(kos_id,'r_belanja'));
create trigger zz_kos_open_guard before insert or update or delete on public.purchase_drafts
for each row execute function public.kos_open_guard();

create function public.purchase_draft_guard(p_kos uuid) returns void
language plpgsql stable security definer set search_path=public as $$
begin
  if not coalesce(member_in('stock',p_kos) and module_on(p_kos,'r_belanja'),false) then
    raise exception 'Akses pembelian ditolak';
  end if;
end $$;
revoke all on function public.purchase_draft_guard(uuid) from public,anon,authenticated;

create function public.purchase_draft_save(p_kos uuid,p_id uuid,p_revision integer,p_snapshot jsonb) returns jsonb
language plpgsql security definer set search_path=public as $$
declare d purchase_drafts;
begin
  perform purchase_draft_guard(p_kos);
  if p_id is null or p_revision is null or octet_length(p_snapshot::text)>100000 or
     jsonb_typeof(p_snapshot) is distinct from 'object' or jsonb_typeof(p_snapshot#>'{resume,lines}') is distinct from 'array' then
    raise exception 'Isi draf tidak valid';
  end if;
  if jsonb_array_length(p_snapshot#>'{resume,lines}')>100 then raise exception 'Maksimal 100 baris per draf'; end if;
  if (p_snapshot ? 'exportLines' and jsonb_typeof(p_snapshot->'exportLines') is distinct from 'array') or
     exists(select 1 from jsonb_array_elements(p_snapshot#>'{resume,lines}') l where jsonb_typeof(l) is distinct from 'object') then
    raise exception 'Isi baris draf tidak valid';
  end if;
  if p_snapshot ? 'exportLines' and (
     jsonb_array_length(p_snapshot->'exportLines')>100 or
     exists(select 1 from jsonb_array_elements(p_snapshot->'exportLines') l where jsonb_typeof(l) is distinct from 'object')) then
    raise exception 'Daftar ekspor tidak valid';
  end if;
  if p_revision=0 then
    insert into purchase_drafts(id,kos_id,branch_id,snapshot)
    values (p_id,p_kos,stock_loc(p_kos),p_snapshot) on conflict(id) do nothing;
  end if;
  select * into d from purchase_drafts where id=p_id and kos_id=p_kos for update;
  if not found or d.closed_at is not null then raise exception 'Draf sudah dihapus atau diproses'; end if;
  if d.snapshot=p_snapshot and d.revision in (p_revision,p_revision+1) then
    return jsonb_build_object('revision',d.revision,'number',d.number);
  end if;
  if d.revision<>p_revision then raise exception 'Draf diubah di tempat lain. Buka kembali versi terbaru'; end if;
  update purchase_drafts set snapshot=p_snapshot,revision=revision+1,updated_at=clock_timestamp()
  where id=p_id returning * into d;
  return jsonb_build_object('revision',d.revision,'number',d.number);
end $$;

create function public.purchase_draft_delete(p_kos uuid,p_id uuid,p_revision integer) returns void
language plpgsql security definer set search_path=public as $$
begin
  perform purchase_draft_guard(p_kos);
  update purchase_drafts set closed_at=now(),snapshot='{}' where kos_id=p_kos and id=p_id
    and closed_at is null and revision=p_revision;
  if not found then raise exception 'Draf sudah berubah atau diproses'; end if;
end $$;

create function public.purchase_draft_finish(p_kos uuid,p_id uuid,p_revision integer,p jsonb) returns jsonb
language plpgsql security definer set search_path=public as $$
declare d purchase_drafts; result jsonb; r uuid; b purchases;
  supplier uuid := nullif(p->>'contact','')::uuid;
  due date := nullif(p->>'due','')::date;
  expected date := nullif(p->>'expected','')::date;
  day date := nullif(p->>'date','')::date;
begin
  perform purchase_draft_guard(p_kos);
  select * into d from purchase_drafts where id=p_id and kos_id=p_kos for update;
  if not found then raise exception 'Draf tidak ditemukan'; end if;
  if d.purchase_id is not null then
    select * into b from purchases where id=d.purchase_id and kos_id=p_kos;
    return jsonb_build_object('id',b.id,'number',b.number,'total',b.total,'duplicate',true);
  end if;
  if d.closed_at is not null or d.revision is distinct from p_revision then raise exception 'Draf sudah berubah. Buka kembali versi terbaru'; end if;
  if d.branch_id is distinct from stock_loc(p_kos) then raise exception 'Beralih ke lokasi kerja draf sebelum memproses pembelian'; end if;
  if p->>'mode' is null or p->>'mode' not in ('pesan','terima') then raise exception 'Jenis pembelian tidak valid'; end if;
  r := nullif(d.snapshot->>'request','')::uuid;
  if r is not null and not exists(select 1 from purchase_requests where kos_id=p_kos and id=r) then raise exception 'Permintaan tidak ditemukan'; end if;
  if supplier is null and nullif(trim(p->>'newSupplier'),'') is not null then
    supplier := contact_save(p_kos,null,'supplier',trim(p->>'newSupplier'),null);
  end if;
  if r is not null then
    result := preq_to_order(r,p_id,supplier,p->'lines',p->>'method',due,expected,p->>'note');
  elsif p->>'mode'='pesan' then
    result := purchase_order_create(p_id,p_kos,day,supplier,p->'lines',p->>'method',due,p->>'note',expected);
  else
    result := purchase_create(p_id,p_kos,day,supplier,p->'lines',p->>'method',due,p->>'note');
  end if;
  update purchase_drafts set closed_at=now(),purchase_id=p_id,snapshot='{}' where id=p_id;
  return result;
end $$;
revoke all on function public.purchase_draft_save(uuid,uuid,integer,jsonb), public.purchase_draft_delete(uuid,uuid,integer),
  public.purchase_draft_finish(uuid,uuid,integer,jsonb) from public,anon,authenticated;
grant execute on function public.purchase_draft_save(uuid,uuid,integer,jsonb), public.purchase_draft_delete(uuid,uuid,integer),
  public.purchase_draft_finish(uuid,uuid,integer,jsonb) to authenticated;
