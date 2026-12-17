-- TEST-ONLY candidate BI date-semantics patch, no production identifiers.
CREATE OR REPLACE FUNCTION public.reorder_guidance(p_kos uuid, p_cover integer DEFAULT 14)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_today date := (now() at time zone 'Asia/Jakarta')::date;
  v_cover int := greatest(1, least(coalesce(p_cover, 14), 60));
  v_branch uuid;
  v_main uuid;
  v_result jsonb;
begin
  if not member_in('stock', p_kos) or not module_on(p_kos, 'r_belanja') then
    raise exception 'Tidak punya akses ke Belanja';
  end if;
  if not exists (select 1 from kos where id = p_kos and business_type = 'retail') then
    raise exception 'Saran belanja ini tersedia untuk toko retail';
  end if;
  v_main := branch_main_id(p_kos);
  v_branch := stock_loc(p_kos);

  with demand as (
    select m.product_id, greatest(0, -sum(m.delta)) as qty
    from stock_moves m
    left join sales s on m.kind = 'jual' and s.id = m.ref_id and s.kos_id = m.kos_id
    where m.kos_id = p_kos and coalesce(m.branch_id, v_main) = v_branch
      and ((m.kind='jual' and m.delta<0 and s.status='selesai' and s.sale_date between v_today-29 and v_today)
        or (m.kind in ('retur_jual','pakai') and m.created_at >= (v_today-29)::timestamp at time zone 'Asia/Jakarta'
            and m.created_at < (v_today+1)::timestamp at time zone 'Asia/Jakarta'))
    group by m.product_id
  ), open_lines as (
    select l.product_id, b.id, b.number, b.expected_date, sum((l.qty-l.qty_received)*l.unit_qty) as qty
    from purchases b
    join purchase_lines l on l.purchase_id = b.id and l.kos_id = b.kos_id
    where b.kos_id = p_kos and coalesce(b.branch_id, v_main) = v_branch
      and b.status in ('dipesan','sebagian') and l.qty > l.qty_received
    group by l.product_id, b.id, b.number, b.expected_date
  ), scheduled as (
    select product_id, expected_date-v_today as day, sum(qty) qty
    from open_lines where expected_date >= v_today group by 1, 2
  ), inbound as (
    select product_id, sum(qty) as ordered,
      coalesce(sum(qty) filter (where expected_date >= v_today), 0) as scheduled_qty,
      coalesce(sum(qty) filter (where expected_date is null or expected_date < v_today), 0) as uncertain_qty,
      jsonb_agg(jsonb_build_object('id',id,'number',number,'date',expected_date,'qty',qty)
        order by expected_date nulls last, number) as orders
    from open_lines group by product_id
  ), basis as (
    select p.id, p.name, p.base_unit, p.cost, coalesce(l.qty, 0) as stock, p.min_stock, p.max_stock,
      stock_reserved_at(p.id, v_branch) as reserved, stock_held_at(p.id, v_branch) as held,
      coalesce(d.qty,0) as used, coalesce(d.qty,0)/30 as rate,
      coalesce(i.ordered,0) as ordered, coalesce(i.scheduled_qty,0) as scheduled_qty,
      coalesce(i.uncertain_qty,0) as uncertain_qty, coalesce(i.orders,'[]'::jsonb) as orders,
      coalesce(pref.contact_id,last.contact_id) as supplier_id, pref.contact_id is not null as preferred,
      coalesce(pref.lead_days,p.lead_days,3) as lead,
      case when pref.lead_days is not null then 'supplier' when p.lead_days is not null then 'barang' else 'default' end as lead_source,
      coalesce(pref.unit,last.unit,p.base_unit) as unit, coalesce(pref.unit_qty,last.unit_qty,1) as unit_qty,
      coalesce(pref.price, case when pref.contact_id is null then last.price end) as unit_price, pref.moq,
      actual.price as last_price, actual.unit as last_unit, actual.purchase_date as last_date
    from products p
    left join stock_levels l on l.product_id = p.id and l.branch_id = v_branch and l.kos_id = p_kos
    left join demand d on d.product_id = p.id
    left join inbound i on i.product_id = p.id
    left join lateral (
      select si.contact_id, si.unit, u.qty as unit_qty, si.price, si.lead_days, si.moq
      from supplier_items si join product_units u on u.product_id = si.product_id and u.name = si.unit
      join contacts c on c.id = si.contact_id and c.kos_id = p_kos and c.kind = 'supplier' and c.archived_at is null
      where si.kos_id = p_kos and si.product_id = p.id and si.preferred
      order by si.id limit 1
    ) pref on true
    left join lateral (
      select b.contact_id, l.unit, u.qty as unit_qty, case when l.unit_qty = u.qty then l.price end as price
      from purchase_lines l join purchases b on b.id = l.purchase_id and b.kos_id = p_kos
      join contacts c on c.id = b.contact_id and c.kos_id = p_kos and c.kind = 'supplier' and c.archived_at is null
      join product_units u on u.product_id = l.product_id and u.name = l.unit
      where l.product_id = p.id and l.qty_received > 0 and b.status in ('selesai','sebagian')
      order by (coalesce(b.branch_id, v_main) = v_branch) desc, b.purchase_date desc, b.created_at desc, l.id limit 1
    ) last on pref.contact_id is null
    left join lateral (
      select l.price, l.unit, b.purchase_date
      from purchase_lines l join purchases b on b.id = l.purchase_id and b.kos_id = p_kos
      where l.kos_id = p_kos and l.product_id = p.id and l.qty_received > 0 and b.status in ('selesai','sebagian')
      order by (coalesce(b.branch_id, v_main) = v_branch) desc, b.purchase_date desc, b.created_at desc, l.id
      limit 1
    ) actual on true
    where p.kos_id = p_kos and p.active and not p.is_kit and p.consign_contact_id is null
  ), relevant as (
    select *, stock - reserved - held as available
    from basis
    where (used > 0 or min_stock > 0 or reserved > 0 or stock < 0)
      and stock - reserved - held <= min_stock + rate * (lead + v_cover)
  ), projection as (
    select r.id, g.day, r.available - r.rate * g.day + sum(coalesce(s.qty,0)) over
      (partition by r.id order by g.day rows unbounded preceding) as balance
    from relevant r
    cross join lateral generate_series(0, r.lead + v_cover * 2) g(day)
    left join scheduled s on s.product_id = r.id and s.day = g.day
  ), first_events as (
    select r.id,
      min(p.day) filter (where p.balance < r.min_stock or (r.rate > 0 and p.balance = 0)) as first_gap,
      min(p.day) filter (where p.balance <= 0 and (r.rate > 0 or p.balance < 0)) as first_empty
    from relevant r
    join projection p on p.id = r.id and p.day <= r.lead + v_cover
    group by r.id
  ), dates as (
    select r.*, f.first_gap, f.first_empty, greatest(0, f.first_gap - r.lead - 2) as order_in
    from relevant r
    join first_events f on f.id = r.id
    where f.first_gap is not null
  ), requirements as (
    select d.id, greatest(0, max(d.min_stock - p.balance)) as need
    from dates d
    join projection p on p.id = d.id and p.day between d.order_in + d.lead and d.order_in + d.lead + v_cover
    group by d.id
  ), needs as (
    select d.*, n.need,
      case when d.max_stock is null then null else greatest(0,d.max_stock - greatest(d.stock,0) - d.ordered) end as capacity
    from dates d
    join requirements n on n.id = d.id
  ), sizing as (
    select *,
      case when capacity is null then null else floor(capacity / unit_qty) end as max_units,
      greatest(ceil(need / unit_qty), coalesce(ceil(moq),0)) as desired_units
    from needs
  ), decisions as (
    select *,
      case
        when uncertain_qty > 0 then 'check_eta'
        when need <= 0 then 'expedite'
        when max_units = 0 or (max_units is not null and max_units < coalesce(ceil(moq),0)) then 'check_limit'
        when coalesce(ceil(moq),0) > ceil(need / unit_qty)
          and coalesce(ceil(moq),0) * unit_qty - need > rate * 30 then 'check_moq'
        when order_in = 0 then 'order_now'
        else 'schedule'
      end as action
    from sizing
  )
  select jsonb_build_object(
    'location_id', v_branch,
    'location', (select name from branches where id = v_branch and kos_id = p_kos),
    'cover', v_cover, 'history_days', 30, 'safety_days', 2,
    'items', coalesce(jsonb_agg(jsonb_build_object(
      'product_id', r.id, 'name', r.name, 'base_unit', r.base_unit, 'stock', r.stock,
      'available', r.available, 'reserved', r.reserved, 'held', r.held, 'used', r.used,
      'min_stock', r.min_stock, 'max_stock', r.max_stock, 'per_day', round(r.rate,3),
      'lead_days', r.lead, 'lead_source', r.lead_source,
      'on_order', r.ordered, 'scheduled_qty', r.scheduled_qty, 'uncertain_qty', r.uncertain_qty, 'orders', r.orders,
      'shortage_date', v_today + r.first_gap, 'stockout_date', v_today + r.first_empty,
      'order_date', v_today + r.order_in, 'action', r.action, 'need', round(r.need,3),
      'unit', r.unit, 'unit_qty', r.unit_qty, 'max_units', r.max_units, 'moq', r.moq,
      'moq_applied', coalesce(ceil(r.moq) > ceil(r.need/r.unit_qty),false),
      'suggest', case when r.action in ('order_now','schedule') then least(r.desired_units, coalesce(r.max_units,r.desired_units)) end,
      'price', coalesce(r.unit_price, round(r.cost*r.unit_qty,2)), 'supplier_id', r.supplier_id,
      'last_price', r.last_price, 'last_unit', r.last_unit, 'last_date', r.last_date,
      'supplier', (select name from contacts where id = r.supplier_id and kos_id = p_kos), 'preferred', r.preferred
    ) order by (r.order_in > 0), r.order_in, r.first_gap, r.name, r.id), '[]'::jsonb)
  ) into v_result
  from decisions r;
  return v_result;
