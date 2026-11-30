-- Saran Belanja v2 (permintaan pemilik 30 Nov 2026): laju jual bersih per hari dari penjualan SELESAI − retur, dalam satuan
-- dasar (stock_moves sudah dikonversi dari dus/renteng/pak), dengan hari stok kosong sepanjang hari dikeluarkan dari pembagi;
-- plus anggaran belanja dari Kas/Bank jurnal (sama dengan Manajemen Dana) dikurangi kewajiban segera jatuh tempo (fund_obligations).
-- TANPA tabel baru dan TANPA menulis stok/kas: semua fungsi di sini hanya membaca (buy_budget hanya menyinkronkan jurnal seperti
-- fund_overview). Rumus proyeksi, jumlah beli, alokasi anggaran, dan opsi keranjang HANYA di lib/buyPlan.mjs.

-- Baris harian per produk di lokasi kerja. Saldo awal hari = saldo lokasi sekarang − Σ mutasi sejak awal hari itu (zona Jakarta).
-- Hari kosong = saldo awal ≤ 0, saldo akhir ≤ 0, dan tidak ada penjualan hari itu.
create or replace function public.buy_plan_daily(p_kos uuid, p_branch uuid, p_main uuid, p_from date, p_to date, p_product uuid default null)
returns table(product_id uuid, day date, sold numeric, returned numeric, opening numeric, closing numeric, empty boolean, tracked boolean)
language sql stable security definer set search_path = public as $$
  with prods as (
    select p.id, least((p.created_at at time zone 'Asia/Jakarta')::date,
      coalesce((select min((m.created_at at time zone 'Asia/Jakarta')::date) from stock_moves m where m.product_id = p.id), p_to + 1)) as born,
      coalesce((select l.qty from stock_levels l where l.product_id = p.id and l.branch_id = p_branch), 0) as level_now
    from products p
    where p.kos_id = p_kos and p.active and not p.is_kit and p.consign_contact_id is null and (p_product is null or p.id = p_product)
  ), grid as (
    select pr.id, g::date as day, pr.born, pr.level_now from prods pr cross join generate_series(p_from, p_to, interval '1 day') g
  ), moved as (
    select m.product_id, (m.created_at at time zone 'Asia/Jakarta')::date as day, sum(m.delta) as delta
    from stock_moves m join prods pr on pr.id = m.product_id
    where m.kos_id = p_kos and coalesce(m.branch_id, p_main) = p_branch and m.created_at >= (p_from::timestamp at time zone 'Asia/Jakarta')
    group by 1, 2
  ), later as (
    select product_id, sum(delta) as delta from moved where day > p_to group by 1
  ), sold as (
    select m.product_id, s.sale_date as day, sum(-m.delta) as qty
    from sales s join stock_moves m on m.ref_id = s.id and m.kos_id = p_kos and m.kind = 'jual' and m.delta < 0
    join prods pr on pr.id = m.product_id
    where s.kos_id = p_kos and s.status = 'selesai' and s.sale_date between p_from and p_to and coalesce(m.branch_id, p_main) = p_branch
    group by 1, 2
  ), ret as (
    select m.product_id, (m.created_at at time zone 'Asia/Jakarta')::date as day, sum(m.delta) as qty
    from stock_moves m join prods pr on pr.id = m.product_id
    join sale_returns r on r.id = m.ref_id join sales s on s.id = r.sale_id and s.status = 'selesai'
    where m.kos_id = p_kos and m.kind = 'retur_jual' and m.delta > 0 and coalesce(m.branch_id, p_main) = p_branch
      and m.created_at >= (p_from::timestamp at time zone 'Asia/Jakarta') and m.created_at < ((p_to + 1)::timestamp at time zone 'Asia/Jakarta')
    group by 1, 2
  ), rows as (
    select g.id, g.day, g.born, coalesce(s.qty, 0) as sold, coalesce(r.qty, 0) as returned,
      g.level_now - coalesce(lt.delta, 0) - coalesce(sum(coalesce(mv.delta, 0)) over (partition by g.id order by g.day desc rows between unbounded preceding and current row), 0) as opening,
      coalesce(mv.delta, 0) as delta
    from grid g left join moved mv on mv.product_id = g.id and mv.day = g.day
    left join later lt on lt.product_id = g.id
    left join sold s on s.product_id = g.id and s.day = g.day
    left join ret r on r.product_id = g.id and r.day = g.day
  )
  select id, day, round(sold, 3), round(returned, 3), round(opening, 3), round(opening + delta, 3),
    day >= born and opening <= 0 and opening + delta <= 0 and sold = 0, day >= born
  from rows;
$$;
revoke execute on function public.buy_plan_daily(uuid, uuid, uuid, date, date, uuid) from public, anon, authenticated;

