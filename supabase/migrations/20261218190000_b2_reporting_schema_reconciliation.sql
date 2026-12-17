-- Reconcile already deployed B2 reporting schema. Schema only: no inventory,
-- purchase, sale, journal, or audit data correction. Do NOT replay the private
-- B2 maintenance transaction. The existing production note guard is deliberately
-- retained verbatim; its private scope is not part of source control.
-- For a clean database, install a marker-based guard for any future notes explicitly
-- classified by the separate private maintenance procedure. No notes are marked here.
-- Existing RPC signatures and grants are retained; earlier migrations are required.
DO $require$
BEGIN
 IF to_regprocedure('public.stock_health(uuid)') IS NULL
 OR to_regprocedure('public.retail_kpi(uuid,date,date)') IS NULL
 OR to_regprocedure('public.reorder_guidance(uuid,integer)') IS NULL
 OR to_regprocedure('public.biz_recap_core(uuid,date,date,uuid)') IS NULL THEN
  RAISE EXCEPTION 'B2 reporting migration requires prior PRASARA reporting schema';
 END IF;
END $require$;

CREATE OR REPLACE FUNCTION public.biz_recap_core(p_kos uuid, p_from date, p_to date, p_branch uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_type text; v_tpl text; v_grain text; r jsonb; v_today date := (now() at time zone 'Asia/Jakarta')::date;
begin
  select business_type, template_code into v_type, v_tpl from kos where id = p_kos;
  if v_type is null then raise exception 'Bisnis tidak ditemukan'; end if;
  v_grain := case when p_to - p_from <= 62 then 'day' else 'month' end;

  r := jsonb_build_object('jenis', v_type, 'template', v_tpl, 'from', p_from, 'to', p_to, 'branch', p_branch,
    'ringkas', biz_figures_total(p_kos, p_from, p_to, p_branch));

  -- Laba rugi per kelompok akun & per akun beban (jurnal periode; dengan filter lokasi bila dipilih)
  r := r || jsonb_build_object('kelas', (
    select coalesce(jsonb_object_agg(k, v), '{}') from (
      select biz_fin_class(a.type, a.sys_key) k,
             round(sum(case when a.type = 'pendapatan' then l.credit - l.debit else l.debit - l.credit end), 2) v
      from acct_lines l join acct_entries e on e.id = l.entry_id join acct_accounts a on a.id = l.account_id
      where l.kos_id = p_kos and e.entry_date between p_from and p_to and a.type in ('pendapatan', 'beban')
        and (p_branch is null or acct_line_branch(l.source_type, l.source_id) = p_branch)
      group by 1) z),
    'beban_akun', (
    select coalesce(jsonb_agg(jsonb_build_object('akun', name, 'sys', sys_key, 'kelas', k, 'nilai', v) order by v desc), '[]') from (
      select a.name, a.sys_key, biz_fin_class(a.type, a.sys_key) k, round(sum(l.debit - l.credit), 2) v
      from acct_lines l join acct_entries e on e.id = l.entry_id join acct_accounts a on a.id = l.account_id
      where l.kos_id = p_kos and e.entry_date between p_from and p_to and a.type = 'beban'
        and (p_branch is null or acct_line_branch(l.source_type, l.source_id) = p_branch)
      group by 1, 2, 3 having sum(l.debit - l.credit) <> 0) z));

  -- Tren di dalam periode (harian ≤ 62 hari, selain itu bulanan), slot kosong tetap ada
  r := r || jsonb_build_object('grain', v_grain, 'tren', (
    select coalesce(jsonb_agg(jsonb_build_object('mulai', s.b, 'pendapatan', coalesce(f.pendapatan, 0), 'hpp', coalesce(f.hpp, 0),
             'biaya', coalesce(f.biaya, 0), 'transaksi', coalesce(f.transaksi, 0), 'pelanggan', coalesce(f.pelanggan, 0)) order by s.b), '[]')
    from (select g::date b from generate_series(case when v_grain = 'day' then p_from else date_trunc('month', p_from)::date end, p_to,
                                                 case when v_grain = 'day' then interval '1 day' else interval '1 month' end) g) s
    left join biz_figures(p_kos, p_from, p_to, v_grain, p_branch) f on f.b = s.b));

  -- Saldo per akun (semua lokasi): saldo sebelum periode, debit & kredit di dalam periode. Rumus kelompok di lib/recap.js.
  r := r || jsonb_build_object('akun', (
    select coalesce(jsonb_agg(jsonb_build_object('id', z.id, 'name', z.name, 'type', z.type, 'sys', z.sys_key, 'kelas', biz_fin_class(z.type, z.sys_key),
             'open', round(z.open, 2), 'dr', round(z.dr, 2), 'cr', round(z.cr, 2)) order by z.code), '[]')
    from (select a.id, a.code, a.name, a.type, a.sys_key,
                 coalesce(sum(l.debit - l.credit) filter (where e.entry_date < p_from), 0) open,
                 coalesce(sum(l.debit) filter (where e.entry_date between p_from and p_to), 0) dr,
                 coalesce(sum(l.credit) filter (where e.entry_date between p_from and p_to), 0) cr
          from acct_accounts a
          join acct_lines l on l.account_id = a.id and l.kos_id = p_kos
          join acct_entries e on e.id = l.entry_id and e.entry_date <= p_to
          where a.kos_id = p_kos
          group by a.id, a.code, a.name, a.type, a.sys_key) z
    where z.open <> 0 or z.dr <> 0 or z.cr <> 0));

  -- Kas & bank: total masuk/keluar per jurnal (pindah kas↔bank neto 0 tidak dihitung) + per slot waktu
  r := r || jsonb_build_object('kas', (
    with ent as (
      select e.entry_date d, sum(l.debit - l.credit) k
      from acct_entries e join acct_lines l on l.entry_id = e.id join acct_accounts a on a.id = l.account_id
      where e.kos_id = p_kos and e.entry_date between p_from and p_to and a.sys_key in ('kas', 'bank')
      group by e.id, e.entry_date having sum(l.debit - l.credit) <> 0),
    bk as (select case when v_grain = 'day' then d else date_trunc('month', d)::date end b,
                  coalesce(sum(k) filter (where k > 0), 0) masuk, coalesce(-sum(k) filter (where k < 0), 0) keluar
           from ent group by 1)
    select jsonb_build_object(
      'masuk', round((select coalesce(sum(masuk), 0) from bk), 2), 'keluar', round((select coalesce(sum(keluar), 0) from bk), 2),
      'buckets', (select coalesce(jsonb_agg(jsonb_build_object('mulai', s.b, 'masuk', round(coalesce(bk.masuk, 0), 2), 'keluar', round(coalesce(bk.keluar, 0), 2)) order by s.b), '[]')
                  from (select g::date b from generate_series(case when v_grain = 'day' then p_from else date_trunc('month', p_from)::date end, p_to,
                          case when v_grain = 'day' then interval '1 day' else interval '1 month' end) g) s left join bk on bk.b = s.b))));

  -- Pengeluaran per kategori (dokumen Pengeluaran/Kas; jurnal tetap sumber "biaya operasional")
  r := r || jsonb_build_object('pengeluaran', (
    select jsonb_build_object(
      'operasional', round(coalesce(sum(x.amount) filter (where x.kind = 'operasional'), 0), 2),
      'modal', round(coalesce(sum(x.amount) filter (where x.kind = 'modal'), 0), 2),
      'non_operasional', round(coalesce(sum(x.amount) filter (where x.kind = 'non_operasional'), 0), 2),
      'n', count(*),
      'kategori', (select coalesce(jsonb_agg(jsonb_build_object('id', cid, 'name', nm, 'kind', kd, 'total', t, 'n', c) order by t desc), '[]') from (
          select e2.category_id cid, coalesce(c.name, 'Tanpa kategori') nm, e2.kind kd, round(sum(e2.amount), 2) t, count(*) c
          from expenses e2 left join expense_categories c on c.id = e2.category_id
          where e2.kos_id = p_kos and e2.date between p_from and p_to and (p_branch is null or e2.branch_id = p_branch)
          group by 1, 2, 3) k))
    from expenses x where x.kos_id = p_kos and x.date between p_from and p_to and (p_branch is null or x.branch_id = p_branch)));

  -- Penjualan toko (rumus retail_report)
  if v_type = 'retail' then
    r := r || jsonb_build_object('penjualan', (
      with s as (select * from sales where kos_id = p_kos and status = 'selesai' and sale_date between p_from and p_to and (p_branch is null or branch_id = p_branch)),
      rt as (select x.* from sale_returns x join sales s0 on s0.id = x.sale_id where x.kos_id = p_kos and x.return_date between p_from and p_to
               and (p_branch is null or s0.branch_id = p_branch)),
      ln as (
        select l.product_id, l.name, l.qty * l.unit_qty q, l.line_total * case when s.subtotal > 0 then s.total / s.subtotal else 1 end - l.tax_amount o,
               l.qty * l.unit_qty * l.cost h
        from sale_lines l join s on s.id = l.sale_id
        union all
        select x.product_id, x.name, -x.qty * x.unit_qty, -x.amount, -x.qty * x.unit_qty * x.cost
        from sale_return_lines x join rt on rt.id = x.return_id),
      pr as (select ln.product_id, max(ln.name) name, sum(q) q, sum(o) o, sum(h) h from ln group by 1)
      select jsonb_build_object(
        'trx', (select count(*) from s),
        'bruto', round((select coalesce(sum(total - tax_amount + discount), 0) from s), 2),
        'diskon', round((select coalesce(sum(discount), 0) from s), 2),
        'promo', round((select coalesce(sum(promo_discount), 0) from s), 2),
        'retur', round((select coalesce(sum(total - tax_amount), 0) from rt), 2),
        'retur_n', (select count(*) from rt),
        'omzet', round((select coalesce(sum(total - tax_amount), 0) from s) - (select coalesce(sum(total - tax_amount), 0) from rt), 2),
        'ppn', round((select coalesce(sum(tax_amount), 0) from s), 2),
        'hpp', round((select coalesce(sum(cost_total), 0) from s) - (select coalesce(sum(cost_total), 0) from rt), 2),
        'bayar', jsonb_build_object('tunai', (select coalesce(sum(amt_tunai), 0) from s), 'transfer', (select coalesce(sum(amt_transfer), 0) from s),
                                    'kasbon', (select coalesce(sum(amt_kasbon), 0) from s), 'nota', (select coalesce(sum(amt_nota), 0) from s)),
        'grosir', round((select coalesce(sum(total - tax_amount), 0) from s where tier = 'grosir'), 2),
        'batal_n', (select count(*) from sales where kos_id = p_kos and status = 'batal' and sale_date between p_from and p_to and (p_branch is null or branch_id = p_branch)),
        'tanpa_modal', (select count(distinct s.id) from s join sale_lines l on l.sale_id = s.id where l.cost = 0 and l.line_total > 0),
        'kategori', (select coalesce(jsonb_agg(jsonb_build_object('id', cid, 'name', nm, 'qty', round(q, 3), 'omzet', round(o, 2), 'laba', round(o - h, 2)) order by o desc), '[]') from (
            select p.category_id cid, coalesce(c.name, 'Tanpa kategori') nm, sum(pr.q) q, sum(pr.o) o, sum(pr.h) h
            from pr left join products p on p.id = pr.product_id left join product_categories c on c.id = p.category_id group by 1, 2) k),
        'produk', (select coalesce(jsonb_agg(jsonb_build_object('id', product_id, 'name', name, 'qty', round(q, 3), 'omzet', round(o, 2), 'laba', round(o - h, 2)) order by o desc), '[]')
                   from (select * from pr order by o desc limit 10) t))));
  end if;

  -- Jasa & kuliner: layanan/menu terlaris dari pesanan selesai; Kos & jasa: angka operasional mentah (industry_kpi_period)
  if v_type = 'jasa' then
    r := r || jsonb_build_object('layanan', (
      select coalesce(jsonb_agg(jsonb_build_object('name', nm, 'qty', round(q, 3), 'unit', un, 'nilai', round(v, 2), 'pesanan', n) order by v desc), '[]') from (
        select l.name nm, max(l.unit) un, sum(l.qty) q, sum(l.line_total) v, count(distinct l.order_id) n
        from svc_order_lines l join svc_orders o on o.id = l.order_id
        where o.kos_id = p_kos and o.status = 'selesai' and o.completed_date between p_from and p_to
        group by 1 order by 4 desc limit 10) z),
      'uang_masuk_jasa', (select round(coalesce(sum(amount) filter (where kind <> 'kembali'), 0) - coalesce(sum(amount) filter (where kind = 'kembali'), 0), 2)
                          from svc_payments where kos_id = p_kos and status <> 'batal' and (paid_at at time zone 'Asia/Jakarta')::date between p_from and p_to));
  end if;
  if v_type in ('jasa', 'properti') then
    r := r || jsonb_build_object('operasional', industry_kpi_period(p_kos, p_from, p_to));
  end if;
  if v_type = 'properti' then
    r := r || jsonb_build_object('sewa', jsonb_build_object(
      'tagihan_terbit', (select coalesce(sum(amount), 0) from invoices where kos_id = p_kos and status = 'terbit' and (created_at at time zone 'Asia/Jakarta')::date between p_from and p_to),
      'tagihan_terbit_n', (select count(*) from invoices where kos_id = p_kos and status = 'terbit' and (created_at at time zone 'Asia/Jakarta')::date between p_from and p_to),
      'tunggakan_total', (select round(coalesce(sum(greatest(i.amount - coalesce((select sum(p.amount) from payments p where p.invoice_id = i.id and p.status = 'terverifikasi' and p.paid_at <= p_to), 0), 0)), 0), 2)
                          from invoices i where i.kos_id = p_kos and i.status = 'terbit' and i.due_date <= least(p_to, v_today)),
      'penghuni_aktif', (select count(distinct occupant_id) from leases where kos_id = p_kos and start_date <= p_to and (end_date is null or end_date >= p_to) and status <> 'batal'),
      'booking_baru', (select count(*) from bookings where kos_id = p_kos and (created_at at time zone 'Asia/Jakarta')::date between p_from and p_to)));
  end if;

  -- Pembelian (bila ada belanja)
  if exists (select 1 from purchases where kos_id = p_kos) then
    r := r || jsonb_build_object('pembelian', (
      with b as (select * from purchases where kos_id = p_kos and status in ('selesai', 'sebagian') and purchase_date between p_from and p_to and (p_branch is null or branch_id = p_branch))
      select jsonb_build_object(
        'n', (select count(*) from b), 'total', round((select coalesce(sum(total), 0) from b), 2),
        'utang', round((select coalesce(sum(total), 0) from b where pay_method = 'utang'), 2),
        'retur', round((select coalesce(sum(total), 0) from purchase_returns where kos_id = p_kos and return_date between p_from and p_to), 2),
        'retur_n', (select count(*) from purchase_returns where kos_id = p_kos and return_date between p_from and p_to),
        'dipesan_n', (select count(*) from purchases where kos_id = p_kos and status = 'dipesan' and purchase_date <= p_to and (p_branch is null or branch_id = p_branch)),
        'dipesan', round((select coalesce(sum(coalesce(order_total, total)), 0) from purchases where kos_id = p_kos and status = 'dipesan' and purchase_date <= p_to and (p_branch is null or branch_id = p_branch)), 2),
        'supplier', (select coalesce(jsonb_agg(jsonb_build_object('id', cid, 'name', nm, 'n', c, 'total', t) order by t desc), '[]') from (
            select b.contact_id cid, coalesce(k.name, 'Tanpa supplier') nm, count(*) c, round(sum(b.total), 2) t
            from b left join contacts k on k.id = b.contact_id group by 1, 2 order by 4 desc limit 10) z))));
  end if;

  -- Persediaan dari kartu stok (semua lokasi; 'transfer' bukan masuk/keluar bisnis)
  if exists (select 1 from stock_moves where kos_id = p_kos) then
    r := r || jsonb_build_object('persediaan', (
      with m as (select kind, delta, value, (created_at at time zone 'Asia/Jakarta')::date d from stock_moves where kos_id = p_kos and kind <> 'transfer')
      select jsonb_build_object(
        'awal', jsonb_build_object('qty', round(coalesce(sum(delta) filter (where d < p_from), 0), 3), 'nilai', round(coalesce(sum(value) filter (where d < p_from), 0), 2)),
        'akhir', jsonb_build_object('qty', round(coalesce(sum(delta) filter (where d <= p_to), 0), 3), 'nilai', round(coalesce(sum(value) filter (where d <= p_to), 0), 2)),
        'jenis', (select coalesce(jsonb_agg(jsonb_build_object('kind', kind, 'n', n, 'qty', round(q, 3), 'nilai', round(v, 2)) order by kind), '[]') from (
            select kind, count(*) n, sum(delta) q, sum(value) v from m where d between p_from and p_to group by 1) z),
        'jual_qty_mutasi', round(coalesce(-sum(delta) filter (where d between p_from and p_to and kind = 'jual'), 0), 3),
        'jual_qty', (select round(coalesce(-sum(sm.delta),0),3) from stock_moves sm join sales ss on ss.id=sm.ref_id and ss.kos_id=sm.kos_id
                     where sm.kos_id=p_kos and sm.kind='jual' and sm.delta<0 and ss.status='selesai' and ss.sale_date between p_from and p_to),
        'basis_jual_qty','tanggal_transaksi','basis_mutasi','waktu_dicatat')
      from m));
  end if;

  -- Pelanggan (segmen Analisis Bisnis) + kontak baru
  r := r || jsonb_build_object('pelanggan', (
    select jsonb_build_object(
      'aktif', count(*) filter (where n_now > 0), 'baru', count(*) filter (where seg = 'baru'), 'setia', count(*) filter (where seg = 'setia'),
      'kadang', count(*) filter (where seg = 'kadang'), 'tidak_aktif', count(*) filter (where seg = 'tidak_aktif'),
      'berulang', count(*) filter (where n_now >= 2), 'nilai', round(coalesce(sum(v_now), 0), 2),
      'terdaftar', (select count(*) from contacts where kos_id = p_kos and kind = 'pelanggan' and (created_at at time zone 'Asia/Jakarta')::date <= p_to
                     and (archived_at is null or (archived_at at time zone 'Asia/Jakarta')::date > p_to)),
      'terdaftar_baru', (select count(*) from contacts where kos_id = p_kos and kind = 'pelanggan' and (created_at at time zone 'Asia/Jakarta')::date between p_from and p_to))
    from biz_customer_rows(p_kos, p_from, p_to, p_branch)));

  -- Karyawan (SDM, gaji, kasbon, komisi) — hanya bila ada data
  if exists (select 1 from staff where kos_id = p_kos) or exists (select 1 from payroll_runs where kos_id = p_kos) then
    r := r || jsonb_build_object('karyawan', jsonb_build_object(
      'aktif', (select count(*) from staff where kos_id = p_kos and coalesce(join_date, p_from) <= p_to and (end_date is null or end_date >= p_from) and (active or end_date is not null)),
      'kehadiran', (select coalesce(jsonb_object_agg(status, n), '{}') from (select status, count(*) n from attendance where kos_id = p_kos and work_date between p_from and p_to group by 1) z),
      'jam', (select round(coalesce(sum(hours), 0), 1) from attendance where kos_id = p_kos and work_date between p_from and p_to),
      'lembur', (select round(coalesce(sum(overtime), 0), 1) from attendance where kos_id = p_kos and work_date between p_from and p_to),
      'gaji', (select round(coalesce(sum(total_net), 0), 2) from payroll_runs where kos_id = p_kos and status = 'dibayar' and paid_date between p_from and p_to),
      'gaji_n', (select count(*) from payroll_runs where kos_id = p_kos and status = 'dibayar' and paid_date between p_from and p_to),
      'kasbon', (select round(coalesce(sum(amount), 0), 2) from staff_advances where kos_id = p_kos and status = 'aktif' and date between p_from and p_to),
      'komisi', (select round(coalesce(sum(amount), 0), 2) from commission_payouts where kos_id = p_kos and month between date_trunc('month', p_from)::date and p_to)));
  end if;

  -- Aset tetap (penyusutan & nilai buku dari jurnal di lib/recap.js)
  if exists (select 1 from fixed_assets where kos_id = p_kos) then
    r := r || jsonb_build_object('aset', jsonb_build_object(
      'baru_n', (select count(*) from fixed_assets where kos_id = p_kos and start_date between p_from and p_to),
      'baru', (select round(coalesce(sum(cost), 0), 2) from fixed_assets where kos_id = p_kos and start_date between p_from and p_to),
      'lepas_n', (select count(*) from fixed_assets where kos_id = p_kos and status = 'dilepas' and disposed_date between p_from and p_to),
      'lepas', (select round(coalesce(sum(disposal_amount), 0), 2) from fixed_assets where kos_id = p_kos and status = 'dilepas' and disposed_date between p_from and p_to),
      'aktif', (select count(*) from fixed_assets where kos_id = p_kos and start_date <= p_to and (status = 'aktif' or disposed_date > p_to))));
  end if;

  -- Setoran pajak (kas)
  r := r || jsonb_build_object('setor_pajak', (select round(coalesce(sum(amount), 0), 2) from cash_entries where kos_id = p_kos and kind = 'bayar_pajak' and date between p_from and p_to));

  -- Proyek (bila dipakai)
  if exists (select 1 from prj_projects where kos_id = p_kos) then
    r := r || jsonb_build_object('proyek', jsonb_build_object(
      'mulai', (select count(*) from prj_projects where kos_id = p_kos and start_date between p_from and p_to),
      'selesai', (select count(*) from prj_projects where kos_id = p_kos and status = 'selesai' and (closed_at at time zone 'Asia/Jakarta')::date between p_from and p_to),
      'ditagih', (select round(coalesce(sum(amount), 0), 2) from prj_invoices where kos_id = p_kos and status <> 'batal' and issue_date between p_from and p_to),
      'diterima', (select round(coalesce(sum(amount) filter (where kind = 'bayar'), 0) - coalesce(sum(amount) filter (where kind = 'kembali'), 0), 2)
                   from prj_payments where kos_id = p_kos and status <> 'batal' and pay_date between p_from and p_to)));
  end if;

  -- Aktivitas (jumlah peristiwa per area & jenis; rinciannya lewat activity_feed yang memfilter hak akses)
  r := r || jsonb_build_object('aktivitas', (
    select jsonb_build_object('total', count(*),
      'area', (select coalesce(jsonb_object_agg(coalesce(area, '-'), n), '{}') from (
          select area, count(*) n from domain_events where kos_id = p_kos and (occurred_at at time zone 'Asia/Jakarta')::date between p_from and p_to group by 1) z),
      'jenis', (select coalesce(jsonb_agg(jsonb_build_object('type', t, 'label', event_label(t), 'area', ar, 'n', n) order by n desc), '[]') from (
          select event_type t, max(area) ar, count(*) n from domain_events where kos_id = p_kos and (occurred_at at time zone 'Asia/Jakarta')::date between p_from and p_to
          group by 1 order by 3 desc limit 12) z))
    from domain_events where kos_id = p_kos and (occurred_at at time zone 'Asia/Jakarta')::date between p_from and p_to));

  return r;
end $function$;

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

-- Only create a generic guard when the original environment-specific guard does
-- not exist. On the already corrected environment, neither function nor triggers
-- are replaced. Private note identifiers are intentionally omitted.
DO $install$
BEGIN
 IF to_regprocedure('public.prasara_guard_b2_opening_note()') IS NULL THEN
  EXECUTE $ddl$
   CREATE FUNCTION public.prasara_guard_b2_opening_note() RETURNS trigger
   LANGUAGE plpgsql SECURITY INVOKER
   SET search_path TO pg_catalog,public AS $guard$
   DECLARE
    row_data jsonb;
    p_id uuid;
    tenant_id uuid;
    k text := CASE WHEN TG_TABLE_NAME='purchases' THEN 'id' ELSE 'purchase_id' END;
    is_protected boolean;
   BEGIN
    -- The original purchase marker is checked before/after changes.
    IF TG_OP <> 'INSERT' THEN
     row_data := to_jsonb(OLD);
     IF TG_TABLE_NAME='purchases' THEN
      is_protected := coalesce(row_data->>'note','') LIKE 'AUDIT B2: pencatatan stok awal,%';
     ELSE
      p_id := (row_data->>k)::uuid;
      tenant_id := (row_data->>'kos_id')::uuid;
      SELECT coalesce(p.note,'') LIKE 'AUDIT B2: pencatatan stok awal,%' INTO is_protected
      FROM public.purchases p WHERE p.id=p_id AND p.kos_id=tenant_id;
      -- Fail closed when a linked purchase exists but is not visible.
      IF p_id IS NOT NULL AND NOT FOUND THEN RAISE EXCEPTION 'Nota pembelian tidak dapat diverifikasi'; END IF;
     END IF;
     IF is_protected THEN RAISE EXCEPTION 'Nota stok awal B2 dilindungi; gunakan prosedur pembalikan valuasi khusus'; END IF;
    END IF;
    IF TG_OP <> 'DELETE' THEN
     row_data := to_jsonb(NEW);
     IF TG_TABLE_NAME='purchases' THEN
      is_protected := coalesce(row_data->>'note','') LIKE 'AUDIT B2: pencatatan stok awal,%';
     ELSE
      p_id := (row_data->>k)::uuid;
      tenant_id := (row_data->>'kos_id')::uuid;
      SELECT coalesce(p.note,'') LIKE 'AUDIT B2: pencatatan stok awal,%' INTO is_protected
      FROM public.purchases p WHERE p.id=p_id AND p.kos_id=tenant_id;
      IF p_id IS NOT NULL AND NOT FOUND THEN RAISE EXCEPTION 'Nota pembelian tidak dapat diverifikasi'; END IF;
     END IF;
     IF is_protected THEN RAISE EXCEPTION 'Nota stok awal B2 dilindungi; gunakan prosedur pembalikan valuasi khusus'; END IF;
    END IF;
    IF TG_OP='DELETE' THEN RETURN OLD; END IF;
    RETURN NEW;
   END $guard$;
  $ddl$;
  EXECUTE 'REVOKE ALL ON FUNCTION public.prasara_guard_b2_opening_note() FROM PUBLIC, anon, authenticated';
 END IF;
END $install$;

DO $triggers$
DECLARE r record; existing record;
BEGIN
 FOR r IN SELECT * FROM (VALUES
   ('purchases','prasara_b2_opening_note_guard','UPDATE OR DELETE'),
   ('purchase_lines','prasara_b2_opening_lines_guard','INSERT OR UPDATE OR DELETE'),
   ('purchase_returns','prasara_b2_opening_returns_guard','INSERT OR UPDATE'),
   ('supplier_invoices','prasara_b2_opening_invoice_guard','INSERT OR UPDATE')
 ) AS x(table_name,trigger_name,events)
 LOOP
  SELECT t.tgfoid, t.tgenabled INTO existing
   FROM pg_catalog.pg_trigger t
   WHERE t.tgrelid=to_regclass('public.'||r.table_name)
     AND t.tgname=r.trigger_name AND NOT t.tgisinternal;
  IF NOT FOUND THEN
   EXECUTE format('CREATE TRIGGER %I BEFORE %s ON public.%I FOR EACH ROW EXECUTE FUNCTION public.prasara_guard_b2_opening_note()', r.trigger_name,r.events,r.table_name);
  ELSIF existing.tgfoid <> 'public.prasara_guard_b2_opening_note()'::regprocedure OR existing.tgenabled NOT IN ('O','A') THEN
   RAISE EXCEPTION 'Existing B2 guard differs or is disabled: %',r.trigger_name;
  END IF;
 END LOOP;
END $triggers$;