end $function$;

CREATE OR REPLACE FUNCTION public.retail_kpi(p_kos uuid, p_from date, p_to date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare r jsonb; v_days int; v_inv0 numeric; v_inv1 numeric; v_hpp numeric; v_omzet numeric; v_trx int;
begin
  if not member_in('finance', p_kos) then raise exception 'Tidak punya akses keuangan'; end if;
  if p_from is null or p_to is null or p_from > p_to then raise exception 'Periode tidak valid'; end if;
  v_days := p_to - p_from + 1;
  -- nilai persediaan menurut kartu stok (barang milik toko; titipan konsinyasi tidak dihitung)
  select coalesce(sum(m.value) filter (where (m.created_at at time zone 'Asia/Jakarta')::date < p_from), 0),
         coalesce(sum(m.value) filter (where (m.created_at at time zone 'Asia/Jakarta')::date <= p_to), 0)
    into v_inv0, v_inv1
  from stock_moves m join products p on p.id = m.product_id where m.kos_id = p_kos and p.consign_contact_id is null;
  with s as (select * from sales where kos_id = p_kos and status = 'selesai' and sale_date between p_from and p_to),
  rt as (select * from sale_returns where kos_id = p_kos and return_date between p_from and p_to),
  ln as (
    select l.product_id, l.line_total * case when s.subtotal > 0 then s.total / s.subtotal else 1 end - l.tax_amount as omzet, l.qty * l.unit_qty * l.cost as hpp
    from sale_lines l join s on s.id = l.sale_id
    union all select x.product_id, -x.amount, -x.qty * x.unit_qty * x.cost from sale_return_lines x join rt on rt.id = x.return_id),
  act as (select * from products where kos_id = p_kos and active and not is_kit)
  select jsonb_build_object(
    'from', p_from, 'to', p_to, 'hari', v_days,
    'trx', (select count(*) from s),
    'omzet', (select coalesce(sum(total - tax_amount), 0) from s) - (select coalesce(sum(total - tax_amount), 0) from rt),
    'hpp', (select coalesce(sum(cost_total), 0) from s) - (select coalesce(sum(cost_total), 0) from rt),
    'jenis_per_trx', (select round(avg(n), 1) from (select count(*) n from sale_lines l join s on s.id = l.sale_id group by l.sale_id) z),
    'retur', (select coalesce(sum(total), 0) from rt),
    'batal_n', (select count(*) from sales where kos_id = p_kos and status = 'batal' and sale_date between p_from and p_to),
    'batal', (select coalesce(sum(total), 0) from sales where kos_id = p_kos and status = 'batal' and sale_date between p_from and p_to),
    'stok_habis', (select count(*) from act where stock <= 0),
    'barang_aktif', (select count(*) from act),
    'sempat_habis', (select count(distinct m.product_id) from stock_moves m where m.kos_id = p_kos and m.kind = 'jual' and m.delta < 0 and coalesce(m.note,'') not like 'AUDIT B2:%' and m.stock_after <= 0
                       and (m.created_at at time zone 'Asia/Jakarta')::date between p_from and p_to),
    'susut', (select coalesce(-sum(value), 0) from stock_moves where kos_id = p_kos and kind in ('rusak', 'kedaluwarsa') and (created_at at time zone 'Asia/Jakarta')::date between p_from and p_to),
    'selisih_hitung', (select coalesce(-sum(value), 0) from stock_moves where kos_id = p_kos and kind in ('opname', 'koreksi') and (created_at at time zone 'Asia/Jakarta')::date between p_from and p_to),
    'persediaan_awal', v_inv0, 'persediaan_akhir', v_inv1,
    'kasir', (select coalesce(jsonb_agg(k order by k.omzet desc), '[]'::jsonb) from (
        select u.u as user_id,
               (select count(*) from s where created_by is not distinct from u.u) as trx,
               (select coalesce(sum(total - tax_amount), 0) from s where created_by is not distinct from u.u)
                 - (select coalesce(sum(total - tax_amount), 0) from rt where created_by is not distinct from u.u) as omzet,
               (select count(*) from rt where created_by is not distinct from u.u) as retur_n,
               (select coalesce(sum(total), 0) from rt where created_by is not distinct from u.u) as retur,
               (select count(*) from sales where kos_id = p_kos and status = 'batal' and sale_date between p_from and p_to and created_by is not distinct from u.u) as batal_n,
               (select coalesce(sum(total), 0) from sales where kos_id = p_kos and status = 'batal' and sale_date between p_from and p_to and created_by is not distinct from u.u) as batal,
               (select count(*) from cash_shifts c where c.kos_id = p_kos and c.user_id = u.u and c.closed_at is not null and abs(c.counted_cash - c.expected_cash) >= 1
                  and (c.opened_at at time zone 'Asia/Jakarta')::date between p_from and p_to) as shift_selisih_n,
               (select coalesce(sum(c.counted_cash - c.expected_cash), 0) from cash_shifts c where c.kos_id = p_kos and c.user_id = u.u and c.closed_at is not null
                  and (c.opened_at at time zone 'Asia/Jakarta')::date between p_from and p_to) as shift_selisih
        from (select created_by u from s union select created_by from rt union select created_by from sales where kos_id = p_kos and status = 'batal' and sale_date between p_from and p_to) u) k),
    'kategori', (select coalesce(jsonb_agg(c order by c.omzet desc), '[]'::jsonb) from (
        select coalesce(pc.name, 'Tanpa kategori') as name, pc.id, round(sum(ln.omzet), 2) as omzet, round(sum(ln.omzet) - sum(ln.hpp), 2) as laba
        from ln join products p on p.id = ln.product_id left join product_categories pc on pc.id = p.category_id
        group by pc.id, pc.name) c),
    'varian', (select coalesce(jsonb_agg(v order by v.omzet desc), '[]'::jsonb) from (
        select g.name, round(sum(ln.omzet), 2) as omzet,
               (select jsonb_agg(jsonb_build_object('label', z.label, 'omzet', z.omzet) order by z.omzet desc) from (
                  select p2.variant_label as label, round(sum(l2.omzet), 2) as omzet from ln l2 join products p2 on p2.id = l2.product_id
                  where p2.variant_group_id = g.id group by p2.variant_label) z) as rinci
        from ln join products p on p.id = ln.product_id join product_variant_groups g on g.id = p.variant_group_id
        group by g.id, g.name) v)
  ) into r;
  v_hpp := (r->>'hpp')::numeric; v_omzet := (r->>'omzet')::numeric; v_trx := (r->>'trx')::int;
  return r || jsonb_build_object(
    'rata_keranjang', case when v_trx > 0 then round(v_omzet / v_trx) end,
    'margin_pct', case when v_omzet > 0 then round(100 * (v_omzet - v_hpp) / v_omzet, 1) end,
    'perputaran', case when (v_inv0 + v_inv1) > 0 then round(v_hpp / ((v_inv0 + v_inv1) / 2), 2) end,
    'hari_persediaan', case when v_hpp > 0 and (v_inv0 + v_inv1) > 0 then round(((v_inv0 + v_inv1) / 2) / (v_hpp / v_days)) end,
    'susut_pct', case when v_omzet > 0 then round(100 * (r->>'susut')::numeric / v_omzet, 2) end,
    'stok_habis_pct', case when (r->>'barang_aktif')::int > 0 then round(100.0 * (r->>'stok_habis')::int / (r->>'barang_aktif')::int, 1) end);
end $function$;

CREATE OR REPLACE FUNCTION public.stock_health(p_kos uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if not member_in('stock,finance', p_kos) then raise exception 'Tidak punya akses ke stok'; end if;
  return (with mv as (
      select m.product_id,
             max(s.sale_date::timestamp at time zone 'Asia/Jakarta') filter (where m.kind='jual' and m.delta<0 and s.status='selesai') as last_sale,
             max(m.created_at) filter (where m.delta>0 and m.kind in ('beli','awal','titip','koreksi','opname') and coalesce(m.note,'') not like 'AUDIT B2:%') as last_in,
             min(m.created_at) filter (where m.delta>0 and coalesce(m.note,'') not like 'AUDIT B2:%') as first_in,
             coalesce(-sum(m.delta) filter (where m.kind='jual' and m.delta<0 and s.status='selesai' and s.sale_date between (now() at time zone 'Asia/Jakarta')::date-89 and (now() at time zone 'Asia/Jakarta')::date),0) as sold90,
             coalesce(-sum(m.delta) filter (where m.kind='jual' and m.delta<0 and s.status='selesai' and s.sale_date between (now() at time zone 'Asia/Jakarta')::date-29 and (now() at time zone 'Asia/Jakarta')::date),0) as sold30
      from stock_moves m left join sales s on m.kind='jual' and s.id=m.ref_id and s.kos_id=m.kos_id
      where m.kos_id=p_kos group by m.product_id
    ), bt as (select product_id, min(received_at) as oldest from stock_batches where kos_id = p_kos and qty > 0 group by 1),
    base as (
      select p.id, p.name, p.base_unit, p.stock, p.cost, p.min_stock, p.max_stock, p.consign_contact_id is not null as consign,
             mv.last_sale, coalesce(mv.sold30, 0) as sold30, coalesce(mv.sold90, 0) as sold90,
             floor(extract(epoch from now() - coalesce(bt.oldest, mv.last_in, mv.first_in, p.created_at)) / 86400)::int as age,
             case when coalesce(mv.sold90, 0) > 0 then round(p.stock / (mv.sold90 / 90.0)) end as cover
      from products p left join mv on mv.product_id = p.id left join bt on bt.product_id = p.id
      where p.kos_id = p_kos and p.active and not p.is_kit),
    cls as (
      select b.*, case
        when b.stock <= 0 then 'habis'
        when b.sold90 = 0 and b.age < 30 then 'baru'
        when b.sold90 = 0 and b.age >= 90 and (b.last_sale is null or b.last_sale < now() - interval '90 days') then 'mati'
        when b.sold90 = 0 then 'lambat'
        when b.cover > 90 then 'lambat'
        when b.sold30 > 0 and b.cover <= 30 then 'cepat'
        else 'normal' end as kelas,
        (b.max_stock is not null and b.stock > b.max_stock) as over_max
      from base b)
    select jsonb_build_object(
      'aturan', jsonb_build_object('cepat_hari', 30, 'lambat_hari', 90, 'mati_hari', 90, 'baru_hari', 30),
      'ringkas', (select jsonb_object_agg(k, v) from (select kelas as k, jsonb_build_object('n', count(*), 'nilai', round(sum(greatest(stock, 0) * cost), 0)) as v from cls group by kelas) s),
      'over_max', (select count(*) from cls where over_max),
      'rows', (select coalesce(jsonb_agg(jsonb_build_object('product_id', id, 'name', name, 'base_unit', base_unit, 'stock', stock, 'value', round(greatest(stock, 0) * cost, 0),
          'sold30', sold30, 'sold90', sold90, 'cover', cover, 'age', age, 'last_sale', last_sale, 'kelas', kelas, 'over_max', over_max, 'max_stock', max_stock, 'consign', consign)
          order by case kelas when 'mati' then 0 when 'lambat' then 1 when 'habis' then 2 when 'cepat' then 3 when 'baru' then 4 else 5 end, greatest(stock, 0) * cost desc), '[]'::jsonb) from cls)) );
end $function$;
