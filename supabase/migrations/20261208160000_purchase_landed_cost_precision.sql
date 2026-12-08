-- Effective purchase-unit price may need more than two decimals so that the
-- existing order/receipt RPCs recover the exact allocated line amount after
-- multiplying by quantity. Line totals, cash/utang and HPP retain their
-- existing precision and existing values are not recalculated.
alter table public.purchase_lines
  alter column price type numeric(28,16);

-- Use a separate RPC so a frontend deployed before this migration cannot
-- silently post a rounded allocation through the older entry point.
create function public.purchase_draft_finish_allocated(
  p_kos uuid, p_id uuid, p_revision integer, p jsonb, p_expected_total numeric
) returns jsonb
language plpgsql security invoker set search_path = public
as $$
declare result jsonb;
begin
  if p->>'mode' is distinct from 'terima'
     or p_expected_total is null or p_expected_total <= 0
     or p_expected_total <> round(p_expected_total, 2) then
    raise exception 'Alokasi hanya untuk belanja langsung diterima dengan total yang valid.';
  end if;
  result := public.purchase_draft_finish(p_kos, p_id, p_revision, p);
  if (result->>'total')::numeric is distinct from p_expected_total then
    raise exception 'Total setelah alokasi tidak cocok. Belanja belum disimpan.';
  end if;
  return result;
end;
$$;
revoke execute on function public.purchase_draft_finish_allocated(uuid,uuid,integer,jsonb,numeric)
  from public, anon;
grant execute on function public.purchase_draft_finish_allocated(uuid,uuid,integer,jsonb,numeric)
  to authenticated;