-- Data Saran Belanja: baris stock_suggestion_data (stok tersedia, pemasok, satuan & harga, waktu kirim, pesanan berjalan)
-- + laju jual bersih p_days hari penuh (14/28/56/90; bawaan 28). p_product = rincian satu produk (+ seri harian & transaksi sumber).
create or replace function public.buy_plan_data(p_kos uuid, p_days int default 28, p_product uuid default null)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_branch uuid := stock_suggestion_branch(p_kos); v_main uuid := branch_main_id(p_kos);
  v_today date := (now() at time zone 'Asia/Jakarta')::date; v_days int; v_base jsonb; v_from date; v_to date; v_stats jsonb; v_daily jsonb;
begin
  v_days := case when p_days in (14, 28, 56, 90) then p_days else 28 end;
  v_from := v_today - v_days; v_to := v_today - 1;
  v_base := stock_suggestion_data(p_kos, 30, p_product);
  select coalesce(jsonb_object_agg(x.product_id, jsonb_build_object(
      'window_days', x.tracked, 'empty_days', x.empty, 'exposure_days', x.tracked - x.empty,
      'sold_gross', x.sold, 'returned', x.returned, 'sold_net', x.sold - x.returned, 'sold_days', x.sold_days,
      'first_day', x.first_day)), '{}'::jsonb)
  into v_stats
  from (select d.product_id, count(*) filter (where d.tracked) as tracked, count(*) filter (where d.empty) as empty,
          coalesce(sum(d.sold), 0) as sold, coalesce(sum(d.returned), 0) as returned, count(*) filter (where d.sold > 0) as sold_days,
          min(d.day) filter (where d.tracked) as first_day
        from buy_plan_daily(p_kos, v_branch, v_main, v_from, v_to, p_product) d group by d.product_id) x;
  if p_product is not null then
    select coalesce(jsonb_agg(jsonb_build_object('day', d.day, 'sold', d.sold, 'returned', d.returned, 'closing', d.closing,
        'empty', d.empty, 'tracked', d.tracked) order by d.day), '[]'::jsonb)
    into v_daily from buy_plan_daily(p_kos, v_branch, v_main, v_from, v_to, p_product) d;
  end if;
  return v_base || jsonb_build_object('days', v_days, 'from', v_from, 'to', v_to,
    'rows', (select coalesce(jsonb_agg(r || jsonb_build_object('demand28', coalesce(v_stats -> (r->>'id'), '{}'::jsonb)) order by r->>'name', r->>'id'), '[]'::jsonb)
             from jsonb_array_elements(v_base->'rows') r),
    'daily', v_daily,
    'finance', member_in('finance', p_kos));
end $$;

-- Anggaran belanja: saldo Kas dan Bank dari jurnal (= Manajemen Dana/Analisis), kewajiban jatuh tempo ≤ p_days hari
-- (utang pemasok terbuka termasuk yang lewat tempo/tanpa tempo, cicilan pinjaman, utang pajak — fund_obligations),
-- kas minimum dari Manajemen Dana (bila diisi pemilik) dan pos dana terproteksi sebagai informasi. Tanpa izin Keuangan → allowed false.
create or replace function public.buy_budget(p_kos uuid, p_days int default 14)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_today date := (now() at time zone 'Asia/Jakarta')::date; v_days int; v_kas numeric; v_bank numeric; v_obl jsonb; v_min numeric; v_prot numeric;
begin
  perform stock_suggestion_branch(p_kos);
  if not member_in('finance', p_kos) then return jsonb_build_object('allowed', false); end if;
  v_days := case when p_days between 1 and 60 then p_days else 14 end;
  perform acct_sync_internal(p_kos);
  select coalesce(sum(l.debit - l.credit) filter (where a.sys_key = 'kas'), 0), coalesce(sum(l.debit - l.credit) filter (where a.sys_key = 'bank'), 0)
  into v_kas, v_bank
  from acct_lines l join acct_entries e on e.id = l.entry_id join acct_accounts a on a.id = l.account_id
  where l.kos_id = p_kos and a.type = 'aset' and a.sys_key in ('kas', 'bank') and e.entry_date <= v_today;
  v_obl := fund_obligations(p_kos, v_days);
  select min_cash into v_min from fund_config where kos_id = p_kos;
  select coalesce(sum(fund_pot_balance(p_kos, p.id)), 0) into v_prot from fund_pots p where p.kos_id = p_kos and p.archived_at is null and p.protected;
  return jsonb_build_object('allowed', true, 'today', v_today, 'days', v_days, 'until', v_today + v_days,
    'kas', round(v_kas, 2), 'bank', round(v_bank, 2), 'kewajiban', v_obl, 'min_cash', v_min, 'protected', round(v_prot, 2),
    'has_journal', exists (select 1 from acct_entries where kos_id = p_kos));
end $$;

revoke execute on function public.buy_plan_data(uuid, int, uuid), public.buy_budget(uuid, int) from public, anon;
grant execute on function public.buy_plan_data(uuid, int, uuid), public.buy_budget(uuid, int) to authenticated;
